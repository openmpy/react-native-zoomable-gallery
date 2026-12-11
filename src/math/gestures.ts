export type Axis = 'horizontal' | 'vertical';

/**
 * How much more vertical than horizontal a drag must be to count as a vertical
 * pull. Above 1 so a diagonal swipe still turns the page.
 */
export const DEFAULT_VERTICAL_RATIO = 1.5;

/**
 * The axis a drag belongs to, from its translation or velocity when it
 * activates.
 */
export function detectAxis(x: number, y: number, verticalRatio?: number): Axis {
  'worklet';
  // Defaults go in the body: the worklet plugin does not capture constants
  // that only a default parameter refers to.
  const ratio = verticalRatio ?? DEFAULT_VERTICAL_RATIO;
  return Math.abs(y) > ratio * Math.abs(x) ? 'vertical' : 'horizontal';
}

/**
 * The axis a pan belongs to when it activates. Gesture Handler on Android
 * measures a pan from where it activates, so the translation is zero there and
 * the velocity shows the direction instead.
 */
export function panAxis(
  translationX: number,
  translationY: number,
  velocityX: number,
  velocityY: number
): Axis {
  'worklet';
  if (translationX === 0 && translationY === 0) {
    return detectAxis(velocityX, velocityY);
  }

  return detectAxis(translationX, translationY);
}

export type DismissThreshold = {
  /** Points the item must be pulled. */
  distance: number;
  /** Points per second the item must be flung. */
  velocity: number;
};

export const DEFAULT_DISMISS_THRESHOLD: DismissThreshold = {
  distance: 120,
  velocity: 800,
};

/**
 * Whether a released vertical pull dismisses the gallery: pulled far enough, or
 * flung fast enough. Flinging back toward the start fast enough cancels, even
 * after a long pull.
 */
export function shouldDismiss(
  translation: number,
  velocity: number,
  dismissThreshold?: DismissThreshold
): boolean {
  'worklet';
  const threshold = dismissThreshold ?? DEFAULT_DISMISS_THRESHOLD;
  const fast = Math.abs(velocity) > threshold.velocity;

  if (fast && translation * velocity < 0) {
    return false;
  }

  return Math.abs(translation) > threshold.distance || fast;
}

/** The direction a dismissed item leaves the screen in: 1 down, -1 up. */
export function dismissDirection(
  translation: number,
  velocity: number
): 1 | -1 {
  'worklet';
  if (translation !== 0) {
    return translation > 0 ? 1 : -1;
  }

  return velocity < 0 ? -1 : 1;
}
