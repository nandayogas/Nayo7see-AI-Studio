/**
 * Banner unduh aplikasi Android.
 *
 * Aturan tampil:
 * - Hanya di browser Android (bukan desktop, bukan iOS).
 * - Tidak tampil di dalam aplikasi Android Studio sendiri; aplikasi
 *   menandai user agent-nya dengan "Nayo7SeeStudioApp".
 * - Pilihan tutup diingat 7 hari.
 */

// APK di-host di Google Drive pemilik (link publik reader); file biner
// tidak bisa ikut terpush ke repo, jadi tombol mengarah ke unduhan Drive.
export const APK_DOWNLOAD_URL =
  'https://drive.usercontent.google.com/download?id=1yrocpldA_zbCtKVf4kHAbi-kNVhsmUDL&export=download&confirm=t';
export const APP_BANNER_STORAGE_KEY = 'nayo7see-app-banner-dismissed-at';
export const APP_BANNER_DISMISS_MS = 7 * 24 * 60 * 60 * 1000;
export const STUDIO_APP_UA_MARKER = 'Nayo7SeeStudioApp';

export function isStudioAndroidApp(userAgent: string): boolean {
  return userAgent.includes(STUDIO_APP_UA_MARKER);
}

export function isAndroidBrowser(userAgent: string): boolean {
  return /Android/i.test(userAgent) && !isStudioAndroidApp(userAgent);
}

export function shouldShowAppBanner(
  userAgent: string,
  dismissedAt: number | null,
  now: number = Date.now(),
): boolean {
  if (!isAndroidBrowser(userAgent)) return false;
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
