import { describe, expect, it } from 'vitest';
import { buildPreview } from '../src/lib/preview';
import { makeFile } from '../src/lib/store';

describe('buildPreview', () => {
  it('inlines local css/js and injects console hook', () => {
    const build = buildPreview([
      makeFile('index.html', '<html><head><link rel="stylesheet" href="style.css" /></head><body><h1>Hi</h1><script src="script.js"></script></body></html>'),
      makeFile('style.css', 'h1{color:red}'),
      makeFile('script.js', 'console.log("halo")'),
    ]);
    expect(build.ok).toBe(true);
    expect(build.srcDoc).toContain('h1{color:red}');
    expect(build.srcDoc).toContain('console.log("halo")');
    expect(build.srcDoc).toContain('nayo7see-preview');
    expect(build.srcDoc).not.toContain('href="style.css"');
  });

  it('keeps external scripts untouched', () => {
    const build = buildPreview([
      makeFile('index.html', '<html><head></head><body><script src="https://cdn.example.com/x.js"></script></body></html>'),
    ]);
    expect(build.srcDoc).toContain('https://cdn.example.com/x.js');
  });

  it('fails honestly without an html entry', () => {
    const build = buildPreview([makeFile('style.css', 'body{}')]);
    expect(build.ok).toBe(false);
    expect(build.error).toContain('index.html');
  });
});

import { previewSignature, shouldAutoRebuildPreview } from '../src/lib/preview';

describe('previewSignature / auto rebuild trigger', () => {
  const files = () => [
    makeFile('index.html', '<h1>Halo</h1>'),
    makeFile('style.css', 'h1{color:red}'),
    makeFile('script.js', 'console.log(1)'),
  ];

  it('is stable across file order and object identity', () => {
    const a = files();
    const b = [...files()].reverse();
    expect(previewSignature(a)).toBe(previewSignature(b));
    expect(shouldAutoRebuildPreview({
      autoPreview: true,
      previousSignature: previewSignature(a),
      nextSignature: previewSignature(b),
    })).toBe(false);
  });

  it('changes on local edit, realtime content, new file, and entry rename', () => {
    const base = previewSignature(files());
    const edited = files(); edited[1] = makeFile('style.css', 'h1{color:blue}');
    const added = [...files(), makeFile('about.html', '<p>Tentang</p>')];
    const renamed = files(); renamed[0] = makeFile('home.html', '<h1>Halo</h1>');
    for (const next of [edited, added, renamed]) {
      expect(previewSignature(next)).not.toBe(base);
      expect(shouldAutoRebuildPreview({
        autoPreview: true, previousSignature: base, nextSignature: previewSignature(next),
      })).toBe(true);
    }
  });

  it('does not auto rebuild when Auto Preview is off, and builds first time', () => {
    const sig = previewSignature(files());
    expect(shouldAutoRebuildPreview({ autoPreview: false, previousSignature: null, nextSignature: sig })).toBe(false);
    expect(shouldAutoRebuildPreview({ autoPreview: true, previousSignature: null, nextSignature: sig })).toBe(true);
  });
});

import { classifyPreviewLink } from '../src/lib/preview';

