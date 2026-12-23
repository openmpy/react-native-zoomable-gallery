import { clamp } from './clamp';

/** How quickly things come to rest, in 1/s. Reaches 99% in about 0.35s. */
export const SETTLE_RATE = 18;
/** How quickly a fling slows down, in 1/s. */
export const FLING_RATE = 3;

// Faster than this and the last bit of the way would take a single frame.
const MAX_RATE = 60;

export type Settling = {
  /** How far the value still is from its target. */
  offset: number;
  /** Per second. */
  velocity: number;
};

export type SettleStart = {
  /** Per second. */
  velocity: number;
  /** In 1/s. */
  rate: number;
};

/**
 * How something `offset` away from its target sets off so that it comes to rest
 * there without passing it.
 *
 * A critically damped spring only overshoots when it starts toward its target
 * faster than `rate * offset`. So a fast start raises the rate just enough,
 * which makes the motion a plain exponential slowdown that ends on the target.
 * A start away from the target cannot overshoot: it turns around on the way.
 */
export function settleStart(
  offset: number,
  velocity: number,
  rate: number
): SettleStart {
  'worklet';
  if (offset === 0) {
    return { velocity: 0, rate };
  }

  if (offset * velocity >= 0) {
    return { velocity, rate };
  }

  const length = Math.abs(offset);
  const chosen = clamp(
    Math.abs(velocity) / length,
    rate,
    Math.max(rate, MAX_RATE)
  );
  const fastest = chosen * length;

  return { velocity: clamp(velocity, -fastest, fastest), rate: chosen };
}

/**
 * Where a critically damped spring is after `time` seconds. It is exact for any
 * step, so the motion is the same on 60 Hz and 120 Hz screens.
 */
export function settleStep(
  { offset, velocity }: Settling,
  rate: number,
  time: number
): Settling {
  'worklet';
  const left = Math.exp(-rate * time);
  const slope = velocity + rate * offset;

  return {
    offset: left * (offset + slope * time),
    velocity: left * (velocity - rate * slope * time),
  };
}

/**
 * Where content flung at `velocity` comes to rest: as far as it coasts, but no
 * further than its edge.
 */
export function flingTarget(
  value: number,
  velocity: number,
  bound: number
): number {
  'worklet';
  if (bound <= 0) {
    return 0;
  }

  return clamp(value + velocity / FLING_RATE, -bound, bound);
}

export type Exit = {
  /** Milliseconds. */
  duration: number;
  /** The share of the distance covered at a constant speed. The rest accelerates. */
  linear: number;
};

/**
 * How an item leaves the screen from `velocity`, positive toward the exit. It
 * keeps the speed it was let go with and speeds up from there.
 */
export function exitMotion(
  distance: number,
  velocity: number,
  duration: number
): Exit {
  'worklet';
  if (distance <= 0) {
    return { duration: 0, linear: 1 };
  }

  const linear = (velocity * duration) / 1000 / distance;

  if (linear > 1) {
    return { duration: (distance / velocity) * 1000, linear: 1 };
  }

  return { duration, linear: Math.max(-1, linear) };
}

/** The progress of an `Exit` at `time`, both from 0 to 1. */
export function exitProgress(time: number, linear: number): number {
  'worklet';
  return linear * time + (1 - linear) * time * time;
}
