export function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

/**
 * Clamps `value` to `[-bound, bound]`. Returns `0` rather than `-0` when the
 * bound is zero so callers can compare results with `===`.
 */
export function clampSymmetric(value: number, bound: number): number {
  'worklet';
  if (bound <= 0) {
    return 0;
  }

  return clamp(value, -bound, bound);
}

/**
 * Lets `value` move past `[min, max]` with growing resistance, like a native
 * scroll view pulled past its edge. Inside the range it returns `value` as is.
 * Past the range the overshoot follows at `coefficient` speed at first and
 * never exceeds `dimension`.
 */
export function rubberband(
  value: number,
  min: number,
  max: number,
  dimension: number,
  coefficient = 0.55
): number {
  'worklet';
  if (value >= min && value <= max) {
    return value;
  }

  if (dimension <= 0) {
    return clamp(value, min, max);
  }

  const edge = value < min ? min : max;
  const overshoot = Math.abs(value - edge);
  const resisted =
    (1 - 1 / ((overshoot * coefficient) / dimension + 1)) * dimension;

  return value < min ? min - resisted : max + resisted;
}
