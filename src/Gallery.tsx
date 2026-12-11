import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedReaction,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';

import { clamp } from './math/clamp';
import { DEFAULT_DISMISS_THRESHOLD } from './math/gestures';
import type { Size } from './math/types';
import { containSize } from './math/zoom';
import { type GalleryState, pageSize, useGalleryState } from './state';
import type { GalleryProps, GalleryRenderItemInfo } from './types';
import { useGalleryGesture } from './useGalleryGesture';

const DEFAULT_MAX_SCALE = 4;
const DEFAULT_DOUBLE_TAP_SCALE = 2.5;

function defaultKeyExtractor(_item: unknown, index: number): string {
  return String(index);
}

function clampIndex(index: number, count: number): number {
  return count === 0 ? 0 : clamp(Math.round(index), 0, count - 1);
}

export function Gallery<T>({
  data,
  renderItem,
  keyExtractor = defaultKeyExtractor,
  initialIndex = 0,
  itemSize,
  maxScale = DEFAULT_MAX_SCALE,
  doubleTapScale = DEFAULT_DOUBLE_TAP_SCALE,
  gap = 0,
  windowSize = 1,
  onIndexChange,
  onTap,
  onDismiss,
  dismissThreshold = DEFAULT_DISMISS_THRESHOLD,
  pullOffset,
  style,
  testID,
  ref,
}: GalleryProps<T>) {
  const [startIndex] = useState(() => clampIndex(initialIndex, data.length));
  const state = useGalleryState(startIndex);
  const [layout, setLayout] = useState<Size | null>(null);

  const keys = data.map((item, itemIndex) => keyExtractor(item, itemIndex));
  const keysSignature = keys.join('\u0000');

  // When the list changes, stay on the item that was showing. Working this out
  // during render keeps the wrong item from flashing for a frame.
  const [tracked, setTracked] = useState({
    keys,
    signature: keysSignature,
    index: startIndex,
  });
  let index = tracked.index;

  if (tracked.signature !== keysSignature) {
    const found = keys.indexOf(tracked.keys[tracked.index] ?? '');
    index = found >= 0 ? found : clampIndex(tracked.index, keys.length);
    setTracked({ keys, signature: keysSignature, index });
  }

  const indexRef = useRef(startIndex);
  const keysRef = useRef(keys);
  const activeKeyRef = useRef(keys[startIndex]);
  const layoutRef = useRef<Size | null>(null);
  const measuredRef = useRef(new Map<string, Size>());
  const propsRef = useRef({
    data,
    itemSize,
    gap,
    onIndexChange,
    onTap,
    onDismiss,
  });
  propsRef.current = { data, itemSize, gap, onIndexChange, onTap, onDismiss };

  // Worked out from props and layout rather than from shared values: a shared
  // value read here may not yet hold what was just written to it.
  const restingScrollAt = useCallback(
    (target: number) =>
      target * ((layoutRef.current?.width ?? 0) + propsRef.current.gap),
    []
  );

  const applyContentSize = useCallback(() => {
    const container = layoutRef.current;
    const current = indexRef.current;
    const { data: items, itemSize: sizeOf } = propsRef.current;
    const item = items[current];

    if (!container || item === undefined) {
      return;
    }

    const intrinsic = sizeOf?.(item, current);
    const size = intrinsic
      ? containSize(intrinsic, container)
      : (measuredRef.current.get(keysRef.current[current] ?? '') ?? container);

    state.contentWidth.value = size.width;
    state.contentHeight.value = size.height;
  }, [state]);

  const handleIndexChange = useCallback(
    (next: number) => {
      indexRef.current = next;
      activeKeyRef.current = keysRef.current[next];
      setTracked((current) => ({ ...current, index: next }));
      applyContentSize();
      propsRef.current.onIndexChange?.(next);
    },
    [applyContentSize]
  );

  const callbacks = useMemo(
    () => ({
      onIndexChange: handleIndexChange,
      onTap: (tapped: number) => propsRef.current.onTap?.(tapped),
      onDismiss: () => propsRef.current.onDismiss?.(),
    }),
    [handleIndexChange]
  );

  const { gesture, goToPage, resetZoom } = useGalleryGesture(state, callbacks);

  useEffect(() => {
    state.maxScale.value = maxScale;
    state.doubleTapScale.value = doubleTapScale;
    state.dismissEnabled.value = onDismiss !== undefined;
    state.dismissDistance.value = dismissThreshold.distance;
    state.dismissVelocity.value = dismissThreshold.velocity;
  }, [
    state,
    maxScale,
    doubleTapScale,
    onDismiss,
    dismissThreshold.distance,
    dismissThreshold.velocity,
  ]);

  useEffect(() => {
    state.gap.value = gap;
    cancelAnimation(state.scroll);
    state.scroll.value = restingScrollAt(indexRef.current);
  }, [state, gap, restingScrollAt]);

  useEffect(() => {
    applyContentSize();
  }, [applyContentSize, itemSize]);

  useLayoutEffect(() => {
    const previousIndex = indexRef.current;
    const previousKey = keysRef.current[previousIndex];

    keysRef.current = keys;
    indexRef.current = index;
    activeKeyRef.current = keys[index];
    state.count.value = keys.length;

    for (const key of measuredRef.current.keys()) {
      if (!keys.includes(key)) {
        measuredRef.current.delete(key);
      }
    }

    if (keys.length === 0) {
      return;
    }

    cancelAnimation(state.scroll);
    state.scroll.value = restingScrollAt(index);
    state.index.value = index;

    if (keys[index] === previousKey) {
      // Same item, maybe at a new position: keep its zoom.
      state.zoomIndex.value = index;
    } else {
      scheduleOnUI(resetZoom, index, false);
    }

    applyContentSize();

    if (index !== previousIndex) {
      propsRef.current.onIndexChange?.(index);
    }
    // The signature changes exactly when the keys do, and the index is
    // worked out from them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keysSignature]);

  useAnimatedReaction(
    () => state.pullY.value,
    (value) => {
      if (pullOffset) {
        pullOffset.value = value;
      }
    }
  );

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex(target, options) {
        const count = propsRef.current.data.length;

        if (count > 0) {
          scheduleOnUI(
            goToPage,
            clampIndex(target, count),
            options?.animated ?? true
          );
        }
      },
      resetZoom(options) {
        scheduleOnUI(resetZoom, indexRef.current, options?.animated ?? true);
      },
    }),
    [goToPage, resetZoom]
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const previous = layoutRef.current;

    if (previous?.width === width && previous?.height === height) {
      return;
    }

    layoutRef.current = { width, height };
    state.width.value = width;
    state.height.value = height;
    cancelAnimation(state.scroll);
    state.scroll.value = restingScrollAt(indexRef.current);
    scheduleOnUI(resetZoom, indexRef.current, false);
    applyContentSize();
    setLayout({ width, height });
  };

  const handleMeasure = useCallback(
    (key: string, size: Size) => {
      const previous = measuredRef.current.get(key);

      if (previous?.width === size.width && previous?.height === size.height) {
        return;
      }

      measuredRef.current.set(key, size);

      if (key === activeKeyRef.current) {
        applyContentSize();
      }
    },
    [applyContentSize]
  );

  const first = Math.max(0, index - windowSize);
  const last = Math.min(data.length - 1, index + windowSize);
  const visible: number[] = [];

  for (let itemIndex = first; itemIndex <= last; itemIndex++) {
    visible.push(itemIndex);
  }

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={[styles.root, style]}
        testID={testID}
        onLayout={handleLayout}
      >
        {layout !== null &&
          visible.map((itemIndex) => {
            const item = data[itemIndex] as T;
            const intrinsic = itemSize?.(item, itemIndex);

            return (
              <GalleryPage
                key={keys[itemIndex]}
                itemKey={keys[itemIndex] ?? String(itemIndex)}
                info={{ item, index: itemIndex, isActive: itemIndex === index }}
                fitted={intrinsic ? containSize(intrinsic, layout) : undefined}
                renderItem={renderItem}
                state={state}
                onMeasure={handleMeasure}
              />
            );
          })}
      </View>
    </GestureDetector>
  );
}

