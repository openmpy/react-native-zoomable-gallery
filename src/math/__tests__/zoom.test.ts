import { describe, expect, it } from '@jest/globals';

import type { Point, ZoomTransform } from '../types';
import {
  clampTransform,
  containSize,
  doubleTapTransform,
  isZoomed,
  pinchTransform,
  resistScale,
  scaleAround,
  splitOverflow,
  translateBounds,
  unresistScale,
} from '../zoom';

const container = { width: 400, height: 800 };
const landscape = { width: 400, height: 300 };
const identity: ZoomTransform = { scale: 1, x: 0, y: 0 };

function expectTransform(actual: ZoomTransform, expected: ZoomTransform) {
  expect(actual.scale).toBeCloseTo(expected.scale);
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.y).toBeCloseTo(expected.y);
}

// Where a content point (relative to the container center) lands on screen,
// in container coordinates.
function project(transform: ZoomTransform, point: Point): Point {
  return {
    x: point.x * transform.scale + transform.x + container.width / 2,
    y: point.y * transform.scale + transform.y + container.height / 2,
  };
}

// The content point (relative to the container center) under a screen point.
function unproject(transform: ZoomTransform, screen: Point): Point {
  return {
    x: (screen.x - container.width / 2 - transform.x) / transform.scale,
    y: (screen.y - container.height / 2 - transform.y) / transform.scale,
  };
}

describe('containSize', () => {
  it('fits a wide photo to the container width', () => {
    expect(containSize({ width: 4000, height: 3000 }, container)).toEqual({
      width: 400,
      height: 300,
    });
  });

  it('fits a tall photo to the container height', () => {
    expect(containSize({ width: 1000, height: 4000 }, container)).toEqual({
      width: 200,
      height: 800,
    });
  });

  it('falls back to the container when the size is unknown', () => {
    expect(containSize({ width: 0, height: 0 }, container)).toEqual(container);
  });
});

describe('translateBounds', () => {
  it('allows no movement while the content fits', () => {
    expect(translateBounds(landscape, container, 1)).toEqual({ x: 0, y: 0 });
  });

  it('allows movement only on axes where the content overflows', () => {
    expect(translateBounds(landscape, container, 2)).toEqual({ x: 200, y: 0 });
    expect(translateBounds(landscape, container, 3)).toEqual({ x: 400, y: 50 });
  });
});

describe('clampTransform', () => {
  it('pulls the content back so no edge comes inside the container', () => {
    expect(
      clampTransform({ scale: 3, x: 1000, y: -100 }, landscape, container)
    ).toEqual({ scale: 3, x: 400, y: -50 });
  });

  it('centers content that fits', () => {
    const result = clampTransform(
      { scale: 1, x: 50, y: -50 },
      landscape,
      container
    );

    expect(Object.is(result.x, 0)).toBe(true);
    expect(Object.is(result.y, 0)).toBe(true);
  });
});

describe('isZoomed', () => {
  it('ignores tiny scale noise around 1', () => {
    expect(isZoomed(1)).toBe(false);
    expect(isZoomed(1.005)).toBe(false);
    expect(isZoomed(1.5)).toBe(true);
  });
});

describe('pinchTransform', () => {
  const base = {
    start: identity,
    startFocal: { x: 200, y: 400 },
    focal: { x: 200, y: 400 },
    scaleChange: 2,
    container,
    maxScale: 4,
  };

  it('zooms around the container center', () => {
    expectTransform(pinchTransform(base), { scale: 2, x: 0, y: 0 });
  });

  it('keeps the point under the fingers in place', () => {
    const cases = [
      { start: identity, startFocal: { x: 300, y: 400 }, scaleChange: 2 },
      { start: identity, startFocal: { x: 60, y: 700 }, scaleChange: 3.5 },
      {
        start: { scale: 2, x: -120, y: 40 },
        startFocal: { x: 250, y: 300 },
        scaleChange: 1.5,
      },
      {
        start: { scale: 3, x: 200, y: -80 },
        startFocal: { x: 100, y: 500 },
        scaleChange: 0.6,
      },
    ];

    for (const { start, startFocal, scaleChange } of cases) {
      const anchor = unproject(start, startFocal);
      const result = pinchTransform({
        ...base,
        start,
        startFocal,
        focal: startFocal,
        scaleChange,
      });
      const landed = project(result, anchor);

      expect(landed.x).toBeCloseTo(startFocal.x);
      expect(landed.y).toBeCloseTo(startFocal.y);
    }
  });

  it('pans by the distance the fingers move', () => {
    const start = { scale: 2, x: 50, y: -30 };
    const result = pinchTransform({
      ...base,
      start,
      startFocal: { x: 100, y: 100 },
      focal: { x: 150, y: 120 },
      scaleChange: 1,
    });

    expectTransform(result, { scale: 2, x: 100, y: -10 });
  });

  it('resists past the scale limits instead of stopping there', () => {
    const over = pinchTransform({ ...base, scaleChange: 6 }).scale;
    const further = pinchTransform({ ...base, scaleChange: 10 }).scale;
    const under = pinchTransform({ ...base, scaleChange: 0.5 }).scale;

    expect(over).toBeGreaterThan(4);
    expect(over).toBeLessThan(6);
    expect(further).toBeGreaterThan(over);
    expect(under).toBeLessThan(1);
    expect(under).toBeGreaterThan(0.5);
  });

  it('carries on from a resisted scale without a jump', () => {
    for (const scale of [0.7, 5]) {
      const start = { scale, x: 0, y: 0 };

      expect(
        pinchTransform({ ...base, start, scaleChange: 1 }).scale
      ).toBeCloseTo(scale);
    }
  });

  it('keeps the anchor in place even when the scale hits a limit', () => {
    const startFocal = { x: 300, y: 200 };
    const anchor = unproject(identity, startFocal);
    const result = pinchTransform({
      ...base,
      startFocal,
      focal: startFocal,
      scaleChange: 10,
    });
    const landed = project(result, anchor);

    expect(landed.x).toBeCloseTo(startFocal.x);
    expect(landed.y).toBeCloseTo(startFocal.y);
  });
});

