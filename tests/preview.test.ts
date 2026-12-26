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
