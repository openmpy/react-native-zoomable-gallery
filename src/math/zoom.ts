import { clampSymmetric } from './clamp';
import type { Point, Size, ZoomTransform } from './types';

const ZOOMED_EPSILON = 0.01;
// How much of a pinch past a limit still shows, as a power of the ratio.
const SCALE_RESISTANCE = 0.4;

/**
 * The size an item of `item` size takes when fitted inside `container` without
 * cropping (like `resizeMode="contain"`). Falls back to the container size when
 * the item size is unknown.
 */
export function containSize(item: Size, container: Size): Size {
  'worklet';
  if (item.width <= 0 || item.height <= 0) {
    return { width: container.width, height: container.height };
  }

  const ratio = Math.min(
    container.width / item.width,
    container.height / item.height
  );

  return { width: item.width * ratio, height: item.height * ratio };
}

/**
 * How far the content may be translated on each axis at `scale` before an edge
 * of the content comes inside the container. Zero on an axis where the scaled
 * content still fits.
 */
export function translateBounds(
  content: Size,
  container: Size,
  scale: number
): Point {
  'worklet';
  return {
    x: Math.max(0, (content.width * scale - container.width) / 2),
    y: Math.max(0, (content.height * scale - container.height) / 2),
  };
}

export function clampTransform(
  transform: ZoomTransform,
  content: Size,
  container: Size
): ZoomTransform {
  'worklet';
  const bounds = translateBounds(content, container, transform.scale);

  return {
    scale: transform.scale,
    x: clampSymmetric(transform.x, bounds.x),
    y: clampSymmetric(transform.y, bounds.y),
  };
}

export function isZoomed(scale: number): boolean {
  'worklet';
  return scale > 1 + ZOOMED_EPSILON;
}

/**
 * Lets a pinch go past fit and past `maxScale` with growing resistance, instead
 * of stopping dead there. Between the two it returns `scale` as is.
 */
export function resistScale(scale: number, maxScale: number): number {
  'worklet';
  if (scale < 1) {
    return Math.pow(Math.max(scale, 0), SCALE_RESISTANCE);
  }

  return scale > maxScale
    ? maxScale * Math.pow(scale / maxScale, SCALE_RESISTANCE)
    : scale;
}

/** The inverse of `resistScale`, so a pinch can carry on from a resisted scale. */
export function unresistScale(scale: number, maxScale: number): number {
  'worklet';
  if (scale < 1) {
    return Math.pow(Math.max(scale, 0), 1 / SCALE_RESISTANCE);
  }

  return scale > maxScale
    ? maxScale * Math.pow(scale / maxScale, 1 / SCALE_RESISTANCE)
    : scale;
}

/** Scales `transform` to `scale` while the content under `focal` stays there. */
export function scaleAround(
  transform: ZoomTransform,
  scale: number,
  focal: Point,
  container: Size
): ZoomTransform {
  'worklet';
  const ratio = scale / transform.scale;
  const focalX = focal.x - container.width / 2;
  const focalY = focal.y - container.height / 2;

  return {
    scale,
    x: focalX - ratio * (focalX - transform.x),
    y: focalY - ratio * (focalY - transform.y),
  };
}

export type PinchInput = {
  /** The transform when the pinch began. */
  start: ZoomTransform;
  /** The focal point when the pinch began, in container coordinates. */
  startFocal: Point;
  /** The current focal point, in container coordinates. */
  focal: Point;
  /** The scale reported by the pinch gesture, relative to its start. */
  scaleChange: number;
  container: Size;
  maxScale: number;
};

/**
 * The transform during a pinch. The content point that was under the fingers
 * when the pinch began stays under them, so moving both fingers pans as well.
 * The translation is not clamped: clamp it with `clampTransform` when the
 * gesture ends.
 *
 * Container coordinates have their origin at the top left of the untransformed
 * container, as gesture events report them.
 */
export function pinchTransform(input: PinchInput): ZoomTransform {
  'worklet';
  const { start, startFocal, focal, container, maxScale } = input;
  const scale = resistScale(
    unresistScale(start.scale, maxScale) * input.scaleChange,
    maxScale
  );
  const held = scaleAround(start, scale, startFocal, container);

  return {
    scale,
    x: held.x + focal.x - startFocal.x,
    y: held.y + focal.y - startFocal.y,
  };
}

export type DoubleTapInput = {
  current: ZoomTransform;
  /** Where the tap landed, in container coordinates. */
  focal: Point;
  /** The scale to zoom in to. */
  targetScale: number;
  content: Size;
  container: Size;
};

/**
 * The transform a double tap animates to. A zoomed-in item zooms back out to
 * fit. Otherwise it zooms in to `targetScale`, keeping the tapped point under
 * the finger as far as the content edges allow.
 */
export function doubleTapTransform(input: DoubleTapInput): ZoomTransform {
  'worklet';
  const { current, focal, targetScale, content, container } = input;

  if (isZoomed(current.scale)) {
    return { scale: 1, x: 0, y: 0 };
  }

  return clampTransform(
    scaleAround(current, targetScale, focal, container),
    content,
    container
  );
}

/**
 * Splits a translation into the part the content can take within `bound` and
 * the overflow past it. While zoomed in, the gallery pages with the overflow so
 * that dragging past the edge of a photo moves on to the next one.
 */
export function splitOverflow(
  value: number,
  bound: number
): { value: number; overflow: number } {
  'worklet';
  const inside = clampSymmetric(value, bound);

  return { value: inside, overflow: value - inside };
}
