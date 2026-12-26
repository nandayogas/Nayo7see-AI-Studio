/**
 * Banner unduh aplikasi Android.
 *
 * Aturan tampil:
 * - Hanya di browser Android (bukan desktop asli, bukan iOS).
 * - Chrome Android mode "Desktop site" mengganti user agent menjadi
 *   Linux desktop (X11) tanpa kata "Android", jadi deteksi juga memakai
 *   client hints (navigator.userAgentData.platform tetap "Android") dan
 *   sinyal sentuh + layar fisik kecil sebagai cadangan.
 * - Tidak tampil di dalam aplikasi Android Studio sendiri; aplikasi
 *   menandai user agent-nya dengan "Nayo7SeeStudioApp".
 * - Pilihan tutup diingat 7 hari. Kunci versi 2: ingatan tutup lama
 *   direset sekali agar semua pengguna Android melihat banner baru ini.
 */

// APK di-host di Google Drive pemilik (link publik reader); file biner
// tidak bisa ikut terpush ke repo, jadi tombol mengarah ke unduhan Drive.
export const APK_DOWNLOAD_URL =
  'https://drive.usercontent.google.com/download?id=1yrocpldA_zbCtKVf4kHAbi-kNVhsmUDL&export=download&confirm=t';
export const APP_BANNER_STORAGE_KEY = 'nayo7see-app-banner-dismissed-at-v2';
export const APP_BANNER_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;
export const STUDIO_APP_UA_MARKER = 'Nayo7SeeStudioApp';

export interface AndroidSignals {
  userAgent: string;
  /** navigator.userAgentData?.platform, mis. "Android" / "Windows". */
  clientHintPlatform?: string | null;
  /** navigator.maxTouchPoints. */
  maxTouchPoints?: number;
  /** matchMedia('(pointer: coarse)').matches */
  coarsePointer?: boolean;
  /** Lebar layar fisik dalam CSS px (screen.width), bukan viewport. */
  screenWidth?: number;
}

export function isStudioAndroidApp(userAgent: string): boolean {
  return userAgent.includes(STUDIO_APP_UA_MARKER);
}

export function isAndroidBrowser(signals: AndroidSignals | string): boolean {
  const s: AndroidSignals = typeof signals === 'string' ? { userAgent: signals } : signals;
  const ua = s.userAgent;
  if (isStudioAndroidApp(ua)) return false;
  if (/Android/i.test(ua)) return true;
  // iOS tidak pernah dapat banner, apa pun sinyal lainnya.
  if (/iPhone|iPad|iPod/i.test(ua)) return false;
  // Client hints tetap jujur di mode desktop Chrome Android.
  if (s.clientHintPlatform && /android/i.test(s.clientHintPlatform)) return true;
  if (s.clientHintPlatform && /windows|macos|chrome os/i.test(s.clientHintPlatform)) return false;
  // Cadangan tanpa client hints: UA Linux desktop (X11) + layar sentuh
  // kasar + layar fisik kecil = Chrome Android mode desktop. Desktop
  // Linux asli layarnya besar; Windows/macOS UA-nya bukan X11 Linux.
  const touch = (s.maxTouchPoints ?? 0) > 0 || s.coarsePointer === true;
  const smallScreen = (s.screenWidth ?? Number.POSITIVE_INFINITY) <= 600;
  if (/X11; Linux/i.test(ua) && touch && smallScreen) return true;
  return false;
}

/** Kumpulkan sinyal deteksi dari browser saat ini. */
export function currentAndroidSignals(): AndroidSignals {
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  return {
    userAgent: navigator.userAgent,
    clientHintPlatform: nav.userAgentData?.platform ?? null,
    maxTouchPoints: navigator.maxTouchPoints ?? 0,
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    screenWidth: window.screen?.width ?? undefined,
  };
}

export function shouldShowAppBanner(
  signals: AndroidSignals | string,
  dismissedAt: number | null,
  now: number = Date.now(),
): boolean {
  if (!isAndroidBrowser(signals)) return false;
  if (dismissedAt !== null && now - dismissedAt < APP_BANNER_DISMISS_MS) return false;
  return true;
}

export function readAppBannerDismissedAt(
  storage: Pick<Storage, 'getItem'> | null,
): number | null {
  try {
    const raw = storage?.getItem(APP_BANNER_STORAGE_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeAppBannerDismissedAt(
  storage: Pick<Storage, 'setItem'> | null,
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(APP_BANNER_STORAGE_KEY, String(now));
  } catch {
    // Penyimpanan penuh/diblokir: banner cukup ditutup untuk sesi ini.
  }
}
