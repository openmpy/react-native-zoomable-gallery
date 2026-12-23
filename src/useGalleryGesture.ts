import { useMemo } from 'react';
import {
  useExclusiveGestures,
  usePanGesture,
  type PanGestureConfig,
  usePinchGesture,
  type PinchGestureConfig,
  useSimultaneousGestures,
  useTapGesture,
  type TapGestureConfig,
} from 'react-native-gesture-handler';
import { cancelAnimation, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  clampSymmetric,
  rubberband,
  rubberbandSpeed,
  unrubberband,
} from './math/clamp';
import { panAxis, shouldDismiss } from './math/gestures';
import { selectPage, visiblePages } from './math/paging';
import type { Point } from './math/types';
import {
  doubleTapTransform,
  isZoomed,
  pinchTransform,
  splitOverflow,
  translateBounds,
} from './math/zoom';
import {
  claimZoom,
  containerSize,
  contentSize,
  dismiss,
  type GalleryCallbacks,
  glide,
  goToPage,
  holdZoom,
  isEmpty,
  pageSize,
  settle,
  settleZoom,
  settleZoomTo,
} from './motion';
import type { GalleryState } from './state';

const TAP_SLOP = 10;
// The end of a slide is too slow to see. A pull that starts then is a pull, not
// a drag that catches the slide.
const NEARLY_SETTLED = 0.1;
// Points left of a slide that nobody sees being skipped.
const INVISIBLE = 0.5;
// The last points of a glide are so slow that the item looks still.
const NEARLY_STILL = 2;

const MODE_IDLE = 0;
const MODE_PAGE = 1;
const MODE_PULL = 2;
const MODE_ZOOM = 3;

/**
 * The gestures of a gallery. `state` and `callbacks` must keep their identity:
 * every new gesture config is sent to the native side again.
 */
