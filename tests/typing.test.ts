import { describe, expect, it } from 'vitest';
import { typingDurationMs, typingFrames, TYPING_MAX_MS } from '../src/lib/typing';

describe('typingFrames (animasi AI mengetik)', () => {
  it('types inserted text gradually and ends exactly at target', () => {
    const before = '<h1>Halo</h1>';
    const after = '<h1>Halo dunia, selamat datang</h1>';
    const frames = typingFrames(before, after);
    expect(frames.length).toBeGreaterThan(3);
    expect(frames[frames.length - 1].content).toBe(after);
    const lengths = frames.map((f) => f.content.length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(frames[frames.length - 1].cursorOffset).toBe(after.indexOf('</h1>'));
  });

  it('deletes then types on replace, final frame exact', () => {
    const frames = typingFrames('const x = 1;', 'const x = 22222;');
    expect(frames[frames.length - 1].content).toBe('const x = 22222;');
    expect(frames.some((f) => f.content.length < 'const x = 1;'.length)).toBe(true);
  });

  it('caps huge changes to about 3.5 seconds', () => {
    const after = 'x'.repeat(200_000);
    expect(typingDurationMs('', after)).toBeLessThanOrEqual(TYPING_MAX_MS + 28);
    const frames = typingFrames('', after);
    expect(frames[frames.length - 1].content).toBe(after);
  });

  it('new file types from empty; identical content is a single frame', () => {
    expect(typingFrames('', 'abc').at(-1)?.content).toBe('abc');
    expect(typingFrames('abc', 'abc')).toEqual([{ content: 'abc', cursorOffset: 3 }]);
  });
});
