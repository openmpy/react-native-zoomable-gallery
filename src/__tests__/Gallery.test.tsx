import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { StyleSheet, Text } from 'react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import {
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle, makeMutable } from 'react-native-reanimated';

import { Gallery } from '../Gallery';
import type { GalleryProps, GalleryRef } from '../types';

const WIDTH = 400;
const HEIGHT = 800;

type Props = Partial<GalleryProps<string>>;

// The package types point at the web build, where this helper takes nothing.
const animatedStyle = getAnimatedStyle as unknown as (
  component: unknown
) => Record<string, unknown>;

function element(props: Props) {
  return (
    <GestureHandlerRootView>
      <Gallery
        testID="gallery"
        data={['a', 'b', 'c']}
        keyExtractor={(item) => item}
        renderItem={({ item, isActive }) => (
          <Text>{`${item}${isActive ? ' active' : ''}`}</Text>
        )}
        {...props}
      />
    </GestureHandlerRootView>
  );
}

async function renderGallery(props: Props = {}) {
  const view = await render(element(props));

  await fireEvent(screen.getByTestId('gallery'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: WIDTH, height: HEIGHT } },
  });
  // Layout schedules work on the UI thread, which runs before the first touch.
  await settle();

  return view;
}

async function settle() {
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
}

type Drag = {
  x?: number;
  y?: number;
  velocityX?: number;
  velocityY?: number;
};

// Drags with one finger: activates after a small slop, moves, and lets go.
async function drag({ x = 0, y = 0, velocityX = 0, velocityY = 0 }: Drag) {
  const slopX = Math.sign(x) * Math.min(10, Math.abs(x));
  const slopY = Math.sign(y) * Math.min(10, Math.abs(y));

  await act(async () => {
    fireGestureHandler(getByGestureTestId('gallery-pan'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: slopX, translationY: slopY },
      { translationX: x, translationY: y, velocityX, velocityY },
      {
        state: State.END,
        translationX: x,
        translationY: y,
        velocityX,
        velocityY,
      },
    ]);
  });
  await settle();
}

async function pinch(scale: number) {
  const focal = { focalX: WIDTH / 2, focalY: HEIGHT / 2 };

  await act(async () => {
    fireGestureHandler(getByGestureTestId('gallery-pinch'), [
      { state: State.BEGAN, scale: 1, ...focal },
      { state: State.ACTIVE, scale: 1, ...focal },
      { scale, ...focal },
      { state: State.END, scale, ...focal },
    ]);
  });
  await settle();
}

async function tap(testID: 'gallery-tap' | 'gallery-double-tap') {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(testID), [
      { state: State.BEGAN, x: WIDTH / 2, y: HEIGHT / 2 },
      { state: State.ACTIVE, x: WIDTH / 2, y: HEIGHT / 2 },
      { state: State.END, x: WIDTH / 2, y: HEIGHT / 2 },
    ]);
  });
  await settle();
}

// Like `drag`, but does not wait for what the release sets off.
async function release({ x = 0, y = 0, velocityX = 0, velocityY = 0 }: Drag) {
  await act(async () => {
    fireGestureHandler(getByGestureTestId('gallery-pan'), [
      { state: State.BEGAN, translationX: 0, translationY: 0 },
      { state: State.ACTIVE, translationX: 0, translationY: 0 },
      { translationX: x, translationY: y, velocityX, velocityY },
      {
        state: State.END,
        translationX: x,
        translationY: y,
        velocityX,
        velocityY,
      },
    ]);
  });
}

type Transform = { x: number; y: number; scale: number };

// Text > measure view > zoom view. Items off screen are hidden from
// accessibility, so look them up too.
function zoomOf(label: string): Transform {
  const zoom = screen.getByText(label, { includeHiddenElements: true }).parent
    ?.parent;
  const { transform } = animatedStyle(zoom) as {
    transform: [
      { translateX: number },
      { translateY: number },
      { scale: number },
    ];
  };

  return {
    x: transform[0].translateX,
    y: transform[1].translateY,
    scale: transform[2].scale,
  };
}

