// Helper murni untuk login Google (Supabase Auth OAuth).
// Dipisah dari UI agar pemetaan error bisa diuji unit tanpa browser.

/**
 * Pesan jujur untuk kegagalan login Google.
 * Kasus paling umum: provider Google belum diaktifkan / belum dikonfigurasi
 * di Supabase — user harus tahu itu masalah setup, bukan password salah.
 */
export function googleLoginErrorMessage(raw: string): string {
  const message = raw.trim();
  const lower = message.toLowerCase();
  if (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('provider not enabled') ||
    lower.includes('validation_failed') ||
    lower.includes('missing oauth secret') ||
    lower.includes('oauth client')
  ) {
    return 'Login Google belum tersedia.';
  }
  if (lower.includes('redirect') && (lower.includes('not allowed') || lower.includes('invalid'))) {
    return 'Login Google belum tersedia.';
  }
  if (lower.includes('access_denied') || lower.includes('user cancelled') || lower.includes('user canceled')) {
    return 'Login Google dibatalkan. Kamu bisa coba lagi atau masuk dengan email/password.';
  }
  return message ? `Login Google gagal: ${message}` : 'Login Google gagal. Coba lagi atau masuk dengan email/password.';
}

/**
 * Baca error callback OAuth dari URL setelah redirect balik dari Google/Supabase.
 * Supabase mengirimnya sebagai ?error=...&error_description=... atau di hash.
 * Mengembalikan pesan siap tampil, atau null bila tidak ada error.
 */
export function oauthCallbackError(search: string, hash: string): string | null {
  const fromSearch = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const fromHash = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const description =
    fromSearch.get('error_description') ?? fromHash.get('error_description');
  const code = fromSearch.get('error') ?? fromHash.get('error');
  if (!description && !code) return null;
  return googleLoginErrorMessage(description ?? code ?? '');
}

/** URL tujuan setelah OAuth selesai: origin website ini sendiri. */
export function googleRedirectTo(origin: string): string {
  return origin.replace(/\/+$/, '');
}
