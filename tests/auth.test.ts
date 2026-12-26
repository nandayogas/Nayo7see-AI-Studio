import { describe, expect, it } from 'vitest';
import { googleLoginErrorMessage, googleRedirectTo, oauthCallbackError } from '../src/lib/auth';

describe('googleLoginErrorMessage', () => {
  it('pesan singkat saat login Google belum tersedia', () => {
    const msg = googleLoginErrorMessage('Unsupported provider: provider is not enabled');
    expect(msg).toBe('Login Google belum tersedia.');
  });
  it('pesan singkat saat redirect belum diizinkan', () => {
    expect(googleLoginErrorMessage('redirect_to is not allowed')).toBe('Login Google belum tersedia.');
  });
  it('menjelaskan pembatalan oleh user tanpa menyalahkan password', () => {
    expect(googleLoginErrorMessage('access_denied')).toContain('dibatalkan');
  });
  it('meneruskan error lain apa adanya, tidak pura-pura sukses', () => {
    expect(googleLoginErrorMessage('Network request failed')).toBe('Login Google gagal: Network request failed');
    expect(googleLoginErrorMessage('')).toContain('Login Google gagal');
  });
});

describe('oauthCallbackError', () => {
  it('membaca error dari query string callback', () => {
    const msg = oauthCallbackError('?error=server_error&error_description=provider+is+not+enabled', '');
    expect(msg).toBe('Login Google belum tersedia.');
  });
  it('membaca error dari hash callback', () => {
    const msg = oauthCallbackError('', '#error=access_denied&error_description=User+cancelled');
    expect(msg).toContain('dibatalkan');
  });
  it('null bila callback bersih (sesi sukses ditangani supabase-js)', () => {
    expect(oauthCallbackError('', '#access_token=abc&token_type=bearer')).toBeNull();
    expect(oauthCallbackError('', '')).toBeNull();
  });
});

describe('googleRedirectTo', () => {
  it('memakai origin apa adanya tanpa trailing slash', () => {
    expect(googleRedirectTo('https://nayo7see-ai-studio.vercel.app')).toBe('https://nayo7see-ai-studio.vercel.app');
    expect(googleRedirectTo('http://localhost:5173/')).toBe('http://localhost:5173');
  });
});