// Text > measure view > zoom view > page > track. Where the page is on screen.
function pageOffsetOf(label: string | RegExp): number {
  const page = screen.getByText(label, { includeHiddenElements: true }).parent
    ?.parent?.parent;
  const track = page?.parent;
  const { left } = StyleSheet.flatten(page?.props.style) as { left: number };
  const { left: start, width } = StyleSheet.flatten(track?.props.style) as {
    left: number;
    width: number;
  };

  // Accessibility tools take what sticks out of its parent for off screen.
  expect(left).toBeGreaterThanOrEqual(0);
  expect(left + WIDTH).toBeLessThanOrEqual(width);

  return start + left + trackOf(track).x;
}

function trackOf(track: unknown): { x: number; y: number } {
  const { transform } = animatedStyle(track) as {
    transform: [{ translateX: number }, { translateY: number }];
  };

  return { x: transform[0].translateX, y: transform[1].translateY };
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('rendering', () => {
  it('renders the current item and its neighbours only', async () => {
    await renderGallery({ initialIndex: 1, data: ['a', 'b', 'c', 'd'] });

    expect(
      screen.getByText('b active', { includeHiddenElements: true })
    ).toBeTruthy();
    expect(screen.getByText('a', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('c', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText('d', { includeHiddenElements: true })).toBeNull();
  });

  it('fits items with a known size inside the screen', async () => {
    await renderGallery({ itemSize: () => ({ width: 1000, height: 500 }) });

    const box = screen.getByText('a active').parent;

    expect(box?.props.style).toEqual({ width: WIDTH, height: 200 });
  });

  it('hides off-screen items from screen readers', async () => {
    await renderGallery();

    expect(screen.getByText('a active')).toBeTruthy();
    expect(screen.queryByText('b')).toBeNull();
  });
});

describe('paging', () => {
  it('turns the page after a long drag', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await drag({ x: -250 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.getByText('b active')).toBeTruthy();
  });

  it('slides to the next page instead of jumping', async () => {
    await renderGallery();

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.ACTIVE, translationX: -10 },
        { translationX: -250 },
        { state: State.END, translationX: -250, velocityX: 0 },
      ]);
      jest.advanceTimersByTime(50);
    });

    expect(pageOffsetOf('b active')).toBeGreaterThan(0);
    expect(pageOffsetOf('b active')).toBeLessThan(WIDTH - 240);
  });

  it('springs back after a short, slow drag', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await drag({ x: -150 });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('turns the page on a short, quick swipe', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await drag({ x: -120, velocityX: -1000 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('stays on the first page when dragged past it', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await drag({ x: 300, velocityX: 2000 });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('turns the page on a diagonal swipe instead of dismissing', async () => {
    const onIndexChange = jest.fn();
    const onDismiss = jest.fn();
    await renderGallery({ onIndexChange, onDismiss });

    await drag({ x: -100, y: 123, velocityX: -1000, velocityY: 1230 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('scrolls to an index through the ref', async () => {
    const onIndexChange = jest.fn();
    const ref = createRef<GalleryRef>();
    await renderGallery({ onIndexChange, ref });

    await act(async () => {
      ref.current?.scrollToIndex(2);
    });
    await settle();

    expect(onIndexChange).toHaveBeenCalledWith(2);
  });
});

describe('scrolling to a far index', () => {
  const data = Array.from({ length: 60 }, (_, index) => `item ${index}`);

  it('slides straight there, without the items in between', async () => {
    const onIndexChange = jest.fn();
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, onIndexChange, ref });

    await act(async () => {
      ref.current?.scrollToIndex(30);
    });
    await advance(100);

    // Side by side, whatever the distance between them in the list.
    const leaving = pageOffsetOf('item 0');
    expect(leaving).toBeLessThan(0);
    expect(leaving).toBeGreaterThan(-WIDTH);
    expect(pageOffsetOf('item 30 active')).toBeCloseTo(leaving + WIDTH);
    expect(
      screen.queryByText('item 29', { includeHiddenElements: true })
    ).toBeNull();

    await settle();

    expect(pageOffsetOf('item 30 active')).toBe(0);
    expect(pageOffsetOf('item 29')).toBe(-WIDTH);
    expect(pageOffsetOf('item 31')).toBe(WIDTH);
    expect(
      screen.queryByText('item 0', { includeHiddenElements: true })
    ).toBeNull();
    expect(onIndexChange.mock.calls).toEqual([[30]]);
  });

  it('goes back to the item it left when the slide is dragged back', async () => {
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, initialIndex: 5, ref });

    await act(async () => {
      ref.current?.scrollToIndex(30);
    });
    await advance(60);
    await drag({ x: 200, velocityX: 1000 });

    expect(pageOffsetOf('item 5 active')).toBe(0);
    expect(pageOffsetOf('item 4')).toBe(-WIDTH);
    expect(pageOffsetOf('item 6')).toBe(WIDTH);
  });

  // What is on screen must only ever slide. The offsets are those of the items
  // that show, from left to right.
  const onScreen = () =>
    data
      .filter((item) =>
        screen.queryByText(new RegExp(`^${item}( active)?$`), {
          includeHiddenElements: true,
        })
      )
      .map((item) => ({
        item,
        offset: pageOffsetOf(new RegExp(`^${item}( active)?$`)),
      }))
      .filter(({ offset }) => Math.abs(offset) < WIDTH)
      .sort((a, b) => a.offset - b.offset);

  it('keeps everything on screen when it turns pages faster than it slides', async () => {
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, initialIndex: 5, ref });

    for (const index of [6, 7, 8]) {
      await act(async () => {
        ref.current?.scrollToIndex(index);
      });
      await advance(32);
      expect(onScreen()).toHaveLength(2);
    }

    await settle();
    expect(pageOffsetOf('item 8 active')).toBe(0);
    expect(
      screen.queryByText('item 5', { includeHiddenElements: true })
    ).toBeNull();
  });

  it('does not swap an item on screen when it heads elsewhere in the middle of a slide', async () => {
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, initialIndex: 5, ref });

    await act(async () => {
      ref.current?.scrollToIndex(20);
    });
    await advance(80);
    expect(onScreen().map(({ item }) => item)).toEqual(['item 5', 'item 20']);

    await act(async () => {
      ref.current?.scrollToIndex(10);
    });
    expect(onScreen().map(({ item }) => item)).toEqual(['item 5', 'item 20']);

    await settle();
    expect(pageOffsetOf('item 10 active')).toBe(0);
    expect(pageOffsetOf('item 9')).toBe(-WIDTH);
    expect(pageOffsetOf('item 11')).toBe(WIDTH);
  });

  it('reaches the item next to a far one that it is still sliding to', async () => {
    const onIndexChange = jest.fn();
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, initialIndex: 10, onIndexChange, ref });

    await act(async () => {
      ref.current?.scrollToIndex(22);
    });
    await advance(60);
    await act(async () => {
      ref.current?.scrollToIndex(21);
    });
    await settle();

    expect(pageOffsetOf('item 21 active')).toBe(0);
    expect(pageOffsetOf('item 20')).toBe(-WIDTH);
    expect(pageOffsetOf('item 22')).toBe(WIDTH);
    expect(onIndexChange.mock.calls).toEqual([[22], [21]]);
  });

  it('returns to the item it left when asked to before it is gone', async () => {
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, initialIndex: 5, ref });

    await act(async () => {
      ref.current?.scrollToIndex(20);
    });
    await advance(80);
    await act(async () => {
      ref.current?.scrollToIndex(5);
    });
    expect(onScreen().map(({ item }) => item)).toEqual(['item 5', 'item 20']);

    await settle();
    expect(pageOffsetOf('item 5 active')).toBe(0);
    expect(pageOffsetOf('item 6')).toBe(WIDTH);
  });

  it('keeps the item it leaves when the list changes during the slide', async () => {
    const ref = createRef<GalleryRef>();
    const { rerender } = await renderGallery({ data, initialIndex: 5, ref });

    await act(async () => {
      ref.current?.scrollToIndex(20);
    });
    await advance(80);
    await rerender(element({ data: ['new', ...data], ref }));
    expect(onScreen().map(({ item }) => item)).toEqual(['item 5', 'item 20']);

    await settle();
    expect(pageOffsetOf('item 20 active')).toBe(0);
    expect(pageOffsetOf('item 19')).toBe(-WIDTH);
  });

  it('replaces the item on screen when not animated', async () => {
    const ref = createRef<GalleryRef>();
    await renderGallery({ data, ref });

    await act(async () => {
      ref.current?.scrollToIndex(30, { animated: false });
    });
    await advance(16);

    expect(pageOffsetOf('item 30 active')).toBe(0);
    expect(pageOffsetOf('item 31')).toBe(WIDTH);
  });

  it('keeps items in place through many pages in both directions', async () => {
    await renderGallery({ data, initialIndex: 5 });

    for (let index = 6; index <= 30; index++) {
      await drag({ x: -250, velocityX: -1000 });
      expect(pageOffsetOf(`item ${index} active`)).toBe(0);
    }
    for (let index = 29; index >= 0; index--) {
      await drag({ x: 250, velocityX: 1000 });
      expect(pageOffsetOf(`item ${index} active`)).toBe(0);
    }
  });
});

