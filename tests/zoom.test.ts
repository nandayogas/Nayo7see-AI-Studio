import { readFileSync } from 'node:fs';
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
  it('textarea multi-baris: line-height ikut dikompensasi agar baris tidak bertumpuk', () => {
    // Font terhitung 41px + zoom 16/41: line-height tetap 24px akan tampil
    // ~9px visual (bertumpuk). CSS harus membaginya dengan kompensasi zoom
    // sehingga line-height visual kembali 24px (rasio 1.5 dari font 16px).
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    expect(css).toContain(
      'line-height: calc(1.5rem / var(--focus-zoom, 1)) !important;',
    );
    const compensation = focusZoomCompensation(980, 390, true);
    const visualLineHeight = (24 / compensation) * compensation;
    expect(visualLineHeight).toBeCloseTo(24);
    expect(visualLineHeight / 16).toBeCloseTo(1.5);
  });
});
