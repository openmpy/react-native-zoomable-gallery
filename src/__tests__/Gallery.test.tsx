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
import { Text } from 'react-native';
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

    // Text > measure view > zoom view > page.
    const page = screen.getByText('b active').parent?.parent?.parent;
    const { transform } = animatedStyle(page) as {
      transform: [{ translateX: number }];
    };

    expect(transform[0].translateX).toBeGreaterThan(0);
    expect(transform[0].translateX).toBeLessThan(WIDTH - 240);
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

describe('taps', () => {
  it('reports a single tap with the current index', async () => {
    const onTap = jest.fn();
    await renderGallery({ onTap, initialIndex: 2 });

    await tap('gallery-tap');

    expect(onTap).toHaveBeenCalledWith(2);
  });
});

describe('data changes', () => {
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
