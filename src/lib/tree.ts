import type { ProjectFile } from './types';

/**
 * Pohon folder explorer.
 *
 * Folder tidak punya baris sendiri di database: struktur folder diturunkan
 * dari path file (mis. `src/components/Button.js`). Folder kosong
 * direpresentasikan file penanda `<folder>/.gitkeep` agar ikut tersinkron
 * cloud dan terlihat MCP/Claude tanpa tabel baru. Penanda disembunyikan dari
 * pohon bila folder sudah punya isi lain.
 */

export const GITKEEP = '.gitkeep';

export interface TreeNode {
  kind: 'folder' | 'file';
  /** Nama segmen terakhir, mis. "components" atau "Button.js". */
  name: string;
  /** Path penuh dari root project, mis. "src/components". */
  path: string;
  children: TreeNode[];
  file?: ProjectFile;
}

const byName = (a: TreeNode, b: TreeNode): number =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/** Folder dulu, lalu file; masing-masing alfabetis (tidak peka huruf besar). */
export function sortTree(nodes: TreeNode[]): TreeNode[] {
  return [...nodes]
    .sort((a, b) => (a.kind === b.kind ? byName(a, b) : a.kind === 'folder' ? -1 : 1))
    .map((node) => (node.kind === 'folder' ? { ...node, children: sortTree(node.children) } : node));
}

export function buildFileTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];
  const folders = new Map<string, TreeNode>();

  const ensureFolder = (path: string): TreeNode => {
    const existing = folders.get(path);
    if (existing) return existing;
    const parentPath = parentFolder(path);
    const node: TreeNode = {
      kind: 'folder',
      name: path.split('/').pop() ?? path,
      path,
      children: [],
    };
    folders.set(path, node);
    if (parentPath) ensureFolder(parentPath).children.push(node);
    else root.push(node);
    return node;
  };

  for (const file of files) {
    const parent = parentFolder(file.path);
    const node: TreeNode = {
      kind: 'file',
      name: file.path.split('/').pop() ?? file.path,
      path: file.path,
      children: [],
      file,
    };
    if (parent) ensureFolder(parent).children.push(node);
    else root.push(node);
  }

  // Sembunyikan .gitkeep bila folder sudah berisi file/folder lain; folder
  // yang hanya berisi .gitkeep tetap tampil sebagai folder kosong.
  const prune = (nodes: TreeNode[]): TreeNode[] => nodes.map((node) => {
    if (node.kind !== 'folder') return node;
    const children = prune(node.children);
    const hasRealContent = children.some(
      (child) => !(child.kind === 'file' && child.name === GITKEEP),
    );
    return {
      ...node,
      children: hasRealContent
        ? children.filter((child) => !(child.kind === 'file' && child.name === GITKEEP))
        : children.filter((child) => child.kind !== 'file'),
    };
  });

  return sortTree(prune(root));
}

/** Semua path folder yang tersirat dari daftar file, terurut. */
export function collectFolderPaths(files: Pick<ProjectFile, 'path'>[]): string[] {
  const folders = new Set<string>();
  for (const file of files) {
    let parent = parentFolder(file.path);
    while (parent) {
      folders.add(parent);
      parent = parentFolder(parent);
    }
  }
  return [...folders].sort((a, b) => a.localeCompare(b));
}

/** Folder induk sebuah path; "" untuk root. */
export function parentFolder(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx);
}

/** Daftar folder leluhur sebuah path, dari terluar ke terdalam. */
export function folderAncestors(path: string): string[] {
  const parts = path.split('/').filter(Boolean);
  const ancestors: string[] = [];
  for (let i = 1; i < parts.length; i += 1) {
    ancestors.push(parts.slice(0, i).join('/'));
  }
  return ancestors;
}

/**
 * Normalisasi path input user. Mengembalikan null bila tidak valid
 * (kosong, mengandung ".." atau segmen "." ).
 */
export function normalizePath(input: string): string | null {
  const cleaned = input.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  if (!cleaned) return null;
  const parts = cleaned.split('/').filter((part) => part !== '');
  if (parts.length === 0) return null;
  if (parts.some((part) => part === '..' || part === '.')) return null;
  return parts.join('/');
}

