import gsap from 'gsap';

/**
 * Animasi UI berbasis GSAP.
 *
 * Aturan main:
 * - Hormati prefers-reduced-motion: semua animasi jadi no-op.
 * - Animasi halaman hanya jalan saat halaman benar-benar berganti
 *   (pemanggil memakai dependency [page]), TIDAK saat data refresh
 *   berkala, agar tidak ada kedipan/replay.
 * - Workspace tidak digeser (y=0) agar layout Monaco/preview tidak
 *   terganggu; cukup fade singkat.
 * - Setiap fungsi mengembalikan cleanup yang membunuh tween dan
 *   membersihkan inline style, jadi tidak ada memory leak.
 */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface PageEnterPlan {
  duration: number;
  y: number;
  stagger: number;
}

/** Rencana animasi masuk halaman; murni agar mudah diuji. */
export function pageEnterPlan(page: string, reducedMotion: boolean): PageEnterPlan {
  if (reducedMotion) return { duration: 0, y: 0, stagger: 0 };
  if (page === 'workspace') return { duration: 0.25, y: 0, stagger: 0 };
  return { duration: 0.38, y: 14, stagger: 0.045 };
}

/**
 * Animasi masuk halaman: wrapper fade + geser halus, kartu ber-atribut
 * data-anim-card masuk berurutan (stagger). Kembalikan cleanup.
 */
export function animatePageEnter(
  container: HTMLElement | null,
  page: string,
): () => void {
  if (!container) return () => undefined;
  const plan = pageEnterPlan(page, prefersReducedMotion());
  if (plan.duration === 0) return () => undefined;

  const cards = Array.from(
    container.querySelectorAll<HTMLElement>('[data-anim-card]'),
  ).slice(0, 24);

  const ctx = gsap.context(() => {
    gsap.fromTo(
      container,
      { autoAlpha: 0, y: plan.y },
      {
        autoAlpha: 1,
        y: 0,
        duration: plan.duration,
        ease: 'power3.out',
        clearProps: 'transform,opacity,visibility',
      },
    );
    if (cards.length > 0 && plan.stagger > 0) {
      gsap.fromTo(
        cards,
        { autoAlpha: 0, y: 16, scale: 0.985 },
        {
          autoAlpha: 1,
          y: 0,
          scale: 1,
          duration: 0.45,
          ease: 'power3.out',
          stagger: plan.stagger,
          delay: 0.04,
          clearProps: 'transform,opacity,visibility',
        },
      );
    }
  }, container);

  return () => ctx.revert();
}

/** Modal/popover muncul halus: fade + naik + sedikit membesar. */
export function animateModalEnter(el: HTMLElement | null): () => void {
  if (!el || prefersReducedMotion()) return () => undefined;
  const tween = gsap.fromTo(
    el,
    { autoAlpha: 0, y: 14, scale: 0.97 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.32,
      ease: 'back.out(1.4)',
      clearProps: 'transform,opacity,visibility',
    },
  );
  return () => {
    tween.kill();
    gsap.set(el, { clearProps: 'transform,opacity,visibility' });
  };
}

/** Item drawer hamburger masuk berurutan dari kiri. */
export function animateDrawerItems(root: HTMLElement | null): () => void {
  if (!root || prefersReducedMotion()) return () => undefined;
  const items = Array.from(root.querySelectorAll<HTMLElement>('.nav-item'));
  if (items.length === 0) return () => undefined;
  const tween = gsap.fromTo(
    items,
    { autoAlpha: 0, x: -18 },
    {
      autoAlpha: 1,
      x: 0,
      duration: 0.34,
      ease: 'power3.out',
      stagger: 0.035,
      clearProps: 'transform,opacity,visibility',
    },
  );
  return () => {
    tween.kill();
    gsap.set(items, { clearProps: 'transform,opacity,visibility' });
  };
}

/**
 * Denyut lembut titik status (Online/Terhubung). Berjalan terus selama
 * elemen hidup; cleanup menghentikannya saat unmount.
 */
export function animateStatusDots(root: ParentNode | null): () => void {
  if (!root || prefersReducedMotion()) return () => undefined;
  const dots = Array.from(root.querySelectorAll<HTMLElement>('.anim-status-dot'));
  if (dots.length === 0) return () => undefined;
  const tween = gsap.to(dots, {
    scale: 1.45,
    opacity: 0.55,
    duration: 1.1,
    ease: 'sine.inOut',
    yoyo: true,
    repeat: -1,
    stagger: 0.18,
  });
  return () => {
    tween.kill();
    gsap.set(dots, { clearProps: 'transform,opacity' });
  };
}

/** Banner unduh aplikasi masuk halus dari atas. */
export function animateBannerEnter(el: HTMLElement | null): () => void {
  if (!el || prefersReducedMotion()) return () => undefined;
  const tween = gsap.fromTo(
    el,
    { autoAlpha: 0, y: -14 },
    {
      autoAlpha: 1,
      y: 0,
      duration: 0.42,
      ease: 'power3.out',
      delay: 0.15,
      clearProps: 'transform,opacity,visibility',
    },
  );
  return () => {
    tween.kill();
    gsap.set(el, { clearProps: 'transform,opacity,visibility' });
  };
}
