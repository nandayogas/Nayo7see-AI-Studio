import { describe, expect, it } from 'vitest';
import {
  FREE_PLAN, FREE_PROJECT_LIMIT, TRIAL_DAYS,
  canCreateProject, deviceSignalString, isPro, isValidDeviceHash,
  planBadgeLabel, planFromAccountCreatedAt, planFromClaimResponse,
  projectLimit, trialDaysLeft, trialEndsAt, type DeviceSignals,
} from '../src/lib/plan';

const DAY = 24 * 3600 * 1000;
const T0 = Date.parse('2026-12-27T00:00:00Z');

describe('harga & konstanta paket', () => {
  it('trial 3 hari, batas Gratis 5 project', () => {
    expect(TRIAL_DAYS).toBe(3);
    expect(FREE_PROJECT_LIMIT).toBe(5);
  });
});

describe('trial dari tanggal akun dibuat', () => {
  it('akun baru langsung trial dengan sisa 3 hari', () => {
    const plan = planFromAccountCreatedAt(T0, T0 + 60_000);
    expect(plan.tier).toBe('trial');
    expect(plan.trialDaysLeft).toBe(3);
    expect(plan.trialEndsAt).toBe(T0 + 3 * DAY);
    expect(isPro(plan)).toBe(true);
  });

  it('sisa hari berkurang dan habis tepat setelah 3 hari', () => {
    expect(planFromAccountCreatedAt(T0, T0 + 1.2 * DAY).trialDaysLeft).toBe(2);
    expect(planFromAccountCreatedAt(T0, T0 + 2.9 * DAY).trialDaysLeft).toBe(1);
    expect(planFromAccountCreatedAt(T0, T0 + 3 * DAY).tier).toBe('free');
    expect(planFromAccountCreatedAt(T0, T0 + 30 * DAY).tier).toBe('free');
  });

  it('akun lama / tanpa tanggal = Gratis', () => {
    expect(planFromAccountCreatedAt(null, T0)).toEqual(FREE_PLAN);
    expect(planFromAccountCreatedAt(Number.NaN, T0)).toEqual(FREE_PLAN);
  });

  it('trialEndsAt dan trialDaysLeft konsisten', () => {
    expect(trialEndsAt(T0)).toBe(T0 + 3 * DAY);
    expect(trialDaysLeft(T0 + 3 * DAY, T0)).toBe(3);
    expect(trialDaysLeft(T0, T0)).toBe(0);
  });
});

describe('respons RPC claim_trial', () => {
  it('klaim berhasil = trial terverifikasi', () => {
    const plan = planFromClaimResponse(
      { tier: 'trial', trial_ends_at: new Date(T0 + 3 * DAY).toISOString(), device_blocked: false },
      T0,
    );
    expect(plan.tier).toBe('trial');
    expect(plan.verified).toBe(true);
    expect(plan.trialDaysLeft).toBe(3);
  });

  it('device sudah pernah trial = Gratis + deviceBlocked', () => {
    const plan = planFromClaimResponse(
      { tier: 'free', device_blocked: true, reason: 'device_already_used' }, T0,
    );
    expect(plan.tier).toBe('free');
    expect(plan.deviceBlocked).toBe(true);
    expect(isPro(plan)).toBe(false);
  });

  it('trial kedaluwarsa dari server tidak jadi trial lagi', () => {
    const plan = planFromClaimResponse(
      { tier: 'trial', trial_ends_at: new Date(T0 - DAY).toISOString() }, T0,
    );
    expect(plan.tier).toBe('free');
  });

  it('respons kosong/rusak = Gratis', () => {
    expect(planFromClaimResponse(null, T0)).toEqual(FREE_PLAN);
    expect(planFromClaimResponse(undefined, T0)).toEqual(FREE_PLAN);
    expect(planFromClaimResponse({ tier: 'aneh' }, T0).tier).toBe('free');
  });
});

describe('batas project', () => {
  it('Gratis mentok di 5, Trial/Pro tanpa batas', () => {
    expect(projectLimit(FREE_PLAN)).toBe(5);
    expect(canCreateProject(FREE_PLAN, 4)).toBe(true);
    expect(canCreateProject(FREE_PLAN, 5)).toBe(false);
    const trial = planFromAccountCreatedAt(T0, T0);
    expect(canCreateProject(trial, 500)).toBe(true);
    expect(projectLimit(trial)).toBe(Number.POSITIVE_INFINITY);
  });

  it('label badge sesuai status', () => {
    expect(planBadgeLabel(FREE_PLAN)).toBe('Gratis');
    expect(planBadgeLabel(planFromAccountCreatedAt(T0, T0))).toBe('Trial Pro · 3 hari lagi');
  });
});

describe('fingerprint device', () => {
  const signals: DeviceSignals = {
    userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140',
    language: 'id-ID',
    timezone: 'Asia/Jakarta',
    screenWidth: 1080,
    screenHeight: 2400,
    colorDepth: 24,
    hardwareConcurrency: 8,
    maxTouchPoints: 5,
    canvasHash: 'data:image/png;base64,abc',
  };

  it('sinyal sama menghasilkan rangkaian sama (stabil)', () => {
    expect(deviceSignalString(signals)).toBe(deviceSignalString({ ...signals }));
  });

  it('device/browser berbeda menghasilkan rangkaian berbeda', () => {
    expect(deviceSignalString(signals)).not.toBe(
      deviceSignalString({ ...signals, userAgent: 'Mozilla/5.0 (iPhone) Safari' }),
    );
    expect(deviceSignalString(signals)).not.toBe(
      deviceSignalString({ ...signals, screenWidth: 1440 }),
    );
    expect(deviceSignalString(signals)).not.toBe(
      deviceSignalString({ ...signals, canvasHash: 'data:image/png;base64,xyz' }),
    );
  });

  it('validasi format hash SHA-256 hex', () => {
    expect(isValidDeviceHash('a'.repeat(64))).toBe(true);
    expect(isValidDeviceHash('A'.repeat(64))).toBe(false);
    expect(isValidDeviceHash('abc')).toBe(false);
    expect(isValidDeviceHash('g'.repeat(64))).toBe(false);
  });
});
