import JSZip from 'jszip';
import type { Project } from './types';

export const MAX_ZIP_FILES = 500;
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const TEXT_EXT = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'ts', 'tsx', 'jsx', 'json', 'md', 'txt',
  'py', 'sql', 'sh', 'yml', 'yaml', 'xml', 'svg', 'env', 'gitignore', 'toml',
]);

/** Reject absolute paths, drive letters, and any traversal segment. */
export function isSafeZipPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(path)) return false;
  const parts = path.split(/[\\/]/);
  return parts.every((p) => p !== '..' && p !== '');
}

export function isTextPath(path: string): boolean {
  const name = path.split('/').pop() ?? '';
  if (name.startsWith('.')) return TEXT_EXT.has(name.slice(1).toLowerCase());
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXT.has(ext);
}

export interface ImportedFile { path: string; content: string }
export interface ImportResult { files: ImportedFile[]; skipped: string[] }

export async function importProjectZip(data: ArrayBuffer): Promise<ImportResult> {
  const zip = await JSZip.loadAsync(data);
  const entries = Object.values(zip.files).filter((e) => !e.dir);
  if (entries.length > MAX_ZIP_FILES) {
    throw new Error(`ZIP berisi ${entries.length} file, batas ${MAX_ZIP_FILES}.`);
  }
  const files: ImportedFile[] = [];
  const skipped: string[] = [];
  let total = 0;
  // Strip a single common root folder (typical of exported project zips).
  const roots = new Set(entries.map((e) => e.name.split('/')[0]));
  const stripRoot = roots.size === 1 && entries.every((e) => e.name.includes('/'));
  for (const entry of entries) {
    const rawPath = stripRoot ? entry.name.split('/').slice(1).join('/') : entry.name;
    if (!rawPath) continue;
    if (!isSafeZipPath(rawPath)) { skipped.push(`${entry.name} (path tidak aman)`); continue; }
    if (rawPath.includes('node_modules/') || rawPath.startsWith('.git/')) {
      skipped.push(`${rawPath} (folder diabaikan)`); continue;
    }
    if (!isTextPath(rawPath)) { skipped.push(`${rawPath} (bukan file teks)`); continue; }
    const content = await entry.async('string');
    const bytes = new Blob([content]).size;
    if (bytes > MAX_FILE_BYTES) { skipped.push(`${rawPath} (>${MAX_FILE_BYTES} byte)`); continue; }
    total += bytes;
    if (total > MAX_TOTAL_BYTES) throw new Error('Total ukuran file teks melebihi batas 20 MB.');
    files.push({ path: rawPath, content });
  }
  if (files.length === 0) throw new Error('Tidak ada file teks yang bisa diimpor dari ZIP ini.');
  return { files, skipped };
}

export async function exportProjectZip(project: Project): Promise<Blob> {
  const zip = new JSZip();
  for (const file of project.files) {
    if (isSafeZipPath(file.path)) zip.file(file.path, file.content);
  }
  zip.file(
    'nayo7see-project.json',
    JSON.stringify(
      { name: project.name, description: project.description, exportedAt: new Date().toISOString(), author: 'Nayo7See' },
      null, 2,
    ),
  );
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

/** Nama file unduhan rapi dari nama project: "Kopian Landing Page!" -> "kopian-landing-page". */
export function slugifyProjectName(name: string): string {
  const slug = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  return slug || 'project';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
