import type { ReactElement, Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import type { DismissThreshold } from './math/gestures';
import type { Size } from './math/types';

export type { DismissThreshold, Size };

export type GalleryRenderItemInfo<T> = {
  item: T;
  index: number;
  /** Whether this item is the one on screen. Adjacent items are rendered off screen. */
  isActive: boolean;
};

export type GalleryRef = {
  /** Slides straight to a far item, without passing the items in between. */
  scrollToIndex: (index: number, options?: { animated?: boolean }) => void;
  resetZoom: (options?: { animated?: boolean }) => void;
};

export type GalleryProps<T> = {
  data: readonly T[];
  /**
   * Renders an item. Keep it stable between renders: a new function renders
   * every item on screen again.
   */
  renderItem: (info: GalleryRenderItemInfo<T>) => ReactElement | null;
  /**
   * A stable key for each item. Items with the same key are never remounted,
   * and the gallery keeps showing the current item when `data` changes.
   * Defaults to the index.
   */
  keyExtractor?: (item: T, index: number) => string;
  /** The item to show first. Read once, when the gallery mounts. */
  initialIndex?: number;
  /**
   * The intrinsic size of an item, such as a photo's pixel size. When it
   * returns a size, the gallery fits it inside the screen and renders the item
   * in a box of that size, so the item can fill it with `width: '100%'` and
   * `height: '100%'`. Otherwise the item must size itself, and the gallery
   * measures it.
   */
  itemSize?: (item: T, index: number) => Size | undefined;
  /** The largest scale a pinch can reach. Defaults to 4. */
  maxScale?: number;
  /** The scale a double tap zooms in to. Defaults to 2.5. */
  doubleTapScale?: number;
  /** Space between items in points, rounded to whole pixels. Defaults to 0. */
  gap?: number;
  /** How many items to keep rendered on each side of the current one. Defaults to 1. */
  windowSize?: number;
  onIndexChange?: (index: number) => void;
  /**
   * Called on a single tap, after the double tap has had time to fail. A tap
   * that stops a gliding item does not count.
   */
  onTap?: (index: number) => void;
  /**
   * Called after a vertical pull dismisses the gallery and the item has left
   * the screen. Pull to dismiss is off when this is not set.
   */
  onDismiss?: () => void;
  /** Pull distance and fling speed that dismiss. Defaults to 120pt and 800pt/s. */
  dismissThreshold?: DismissThreshold;
  /**
   * The gallery writes the current pull distance here, so you can fade a
   * backdrop or controls while the user pulls.
   */
  pullOffset?: SharedValue<number>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  ref?: Ref<GalleryRef>;
};
