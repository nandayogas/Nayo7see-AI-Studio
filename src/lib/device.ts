import { deviceSignalString, type DeviceSignals } from './plan';
import { sha256Hex } from './store';

/**
 * Fingerprint device untuk anti-abuse trial: sinyal browser non-invasif
 * (user agent, bahasa, timezone, resolusi layar, jumlah core, sentuhan,
 * dan hash gambar canvas kecil) digabung lalu di-hash SHA-256.
 * Yang dikirim/disimpan server HANYA hash-nya, bukan data mentahnya.
 * Ini penghalang penyalahgunaan trial, bukan identitas pasti:
 * device atau browser lain menghasilkan hash yang berbeda.
 */

function canvasHash(): string {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '16px Arial';
    ctx.fillStyle = '#7c3aed';
    ctx.fillRect(0, 0, 220, 48);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('Nayo7See ✦ 0123456789', 6, 6);
    ctx.fillStyle = 'rgba(233,30,156,0.75)';
    ctx.beginPath();
    ctx.arc(190, 24, 14, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL();
  } catch {
    return 'no-canvas';
  }
}

export function collectDeviceSignals(): DeviceSignals {
  let timezone = '';
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch {
    timezone = '';
  }
  return {
    userAgent: navigator.userAgent ?? '',
    language: navigator.language ?? '',
    timezone,
    screenWidth: window.screen?.width ?? 0,
    screenHeight: window.screen?.height ?? 0,
    colorDepth: window.screen?.colorDepth ?? 0,
    hardwareConcurrency: navigator.hardwareConcurrency ?? 0,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    canvasHash: canvasHash(),
  };
}

/** Hash SHA-256 fingerprint device ini (64 karakter hex). */
export async function deviceFingerprintHash(): Promise<string> {
  return sha256Hex(deviceSignalString(collectDeviceSignals()));
}