describe('motion', () => {
  it('turns another page when swiped again in the middle of a slide', async () => {
    await renderGallery();

    await release({ x: -100, velocityX: -1000 });
    await advance(60);
    expect(pageOffsetOf('a')).toBeGreaterThan(-WIDTH);
    await drag({ x: -100, velocityX: -1000 });

    expect(screen.getByText('c active')).toBeTruthy();
  });

  it('carries a short pull on for a moment before it comes back', async () => {
    await renderGallery({ onDismiss: jest.fn() });

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { state: State.ACTIVE, translationX: 0, translationY: 10 },
        { translationX: 0, translationY: 60, velocityY: 700 },
        { state: State.END, translationX: 0, translationY: 60, velocityY: 700 },
      ]);
    });
    const track = screen.getByText('a active').parent?.parent?.parent?.parent;
    const letGo = trackOf(track).y;
    await advance(32);

    expect(trackOf(track).y).toBeGreaterThan(letGo);

    await settle();

    expect(trackOf(track).y).toBe(0);
  });

  it('stops a glide when a finger is put down, without a tap', async () => {
    const onTap = jest.fn();
    await renderGallery({ onTap });
    await tap('gallery-double-tap');

    await release({ x: 20, velocityX: 600 });
    await advance(100);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.FAILED, translationX: 0 },
      ]);
    });
    const { x } = zoomOf('a active');
    await advance(300);

    expect(x).toBeGreaterThan(20);
    expect(zoomOf('a active').x).toBe(x);

    await tap('gallery-tap');
    expect(onTap).not.toHaveBeenCalled();

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.FAILED, translationX: 0 },
      ]);
    });
    await tap('gallery-tap');
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('reports a tap once a glide has come to rest', async () => {
    const onTap = jest.fn();
    await renderGallery({ onTap });
    await tap('gallery-double-tap');

    await drag({ x: 60, velocityX: 600 });
    await advance(3000);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0 },
        { state: State.FAILED, translationX: 0 },
      ]);
    });
    await tap('gallery-tap');

    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it('resists a pinch past the largest scale and returns to it', async () => {
    await renderGallery();
    const focal = { focalX: WIDTH / 2, focalY: HEIGHT / 2 };

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pinch'), [
        { state: State.BEGAN, scale: 1, ...focal },
        { state: State.ACTIVE, scale: 1, ...focal },
        { scale: 8, ...focal },
      ]);
    });
    await advance(16);

    expect(zoomOf('a active').scale).toBeGreaterThan(4);
    expect(zoomOf('a active').scale).toBeLessThan(8);

    await pinch(8);

    expect(zoomOf('a active').scale).toBe(4);
  });
});

