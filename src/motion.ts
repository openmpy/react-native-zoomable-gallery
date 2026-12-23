import {
  cancelAnimation,
  type SharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { clamp, clampSymmetric, rubberbandSpeed } from './math/clamp';
import { dismissDirection } from './math/gestures';
import {
  exitMotion,
  exitProgress,
  FLING_RATE,
  flingTarget,
  SETTLE_RATE,
} from './math/motion';
import { visiblePages } from './math/paging';
import type { Point, Size, ZoomTransform } from './math/types';
import { clampTransform, isZoomed, scaleAround } from './math/zoom';
import type { GalleryState } from './state';
import { withSettle } from './withSettle';

const DISMISS_DURATION = 220;
// A scale this close to its target moves no edge of the item by a pixel.
const REST_SCALE = 0.0003;

export type GalleryCallbacks = {
  /** `first` and `last` are the pages on screen as the gallery turns to `page`. */
  onPageChange: (page: number, first: number, last: number) => void;
  /** A drag caught a slide and may show the pages from `first` to `last`. */
  onSlideCatch: (first: number, last: number) => void;
  /** The slide to a page has ended and the other pages are out of sight. */
  onPageSettle: () => void;
  onTap: () => void;
  onDismiss: () => void;
};

export function pageSize(state: GalleryState): number {
  'worklet';
  return state.width.value + state.gap.value;
}

export function contentSize(state: GalleryState): Size {
  'worklet';
  return {
    width: state.contentWidth.value,
    height: state.contentHeight.value,
  };
}

export function containerSize(state: GalleryState): Size {
  'worklet';
  return { width: state.width.value, height: state.height.value };
}

export function isEmpty(state: GalleryState): boolean {
  'worklet';
  return state.lastPage.value < state.firstPage.value;
}

/**
 * Brings `value` to rest at `target`, starting at `velocity` or, without one, at
 * the speed it is already moving at.
 */
export function settle(
  value: SharedValue<number>,
  target: number,
  velocity?: number,
  callback?: (finished?: boolean) => void
): void {
  'worklet';
  value.value = withSettle(target, { rate: SETTLE_RATE, velocity }, callback);
}

/** Brings the whole zoom to rest at `target`. The content moves as one piece. */
export function settleZoomTo(state: GalleryState, target: ZoomTransform): void {
  'worklet';
  state.scale.value = withSettle(target.scale, {
    rate: SETTLE_RATE,
    rest: REST_SCALE,
  });
  settle(state.x, target.x);
  settle(state.y, target.y);
}

/**
 * Brings the zoom back inside its limits. `focal` is where the fingers were:
 * the content there stays put as far as the edges allow.
 */
export function settleZoom(state: GalleryState, focal?: Point): void {
  'worklet';
  const container = containerSize(state);
  const current = {
    scale: state.scale.value,
    x: state.x.value,
    y: state.y.value,
  };
  // A scale that barely differs from fit would leave the item neither zoomed
  // nor at rest, so the next drag would page it slightly enlarged.
  const scale = isZoomed(current.scale)
    ? clamp(current.scale, 1, state.maxScale.value)
    : 1;
  const scaled = focal
    ? scaleAround(current, scale, focal, container)
    : { ...current, scale };

  settleZoomTo(state, clampTransform(scaled, contentSize(state), container));
}

export function holdZoom(state: GalleryState): void {
  'worklet';
  cancelAnimation(state.scale);
  cancelAnimation(state.x);
  cancelAnimation(state.y);
}

/** Moves the zoom to `page` and drops whatever zoom there was. */
export function clearZoom(state: GalleryState, page: number): void {
  'worklet';
  holdZoom(state);
  state.leftZoom.value = null;
  state.zoomPage.value = page;
  state.scale.value = 1;
  state.x.value = 0;
  state.y.value = 0;
}

/**
 * Moves the zoom to the current page while an item may still be sliding away.
 * That item keeps its zoom, and gets it back if the gallery returns to it.
 */
export function claimZoom(state: GalleryState): void {
  'worklet';
  const page = state.page.value;

  if (state.zoomPage.value === page) {
    return;
  }

  const back = state.leftZoom.value;
  const left = {
    page: state.zoomPage.value,
    scale: state.scale.value,
    x: state.x.value,
    y: state.y.value,
  };

  clearZoom(state, page);
  state.leftZoom.value = left;

  if (back?.page === page) {
    state.scale.value = back.scale;
    state.x.value = back.x;
    state.y.value = back.y;
  }
}

/**
 * Lets content coast after a fling and come to rest at its edge at the latest.
 * It slows down all the way there: running into the edge at speed would look
 * like hitting a wall, and going past it would show the backdrop. Content let go
 * past its edge returns to it. `dimension` is the one it was resisted with.
 * Returns where it is going.
 */
export function glide(
  value: SharedValue<number>,
  velocity: number,
  bound: number,
  dimension: number,
  callback: (finished?: boolean) => void
): number {
  'worklet';
  const edge = clampSymmetric(value.value, bound);

  if (edge !== value.value) {
    settle(
      value,
      edge,
      velocity * rubberbandSpeed(value.value, -bound, bound, dimension),
      callback
    );
    return edge;
  }

  const target = flingTarget(value.value, velocity, bound);

  value.value = withSettle(target, { rate: FLING_RATE, velocity }, callback);

  return target;
}

export function goToPage(
  state: GalleryState,
  callbacks: GalleryCallbacks,
  target: number,
  velocity: number | undefined,
  animated: boolean
): void {
  'worklet';
  if (target !== state.page.value) {
    const { first, last } = visiblePages(state.scroll.value, pageSize(state));

    state.page.value = target;
    scheduleOnRN(callbacks.onPageChange, target, first, last);
  }

  // A drag that catches the slide cancels it. The item sliding away then keeps
  // its zoom until the gallery comes to rest, rather than snapping back to fit
  // while it is still on screen.
  const settled = (finished?: boolean) => {
    'worklet';
    if (finished === false) {
      return;
    }

    claimZoom(state);
    state.leftZoom.value = null;
    scheduleOnRN(callbacks.onPageSettle);
  };
  const offset = target * pageSize(state);

  if (animated) {
    settle(state.scroll, offset, velocity, settled);
    return;
  }

  cancelAnimation(state.scroll);
  state.scroll.value = offset;
  settled();
}

/** Sends the pulled item off the screen from where the finger let go. */
export function dismiss(
  state: GalleryState,
  callbacks: GalleryCallbacks,
  velocity: number
): void {
  'worklet';
  const pulled = state.pullY.value;
  const direction = dismissDirection(pulled, velocity);
  const target = direction * state.height.value;
  const exit = exitMotion(
    (target - pulled) * direction,
    velocity * direction,
    DISMISS_DURATION
  );

  state.dismissing.value = true;
  state.pullY.value = withTiming(
    target,
    {
      duration: exit.duration,
      easing: (time: number) => {
        'worklet';
        return exitProgress(time, exit.linear);
      },
    },
    (finished) => {
      'worklet';
      if (finished) {
        scheduleOnRN(callbacks.onDismiss);
      }
    }
  );
}
