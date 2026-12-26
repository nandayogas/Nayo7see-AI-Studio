import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { diffLines, diffStats } from '../src/lib/diff';
import { exportProjectZip, importProjectZip, isSafeZipPath, isTextPath, slugifyProjectName } from '../src/lib/zip';
import { makeProject } from '../src/lib/store';

describe('diffLines', () => {
  it('marks added and removed lines', () => {
    const lines = diffLines('a\nb\nc', 'a\nx\nc\nd');
    expect(diffStats(lines)).toEqual({ added: 2, removed: 1 });
    expect(lines.find((l) => l.text === 'b')?.type).toBe('del');
    expect(lines.find((l) => l.text === 'd')?.type).toBe('add');
  });
  it('identical input has no changes', () => {
    expect(diffStats(diffLines('a\nb', 'a\nb'))).toEqual({ added: 0, removed: 0 });
  });
});

describe('zip path safety', () => {
  it('rejects traversal and absolute paths', () => {
    expect(isSafeZipPath('../etc/passwd')).toBe(false);
    expect(isSafeZipPath('a/../../b')).toBe(false);
    expect(isSafeZipPath('/etc/passwd')).toBe(false);
    expect(isSafeZipPath('C:\\windows\\x')).toBe(false);
    expect(isSafeZipPath('src/index.html')).toBe(true);
  });
  it('classifies text files', () => {
    expect(isTextPath('index.html')).toBe(true);
    expect(isTextPath('photo.png')).toBe(false);
    expect(isTextPath('.gitignore')).toBe(true);
  });
});

describe('zip import/export', () => {
  it('round-trips a project and skips unsafe/binary entries', async () => {
    const project = makeProject('Round Trip', 'test');
    const blob = await exportProjectZip(project);
    const result = await importProjectZip(await blob.arrayBuffer());
    expect(result.files.map((f) => f.path)).toContain('index.html');
    expect(result.files.find((f) => f.path === 'index.html')?.content).toContain('Nayo7See');
  });

  it('strips a common root folder and reports skipped entries', async () => {
    const zip = new JSZip();
    zip.file('myproj/index.html', '<h1>hi</h1>');
    zip.file('myproj/logo.png', 'binary');
    zip.file('myproj/node_modules/x/index.js', 'x');
    const data = await zip.generateAsync({ type: 'arraybuffer' });
    const result = await importProjectZip(data);
    expect(result.files).toEqual([{ path: 'index.html', content: '<h1>hi</h1>' }]);
    expect(result.skipped.length).toBe(2);
  });
});

describe('slugifyProjectName', () => {
  it('makes tidy download names from project names', () => {
    expect(slugifyProjectName('Kopian Landing Page!')).toBe('kopian-landing-page');
    expect(slugifyProjectName('Portofolio Nayo7See AI Studio')).toBe('portofolio-nayo7see-ai-studio');
    expect(slugifyProjectName('  Café & Resto  ')).toBe('cafe-resto');
    expect(slugifyProjectName('!!!')).toBe('project');
  });
});