describe('pull to dismiss', () => {
  it('dismisses after a long pull', async () => {
    const onDismiss = jest.fn();
    await renderGallery({ onDismiss });

    await drag({ y: 200 });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('dismisses after a quick upward fling', async () => {
    const onDismiss = jest.fn();
    await renderGallery({ onDismiss });

    await drag({ y: -40, velocityY: -1200 });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('cancels when flung back toward the start', async () => {
    const onDismiss = jest.fn();
    await renderGallery({ onDismiss });

    await drag({ y: 200, velocityY: -1200 });

    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('finishes dismissing when a drag starts while the item leaves', async () => {
    const onDismiss = jest.fn();
    await renderGallery({ onDismiss });

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { state: State.ACTIVE, translationX: 0, translationY: 10 },
        { translationX: 0, translationY: 200 },
        { state: State.END, translationX: 0, translationY: 200 },
      ]);
    });
    await advance(50);
    await drag({ y: 30 });

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('lets a short pull finish springing back when a sideways drag starts', async () => {
    await renderGallery({ onDismiss: jest.fn() });

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { state: State.ACTIVE, translationX: 0, translationY: 10 },
        { translationX: 0, translationY: 60 },
        { state: State.END, translationX: 0, translationY: 60 },
      ]);
    });
    await advance(50);
    await drag({ x: -250, velocityX: -1000 });

    expect(screen.getByText('b active')).toBeTruthy();
    expect(zoomOf('a').y).toBe(0);
    expect(zoomOf('b active').y).toBe(0);
  });

  // Gesture Handler on Android measures the pan from where it activates, so the
  // translation is zero there and only the velocity shows the direction.
  it('dismisses after a pull that activates without translation', async () => {
    const onDismiss = jest.fn();
    await renderGallery({ onDismiss });

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        {
          state: State.ACTIVE,
          translationX: 0,
          translationY: 0,
          velocityX: 40,
          velocityY: 600,
        },
        { translationX: 10, translationY: 200, velocityX: 0, velocityY: 0 },
        {
          state: State.END,
          translationX: 10,
          translationY: 200,
          velocityX: 0,
          velocityY: 0,
        },
      ]);
    });
    await settle();

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('turns the page after a swipe that activates without translation', async () => {
    const onDismiss = jest.fn();
    const onIndexChange = jest.fn();
    await renderGallery({ onDismiss, onIndexChange });

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        {
          state: State.ACTIVE,
          translationX: 0,
          translationY: 0,
          velocityX: -600,
          velocityY: 60,
        },
        { translationX: -250, translationY: 20, velocityX: -1000 },
        {
          state: State.END,
          translationX: -250,
          translationY: 20,
          velocityX: -1000,
          velocityY: 0,
        },
      ]);
    });
    await settle();

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('does nothing on a vertical drag when dismissing is off', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await drag({ y: 300, velocityY: 2000 });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('mirrors the pull into pullOffset', async () => {
    const pullOffset = makeMutable(0);
    await renderGallery({ onDismiss: jest.fn(), pullOffset });

    await drag({ y: 200 });

    // A dismissed item leaves the screen in the pull direction.
    expect(pullOffset.value).toBe(HEIGHT);
  });

  it('brings pullOffset back to zero after a short pull', async () => {
    const pullOffset = makeMutable(0);
    await renderGallery({ onDismiss: jest.fn(), pullOffset });

    await drag({ y: -60 });

    expect(pullOffset.value).toBe(0);
  });
});