export const isUnderFolder = (path: string, folder: string): boolean =>
  folder !== '' && (path === folder || path.startsWith(`${folder}/`));

/** Petakan path setelah folder diganti nama/dipindah; path lain utuh. */
export function remapFolderPath(path: string, fromFolder: string, toFolder: string): string {
  if (path === fromFolder) return toFolder;
  if (path.startsWith(`${fromFolder}/`)) return `${toFolder}${path.slice(fromFolder.length)}`;
  return path;
}

/** Path tujuan file yang dipindah ke folder lain ("" = root). */
export function movedFilePath(path: string, targetFolder: string): string {
  const name = path.split('/').pop() ?? path;
  return targetFolder ? `${targetFolder}/${name}` : name;
}

export interface PathRemapResult {
  files: ProjectFile[];
  /** Pasangan path lama -> baru untuk file yang berubah. */
  moved: { from: string; to: string }[];
}

/**
 * Ganti nama/pindah folder: semua file di bawahnya ikut berpindah path.
 * Mengembalikan null bila tujuan bentrok dengan file/folder yang sudah ada
 * atau folder dipindah ke dalam dirinya sendiri.
 */
export function renameFolderInFiles(
  files: ProjectFile[], fromFolder: string, toFolder: string,
): PathRemapResult | null {
  if (!fromFolder || !toFolder || fromFolder === toFolder) return null;
  if (isUnderFolder(toFolder, fromFolder) && toFolder !== fromFolder) return null;
  const moving = files.filter((f) => isUnderFolder(f.path, fromFolder));
  if (moving.length === 0) return null;
  const staying = new Set(
    files.filter((f) => !isUnderFolder(f.path, fromFolder)).map((f) => f.path),
  );
  // Tujuan tidak boleh menimpa file yang tinggal, dan tidak boleh menjadi
  // folder di dalam file yang tinggal (path file == folder tujuan/leluhurnya).
  for (const file of moving) {
    const target = remapFolderPath(file.path, fromFolder, toFolder);
    if (staying.has(target)) return null;
  }
  for (const path of staying) {
    if (isUnderFolder(toFolder, path) || folderAncestors(toFolder).includes(path)) return null;
    // Folder tujuan yang sudah berisi file lain tidak digabung diam-diam.
    if (isUnderFolder(path, toFolder)) return null;
  }
  const moved: { from: string; to: string }[] = [];
  const next = files.map((file) => {
    if (!isUnderFolder(file.path, fromFolder)) return file;
    const to = remapFolderPath(file.path, fromFolder, toFolder);
    moved.push({ from: file.path, to });
    return { ...file, path: to, revision: file.revision + 1, updatedAt: Date.now() };
  });
  return { files: next, moved };
}

/** Ganti nama/path satu file; null bila bentrok dengan file/folder lain. */
export function renameFileInFiles(
  files: ProjectFile[], path: string, to: string,
): PathRemapResult | null {
  const file = files.find((f) => f.path === path);
  if (!file || !to || to === path) return null;
  if (files.some((f) => f.path === to)) return null;
  // Tujuan tidak boleh menimpa folder yang ada atau berada di dalam file lain.
  if (files.some((f) => f.path !== path && isUnderFolder(f.path, to))) return null;
  if (folderAncestors(to).some((ancestor) => files.some((f) => f.path === ancestor))) return null;
  return {
    files: files.map((f) => (f.path === path
      ? { ...f, path: to, revision: f.revision + 1, updatedAt: Date.now() }
      : f)),
    moved: [{ from: path, to }],
  };
}

/** Pindah satu file ke folder lain; null bila bentrok/tidak berubah. */
export function moveFileInFiles(
  files: ProjectFile[], path: string, targetFolder: string,
): PathRemapResult | null {
  const file = files.find((f) => f.path === path);
  if (!file) return null;
  const to = movedFilePath(path, targetFolder);
  if (to === path) return null;
  if (files.some((f) => f.path === to)) return null;
  return {
    files: files.map((f) => (f.path === path
      ? { ...f, path: to, revision: f.revision + 1, updatedAt: Date.now() }
      : f)),
    moved: [{ from: path, to }],
  };
}
