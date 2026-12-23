import { describe, expect, it } from '@jest/globals';

import {
  clamp,
  clampSymmetric,
  rubberband,
  rubberbandSpeed,
  unrubberband,
} from '../clamp';

describe('clamp', () => {
  it('keeps a value inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('pulls a value back to the nearest edge', () => {
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(12, 0, 10)).toBe(10);
  });
});

describe('clampSymmetric', () => {
  it('clamps to plus or minus the bound', () => {
    expect(clampSymmetric(50, 30)).toBe(30);
    expect(clampSymmetric(-50, 30)).toBe(-30);
    expect(clampSymmetric(10, 30)).toBe(10);
  });

  it('returns positive zero when there is no room', () => {
    expect(Object.is(clampSymmetric(-20, 0), 0)).toBe(true);
    expect(Object.is(clampSymmetric(-20, -5), 0)).toBe(true);
  });
});

describe('rubberband', () => {
  it('returns values inside the range unchanged', () => {
    expect(rubberband(40, 0, 100, 400)).toBe(40);
  });

  it('follows a small overshoot at about the coefficient', () => {
    const result = rubberband(110, 0, 100, 1000);

    expect(result - 100).toBeCloseTo(10 * 0.55, 0);
    expect(result).toBeLessThan(110);
  });

  it('never moves further than the dimension past the edge', () => {
    expect(rubberband(1_000_000, 0, 100, 400)).toBeLessThan(500);
    expect(rubberband(-1_000_000, 0, 100, 400)).toBeGreaterThan(-400);
  });

  it('resists the same amount on both sides', () => {
    expect(rubberband(-50, 0, 100, 400)).toBeCloseTo(
      -(rubberband(150, 0, 100, 400) - 100)
    );
  });

  it('grows with the overshoot', () => {
    const near = rubberband(150, 0, 100, 400);
    const far = rubberband(300, 0, 100, 400);

    expect(far).toBeGreaterThan(near);
  });

  it('clamps when there is no dimension to stretch into', () => {
    expect(rubberband(150, 0, 100, 0)).toBe(100);
  });
});

describe('unrubberband', () => {
  it('returns values inside the range unchanged', () => {
    expect(unrubberband(40, 0, 100, 400)).toBe(40);
  });

  it('undoes rubberband on both sides', () => {
    for (const value of [-300, -20, 130, 900]) {
      const resisted = rubberband(value, 0, 100, 400);

      expect(unrubberband(resisted, 0, 100, 400)).toBeCloseTo(value);
    }
  });

  it('stays finite for values rubberband cannot reach', () => {
    const value = unrubberband(600, 0, 100, 400);

    expect(Number.isFinite(value)).toBe(true);
    expect(value).toBeGreaterThan(600);
  });
});

describe('rubberbandSpeed', () => {
  it('is the full speed inside the range', () => {
    expect(rubberbandSpeed(50, 0, 100, 400)).toBe(1);
  });

  it.each([-250, -20, 130, 600])('matches how rubberband moves at %d', (at) => {
    const step = 0.001;
    const value = rubberband(at, 0, 100, 400);
    const moved = rubberband(at + step, 0, 100, 400) - value;

    expect(rubberbandSpeed(value, 0, 100, 400)).toBeCloseTo(moved / step, 4);
  });

  it('is still when there is no dimension to stretch into', () => {
    expect(rubberbandSpeed(150, 0, 100, 0)).toBe(0);
  });
});
