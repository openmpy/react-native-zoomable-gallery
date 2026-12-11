import { describe, expect, it } from '@jest/globals';

import {
  detectAxis,
  dismissDirection,
  panAxis,
  shouldDismiss,
} from '../gestures';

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

describe('panAxis', () => {
  it('goes by the translation when there is one', () => {
    expect(panAxis(2, 12, -500, 0)).toBe('vertical');
    expect(panAxis(12, 2, 0, 500)).toBe('horizontal');
  });

  it('goes by the velocity when the pan activates without translation', () => {
    expect(panAxis(0, 0, 40, 600)).toBe('vertical');
    expect(panAxis(0, 0, -600, 60)).toBe('horizontal');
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
