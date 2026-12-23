import { clamp } from './clamp';

/** Seconds of release velocity added to the position when choosing a page. */
export const DEFAULT_PAGE_PROJECTION = 0.2;

// The share of a page the release velocity must be worth to count as a swipe.
const QUICK_SWIPE = 0.25;

// The share of a page that may show before it counts as on screen. It absorbs
// rounding at rest and is less than a pixel or two.
const SLIVER = 0.002;

/** The first and the last page on screen at scroll position `offset`. */
export function visiblePages(
  offset: number,
  pageSize: number
): { first: number; last: number } {
  'worklet';
  return {
    first: Math.floor(offset / pageSize + SLIVER),
    last: Math.ceil(offset / pageSize - SLIVER),
  };
}

export type PageInput = {
  /** Scroll position in points. Page `n` rests at `n * pageSize`. */
  offset: number;
  /** Scroll velocity at release in points per second, positive toward later pages. */
  velocity: number;
  /** Where the drag began, in points. Defaults to where `page` rests. */
  start?: number;
  /** The page the gallery rested on, or was settling on, before the drag. */
  page: number;
  /** Width of one page including the gap after it. */
  pageSize: number;
  first: number;
  last: number;
  projection?: number;
};

/**
 * The page to settle on when a drag is released. The release velocity is
 * projected forward so a short, quick swipe turns the page. The result is at
 * most one page away from `page`, and flinging against the drag never carries
 * the gallery past the current page.
 */
export function selectPage(input: PageInput): number {
  'worklet';
  const { offset, velocity, page, pageSize, first, last } = input;
  const projection = input.projection ?? DEFAULT_PAGE_PROJECTION;

  if (pageSize <= 0) {
    return page;
  }

  const current = page * pageSize;
  const moved = offset - (input.start ?? current);
  let point = offset;

  if (moved * velocity > 0) {
    const thrown = velocity * projection;
    // A quick swipe that catches a slide counts from the page the slide was
    // going to, so two swipes in a row turn two pages.
    const quick = Math.abs(thrown) > pageSize * QUICK_SWIPE;
    const swiped = moved > 0 ? Math.max : Math.min;

    point = (quick ? swiped(offset, current + moved) : offset) + thrown;
  } else if (moved > 0) {
    point = Math.max(Math.min(current, offset), offset + velocity * projection);
  } else if (moved < 0) {
    point = Math.min(Math.max(current, offset), offset + velocity * projection);
  }

  const nearest = clamp(Math.round(point / pageSize), page - 1, page + 1);

  return clamp(nearest, first, last);
}
