import {
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { clamp, clampSymmetric, rubberband, unrubberband } from './math/clamp';
import { dismissDirection, panAxis, shouldDismiss } from './math/gestures';
import { selectPage } from './math/paging';
import {
  clampTransform,
  doubleTapTransform,
  isZoomed,
  pinchTransform,
  splitOverflow,
  translateBounds,
} from './math/zoom';
import { type GalleryState, pageSize } from './state';

const PAGE_DURATION = 250;
const SETTLE_DURATION = 200;
const ZOOM_DURATION = 250;
const DISMISS_DURATION = 200;
const TAP_SLOP = 10;
// A pinch may shrink the item a little below fit before it springs back.
const MIN_PINCH_SCALE = 0.8;

const MODE_IDLE = 0;
const MODE_PAGE = 1;
const MODE_PULL = 2;
const MODE_ZOOM = 3;

const easeOut = Easing.out(Easing.cubic);

export type GalleryGestureCallbacks = {
  onIndexChange: (index: number) => void;
  onTap: (index: number) => void;
  onDismiss: () => void;
};

export function useGalleryGesture(
  state: GalleryState,
  callbacks: GalleryGestureCallbacks
) {
  const mode = useSharedValue(MODE_IDLE);
  const pinching = useSharedValue(false);
  const startScroll = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startPull = useSharedValue(0);
  // Set while a zoomed drag that began past an edge has not come back inside:
  // the content follows with resistance instead of paging or snapping in.
  const outsideX = useSharedValue(false);
  const outsideY = useSharedValue(false);
  // Counts fingers landing on and lifting off the pinch. iOS can send one
  // update after a finger lifts that still counts it while the focal point has
  // already moved, so the count in the update alone is not enough.
  const touchChanges = useSharedValue(0);
  const pinchStart = useSharedValue({
    scale: 1,
    x: 0,
    y: 0,
    focalX: 0,
    focalY: 0,
    gestureScale: 1,
    pointers: 2,
    touchChanges: 0,
  });

  const content = () => {
    'worklet';
    return {
      width: state.contentWidth.value,
      height: state.contentHeight.value,
    };
  };

  const container = () => {
    'worklet';
    return { width: state.width.value, height: state.height.value };
  };

  const restingScroll = () => {
    'worklet';
    return state.index.value * pageSize(state);
  };

  const maxScroll = () => {
    'worklet';
    return Math.max(0, (state.count.value - 1) * pageSize(state));
  };

  const resetZoom = (index: number, animated: boolean) => {
    'worklet';
    cancelAnimation(state.scale);
    cancelAnimation(state.x);
    cancelAnimation(state.y);
    state.zoomIndex.value = index;

    if (animated) {
      const config = { duration: ZOOM_DURATION, easing: easeOut };
      state.scale.value = withTiming(1, config);
      state.x.value = withTiming(0, config);
      state.y.value = withTiming(0, config);
      return;
    }

    state.scale.value = 1;
    state.x.value = 0;
    state.y.value = 0;
  };

  const goToPage = (target: number, animated: boolean) => {
    'worklet';
    if (target !== state.index.value) {
      state.index.value = target;
      scheduleOnRN(callbacks.onIndexChange, target);
    }

    // A drag that catches the slide cancels it. The item sliding away then
    // keeps its zoom until the gallery comes to rest, rather than snapping
    // back to fit while it is still on screen.
    const settled = (finished?: boolean) => {
      'worklet';
      if (finished === false) {
        return;
      }

      if (state.zoomIndex.value !== state.index.value) {
        resetZoom(state.index.value, false);
      }
    };

    cancelAnimation(state.scroll);

    if (!animated) {
      state.scroll.value = target * pageSize(state);
      settled();
      return;
    }

    state.scroll.value = withTiming(
      target * pageSize(state),
      { duration: PAGE_DURATION, easing: easeOut },
      settled
    );
  };

  const settleZoom = () => {
    'worklet';
    // A scale that barely differs from fit would leave the item neither
    // zoomed nor at rest, so the next drag would page it slightly enlarged.
    const scale = isZoomed(state.scale.value)
      ? clamp(state.scale.value, 1, state.maxScale.value)
      : 1;
    const target = clampTransform(
      { scale, x: state.x.value, y: state.y.value },
      content(),
      container()
    );
    const config = { duration: SETTLE_DURATION, easing: easeOut };

    state.scale.value = withTiming(target.scale, config);
    state.x.value = withTiming(target.x, config);
    state.y.value = withTiming(target.y, config);
  };

  const endPull = (velocityY: number) => {
    'worklet';
    const translation = state.pullY.value;
    const threshold = {
      distance: state.dismissDistance.value,
      velocity: state.dismissVelocity.value,
    };

    if (!shouldDismiss(translation, velocityY, threshold)) {
      state.pullY.value = withTiming(0, {
        duration: SETTLE_DURATION,
        easing: easeOut,
      });
      return;
    }

    // Leave from where the finger let go instead of springing back first.
    state.dismissing.value = true;
    state.pullY.value = withTiming(
      dismissDirection(translation, velocityY) * state.height.value,
      { duration: DISMISS_DURATION },
      (finished) => {
        if (finished) {
          scheduleOnRN(callbacks.onDismiss);
        }
      }
    );
  };

  // Coasts to a stop at the edge rather than past it: content flung beyond
  // the edge would show the backdrop where the next item does not reach.
  const glide = (value: number, velocity: number, bound: number) => {
    'worklet';
    if (Math.abs(value) > bound) {
      return withTiming(clampSymmetric(value, bound), {
        duration: SETTLE_DURATION,
        easing: easeOut,
      });
    }
    return withDecay({ velocity, clamp: [-bound, bound] });
  };

  const beginPan = (
    translationX: number,
    translationY: number,
    velocityX: number,
    velocityY: number
  ) => {
    'worklet';
    // Leave a dismissal running: cancelling it would never call onDismiss.
    if (state.dismissing.value || pinching.value || state.count.value === 0) {
      mode.value = MODE_IDLE;
      return;
    }

    cancelAnimation(state.scroll);

    // The zoom may still belong to an item that is sliding away.
    const zoomed =
      state.zoomIndex.value === state.index.value &&
      isZoomed(state.scale.value);

    if (zoomed) {
      // Hold the zoom where it is, even halfway through an animation, and
      // drag from there.
      cancelAnimation(state.scale);
      cancelAnimation(state.x);
      cancelAnimation(state.y);
      mode.value = MODE_ZOOM;
    } else if (
      state.dismissEnabled.value &&
      state.scroll.value === restingScroll() &&
      panAxis(translationX, translationY, velocityX, velocityY) === 'vertical'
    ) {
      mode.value = MODE_PULL;
      // Take over a pull that is springing back. Other drags let it finish.
      cancelAnimation(state.pullY);
    } else {
      mode.value = MODE_PAGE;
    }

    // Start from where things are now, so neither the activation slop nor
    // content caught past an edge in mid-animation makes anything jump.
    const scroll = unrubberband(
      state.scroll.value,
      0,
      maxScroll(),
      state.width.value
    );
    const bounds = translateBounds(content(), container(), state.scale.value);

    startScroll.value =
      mode.value === MODE_PAGE ? scroll + translationX : scroll;
    startX.value =
      unrubberband(state.x.value, -bounds.x, bounds.x, state.width.value) -
      translationX;
    startY.value =
      unrubberband(state.y.value, -bounds.y, bounds.y, state.height.value) -
      translationY;
    startPull.value = state.pullY.value - translationY;
    outsideX.value = Math.abs(state.x.value) > bounds.x;
    outsideY.value = Math.abs(state.y.value) > bounds.y;
  };

  const updatePan = (translationX: number, translationY: number) => {
    'worklet';
    if (mode.value === MODE_PAGE) {
      state.scroll.value = rubberband(
        startScroll.value - translationX,
        0,
        maxScroll(),
        state.width.value
      );
    } else if (mode.value === MODE_PULL) {
      state.pullY.value = startPull.value + translationY;
    } else if (mode.value === MODE_ZOOM) {
      const bounds = translateBounds(content(), container(), state.scale.value);
      const x = startX.value + translationX;
      const y = startY.value + translationY;

      if (outsideX.value && Math.abs(x) <= bounds.x) {
        outsideX.value = false;
      }
      if (outsideY.value && Math.abs(y) <= bounds.y) {
        outsideY.value = false;
      }

      if (outsideX.value) {
        state.x.value = rubberband(x, -bounds.x, bounds.x, state.width.value);
      } else {
        // Dragging past the edge of a zoomed item scrolls the gallery.
        const horizontal = splitOverflow(x, bounds.x);

        state.x.value = horizontal.value;
        state.scroll.value = rubberband(
          startScroll.value - horizontal.overflow,
          0,
          maxScroll(),
          state.width.value
        );
      }

      // Like a native scroll view, an axis the item fits on does not move.
      state.y.value =
        outsideY.value || bounds.y > 0
          ? rubberband(y, -bounds.y, bounds.y, state.height.value)
          : clampSymmetric(y, bounds.y);
    }
  };

  const endPan = (velocityX: number, velocityY: number) => {
    'worklet';
    const ended = mode.value;
    mode.value = MODE_IDLE;

    const nextPage = () => {
      'worklet';
      return selectPage({
        offset: state.scroll.value,
        velocity: -velocityX,
        index: state.index.value,
        pageSize: pageSize(state),
        count: state.count.value,
      });
    };

    if (ended === MODE_PAGE) {
      goToPage(nextPage(), true);
    } else if (ended === MODE_PULL) {
      endPull(velocityY);
    } else if (ended === MODE_ZOOM) {
      if (state.scroll.value !== restingScroll()) {
        goToPage(nextPage(), true);
        settleZoom();
        return;
      }

      const bounds = translateBounds(content(), container(), state.scale.value);

      state.x.value = glide(state.x.value, velocityX, bounds.x);
      state.y.value = glide(state.y.value, velocityY, bounds.y);
    }
  };

  const pan = usePanGesture({
    testID: 'gallery-pan',
    // Two fingers belong to the pinch, which pans by moving its focal point.
    maxPointers: 1,
    onActivate: (event) => {
      'worklet';
      beginPan(
        event.translationX,
        event.translationY,
        event.velocityX,
        event.velocityY
      );
    },
    onUpdate: (event) => {
      'worklet';
      updatePan(event.translationX, event.translationY);
    },
    onDeactivate: (event) => {
      'worklet';
      endPan(
        event.canceled ? 0 : event.velocityX,
        event.canceled ? 0 : event.velocityY
      );
    },
  });

  const startPinch = (
    focalX: number,
    focalY: number,
    gestureScale: number,
    pointers: number
  ) => {
    'worklet';
    pinchStart.value = {
      scale: state.scale.value,
      x: state.x.value,
      y: state.y.value,
      focalX,
      focalY,
      gestureScale: gestureScale > 0 ? gestureScale : 1,
      pointers,
      touchChanges: touchChanges.value,
    };
  };

  const countTouchChange = () => {
    'worklet';
    touchChanges.value += 1;
  };

  const pinch = usePinchGesture({
    testID: 'gallery-pinch',
    onTouchesDown: countTouchChange,
    onTouchesUp: countTouchChange,
    onTouchesCancel: countTouchChange,
    onActivate: (event) => {
      'worklet';
      if (
        state.dismissing.value ||
        mode.value === MODE_PULL ||
        state.count.value === 0
      ) {
        return;
      }

      pinching.value = true;
      // A pinch takes over from a pan that started with the first finger.
      mode.value = MODE_IDLE;

      if (state.scroll.value !== restingScroll()) {
        goToPage(state.index.value, true);
      }

      if (state.zoomIndex.value !== state.index.value) {
        resetZoom(state.index.value, false);
      }

      cancelAnimation(state.scale);
      cancelAnimation(state.x);
      cancelAnimation(state.y);
      startPinch(
        event.focalX,
        event.focalY,
        event.scale,
        event.numberOfPointers
      );
    },
    onUpdate: (event) => {
      'worklet';
      if (!pinching.value) {
        return;
      }

      // When a finger lands or lifts, the focal point moves to the new centre
      // of the fingers at once. Starting over from there keeps the content
      // under the fingers instead of throwing it after the focal point.
      if (
        touchChanges.value !== pinchStart.value.touchChanges ||
        event.numberOfPointers !== pinchStart.value.pointers
      ) {
        startPinch(
          event.focalX,
          event.focalY,
          event.scale,
          event.numberOfPointers
        );
      }

      const start = pinchStart.value;
      const next = pinchTransform({
        start: { scale: start.scale, x: start.x, y: start.y },
        startFocal: { x: start.focalX, y: start.focalY },
        focal: { x: event.focalX, y: event.focalY },
        scaleChange: event.scale / start.gestureScale,
        container: container(),
        minScale: MIN_PINCH_SCALE,
        maxScale: state.maxScale.value,
      });

      state.scale.value = next.scale;
      state.x.value = next.x;
      state.y.value = next.y;
    },
    onDeactivate: () => {
      'worklet';
      if (!pinching.value) {
        return;
      }

      pinching.value = false;
      settleZoom();
    },
  });

  const doubleTap = useTapGesture({
    testID: 'gallery-double-tap',
    numberOfTaps: 2,
    maxDistance: TAP_SLOP,
    onActivate: (event) => {
      'worklet';
      if (
        state.dismissing.value ||
        mode.value !== MODE_IDLE ||
        state.count.value === 0
      ) {
        return;
      }

      if (state.zoomIndex.value !== state.index.value) {
        resetZoom(state.index.value, false);
      }

      const target = doubleTapTransform({
        current: {
          scale: state.scale.value,
          x: state.x.value,
          y: state.y.value,
        },
        focal: { x: event.x, y: event.y },
        targetScale: Math.min(state.doubleTapScale.value, state.maxScale.value),
        content: content(),
        container: container(),
      });
      const config = { duration: ZOOM_DURATION, easing: easeOut };

      state.scale.value = withTiming(target.scale, config);
      state.x.value = withTiming(target.x, config);
      state.y.value = withTiming(target.y, config);
    },
  });

  const tap = useTapGesture({
    testID: 'gallery-tap',
    numberOfTaps: 1,
    maxDistance: TAP_SLOP,
    // Gesture Handler on iOS keeps the duration timer running after the finger
    // lifts, while the tap waits for the double tap to fail. A short limit
    // cancels taps that were held only a little.
    maxDuration: 700,
    onActivate: () => {
      'worklet';
      if (!state.dismissing.value && state.count.value > 0) {
        scheduleOnRN(callbacks.onTap, state.index.value);
      }
    },
  });

  const taps = useExclusiveGestures(doubleTap, tap);
  const gesture = useSimultaneousGestures(pan, pinch, taps);

  return { gesture, goToPage, resetZoom };
}
