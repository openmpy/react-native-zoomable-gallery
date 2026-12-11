import { clamp } from './clamp';

/** Seconds of release velocity added to the position when choosing a page. */
export const DEFAULT_PAGE_PROJECTION = 0.2;

export type PageInput = {
  /** Scroll position in points. Page `i` rests at `i * pageSize`. */
  offset: number;
  /** Scroll velocity at release in points per second, positive toward later pages. */
  velocity: number;
  /** The page the gallery rested on before the drag. */
  index: number;
  /** Width of one page including the gap after it. */
  pageSize: number;
  count: number;
  projection?: number;
};

/**
 * The page to settle on when a drag is released. The release velocity is
 * projected forward so a short, quick swipe turns the page. The result is at
 * most one page away from `index`, and the projection never carries the
 * gallery past the current page in the direction opposite to the drag.
 */
export function selectPage(input: PageInput): number {
  'worklet';
  const { offset, velocity, index, pageSize, count } = input;
  const projection = input.projection ?? DEFAULT_PAGE_PROJECTION;

  if (count <= 0 || pageSize <= 0) {
    return 0;
  }

  const current = index * pageSize;
  const moved = offset - current;
  const projected = offset + velocity * projection;
  let point = offset;

  if (moved > 0) {
    point = Math.max(current, projected);
  } else if (moved < 0) {
    point = Math.min(current, projected);
  }

  const nearest = clamp(Math.round(point / pageSize), index - 1, index + 1);

  return clamp(nearest, 0, count - 1);
}
