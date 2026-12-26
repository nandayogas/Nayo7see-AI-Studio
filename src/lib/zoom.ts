/**
 * Anti auto-zoom fokus input, termasuk Chrome Android mode "Desktop site".
 *
 * Mode desktop Chrome Android memakai viewport layout ~980px yang diskalakan
 * turun ke layar fisik (~390px). Font 16px CSS tampil hanya ~6px fisik,
 * sehingga Chrome tetap auto-zoom saat input/editor difokuskan walaupun
 * syarat klasik "font >= 16px" sudah dipenuhi.
 *
 * Perbaikan: pada perangkat sentuh (pointer: coarse), font minimum
 * editor/input diskalakan dengan rasio lebar viewport terhadap lebar layar
 * fisik, sehingga ukuran FISIK teks saat fokus tetap >= 16px dan Chrome
 * tidak punya alasan untuk zoom. Mode biasa (viewport = lebar layar)
 * rasio 1 -> tetap 16px. Desktop pointer halus tidak diubah.
 */
export function touchFontMin(
  innerWidth: number,
  screenWidth: number,
  pointerCoarse: boolean,
): number {
  if (!pointerCoarse || innerWidth <= 0 || screenWidth <= 0) return 16;
  const ratio = innerWidth / screenWidth;
  if (ratio <= 1.05) return 16;
  // Cap 3x (48px) agar layout tidak meledak pada rasio ekstrem.
  return Math.min(48, Math.ceil(16 * Math.min(ratio, 3)));
}

/** Ukur kondisi browser saat ini. Aman dipanggil di luar browser. */
export function currentTouchFontMin(): number {
  if (typeof window === 'undefined') return 16;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  // screen.width = lebar layar fisik dalam CSS px perangkat; pada mode
  // desktop Chrome Android innerWidth (~980) jauh lebih besar darinya.
  return touchFontMin(window.innerWidth, window.screen?.width ?? window.innerWidth, coarse);
}

/**
 * Pasang variabel CSS --touch-input-font dan perbarui saat resize/rotasi.
 * Mengembalikan fungsi cleanup.
 */
export function installTouchFontGuard(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const apply = () => {
    document.documentElement.style.setProperty(
      '--touch-input-font',
      `${currentTouchFontMin()}px`,
    );
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  return () => {
    window.removeEventListener('resize', apply);
    window.removeEventListener('orientationchange', apply);
  };
}