describe('resistScale', () => {
  it('leaves scales within the limits alone', () => {
    expect(resistScale(1, 4)).toBe(1);
    expect(resistScale(2.5, 4)).toBe(2.5);
    expect(resistScale(4, 4)).toBe(4);
  });

  it('is undone by unresistScale', () => {
    for (const scale of [0.3, 0.9, 1, 3, 4, 7]) {
      expect(unresistScale(resistScale(scale, 4), 4)).toBeCloseTo(scale);
    }
  });
});

describe('scaleAround', () => {
  it('keeps the point under the focal point in place', () => {
    const start = { scale: 5, x: -300, y: 120 };
    const focal = { x: 320, y: 150 };
    const landed = project(
      scaleAround(start, 4, focal, container),
      unproject(start, focal)
    );

    expect(landed.x).toBeCloseTo(focal.x);
    expect(landed.y).toBeCloseTo(focal.y);
  });
});

describe('doubleTapTransform', () => {
  const portrait = { width: 400, height: 800 };

  it('zooms a zoomed-in item back out to fit', () => {
    expect(
      doubleTapTransform({
        current: { scale: 2.5, x: -80, y: 30 },
        focal: { x: 100, y: 100 },
        targetScale: 3,
        content: portrait,
        container,
      })
    ).toEqual(identity);
  });

  it('zooms in around the center when tapped there', () => {
    expectTransform(
      doubleTapTransform({
        current: identity,
        focal: { x: 200, y: 400 },
        targetScale: 3,
        content: portrait,
        container,
      }),
      { scale: 3, x: 0, y: 0 }
    );
  });

  it('keeps the tapped point under the finger when there is room', () => {
    const focal = { x: 300, y: 400 };
    const result = doubleTapTransform({
      current: identity,
      focal,
      targetScale: 2,
      content: portrait,
      container,
    });
    const landed = project(result, unproject(identity, focal));

    expectTransform(result, { scale: 2, x: -100, y: 0 });
    expect(landed.x).toBeCloseTo(focal.x);
  });

  it('stops at the content edge near a corner', () => {
    expectTransform(
      doubleTapTransform({
        current: identity,
        focal: { x: 390, y: 700 },
        targetScale: 3,
        content: landscape,
        container,
      }),
      { scale: 3, x: -380, y: -50 }
    );
  });

  it('zooms toward the nearest edge when the letterbox is tapped', () => {
    expectTransform(
      doubleTapTransform({
        current: identity,
        focal: { x: 200, y: 50 },
        targetScale: 3,
        content: landscape,
        container,
      }),
      { scale: 3, x: 0, y: 50 }
    );
  });
});

describe('splitOverflow', () => {
  it('has no overflow inside the bound', () => {
    expect(splitOverflow(120, 200)).toEqual({ value: 120, overflow: 0 });
  });

  it('passes the part past the bound on as overflow', () => {
    expect(splitOverflow(260, 200)).toEqual({ value: 200, overflow: 60 });
    expect(splitOverflow(-260, 200)).toEqual({ value: -200, overflow: -60 });
  });

  it('passes everything on when the content cannot move', () => {
    expect(splitOverflow(-40, 0)).toEqual({ value: 0, overflow: -40 });
  });
});