export function useGalleryGesture(
  state: GalleryState,
  callbacks: GalleryCallbacks
) {
  const mode = useSharedValue(MODE_IDLE);
  const pinching = useSharedValue(false);
  // Where a fling is taking the zoomed item, until something else moves it.
  const glideTarget = useSharedValue<Point | null>(null);
  // The last finger put down stopped a glide, which is all it was meant to do.
  const caught = useSharedValue(false);
  // Where the scroll was when the drag began.
  const dragScroll = useSharedValue(0);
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
  const pinchFocal = useSharedValue({ x: 0, y: 0 });

  const panConfig = useMemo<PanGestureConfig>(() => {
    const resistScroll = (offset: number) => {
      'worklet';
      const size = pageSize(state);

      return rubberband(
        offset,
        state.firstPage.value * size,
        state.lastPage.value * size,
        state.width.value
      );
    };

    const zoomBounds = () => {
      'worklet';
      return translateBounds(
        contentSize(state),
        containerSize(state),
        state.scale.value
      );
    };

    const beginPan = (
      translationX: number,
      translationY: number,
      velocityX: number,
      velocityY: number
    ) => {
      'worklet';
      // Leave a dismissal running: cancelling it would never call onDismiss.
      if (state.dismissing.value || pinching.value || isEmpty(state)) {
        mode.value = MODE_IDLE;
        return;
      }

      const size = pageSize(state);
      const resting = state.page.value * size;
      const remaining = Math.abs(state.scroll.value - resting);
      // The zoom may still belong to an item that is sliding away.
      const zoomed =
        state.zoomPage.value === state.page.value &&
        isZoomed(state.scale.value);

      if (zoomed) {
        // Hold the zoom where it is, even halfway through an animation, and
        // drag from there.
        holdZoom(state);
        mode.value = MODE_ZOOM;
      } else if (
        state.dismissEnabled.value &&
        remaining < size * NEARLY_SETTLED &&
        panAxis(translationX, translationY, velocityX, velocityY) === 'vertical'
      ) {
        // Take over a pull that is springing back. Other drags let it finish.
        // The slide finishes on its own as well.
        cancelAnimation(state.pullY);
        mode.value = MODE_PULL;
        startPull.value = state.pullY.value - translationY;
        return;
      } else {
        mode.value = MODE_PAGE;
      }

      cancelAnimation(state.scroll);

      if (remaining >= INVISIBLE) {
        // The drag can go back past where the slide came from.
        const { first, last } = visiblePages(state.scroll.value, size);

        scheduleOnRN(callbacks.onSlideCatch, first - 1, last + 1);
      } else if (zoomed) {
        // Otherwise the remainder would count as a drag past the edge.
        state.scroll.value = resting;
      }

      // Start from where things are now, so neither the activation slop nor
      // content caught past an edge in mid-animation makes anything jump.
      const scroll = unrubberband(
        state.scroll.value,
        state.firstPage.value * size,
        state.lastPage.value * size,
        state.width.value
      );

      dragScroll.value = state.scroll.value;

      if (!zoomed) {
        startScroll.value = scroll + translationX;
        return;
      }

      const bounds = zoomBounds();

      startScroll.value = scroll;
      startX.value =
        unrubberband(state.x.value, -bounds.x, bounds.x, state.width.value) -
        translationX;
      startY.value =
        unrubberband(state.y.value, -bounds.y, bounds.y, state.height.value) -
        translationY;
      outsideX.value = Math.abs(state.x.value) > bounds.x;
      outsideY.value = Math.abs(state.y.value) > bounds.y;
    };

    const updateZoomedPan = (translationX: number, translationY: number) => {
      'worklet';
      const bounds = zoomBounds();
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
        state.scroll.value = resistScroll(
          startScroll.value - horizontal.overflow
        );
      }

      // Like a native scroll view, an axis the item fits on does not move.
      state.y.value =
        outsideY.value || bounds.y > 0
          ? rubberband(y, -bounds.y, bounds.y, state.height.value)
          : clampSymmetric(y, bounds.y);
    };

    const slideOn = (velocityX: number) => {
      'worklet';
      const size = pageSize(state);
      const first = state.firstPage.value;
      const last = state.lastPage.value;
      const target = selectPage({
        offset: state.scroll.value,
        velocity: -velocityX,
        start: dragScroll.value,
        page: state.page.value,
        pageSize: size,
        first,
        last,
      });
      // Past the first and the last page the track moves slower than the finger.
      const speed = rubberbandSpeed(
        state.scroll.value,
        first * size,
        last * size,
        state.width.value
      );

      goToPage(state, callbacks, target, -velocityX * speed, true);
    };

    const endPan = (velocityX: number, velocityY: number) => {
      'worklet';
      const ended = mode.value;
      mode.value = MODE_IDLE;

      if (ended === MODE_PAGE) {
        slideOn(velocityX);
      } else if (ended === MODE_PULL) {
        const threshold = {
          distance: state.dismissDistance.value,
          velocity: state.dismissVelocity.value,
        };

        if (shouldDismiss(state.pullY.value, velocityY, threshold)) {
          dismiss(state, callbacks, velocityY);
        } else {
          settle(state.pullY, 0, velocityY);
        }
      } else if (ended === MODE_ZOOM) {
        if (state.scroll.value !== state.page.value * pageSize(state)) {
          slideOn(velocityX);
          settleZoom(state);
          return;
        }

        if (state.scale.value > state.maxScale.value) {
          // The drag caught a pinch that was still springing back.
          settleZoom(state);
          return;
        }

        const bounds = zoomBounds();

        const inside =
          Math.abs(state.x.value) <= bounds.x &&
          Math.abs(state.y.value) <= bounds.y;
        const interrupted = (finished?: boolean) => {
          'worklet';
          if (finished === false) {
            glideTarget.value = null;
          }
        };
        const target = {
          x: glide(
            state.x,
            velocityX,
            bounds.x,
            state.width.value,
            interrupted
          ),
          y: glide(
            state.y,
            velocityY,
            bounds.y,
            state.height.value,
            interrupted
          ),
        };

        // Stopping an item on its way back to its edge would leave it outside.
        glideTarget.value = inside ? target : null;
      }
    };

    return {
      testID: 'gallery-pan',
      // Two fingers belong to the pinch, which pans by moving its focal point.
      maxPointers: 1,
      onBegin: () => {
        'worklet';
        const target = glideTarget.value;

        caught.value =
          target !== null &&
          (Math.abs(target.x - state.x.value) > NEARLY_STILL ||
            Math.abs(target.y - state.y.value) > NEARLY_STILL);

        // A finger put down stops a glide at once, as in a native scroll view.
        if (target) {
          cancelAnimation(state.x);
          cancelAnimation(state.y);
        }
      },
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
        if (mode.value === MODE_PAGE) {
          state.scroll.value = resistScroll(
            startScroll.value - event.translationX
          );
        } else if (mode.value === MODE_PULL) {
          state.pullY.value = startPull.value + event.translationY;
        } else if (mode.value === MODE_ZOOM) {
          updateZoomedPan(event.translationX, event.translationY);
        }
      },
      onDeactivate: (event) => {
        'worklet';
        endPan(
          event.canceled ? 0 : event.velocityX,
          event.canceled ? 0 : event.velocityY
        );
      },
    };
  }, [
    state,
    callbacks,
    mode,
    pinching,
    glideTarget,
    caught,
    dragScroll,
    startScroll,
    startX,
    startY,
    startPull,
    outsideX,
    outsideY,
  ]);

  const pinchConfig = useMemo<PinchGestureConfig>(() => {
    const startPinch = (
      focalX: number,
      focalY: number,
      gestureScale: number,
      pointers: number
    ) => {
      'worklet';
      pinchFocal.value = { x: focalX, y: focalY };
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

    return {
      testID: 'gallery-pinch',
      onTouchesDown: countTouchChange,
      onTouchesUp: countTouchChange,
      onTouchesCancel: countTouchChange,
      onActivate: (event) => {
        'worklet';
        if (
          state.dismissing.value ||
          mode.value === MODE_PULL ||
          isEmpty(state)
        ) {
          return;
        }

        const dragging = mode.value !== MODE_IDLE;

        pinching.value = true;
        // A pinch takes over from a pan that started with the first finger.
        mode.value = MODE_IDLE;

        if (
          dragging &&
          state.scroll.value !== state.page.value * pageSize(state)
        ) {
          goToPage(state, callbacks, state.page.value, 0, true);
        }

        holdZoom(state);
        claimZoom(state);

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
        const focal = { x: event.focalX, y: event.focalY };
        const next = pinchTransform({
          start: { scale: start.scale, x: start.x, y: start.y },
          startFocal: { x: start.focalX, y: start.focalY },
          focal,
          scaleChange: event.scale / start.gestureScale,
          container: containerSize(state),
          maxScale: state.maxScale.value,
        });

        pinchFocal.value = focal;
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
        settleZoom(state, pinchFocal.value);
      },
    };
  }, [state, callbacks, mode, pinching, touchChanges, pinchStart, pinchFocal]);

  const doubleTapConfig = useMemo<TapGestureConfig>(
    () => ({
      testID: 'gallery-double-tap',
      numberOfTaps: 2,
      maxDistance: TAP_SLOP,
      onActivate: (event) => {
        'worklet';
        if (
          state.dismissing.value ||
          mode.value !== MODE_IDLE ||
          isEmpty(state)
        ) {
          return;
        }

        claimZoom(state);

        settleZoomTo(
          state,
          doubleTapTransform({
            current: {
              scale: state.scale.value,
              x: state.x.value,
              y: state.y.value,
            },
            focal: { x: event.x, y: event.y },
            targetScale: Math.min(
              state.doubleTapScale.value,
              state.maxScale.value
            ),
            content: contentSize(state),
            container: containerSize(state),
          })
        );
      },
    }),
    [state, mode]
  );

  const tapConfig = useMemo<TapGestureConfig>(
    () => ({
      testID: 'gallery-tap',
      numberOfTaps: 1,
      maxDistance: TAP_SLOP,
      // Gesture Handler on iOS keeps the duration timer running after the
      // finger lifts, while the tap waits for the double tap to fail. A short
      // limit cancels taps that were held only a little.
      maxDuration: 700,
      onActivate: () => {
        'worklet';
        if (!caught.value && !state.dismissing.value && !isEmpty(state)) {
          scheduleOnRN(callbacks.onTap);
        }
      },
    }),
    [state, callbacks, caught]
  );

  const pan = usePanGesture(panConfig);
  const pinch = usePinchGesture(pinchConfig);
  const doubleTap = useTapGesture(doubleTapConfig);
  const tap = useTapGesture(tapConfig);
  const taps = useExclusiveGestures(doubleTap, tap);

  return useSimultaneousGestures(pan, pinch, taps);
}
