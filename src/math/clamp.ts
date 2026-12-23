const DEFAULT_RUBBERBAND_COEFFICIENT = 0.55;
// `rubberband` never reaches a full `dimension` past the edge. `unrubberband`
// treats anything further out as just short of it.
const MAX_RESISTED_RATIO = 0.99;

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
  coefficient?: number
): number {
  'worklet';
  if (value >= min && value <= max) {
    return value;
  }

  if (dimension <= 0) {
    return clamp(value, min, max);
  }

  // Defaults go in the body: the worklet plugin does not capture constants
  // that only a default parameter refers to.
  const c = coefficient ?? DEFAULT_RUBBERBAND_COEFFICIENT;
  const edge = value < min ? min : max;
  const overshoot = Math.abs(value - edge);
  const resisted = (1 - 1 / ((overshoot * c) / dimension + 1)) * dimension;

  return value < min ? min - resisted : max + resisted;
}

/**
 * The inverse of `rubberband`: the value that `rubberband` turns into `value`.
 * A drag that starts while content is past its edge starts from here, so the
 * content does not jump when the drag takes over.
 */
export function unrubberband(
  value: number,
  min: number,
  max: number,
  dimension: number,
  coefficient?: number
): number {
  'worklet';
  if (value >= min && value <= max) {
    return value;
  }

  if (dimension <= 0) {
    return value;
  }

  const c = coefficient ?? DEFAULT_RUBBERBAND_COEFFICIENT;
  const edge = value < min ? min : max;
  const resisted = Math.min(
    Math.abs(value - edge),
    dimension * MAX_RESISTED_RATIO
  );
  const overshoot = (dimension * resisted) / (c * (dimension - resisted));

  return value < min ? min - overshoot : max + overshoot;
}

/**
 * How fast `rubberband` moves its result per unit of input when the result is
 * `value`: 1 inside the range, less the further out it is. Turns the speed of a
 * finger into the speed of the content under it.
 */
export function rubberbandSpeed(
  value: number,
  min: number,
  max: number,
  dimension: number,
  coefficient?: number
): number {
  'worklet';
  if (value >= min && value <= max) {
    return 1;
  }

  if (dimension <= 0) {
    return 0;
  }

  const c = coefficient ?? DEFAULT_RUBBERBAND_COEFFICIENT;
  const resisted = Math.min(value < min ? min - value : value - max, dimension);

  return c * (1 - resisted / dimension) ** 2;
}
