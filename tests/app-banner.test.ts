import { describe, expect, it } from 'vitest';
import {
  APK_DOWNLOAD_URL,
  APP_BANNER_DISMISS_MS,
  isAndroidBrowser,
  isStudioAndroidApp,
  readAppBannerDismissedAt,
  shouldShowAppBanner,
  writeAppBannerDismissedAt,
} from '../src/lib/appBanner';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
const ANDROID_DESKTOP_MODE_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';
const APP_UA = `${ANDROID_UA} Nayo7SeeStudioApp/1.0.0`;
const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36';

describe('banner aplikasi Android', () => {
  it('tampil di browser Android', () => {
    expect(isAndroidBrowser(ANDROID_UA)).toBe(true);
    expect(shouldShowAppBanner(ANDROID_UA, null)).toBe(true);
  });

  it('tidak tampil di desktop dan iOS', () => {
    expect(shouldShowAppBanner(DESKTOP_UA, null)).toBe(false);
    expect(shouldShowAppBanner(IOS_UA, null)).toBe(false);
    expect(shouldShowAppBanner(ANDROID_DESKTOP_MODE_UA, null)).toBe(false);
  });

  it('tampil di Chrome Android mode desktop lewat client hints', () => {
    const signals = {
      userAgent: ANDROID_DESKTOP_MODE_UA,
      clientHintPlatform: 'Android',
      maxTouchPoints: 5,
      coarsePointer: true,
      screenWidth: 390,
    };
    expect(isAndroidBrowser(signals)).toBe(true);
    expect(shouldShowAppBanner(signals, null)).toBe(true);
  });

  it('tampil di mode desktop tanpa client hints lewat sentuh + layar kecil', () => {
    expect(isAndroidBrowser({
      userAgent: ANDROID_DESKTOP_MODE_UA,
      clientHintPlatform: null,
      maxTouchPoints: 5,
      coarsePointer: true,
      screenWidth: 390,
    })).toBe(true);
  });

  it('desktop asli tidak tertipu sinyal sentuh', () => {
    // Windows sentuh layar besar
    expect(isAndroidBrowser({
      userAgent: DESKTOP_UA, clientHintPlatform: 'Windows',
      maxTouchPoints: 10, coarsePointer: false, screenWidth: 1920,
    })).toBe(false);
    // Linux desktop asli layar besar
    expect(isAndroidBrowser({
      userAgent: ANDROID_DESKTOP_MODE_UA, clientHintPlatform: 'Linux',
      maxTouchPoints: 0, coarsePointer: false, screenWidth: 1920,
    })).toBe(false);
    // iOS tetap tidak
    expect(isAndroidBrowser({
      userAgent: IOS_UA, clientHintPlatform: 'iOS',
      maxTouchPoints: 5, coarsePointer: true, screenWidth: 390,
    })).toBe(false);
  });

  it('tidak tampil di dalam aplikasi Studio sendiri', () => {
    expect(isStudioAndroidApp(APP_UA)).toBe(true);
    expect(isAndroidBrowser(APP_UA)).toBe(false);
    expect(shouldShowAppBanner(APP_UA, null)).toBe(false);
  });

  it('tutup diingat 7 hari lalu tampil lagi', () => {
    const now = 1_700_000_000_000;
    expect(shouldShowAppBanner(ANDROID_UA, now - 1000, now)).toBe(false);
    expect(shouldShowAppBanner(ANDROID_UA, now - APP_BANNER_DISMISS_MS + 1000, now)).toBe(false);
    expect(shouldShowAppBanner(ANDROID_UA, now - APP_BANNER_DISMISS_MS, now)).toBe(true);
    expect(shouldShowAppBanner(ANDROID_UA, now - APP_BANNER_DISMISS_MS - 1000, now)).toBe(true);
  });

  it('membaca dan menulis waktu tutup dengan aman', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
    };
    expect(readAppBannerDismissedAt(storage)).toBeNull();
    writeAppBannerDismissedAt(storage, 123456);
    expect(readAppBannerDismissedAt(storage)).toBe(123456);
    expect(readAppBannerDismissedAt(null)).toBeNull();
    expect(readAppBannerDismissedAt({ getItem: () => 'rusak' })).toBeNull();
  });

  it('mengarah ke unduhan APK di Google Drive pemilik', () => {
    expect(APK_DOWNLOAD_URL).toBe(
      'https://drive.usercontent.google.com/download?id=1yrocpldA_zbCtKVf4kHAbi-kNVhsmUDL&export=download&confirm=t',
    );
  });
});
