import type { SharedValue } from 'react-native-reanimated';
import { useSharedValue } from 'react-native-reanimated';
import { useMemo } from 'react';

export const DEFAULT_MAX_SCALE = 4;
export const DEFAULT_DOUBLE_TAP_SCALE = 2.5;

/** Shared values the gestures, the items and the component all read. */
export type GalleryState = {
  width: SharedValue<number>;
  height: SharedValue<number>;
  gap: SharedValue<number>;
  count: SharedValue<number>;
  /** Scroll position in points. Item `i` rests at `i * (width + gap)`. */
  scroll: SharedValue<number>;
  /** The item the gallery is on or settling on. */
  index: SharedValue<number>;
  /**
   * The item the zoom transform applies to. It lags behind `index` until the
   * page animation ends, so a zoomed item keeps its zoom while it slides away.
   */
  zoomIndex: SharedValue<number>;
  scale: SharedValue<number>;
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** Size of the current item at scale 1, used for the zoom bounds. */
  contentWidth: SharedValue<number>;
  contentHeight: SharedValue<number>;
  pullY: SharedValue<number>;
  dismissing: SharedValue<boolean>;
  maxScale: SharedValue<number>;
  doubleTapScale: SharedValue<number>;
  dismissEnabled: SharedValue<boolean>;
  dismissDistance: SharedValue<number>;
  dismissVelocity: SharedValue<number>;
};

export function useGalleryState(initialIndex: number): GalleryState {
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const gap = useSharedValue(0);
  const count = useSharedValue(0);
  const scroll = useSharedValue(0);
  const index = useSharedValue(initialIndex);
  const zoomIndex = useSharedValue(initialIndex);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const contentWidth = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const pullY = useSharedValue(0);
  const dismissing = useSharedValue(false);
  const maxScale = useSharedValue(DEFAULT_MAX_SCALE);
  const doubleTapScale = useSharedValue(DEFAULT_DOUBLE_TAP_SCALE);
  const dismissEnabled = useSharedValue(false);
  const dismissDistance = useSharedValue(0);
  const dismissVelocity = useSharedValue(0);

  // Shared values keep their identity, so the object can too. Effects and
  // callbacks that depend on it then run only when they should.
  return useMemo(
    () => ({
      width,
      height,
      gap,
      count,
      scroll,
      index,
      zoomIndex,
      scale,
      x,
      y,
      contentWidth,
      contentHeight,
      pullY,
      dismissing,
      maxScale,
      doubleTapScale,
      dismissEnabled,
      dismissDistance,
      dismissVelocity,
    }),
    [
      width,
      height,
      gap,
      count,
      scroll,
      index,
      zoomIndex,
      scale,
      x,
      y,
      contentWidth,
      contentHeight,
      pullY,
      dismissing,
      maxScale,
      doubleTapScale,
      dismissEnabled,
      dismissDistance,
      dismissVelocity,
    ]
  );
}

export function pageSize(state: GalleryState): number {
  'worklet';
  return state.width.value + state.gap.value;
}