describe('zoom', () => {
  it('pans a zoomed item instead of turning the page', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await tap('gallery-double-tap');
    await drag({ x: -250 });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('turns the page when a zoomed item is dragged past its edge', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await tap('gallery-double-tap');
    // At 2.5x a 400pt wide item can move 300pt each way.
    await drag({ x: -400, velocityX: -1000 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('zooms back out on a second double tap', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await tap('gallery-double-tap');
    await tap('gallery-double-tap');
    await drag({ x: -250 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('pans after a pinch zooms in', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await pinch(2);
    await drag({ x: -150 });

    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('springs back to fit after pinching below it', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await pinch(0.5);
    await drag({ x: -250 });

    expect(onIndexChange).toHaveBeenCalledWith(1);
  });

  it('snaps a barely zoomed pinch back to fit', async () => {
    await renderGallery();

    await pinch(1.005);

    const zoom = screen.getByText('a active').parent?.parent;
    const { transform } = animatedStyle(zoom) as {
      transform: [unknown, unknown, { scale: number }];
    };

    expect(transform[2].scale).toBe(1);
  });

  it('resets the zoom when the page changes', async () => {
    const onIndexChange = jest.fn();
    await renderGallery({ onIndexChange });

    await tap('gallery-double-tap');
    await drag({ x: -400, velocityX: -1000 });
    await drag({ x: -250 });

    expect(onIndexChange).toHaveBeenLastCalledWith(2);
  });
});

describe('continuity', () => {
  it('keeps the content under the finger that stays when one lifts', async () => {
    await renderGallery();

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pinch'), [
        { state: State.BEGAN, scale: 1, focalX: 200, focalY: 400 },
        { state: State.ACTIVE, scale: 1, focalX: 200, focalY: 400 },
        { scale: 2, focalX: 200, focalY: 400, numberOfPointers: 2 },
        // The focal point moves to the finger that is left.
        { scale: 2, focalX: 100, focalY: 300, numberOfPointers: 1 },
        { scale: 2, focalX: 110, focalY: 300, numberOfPointers: 1 },
        { state: State.END, scale: 2, focalX: 110, focalY: 300 },
      ]);
    });
    await settle();

    expect(zoomOf('a active')).toEqual({ x: 10, y: 0, scale: 2 });
  });

  it('holds a zoomed item where it is when a drag catches it past its edge', async () => {
    await renderGallery();
    await tap('gallery-double-tap');

    // Zooms out to 2x, where the item may move 200pt, while moving it 250pt.
    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pinch'), [
        { state: State.BEGAN, scale: 1, focalX: 200, focalY: 400 },
        { state: State.ACTIVE, scale: 1, focalX: 200, focalY: 400 },
        { scale: 0.8, focalX: 450, focalY: 400 },
        { state: State.END, scale: 0.8, focalX: 450, focalY: 400 },
      ]);
    });
    // Catch it while it springs back.
    await advance(50);
    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { state: State.ACTIVE, translationX: 0, translationY: 0 },
        { translationX: 0, translationY: 0 },
        { state: State.END, translationX: 0, translationY: 0 },
      ]);
    });
    await advance(16);

    expect(pageOffsetOf('a active')).toBe(0);
    expect(zoomOf('a active').x).toBeGreaterThan(200);
  });

  it('stops a flung zoomed item at its edge instead of past it', async () => {
    await renderGallery();
    await tap('gallery-double-tap');

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationY: 0 },
        { state: State.ACTIVE, translationY: 10 },
        { translationY: 100, velocityY: 20000 },
        { state: State.END, translationY: 100, velocityY: 20000 },
      ]);
    });

    // At 2.5x an 800pt tall item may move 600pt.
    let furthest = 0;
    for (let frame = 0; frame < 120; frame++) {
      await advance(16);
      furthest = Math.max(furthest, zoomOf('a active').y);
    }

    expect(furthest).toBe(600);
  });

  it('does not move a zoomed item along an axis it fits on', async () => {
    await renderGallery({ itemSize: () => ({ width: 400, height: 200 }) });
    await tap('gallery-double-tap');

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pan'), [
        { state: State.BEGAN, translationX: 0, translationY: 0 },
        { state: State.ACTIVE, translationX: -10, translationY: 10 },
        { translationX: -50, translationY: 80 },
        { state: State.END, translationX: -50, translationY: 80 },
      ]);
    });
    await advance(16);

    expect(zoomOf('a active').y).toBe(0);
  });

  it('lets an item finish springing back to fit when a drag starts', async () => {
    await renderGallery();

    await act(async () => {
      fireGestureHandler(getByGestureTestId('gallery-pinch'), [
        { state: State.BEGAN, scale: 1, focalX: 200, focalY: 400 },
        { state: State.ACTIVE, scale: 1, focalX: 200, focalY: 400 },
        { scale: 0.5, focalX: 300, focalY: 500 },
        { state: State.END, scale: 0.5, focalX: 300, focalY: 500 },
      ]);
    });
    await advance(50);
    await drag({ x: -30 });

    expect(zoomOf('a active')).toEqual({ x: 0, y: 0, scale: 1 });
  });

  describe('when a drag catches the slide away from a zoomed item', () => {
    async function leaveZoomedItemAndCatch() {
      await renderGallery();
      await tap('gallery-double-tap');

      // Drags past the edge of the zoomed item on to the next one.
      await act(async () => {
        fireGestureHandler(getByGestureTestId('gallery-pan'), [
          { state: State.BEGAN, translationX: 0 },
          { state: State.ACTIVE, translationX: -10 },
          { translationX: -600, velocityX: -800 },
          { state: State.END, translationX: -600, velocityX: -800 },
        ]);
      });
      await advance(60);
      // The item is still partly on screen.
      expect(pageOffsetOf('a')).toBeGreaterThan(-WIDTH);
    }

    it('keeps the zoom of the item sliding away', async () => {
      await leaveZoomedItemAndCatch();

      await act(async () => {
        fireGestureHandler(getByGestureTestId('gallery-pan'), [
          { state: State.BEGAN, translationX: 0 },
          { state: State.ACTIVE, translationX: 0 },
        ]);
      });
      await advance(16);

      expect(zoomOf('a').scale).toBe(2.5);
    });

    it('resets the zoom once the item has left', async () => {
      await leaveZoomedItemAndCatch();
      await drag({});

      expect(screen.getByText('b active')).toBeTruthy();
      expect(zoomOf('a').scale).toBe(1);
      expect(zoomOf('b active')).toEqual({ x: 0, y: 0, scale: 1 });
    });

    it('is still zoomed when the drag goes back to it', async () => {
      await leaveZoomedItemAndCatch();
      await drag({ x: 300, velocityX: 800 });

      expect(screen.getByText('a active')).toBeTruthy();
      expect(zoomOf('a active').scale).toBe(2.5);
    });

    it('keeps its zoom when the next item is zoomed before it has left', async () => {
      await leaveZoomedItemAndCatch();
      const left = zoomOf('a');

      await act(async () => {
        fireGestureHandler(getByGestureTestId('gallery-double-tap'), [
          { state: State.BEGAN, x: WIDTH / 2, y: HEIGHT / 2 },
          { state: State.ACTIVE, x: WIDTH / 2, y: HEIGHT / 2 },
          { state: State.END, x: WIDTH / 2, y: HEIGHT / 2 },
        ]);
      });
      await advance(32);

      expect(pageOffsetOf('a')).toBeGreaterThan(-WIDTH);
      expect(zoomOf('a')).toEqual(left);
      expect(zoomOf('b active').scale).toBeGreaterThan(1);

      await settle();
      expect(zoomOf('a').scale).toBe(1);
      expect(zoomOf('b active').scale).toBe(2.5);
    });
  });
});

