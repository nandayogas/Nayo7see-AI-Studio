import { describe, expect, it } from 'vitest';
import {
  buildFileTree, collectFolderPaths, folderAncestors, moveFileInFiles,
  normalizePath, parentFolder, renameFileInFiles, renameFolderInFiles, type TreeNode,
} from '../src/lib/tree';
import type { ProjectFile } from '../src/lib/types';

const file = (path: string): ProjectFile => ({
  id: path, path, content: '', revision: 1, updatedAt: 0,
});

const shape = (nodes: TreeNode[]): unknown => nodes.map((node) => (node.kind === 'folder'
  ? { [node.name]: shape(node.children) }
  : node.name));

describe('buildFileTree', () => {
  it('membangun pohon bersarang, folder dulu lalu file alfabetis', () => {
    const tree = buildFileTree([
      file('index.html'),
      file('src/components/Button.js'),
      file('src/App.js'),
      file('src/components/Card.js'),
      file('assets/css/style.css'),
      file('about.html'),
      file('src/utils/format.js'),
    ]);
    expect(shape(tree)).toEqual([
      { assets: [{ css: ['style.css'] }] },
      {
        src: [
          { components: ['Button.js', 'Card.js'] },
          { utils: ['format.js'] },
          'App.js',
        ],
      },
      'about.html',
      'index.html',
    ]);
  });

  it('folder kosong dari .gitkeep tampil; .gitkeep tersembunyi bila ada isi lain', () => {
    const tree = buildFileTree([
      file('kosong/.gitkeep'),
      file('isi/.gitkeep'),
      file('isi/index.html'),
    ]);
    expect(shape(tree)).toEqual([
      { isi: ['index.html'] },
      { kosong: [] },
    ]);
  });

  it('path node folder dan file adalah path penuh', () => {
    const tree = buildFileTree([file('src/components/Button.js')]);
    expect(tree[0].path).toBe('src');
    expect(tree[0].children[0].path).toBe('src/components');
    expect(tree[0].children[0].children[0].path).toBe('src/components/Button.js');
  });
});

describe('helper path', () => {
  it('parentFolder, folderAncestors, collectFolderPaths', () => {
    expect(parentFolder('index.html')).toBe('');
    expect(parentFolder('src/App.js')).toBe('src');
    expect(folderAncestors('src/components/Button.js')).toEqual(['src', 'src/components']);
    expect(folderAncestors('index.html')).toEqual([]);
    expect(collectFolderPaths([file('a/b/c.js'), file('a/d.js'), file('e.js')]))
      .toEqual(['a', 'a/b']);
  });

  it('normalizePath menolak traversal dan membersihkan slash', () => {
    expect(normalizePath('/src//App.js/')).toBe('src/App.js');
    expect(normalizePath('src\\App.js')).toBe('src/App.js');
    expect(normalizePath('../evil.js')).toBeNull();
    expect(normalizePath('src/../evil.js')).toBeNull();
    expect(normalizePath('   ')).toBeNull();
    expect(normalizePath('/')).toBeNull();
  });
});

describe('renameFolderInFiles', () => {
  const files = [
    file('src/components/Button.js'),
    file('src/components/nested/Card.js'),
    file('src/App.js'),
    file('index.html'),
  ];

  it('semua file di bawah folder ikut berpindah, revision naik', () => {
    const result = renameFolderInFiles(files, 'src/components', 'src/ui');
    expect(result?.moved).toEqual([
      { from: 'src/components/Button.js', to: 'src/ui/Button.js' },
      { from: 'src/components/nested/Card.js', to: 'src/ui/nested/Card.js' },
    ]);
    expect(result?.files.map((f) => f.path)).toEqual([
      'src/ui/Button.js', 'src/ui/nested/Card.js', 'src/App.js', 'index.html',
    ]);
    expect(result?.files[0].revision).toBe(2);
    expect(result?.files[2].revision).toBe(1);
  });

  it('menolak pindah ke dalam diri sendiri dan bentrok tujuan', () => {
    expect(renameFolderInFiles(files, 'src', 'src/components/inner')).toBeNull();
    expect(renameFolderInFiles(files, 'src/components', 'src')).toBeNull();
    const clash = [...files, file('src/ui/Button.js')];
    expect(renameFolderInFiles(clash, 'src/components', 'src/ui')).toBeNull();
    expect(renameFolderInFiles(files, 'tidak-ada', 'baru')).toBeNull();
  });
});

describe('renameFileInFiles', () => {
  it('ganti nama file termasuk pindah folder, menolak bentrok folder', () => {
    const files = [file('src/App.js'), file('src/components/Button.js')];
    expect(renameFileInFiles(files, 'src/App.js', 'src/Main.js')?.moved)
      .toEqual([{ from: 'src/App.js', to: 'src/Main.js' }]);
    expect(renameFileInFiles(files, 'src/App.js', 'src/components')).toBeNull();
    expect(renameFileInFiles(files, 'src/App.js', 'src/components/Button.js')).toBeNull();
  });
});

describe('moveFileInFiles', () => {
  it('memindah file antar folder dan ke root', () => {
    const files = [file('src/App.js'), file('index.html')];
    expect(moveFileInFiles(files, 'src/App.js', '')?.moved)
      .toEqual([{ from: 'src/App.js', to: 'App.js' }]);
    expect(moveFileInFiles(files, 'index.html', 'pages')?.files[1].path)
      .toBe('pages/index.html');
  });

  it('menolak bentrok dan pindah ke folder yang sama', () => {
    const files = [file('src/App.js'), file('App.js')];
    expect(moveFileInFiles(files, 'src/App.js', '')).toBeNull();
    expect(moveFileInFiles(files, 'src/App.js', 'src')).toBeNull();
    expect(moveFileInFiles(files, 'hilang.js', 'src')).toBeNull();
  });
});
