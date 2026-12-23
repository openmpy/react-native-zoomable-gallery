import {
  type ReactNode,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type LayoutChangeEvent, PixelRatio } from 'react-native';
import { scheduleOnUI } from 'react-native-worklets';

import { GalleryPage } from './GalleryPage';
import {
  GallerySurface,
  PullMirror,
  type TrackContent,
  TrackContext,
} from './GallerySurface';
import { clamp } from './math/clamp';
import { DEFAULT_DISMISS_THRESHOLD } from './math/gestures';
import { visiblePages } from './math/paging';
import type { Size } from './math/types';
import { containSize } from './math/zoom';
import {
  clearZoom,
  type GalleryCallbacks,
  goToPage,
  settleZoomTo,
} from './motion';
import {
  DEFAULT_DOUBLE_TAP_SCALE,
  DEFAULT_MAX_SCALE,
  useGalleryState,
} from './state';
import type { GalleryProps } from './types';

// Pages per block of the track. The pages only take new places in it when the
// gallery moves on to another block.
const TRACK_BLOCK = 20;

/** An item that stays where it is on screen while the gallery moves on. */
type HeldItem<T> = {
  item: T;
  key: string;
  index: number;
  page: number;
};

/** What the gallery shows. Item `i` is on page `i - offset`. */
type Position<T> = {
  index: number;
  offset: number;
  /** The key of the current item, or undefined while the list is empty. */
  key: string | undefined;
  /**
   * What is still on screen, or may come back, but is not next to the current
   * item. It keeps its page until the gallery comes to rest.
   */
  held: readonly HeldItem<T>[];
};

const NOTHING_HELD: readonly never[] = [];

function defaultKeyExtractor(_item: unknown, index: number): string {
  return String(index);
}

function clampIndex(index: number, count: number): number {
  return count === 0 ? 0 : clamp(Math.round(index), 0, count - 1);
}

/** Looks around `near` first, because a changed list has mostly moved a little. */
function findKey<T>(
  data: readonly T[],
  keyExtractor: (item: T, index: number) => string,
  key: string,
  near: number
): number {
  for (let distance = 0; distance < data.length; distance++) {
    for (const index of [near - distance, near + distance]) {
      if (
        index >= 0 &&
        index < data.length &&
        keyExtractor(data[index] as T, index) === key
      ) {
        return index;
      }
    }
  }

  return -1;
}