describe('taps', () => {
  it('reports a single tap with the current index', async () => {
    const onTap = jest.fn();
    await renderGallery({ onTap, initialIndex: 2 });

    await tap('gallery-tap');

    expect(onTap).toHaveBeenCalledWith(2);
  });
});

describe('rendering again', () => {
  it('leaves the items alone when nothing about them changed', async () => {
    const data = ['a', 'b', 'c'];
    const keyExtractor = (item: string) => item;
    const renderItem = jest.fn(({ item }: { item: string }) => (
      <Text>{item}</Text>
    ));
    const view = await renderGallery({ data, keyExtractor, renderItem });
    renderItem.mockClear();

    await view.rerender(
      element({ data, keyExtractor, renderItem, onTap: () => {} })
    );

    expect(renderItem).not.toHaveBeenCalled();
  });

  it('renders only what a page turn changes', async () => {
    const data = ['a', 'b', 'c', 'd', 'e', 'f'];
    const renderItem = jest.fn(({ item }: { item: string }) => (
      <Text>{item}</Text>
    ));
    await renderGallery({ data, renderItem, initialIndex: 1 });
    renderItem.mockClear();

    await drag({ x: -250, velocityX: -1000 });

    // The item that left, the one that arrived and the new neighbour.
    expect(renderItem.mock.calls.map(([info]) => info.item)).toEqual([
      'b',
      'c',
      'd',
    ]);
  });
});