type GalleryPageProps<T> = {
  itemKey: string;
  info: GalleryRenderItemInfo<T>;
  /** The item's box when its size is known. Otherwise the item sizes itself. */
  fitted: Size | undefined;
  renderItem: (info: GalleryRenderItemInfo<T>) => ReactElement | null;
  state: GalleryState;
  onMeasure: (key: string, size: Size) => void;
};

function GalleryPage<T>({
  itemKey,
  info,
  fitted,
  renderItem,
  state,
  onMeasure,
}: GalleryPageProps<T>) {
  const { index, isActive } = info;

  const pageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: index * pageSize(state) - state.scroll.value }],
  }));

  // Translate, then scale around the center: a content point p lands at
  // p * scale + (x, y), as the zoom math expects.
  const zoomStyle = useAnimatedStyle(() => {
    const zoomed = state.zoomIndex.value === index;
    const pulled = state.index.value === index;

    return {
      transform: [
        { translateX: zoomed ? state.x.value : 0 },
        {
          translateY:
            (zoomed ? state.y.value : 0) + (pulled ? state.pullY.value : 0),
        },
        { scale: zoomed ? state.scale.value : 1 },
      ],
    };
  });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, pageStyle]}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
    >
      <Animated.View style={[styles.zoom, zoomStyle]}>
        <View
          collapsable={false}
          style={fitted}
          onLayout={
            fitted
              ? undefined
              : (event) => {
                  const { width, height } = event.nativeEvent.layout;
                  onMeasure(itemKey, { width, height });
                }
          }
        >
          {renderItem(info)}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  zoom: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