export function Gallery<T>({
  data,
  renderItem,
  keyExtractor = defaultKeyExtractor,
  initialIndex = 0,
  itemSize,
  maxScale = DEFAULT_MAX_SCALE,
  doubleTapScale = DEFAULT_DOUBLE_TAP_SCALE,
  gap: requestedGap = 0,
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
  const state = useGalleryState();
  // On whole pixels, so that a page at rest is not drawn between two of them.
  const gap = PixelRatio.roundToNearestPixel(requestedGap);
  const [layout, setLayout] = useState<Size | null>(null);

  const keyAt = (index: number): string | undefined =>
    index < data.length ? keyExtractor(data[index] as T, index) : undefined;

  const [stored, setPosition] = useState<Position<T>>(() => {
    const index = clampIndex(initialIndex, data.length);

    return {
      index,
      offset: index,
      key: keyAt(index),
      held: NOTHING_HELD,
    };
  });

  // When the list changes, stay on the item that was showing. Working this out
  // during render keeps the wrong item from flashing for a frame. The current
  // item also keeps its page, so nothing on screen moves.
  let position = stored;

  if (keyAt(stored.index) !== stored.key) {
    const found =
      stored.key === undefined
        ? -1
        : findKey(data, keyExtractor, stored.key, stored.index);
    const index = found >= 0 ? found : clampIndex(stored.index, data.length);

    position = {
      index,
      offset: stored.offset + index - stored.index,
      key: keyAt(index),
      held: stored.held.flatMap((item) => {
        const at = findKey(data, keyExtractor, item.key, item.index);

        return at >= 0 && at !== index ? [{ ...item, index: at }] : [];
      }),
    };
    setPosition(position);
  }

  // Where the gallery last moved to. Ahead of `position` until React renders it,
  // and behind it only when a changed list moved the current item.
  const positionRef = useRef(position);
  // A page to slide to once the item on it has been rendered.
  const slideRef = useRef<number | null>(null);
  const layoutRef = useRef<Size | null>(null);
  // Sizes of the items that size themselves.
  const measuredRef = useRef(new Map<string, Size>());
  const props = {
    data,
    keyExtractor,
    itemSize,
    windowSize,
    gap,
    onIndexChange,
    onTap,
    onDismiss,
  };
  const propsRef = useRef(props);
  propsRef.current = props;

  const applyContentSize = useCallback(() => {
    const container = layoutRef.current;
    const { index, key } = positionRef.current;
    const { data: items, itemSize: sizeOf } = propsRef.current;

    if (!container || key === undefined || index >= items.length) {
      return;
    }

    const intrinsic = sizeOf?.(items[index] as T, index);
    const size = intrinsic
      ? containSize(intrinsic, container)
      : (measuredRef.current.get(key) ?? container);

    state.contentWidth.value = size.width;
    state.contentHeight.value = size.height;
  }, [state]);

  const moveTo = useCallback(
    (next: Omit<Position<T>, 'key'>) => {
      const previous = positionRef.current;
      const { data: items, keyExtractor: keyOf } = propsRef.current;

      positionRef.current = {
        ...next,
        key: keyOf(items[next.index] as T, next.index),
      };
      setPosition(positionRef.current);
      applyContentSize();

      if (next.index !== previous.index) {
        propsRef.current.onIndexChange?.(next.index);
      }
    },
    [applyContentSize]
  );

  /**
   * The items on pages `first` to `last` that would be gone from there, or
   * replaced, once item `index` is the current one with `offset`.
   */
  const holdPages = useCallback(
    (
      first: number,
      last: number,
      index: number,
      offset: number
    ): readonly HeldItem<T>[] => {
      const { offset: previousOffset, held } = positionRef.current;
      const {
        data: items,
        keyExtractor: keyOf,
        windowSize: reach,
      } = propsRef.current;
      const currentKey = keyOf(items[index] as T, index);
      const kept: HeldItem<T>[] = [];

      for (let page = first; page <= last; page++) {
        const at = page + previousOffset;
        let entry = held.find((candidate) => candidate.page === page);

        if (!entry && at >= 0 && at < items.length) {
          const item = items[at] as T;

          entry = { item, key: keyOf(item, at), index: at, page };
        }

        if (
          !entry ||
          entry.key === currentKey ||
          page === index - offset ||
          // Rendered on this page anyway, as a neighbour of the current item.
          (entry.index === page + offset &&
            Math.abs(entry.index - index) <= reach)
        ) {
          continue;
        }

        const { key } = entry;

        // Already on screen on another page.
        if (
          !held.some((other) => other.key === key && other.page !== page) &&
          !kept.some((other) => other.key === key)
        ) {
          kept.push(entry);
        }
      }

      return kept.length > 0 ? kept : NOTHING_HELD;
    },
    []
  );

  const callbacks = useMemo<GalleryCallbacks>(
    () => ({
      onPageChange: (page, first, last) => {
        const { data: items, keyExtractor: keyOf } = propsRef.current;
        const { index, offset, held } = positionRef.current;
        const back = held.find((candidate) => candidate.page === page);
        const found = back ? findKey(items, keyOf, back.key, back.index) : -1;
        // Back on an item that was still held: the items around it are its own
        // neighbours again.
        const next = found >= 0 ? found : page + offset;

        if (next === index || next < 0 || next >= items.length) {
          return;
        }

        moveTo({
          index: next,
          offset: next - page,
          held: holdPages(
            Math.min(first, page),
            Math.max(last, page),
            next,
            next - page
          ),
        });
      },
      onSlideCatch: (first, last) => {
        const { index, offset, key } = positionRef.current;

        if (key === undefined || index >= propsRef.current.data.length) {
          return;
        }

        const held = holdPages(first, last, index, offset);

        if (held.length > 0) {
          moveTo({ index, offset, held });
        }
      },
      onPageSettle: () => {
        const { index, offset, held } = positionRef.current;

        if (held.length > 0) {
          moveTo({ index, offset, held: NOTHING_HELD });
        }
      },
      onTap: () => propsRef.current.onTap?.(positionRef.current.index),
      onDismiss: () => propsRef.current.onDismiss?.(),
    }),
    [moveTo, holdPages]
  );

  const dismissEnabled = onDismiss !== undefined;
  const { distance, velocity } = dismissThreshold;

  useEffect(() => {
    state.maxScale.value = maxScale;
    state.doubleTapScale.value = doubleTapScale;
    state.dismissEnabled.value = dismissEnabled;
    state.dismissDistance.value = distance;
    state.dismissVelocity.value = velocity;
  }, [state, maxScale, doubleTapScale, dismissEnabled, distance, velocity]);

  // Runs after the pages took their new places, so both reach the screen
  // together.
  useLayoutEffect(() => {
    if (!layout) {
      return;
    }

    scheduleOnUI(
      (size: Size, space: number) => {
        'worklet';
        const resized =
          state.width.value !== size.width ||
          state.height.value !== size.height;

        state.width.value = size.width;
        state.height.value = size.height;
        state.gap.value = space;
        goToPage(state, callbacks, state.page.value, 0, false);

        if (resized) {
          clearZoom(state, state.page.value);
        }
      },
      layout,
      gap
    );
    applyContentSize();
  }, [state, callbacks, layout, gap, applyContentSize]);

  useEffect(() => {
    applyContentSize();
  }, [applyContentSize, itemSize]);

  const count = data.length;

  useLayoutEffect(() => {
    const previous = positionRef.current;
    const { index, offset, key } = position;

    positionRef.current = position;
    state.firstPage.value = -offset;
    state.lastPage.value = count - 1 - offset;

    if (slideRef.current !== null) {
      scheduleOnUI(
        goToPage,
        state,
        callbacks,
        slideRef.current,
        undefined,
        true
      );
      slideRef.current = null;
    }

    // The gallery moved here itself, so everything has been told already.
    if (position === previous || count === 0) {
      return;
    }

    if (key !== previous.key) {
      // Another item took this page.
      scheduleOnUI(clearZoom, state, index - offset);
    }

    applyContentSize();

    if (index !== previous.index) {
      propsRef.current.onIndexChange?.(index);
    }
  }, [state, callbacks, position, count, applyContentSize]);

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex(target, options) {
        const { data: items, keyExtractor: keyOf } = propsRef.current;
        const { index, offset, key, held } = positionRef.current;
        const container = layoutRef.current;

        if (items.length === 0 || key === undefined) {
          return;
        }

        const next = clampIndex(target, items.length);
        const page = index - offset;

        if (!container || options?.animated === false) {
          // Put the item on the current page. Nothing has to scroll.
          moveTo({ index: next, offset: next - page, held: NOTHING_HELD });
          scheduleOnUI(goToPage, state, callbacks, page, 0, false);

          if (next !== index) {
            scheduleOnUI(clearZoom, state, page);
          }
          return;
        }

        const nextKey = keyOf(items[next] as T, next);
        const beside = next - offset;
        const shown =
          Math.abs(next - index) <= 1 &&
          !held.some((item) => item.page === beside)
            ? beside
            : held.find((item) => item.key === nextKey)?.page;

        if (shown !== undefined) {
          scheduleOnUI(goToPage, state, callbacks, shown, undefined, true);
          return;
        }

        // The items in between are not rendered, so sliding past them would
        // show an empty track. Put the item right after what is on screen, or
        // still to come there, and slide straight to it.
        const visible = visiblePages(
          state.scroll.value,
          container.width + propsRef.current.gap
        );
        const first = Math.min(visible.first, page);
        const last = Math.max(visible.last, page);
        const nextPage = next > index ? last + 1 : first - 1;

        slideRef.current = nextPage;
        moveTo({
          index: next,
          offset: next - nextPage,
          held: holdPages(first, last, next, next - nextPage),
        });
      },
      resetZoom(options) {
        scheduleOnUI((animated: boolean) => {
          'worklet';
          if (animated && state.zoomPage.value === state.page.value) {
            settleZoomTo(state, { scale: 1, x: 0, y: 0 });
          } else {
            clearZoom(state, state.page.value);
          }
        }, options?.animated ?? true);
      },
    }),
    [state, callbacks, moveTo, holdPages]
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const previous = layoutRef.current;

    if (previous?.width === width && previous?.height === height) {
      return;
    }

    layoutRef.current = { width, height };
    setLayout(layoutRef.current);
  }, []);

  const handleMeasure = useCallback(
    (key: string, size: Size) => {
      measuredRef.current.set(key, size);

      if (key === positionRef.current.key) {
        applyContentSize();
      }
    },
    [applyContentSize]
  );

  const content = useMemo<TrackContent | null>(() => {
    if (!layout) {
      return null;
    }

    const { index: current, offset, held } = position;
    const stride = layout.width + gap;
    // Moves in blocks, so that turning a page seldom moves the other pages.
    const margin = windowSize + 1;
    const start =
      Math.floor((current - offset) / TRACK_BLOCK) * TRACK_BLOCK - margin;
    const elements: { page: number; element: ReactNode }[] = [];

    const addPage = (item: T, key: string, index: number, page: number) => {
      const intrinsic = itemSize?.(item, index);
      const fitted = intrinsic ? containSize(intrinsic, layout) : undefined;

      elements.push({
        page,
        element: (
          <GalleryPage
            key={key}
            itemKey={key}
            item={item}
            index={index}
            isActive={index === current}
            page={page}
            left={(page - start) * stride}
            width={layout.width}
            fittedWidth={fitted?.width}
            fittedHeight={fitted?.height}
            renderItem={renderItem}
            state={state}
            onMeasure={handleMeasure}
          />
        ),
      });
    };

    const last = Math.min(data.length - 1, current + windowSize);

    for (
      let index = Math.max(0, current - windowSize);
      index <= last;
      index++
    ) {
      const item = data[index] as T;
      const key = keyExtractor(item, index);
      const page = index - offset;

      if (!held.some((other) => other.page === page || other.key === key)) {
        addPage(item, key, index, page);
      }
    }

    for (const { item, key, index, page } of held) {
      addPage(item, key, index, page);
    }

    // Always in the order of the pages, so that none is taken out and put back.
    elements.sort((a, b) => a.page - b.page);

    return {
      pages: elements.map(({ element }) => element),
      left: start * stride,
      width: (TRACK_BLOCK + 2 * margin) * stride,
    };
  }, [
    layout,
    position,
    data,
    itemSize,
    keyExtractor,
    renderItem,
    gap,
    windowSize,
    state,
    handleMeasure,
  ]);

  return (
    <TrackContext.Provider value={content}>
      <GallerySurface
        state={state}
        callbacks={callbacks}
        onLayout={handleLayout}
        style={style}
        testID={testID}
      />
      {pullOffset && <PullMirror from={state.pullY} to={pullOffset} />}
    </TrackContext.Provider>
  );
}
