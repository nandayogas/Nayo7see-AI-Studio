/**
 * Anti auto-zoom fokus input, termasuk Chrome Android mode "Desktop site",
 * TANPA membuat tampilan raksasa.
 *
 * Mode desktop Chrome Android memakai viewport layout ~980px yang diskalakan
 * turun ke layar fisik (~390px). Font 16px CSS tampil hanya ~6px fisik,
 * sehingga Chrome auto-zoom saat input/editor difokuskan walaupun syarat
 * klasik "font >= 16px" sudah dipenuhi.
 *
 * Perbaikan sebelumnya menaikkan font visual input/editor ke ~41px: zoom
 * berhenti, tetapi semua kolom jadi raksasa dibanding teks halaman.
 *
 * Perbaikan sekarang memisahkan font TERHITUNG dari font VISUAL:
 * - Input/select terlihat: font terhitung tetap besar (mis. 41px, tampil
 *   ~16px fisik sehingga Chrome tidak zoom), tetapi elemen diberi
 *   `zoom: 16/41` sebagai kompensasi sehingga kotak dan teksnya tampil
 *   persis ukuran normal desktop (16px CSS).
 * - Editor Monaco: baris kode visual memakai ukuran pilihan user (>=16px);
 *   hanya textarea tersembunyi Monaco yang font-nya besar, karena itulah
 *   elemen yang difokuskan Chrome.
 * - Meta viewport statis maximum-scale=1 di index.html tetap jadi penahan
 *   tambahan. Meta TIDAK ditulis ulang dinamis: mengubah initial/maximum
 *   scale saat runtime terbukti bisa memicu feedback layout membesar di
 *   emulasi Chromium (innerWidth 980 -> 3920).
 *
 * Mode biasa (viewport = lebar layar) dan desktop pointer halus tidak
 * diubah sama sekali: font 16px, zoom 1, meta standar.
 */

/** Font terhitung minimum agar ukuran fisik teks fokus >= 16px. */
export function touchFontMin(
  innerWidth: number,
  screenWidth: number,
  pointerCoarse: boolean,
): number {
  if (!pointerCoarse || innerWidth <= 0 || screenWidth <= 0) return 16;
  const ratio = innerWidth / screenWidth;
  if (ratio <= 1.05) return 16;
  // Cap 3x (48px) agar kompensasi zoom tidak ekstrem pada rasio besar.
  return Math.min(48, Math.ceil(16 * Math.min(ratio, 3)));
}

/** True bila perangkat sentuh memakai viewport desktop yang diskalakan turun. */
export function isTouchDesktopMode(
  innerWidth: number,
  screenWidth: number,
  pointerCoarse: boolean,
): boolean {
  return pointerCoarse && innerWidth > 0 && screenWidth > 0
    && innerWidth / screenWidth > 1.05;
}

/**
 * Kompensasi `zoom` untuk input terlihat: font terhitung besar dikali zoom
 * ini tampil kembali 16px CSS. Di luar mode desktop sentuh nilainya 1.
 */
export function focusZoomCompensation(
  innerWidth: number,
  screenWidth: number,
  pointerCoarse: boolean,
): number {
  return 16 / touchFontMin(innerWidth, screenWidth, pointerCoarse);
}

/** Ukur kondisi browser saat ini. Aman dipanggil di luar browser. */
export function currentTouchFontMin(): number {
  if (typeof window === 'undefined') return 16;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return touchFontMin(window.innerWidth, window.screen?.width ?? window.innerWidth, coarse);
}

/**
 * Pasang variabel CSS --focus-font/--focus-zoom dan class
 * html.touch-desktop; perbarui saat resize/rotasi.
 * Mengembalikan fungsi cleanup.
 */
export function installTouchFontGuard(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const apply = () => {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const innerWidth = window.innerWidth;
    const screenWidth = window.screen?.width ?? innerWidth;
    const root = document.documentElement;
    root.style.setProperty('--focus-font', `${touchFontMin(innerWidth, screenWidth, coarse)}px`);
    root.style.setProperty(
      '--focus-zoom',
      String(focusZoomCompensation(innerWidth, screenWidth, coarse)),
    );
    root.classList.toggle('touch-desktop', isTouchDesktopMode(innerWidth, screenWidth, coarse));
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  return () => {
    window.removeEventListener('resize', apply);
    window.removeEventListener('orientationchange', apply);
  };
}