describe('classifyPreviewLink / penjaga navigasi preview', () => {
  const pages = ['index.html', 'about.html', 'pages/kontak.html', 'pages/index.html'];

  it('root "/" berarti halaman utama project, bukan root Studio', () => {
    expect(classifyPreviewLink('/', 'about.html', pages))
      .toEqual({ kind: 'page', path: 'index.html', hash: '' });
    expect(classifyPreviewLink('/?dari=menu', 'pages/kontak.html', pages))
      .toEqual({ kind: 'page', path: 'index.html', hash: '' });
    expect(classifyPreviewLink('/#fitur', 'about.html', pages))
      .toEqual({ kind: 'page', path: 'index.html', hash: 'fitur' });
  });

  it('anchor tetap scroll di dalam preview', () => {
    expect(classifyPreviewLink('#fitur', 'index.html', pages))
      .toEqual({ kind: 'anchor', hash: 'fitur' });
    expect(classifyPreviewLink('#', 'index.html', pages))
      .toEqual({ kind: 'anchor', hash: '' });
    expect(classifyPreviewLink('', 'index.html', pages))
      .toEqual({ kind: 'anchor', hash: '' });
  });

  it('link file project berganti halaman, termasuk folder dan tanpa .html', () => {
    expect(classifyPreviewLink('about.html', 'index.html', pages))
      .toEqual({ kind: 'page', path: 'about.html', hash: '' });
    expect(classifyPreviewLink('pages/kontak.html', 'index.html', pages))
      .toEqual({ kind: 'page', path: 'pages/kontak.html', hash: '' });
    expect(classifyPreviewLink('/pages/kontak', 'index.html', pages))
      .toEqual({ kind: 'page', path: 'pages/kontak.html', hash: '' });
    expect(classifyPreviewLink('../about.html#tim', 'pages/kontak.html', pages))
      .toEqual({ kind: 'page', path: 'about.html', hash: 'tim' });
    expect(classifyPreviewLink('/pages/', 'index.html', pages))
      .toEqual({ kind: 'page', path: 'pages/index.html', hash: '' });
    expect(classifyPreviewLink('./about.html', 'index.html', pages))
      .toEqual({ kind: 'page', path: 'about.html', hash: '' });
  });

  it('link eksternal dibuka tab baru, skema berbahaya dicegah', () => {
    expect(classifyPreviewLink('https://example.com/x', 'index.html', pages))
      .toEqual({ kind: 'external', url: 'https://example.com/x' });
    expect(classifyPreviewLink('//example.com', 'index.html', pages))
      .toEqual({ kind: 'external', url: 'https://example.com' });
    expect(classifyPreviewLink('mailto:halo@example.com', 'index.html', pages))
      .toEqual({ kind: 'allow' });
    expect(classifyPreviewLink('file:///etc/passwd', 'index.html', pages).kind)
      .toBe('blocked');
    expect(classifyPreviewLink('tidak-ada.html', 'index.html', pages).kind)
      .toBe('blocked');
    expect(classifyPreviewLink('/login', 'index.html', pages).kind)
      .toBe('blocked');
  });
});

describe('buildPreview nav guard', () => {
  const files = () => [
    makeFile('index.html', '<html><head><base href="/"><meta http-equiv="refresh" content="0;url=/login"></head><body><a href="/">Mulai Sekarang</a><a href="#fitur">Fitur</a><a href="about.html">Tentang</a><form action="/kirim"><button>Kirim</button></form></body></html>'),
    makeFile('about.html', '<html><body><h1>Tentang Kami</h1><a href="/">Beranda</a></body></html>'),
  ];

  it('menyematkan penjaga klik/form dan membuang base + meta refresh', () => {
    const build = buildPreview(files());
    expect(build.ok).toBe(true);
    expect(build.srcDoc).toContain('nayo7see-preview-nav');
    expect(build.srcDoc).toContain('classifyPreviewLink');
    expect(build.srcDoc).not.toContain('<base');
    expect(build.srcDoc).not.toContain('http-equiv="refresh"');
  });

  it('entryPath menampilkan halaman tujuan klik antar-file', () => {
    const build = buildPreview(files(), { entryPath: 'about.html' });
    expect(build.entry).toBe('about.html');
    expect(build.srcDoc).toContain('Tentang Kami');
  });

  it('standalone menyematkan semua halaman agar link antar-file bekerja', () => {
    const build = buildPreview(files(), { standalone: true });
    expect(build.ok).toBe(true);
    expect(build.srcDoc).toContain('__NAYO_PAGES__');
    expect(build.srcDoc).toContain('Tentang Kami');
    expect(build.srcDoc).toContain('about.html');
  });
});
