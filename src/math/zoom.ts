import { clamp, clampSymmetric } from './clamp';
import type { Point, Size, ZoomTransform } from './types';

const ZOOMED_EPSILON = 0.01;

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
  minScale: number;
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
  const { start, startFocal, focal, container } = input;
  const scale = clamp(
    start.scale * input.scaleChange,
    input.minScale,
    input.maxScale
  );
  const ratio = scale / start.scale;
  const centerX = container.width / 2;
  const centerY = container.height / 2;

  return {
    scale,
    x: focal.x - centerX - ratio * (startFocal.x - centerX - start.x),
    y: focal.y - centerY - ratio * (startFocal.y - centerY - start.y),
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

  const ratio = targetScale / current.scale;
  const focalX = focal.x - container.width / 2;
  const focalY = focal.y - container.height / 2;

  return clampTransform(
    {
      scale: targetScale,
      x: focalX - ratio * (focalX - current.x),
      y: focalY - ratio * (focalY - current.y),
    },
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
