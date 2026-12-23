import { describe, expect, it } from '@jest/globals';

import {
  exitMotion,
  exitProgress,
  FLING_RATE,
  flingTarget,
  SETTLE_RATE,
  settleStart,
  settleStep,
} from '../motion';

/** Plays a settling value from 0 to `distance`, one frame at a time. */
function play(
  distance: number,
  velocity: number,
  fps: number,
  rate = SETTLE_RATE,
  seconds = 2
) {
  const start = settleStart(-distance, velocity, rate);
  const path: number[] = [];
  let current = { offset: -distance, velocity: start.velocity };

  for (let frame = 1; frame <= fps * seconds; frame++) {
    current = settleStep(current, start.rate, 1 / fps);
    path.push(distance + current.offset);
  }

  return path;
}

describe('settling', () => {
  it.each([
    [300, 0],
    [300, 1500],
    [300, 6000],
    [300, 15000],
    [-120, -4000],
    [5, 3000],
  ])('goes %d points at %d pt/s without passing the target', (distance, v) => {
    const direction = Math.sign(distance);
    let previous = 0;

    for (const point of play(distance, v, 60)) {
      expect(point * direction).toBeGreaterThanOrEqual(previous - 1e-6);
      expect(point * direction).toBeLessThanOrEqual(
        distance * direction + 1e-6
      );
      previous = point * direction;
    }
    expect(previous).toBeCloseTo(distance * direction, 1);
  });

  it.each([
    [300, 9000],
    [-300, -9000],
    [300, -900],
    [-40, 700],
  ])('sets off over %d points at the %d pt/s it is given', (distance, v) => {
    const [first] = play(distance, v, 100_000, SETTLE_RATE, 0.001);

    expect((first as number) * 100_000).toBeCloseTo(v, -2);
  });

  it('turns around when it starts away from the target', () => {
    const path = play(-45, 680, 60);
    const furthest = Math.max(...path);

    expect(furthest).toBeGreaterThan(5);
    expect(furthest).toBeLessThan(45);
    expect(Math.min(...path)).toBeGreaterThanOrEqual(-45);
    expect(path[path.length - 1]).toBeCloseTo(-45, 1);
  });

  it('is in the same place at the same time on 60 Hz and 120 Hz screens', () => {
    const slow = play(400, 1200, 60, FLING_RATE);
    const fast = play(400, 1200, 120, FLING_RATE);

    expect(fast[59]).toBeCloseTo(slow[29] as number);
  });

  it('stays put when there is nowhere to go', () => {
    expect(settleStart(0, 5000, SETTLE_RATE)).toEqual({
      velocity: 0,
      rate: SETTLE_RATE,
    });
  });
});

describe('a fling', () => {
  it('coasts further the faster it is', () => {
    expect(flingTarget(0, 300, 1000)).toBe(100);
    expect(flingTarget(0, -900, 1000)).toBe(-300);
  });

  it('ends at the edge at the latest', () => {
    expect(flingTarget(100, 20000, 300)).toBe(300);
    expect(flingTarget(-350, 0, 300)).toBe(-300);
    expect(flingTarget(40, 20000, 0)).toBe(0);
  });
});

describe('exitMotion', () => {
  it('keeps the speed it was let go with', () => {
    const exit = exitMotion(600, 1500, 220);
    const step = 0.001;
    const speed =
      (exitProgress(step, exit.linear) * 600) / ((step * exit.duration) / 1000);

    expect(speed).toBeCloseTo(1500, -1);
  });

  it('takes less time when flung faster than the usual pace', () => {
    expect(exitMotion(600, 6000, 220)).toEqual({ duration: 100, linear: 1 });
  });

  it('accelerates from rest when let go without speed', () => {
    const exit = exitMotion(600, 0, 220);

    expect(exitProgress(0, exit.linear)).toBe(0);
    expect(exitProgress(0.5, exit.linear)).toBe(0.25);
    expect(exitProgress(1, exit.linear)).toBe(1);
  });

  it('is over at once when the item is already gone', () => {
    expect(exitMotion(0, 500, 220).duration).toBe(0);
  });
});
