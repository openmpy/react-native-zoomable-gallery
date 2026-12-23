import { memo, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import type { Size } from './math/types';
import type { GalleryState } from './state';
import type { GalleryRenderItemInfo } from './types';

type GalleryPageProps<T> = {
  itemKey: string;
  item: T;
  index: number;
  isActive: boolean;
  page: number;
  left: number;
  width: number;
  /** The item's box when its size is known. Otherwise the item sizes itself. */
  fittedWidth: number | undefined;
  fittedHeight: number | undefined;
  renderItem: (info: GalleryRenderItemInfo<T>) => ReactElement | null;
  state: GalleryState;
  onMeasure: (key: string, size: Size) => void;
};

// One object for every update while not zoomed. Reanimated compares styles by
// identity below the top level, so it then leaves the native view alone.
const FIT = {
  transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }],
};

function Page<T>({
  itemKey,
  item,
  index,
  isActive,
  page,
  left,
  width,
  fittedWidth,
  fittedHeight,
  renderItem,
  state,
  onMeasure,
}: GalleryPageProps<T>) {
  const { zoomPage, leftZoom, scale, x, y } = state;

  // Translate, then scale around the center: a content point p lands at
  // p * scale + (x, y), as the zoom math expects.
  const zoomStyle = useAnimatedStyle(() => {
    if (zoomPage.value === page) {
      return {
        transform: [
          { translateX: x.value },
          { translateY: y.value },
          { scale: scale.value },
        ],
      };
    }

    const kept = leftZoom.value;

    return kept?.page === page
      ? {
          transform: [
            { translateX: kept.x },
            { translateY: kept.y },
            { scale: kept.scale },
          ],
        }
      : FIT;
  });

  const sized = fittedWidth !== undefined && fittedHeight !== undefined;

  return (
    <View
      style={[styles.page, { left, width }]}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View style={[styles.zoom, zoomStyle]}>
        <View
          collapsable={false}
          style={
            sized ? { width: fittedWidth, height: fittedHeight } : undefined
          }
          onLayout={
            sized
              ? undefined
              : (event) => {
                  const { layout } = event.nativeEvent;
                  onMeasure(itemKey, {
                    width: layout.width,
                    height: layout.height,
                  });
                }
          }
        >
          {renderItem({ item, index, isActive })}
        </View>
      </Animated.View>
    </View>
  );
}

/** Renders again only when its own item, place or size changes. */
export const GalleryPage = memo(Page) as typeof Page;

const styles = StyleSheet.create({
  page: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
  zoom: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
