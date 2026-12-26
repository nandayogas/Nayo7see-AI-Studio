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
