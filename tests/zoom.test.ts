import { describe, expect, it } from 'vitest';
import { touchFontMin } from '../src/lib/zoom';

describe('touchFontMin anti auto-zoom Chrome Android mode desktop', () => {
  it('mode biasa HP: viewport = layar fisik -> 16px', () => {
    expect(touchFontMin(390, 390, true)).toBe(16);
  });
  it('mode desktop Chrome Android: viewport 980 di layar 390 -> font diskalakan', () => {
    // 16 * 980/390 = 40.2 -> 41px CSS, tampil ~16px fisik
    expect(touchFontMin(980, 390, true)).toBe(41);
  });
  it('desktop pointer halus tidak diubah', () => {
    expect(touchFontMin(1440, 1440, false)).toBe(16);
    expect(touchFontMin(980, 390, false)).toBe(16);
  });
  it('tablet sentuh viewport = layar -> 16px', () => {
    expect(touchFontMin(820, 820, true)).toBe(16);
  });
  it('rasio ekstrem dibatasi 48px', () => {
    expect(touchFontMin(2000, 360, true)).toBe(48);
  });
  it('nilai tidak valid aman', () => {
    expect(touchFontMin(0, 390, true)).toBe(16);
    expect(touchFontMin(980, 0, true)).toBe(16);
  });
});
