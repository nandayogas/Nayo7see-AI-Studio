/**
 * Paket Gratis / Trial Pro / Pro — logika murni (tanpa DOM, tanpa jaringan)
 * agar bisa diuji unit. Penentuan trial yang mengikat ada di server
 * (RPC claim_trial, migration 0004); fungsi di sini hanya menghitung
 * status tampilan dan batas yang ditegakkan klien.
 */

export const TRIAL_DAYS = 3;
export const FREE_PROJECT_LIMIT = 5;

export type PlanTier = 'free' | 'trial' | 'pro';

export interface PlanStatus {
  tier: PlanTier;
  /** Kapan trial berakhir (epoch ms); null bila bukan trial. */
  trialEndsAt: number | null;
  /** Sisa hari trial dibulatkan ke atas (3, 2, 1); 0 bila bukan trial. */
  trialDaysLeft: number;
  /** Device ini sudah pernah memakai trial untuk akun lain. */
  deviceBlocked: boolean;
  /** Status berasal dari verifikasi server (RPC), bukan hitungan lokal. */
  verified: boolean;
}

export const FREE_PLAN: PlanStatus = {
  tier: 'free', trialEndsAt: null, trialDaysLeft: 0, deviceBlocked: false, verified: false,
};

const DAY_MS = 24 * 3600 * 1000;

export function trialEndsAt(accountCreatedAtMs: number): number {
  return accountCreatedAtMs + TRIAL_DAYS * DAY_MS;
}

/** Sisa hari trial dari sekarang; 0 bila sudah lewat. */
export function trialDaysLeft(endsAtMs: number, nowMs: number): number {
  const remaining = endsAtMs - nowMs;
  if (remaining <= 0) return 0;
  return Math.ceil(remaining / DAY_MS);
}

/**
 * Status trial dari tanggal akun dibuat. Dipakai sebagai tampilan awal /
 * cadangan bila RPC belum tersedia; keputusan final tetap dari server.
 * Akun lama (dibuat lebih dari TRIAL_DAYS lalu) = Gratis.
 */
export function planFromAccountCreatedAt(
  accountCreatedAtMs: number | null, nowMs: number,
): PlanStatus {
  if (!accountCreatedAtMs || !Number.isFinite(accountCreatedAtMs)) return FREE_PLAN;
  const endsAt = trialEndsAt(accountCreatedAtMs);
  const left = trialDaysLeft(endsAt, nowMs);
  if (left <= 0) return FREE_PLAN;
  return {
    tier: 'trial', trialEndsAt: endsAt, trialDaysLeft: left,
    deviceBlocked: false, verified: false,
  };
}

/** Bentuk respons RPC claim_trial (jsonb) dari migration 0004. */
export interface ClaimTrialResponse {
  tier?: string;
  trial_ends_at?: string | null;
  device_blocked?: boolean;
  reason?: string;
}

export function planFromClaimResponse(
  response: ClaimTrialResponse | null | undefined, nowMs: number,
): PlanStatus {
  if (!response || typeof response !== 'object') return FREE_PLAN;
  const endsAt = response.trial_ends_at ? Date.parse(response.trial_ends_at) : NaN;
  if (response.tier === 'trial' && Number.isFinite(endsAt)) {
    const left = trialDaysLeft(endsAt, nowMs);
    if (left > 0) {
      return {
        tier: 'trial', trialEndsAt: endsAt, trialDaysLeft: left,
        deviceBlocked: false, verified: true,
      };
    }
  }
  if (response.tier === 'pro') {
    return {
      tier: 'pro', trialEndsAt: null, trialDaysLeft: 0,
      deviceBlocked: false, verified: true,
    };
  }
  return {
    tier: 'free', trialEndsAt: null, trialDaysLeft: 0,
    deviceBlocked: Boolean(response.device_blocked), verified: true,
  };
}

export function isPro(plan: PlanStatus): boolean {
  return plan.tier === 'trial' || plan.tier === 'pro';
}

/** Batas project: Gratis terbatas, Trial/Pro tanpa batas (Infinity). */
export function projectLimit(plan: PlanStatus): number {
  return isPro(plan) ? Number.POSITIVE_INFINITY : FREE_PROJECT_LIMIT;
}

/**
 * Boleh membuat project baru? Project lama yang sudah melewati batas
 * tetap bisa dibuka/diedit — yang dibatasi hanya pembuatan baru.
 */
export function canCreateProject(plan: PlanStatus, currentProjectCount: number): boolean {
  return currentProjectCount < projectLimit(plan);
}

export function planBadgeLabel(plan: PlanStatus): string {
  if (plan.tier === 'pro') return 'Pro';
  if (plan.tier === 'trial') {
    return plan.trialDaysLeft > 0
      ? `Trial Pro · ${plan.trialDaysLeft} hari lagi`
      : 'Trial Pro';
  }
  return 'Gratis';
}

/** Sinyal device non-invasif yang dipakai untuk fingerprint trial. */
export interface DeviceSignals {
  userAgent: string;
  language: string;
  timezone: string;
  screenWidth: number;
  screenHeight: number;
  colorDepth: number;
  hardwareConcurrency: number;
  maxTouchPoints: number;
  canvasHash: string;
}

/**
 * Rangkaian sinyal yang stabil untuk device+browser yang sama.
 * Sengaja TIDAK memakai IP, lokasi, atau identifier persisten apa pun.
 */
export function deviceSignalString(signals: DeviceSignals): string {
  return [
    signals.userAgent.trim(),
    signals.language.trim().toLowerCase(),
    signals.timezone.trim(),
    `${Math.round(signals.screenWidth)}x${Math.round(signals.screenHeight)}`,
    String(Math.round(signals.colorDepth)),
    String(Math.round(signals.hardwareConcurrency)),
    String(Math.round(signals.maxTouchPoints)),
    signals.canvasHash.trim(),
  ].join('|');
}

export function isValidDeviceHash(hash: string): boolean {
  return /^[0-9a-f]{64}$/.test(hash);
}
