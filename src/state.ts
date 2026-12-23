import type { SharedValue } from 'react-native-reanimated';
import { useSharedValue } from 'react-native-reanimated';
import { useMemo } from 'react';

import type { ZoomTransform } from './math/types';

export const DEFAULT_MAX_SCALE = 4;
export const DEFAULT_DOUBLE_TAP_SCALE = 2.5;

/** The zoom of the item on `page`. */
export type PageZoom = ZoomTransform & { page: number };

/**
 * Shared values the gestures, the items and the component all read.
 *
 * The UI thread counts in pages rather than indexes. A page is a fixed place on
 * the track, and an item keeps its page when items are added or removed before
 * it. So a changed list never moves what is on screen, and nothing has to be
 * moved back in the same frame.
 *
 * An animated style runs whenever any shared value it captures changes, and it
 * captures every one in this object if it captures the object. Styles take the
 * values they need instead.
 */
export type GalleryState = {
  width: SharedValue<number>;
  height: SharedValue<number>;
  gap: SharedValue<number>;
  /** The pages of the first and the last item. `last < first` when empty. */
  firstPage: SharedValue<number>;
  lastPage: SharedValue<number>;
  /** Scroll position in points. Page `n` rests at `n * (width + gap)`. */
  scroll: SharedValue<number>;
  /** The page the gallery is on or settling on. */
  page: SharedValue<number>;
  /**
   * The page the zoom transform applies to. It lags behind `page` until the
   * slide ends, so a zoomed item keeps its zoom while it slides away.
   */
  zoomPage: SharedValue<number>;
  /**
   * An item that was zoomed when the zoom moved on to another page during a
   * slide. It stays the way it was until the slide ends.
   */
  leftZoom: SharedValue<PageZoom | null>;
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

export function useGalleryState(): GalleryState {
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const gap = useSharedValue(0);
  const firstPage = useSharedValue(0);
  const lastPage = useSharedValue(-1);
  const scroll = useSharedValue(0);
  const page = useSharedValue(0);
  const zoomPage = useSharedValue(0);
  const leftZoom = useSharedValue<PageZoom | null>(null);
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
      firstPage,
      lastPage,
      scroll,
      page,
      zoomPage,
      leftZoom,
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
      firstPage,
      lastPage,
      scroll,
      page,
      zoomPage,
      leftZoom,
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
