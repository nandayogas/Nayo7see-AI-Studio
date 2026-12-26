import { describe, expect, it } from 'vitest';
import {
  focusZoomCompensation,
  isTouchDesktopMode,
  touchFontMin,
} from '../src/lib/zoom';

describe('touchFontMin font terhitung anti auto-zoom', () => {
  it('mode biasa HP: viewport = layar fisik -> 16px', () => {
    expect(touchFontMin(390, 390, true)).toBe(16);
  });
  it('mode desktop Chrome Android: viewport 980 di layar 390 -> 41px terhitung', () => {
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

describe('kompensasi zoom agar tampilan tetap normal', () => {
  it('mode desktop sentuh terdeteksi hanya pada viewport diskalakan turun', () => {
    expect(isTouchDesktopMode(980, 390, true)).toBe(true);
    expect(isTouchDesktopMode(390, 390, true)).toBe(false);
    expect(isTouchDesktopMode(1440, 1440, false)).toBe(false);
    expect(isTouchDesktopMode(980, 390, false)).toBe(false);
  });
  it('font terhitung x kompensasi tampil kembali 16px visual', () => {
    const compensation = focusZoomCompensation(980, 390, true);
    expect(compensation).toBeCloseTo(16 / 41);
    expect(touchFontMin(980, 390, true) * compensation).toBeCloseTo(16);
  });
  it('mode biasa dan desktop kompensasinya 1 (tidak berubah)', () => {
    expect(focusZoomCompensation(390, 390, true)).toBe(1);
    expect(focusZoomCompensation(1440, 1440, false)).toBe(1);
  });
});
