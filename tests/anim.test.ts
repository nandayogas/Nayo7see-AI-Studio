import { describe, expect, it } from 'vitest';
import { pageEnterPlan } from '../src/lib/anim';

describe('pageEnterPlan', () => {
  it('halaman biasa: fade + geser + stagger kartu', () => {
    const plan = pageEnterPlan('dashboard', false);
    expect(plan.duration).toBeGreaterThan(0);
    expect(plan.y).toBeGreaterThan(0);
    expect(plan.stagger).toBeGreaterThan(0);
  });

  it('workspace tidak digeser agar Monaco/preview tidak terganggu', () => {
    const plan = pageEnterPlan('workspace', false);
    expect(plan.y).toBe(0);
    expect(plan.stagger).toBe(0);
    expect(plan.duration).toBeGreaterThan(0);
  });

  it('prefers-reduced-motion mematikan animasi di semua halaman', () => {
    for (const page of ['dashboard', 'projects', 'workspace', 'settings']) {
      expect(pageEnterPlan(page, true)).toEqual({ duration: 0, y: 0, stagger: 0 });
    }
  });
});
