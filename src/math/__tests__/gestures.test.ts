import { describe, expect, it } from '@jest/globals';

import { detectAxis, dismissDirection, shouldDismiss } from '../gestures';

function atAngle(degrees: number): [number, number] {
  const radians = (degrees * Math.PI) / 180;

  return [Math.cos(radians), Math.sin(radians)];
}

describe('detectAxis', () => {
  it('treats diagonal swipes as horizontal', () => {
    expect(detectAxis(...atAngle(45))).toBe('horizontal');
    expect(detectAxis(...atAngle(51))).toBe('horizontal');
  });

  it('treats clearly vertical drags as vertical', () => {
    expect(detectAxis(...atAngle(60))).toBe('vertical');
    expect(detectAxis(0, -5)).toBe('vertical');
  });

  it('treats no movement as horizontal', () => {
    expect(detectAxis(0, 0)).toBe('horizontal');
  });

  it('accepts a custom ratio', () => {
    expect(detectAxis(10, 11, 1)).toBe('vertical');
  });
});

describe('shouldDismiss', () => {
  it('dismisses after a long enough pull either way', () => {
    expect(shouldDismiss(130, 0)).toBe(true);
    expect(shouldDismiss(-130, 0)).toBe(true);
    expect(shouldDismiss(100, 0)).toBe(false);
  });

  it('dismisses after a quick fling', () => {
    expect(shouldDismiss(20, 900)).toBe(true);
    expect(shouldDismiss(0, -900)).toBe(true);
  });

  it('cancels when flung back toward the start', () => {
    expect(shouldDismiss(20, -900)).toBe(false);
    expect(shouldDismiss(200, -900)).toBe(false);
  });

  it('still dismisses a long pull that drifts back slowly', () => {
    expect(shouldDismiss(200, -500)).toBe(true);
  });

  it('accepts a custom threshold', () => {
    expect(shouldDismiss(80, 0, { distance: 60, velocity: 800 })).toBe(true);
  });
});

describe('dismissDirection', () => {
  it('follows the pull', () => {
    expect(dismissDirection(50, -100)).toBe(1);
    expect(dismissDirection(-50, 100)).toBe(-1);
  });

  it('follows the fling when the item was not pulled', () => {
    expect(dismissDirection(0, -900)).toBe(-1);
    expect(dismissDirection(0, 900)).toBe(1);
    expect(dismissDirection(0, 0)).toBe(1);
  });
});