describe('data changes', () => {
  it('does not move the screen when the list changes during a slide', async () => {
    const view = await renderGallery({ initialIndex: 1 });

    await release({ x: -100, velocityX: -1000 });
    await advance(60);
    const before = pageOffsetOf('c active');
    await view.rerender(element({ data: ['y', 'z', 'a', 'b', 'c'] }));

    expect(before).toBeGreaterThan(0);
    expect(pageOffsetOf('c active')).toBe(before);

    await settle();
    expect(pageOffsetOf('c active')).toBe(0);
  });

  it('stays on the same item when items are added before it', async () => {
    const onIndexChange = jest.fn();
    const view = await renderGallery({ onIndexChange, initialIndex: 1 });

    await view.rerender(element({ onIndexChange, data: ['z', 'a', 'b', 'c'] }));

    expect(onIndexChange).toHaveBeenCalledWith(2);
    expect(screen.getByText('b active')).toBeTruthy();
  });

  it('ignores gestures while the list is empty', async () => {
    const onIndexChange = jest.fn();
    const onTap = jest.fn();
    const view = await renderGallery({ onIndexChange, onTap, data: [] });

    await drag({ x: -250, velocityX: -1000 });
    await tap('gallery-tap');

    expect(onIndexChange).not.toHaveBeenCalled();
    expect(onTap).not.toHaveBeenCalled();

    await view.rerender(element({ onIndexChange, onTap, data: ['a', 'b'] }));
    await drag({ x: -250 });

    expect(screen.getByText('b active')).toBeTruthy();
  });

  it('moves to the nearest index when the current item is removed', async () => {
    const onIndexChange = jest.fn();
    const view = await renderGallery({ onIndexChange, initialIndex: 2 });

    await view.rerender(element({ onIndexChange, data: ['a', 'b'] }));

    expect(onIndexChange).toHaveBeenCalledWith(1);
    expect(screen.getByText('b active')).toBeTruthy();
  });
});
