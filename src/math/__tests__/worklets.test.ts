import { describe, expect, it } from '@jest/globals';

import * as clampModule from '../clamp';
import * as gesturesModule from '../gestures';
import * as motionModule from '../motion';
import * as pagingModule from '../paging';
import * as zoomModule from '../zoom';

type Worklet = ((...args: never[]) => unknown) & {
  __initData?: { code: string };
  __closure?: unknown[];
};

/**
 * Runs a worklet the way the UI runtime does: from its compiled code, with
 * nothing in scope but what the worklet plugin captured. Jest otherwise runs
 * worklets as plain functions, where module scope hides a missed capture.
 */
function onUIRuntime(worklet: Worklet): (...args: unknown[]) => unknown {
  if (!worklet.__initData) {
    throw new Error(`${worklet.name} is not a worklet`);
  }

  // eslint-disable-next-line no-new-func
  const compiled = new Function(`return ${worklet.__initData.code}`)() as (
    ...args: unknown[]
  ) => unknown;
  const closure = (worklet.__closure ?? []).map((value) =>
    typeof value === 'function' ? onUIRuntime(value as Worklet) : value
  );

  return (...args) => compiled.apply({ __closure: closure }, args);
}

const modules = {
  clamp: clampModule,
  gestures: gesturesModule,
  motion: motionModule,
  paging: pagingModule,
  zoom: zoomModule,
};

describe('math worklets', () => {
  it.each(Object.entries(modules))(
    'marks every function in %s as a worklet',
    (_name, module) => {
      for (const value of Object.values(module)) {
        if (typeof value === 'function') {
          expect((value as Worklet).__initData).toBeDefined();
        }
      }
    }
  );

  const container = { width: 400, height: 800 };
  const content = { width: 400, height: 200 };
  const cases: [string, Worklet, unknown[]][] = [
    ['clamp', clampModule.clamp, [5, 0, 3]],
    ['clampSymmetric', clampModule.clampSymmetric, [-50, 20]],
    ['rubberband', clampModule.rubberband, [500, 0, 400, 400]],
    ['unrubberband', clampModule.unrubberband, [500, 0, 400, 400]],
    ['rubberbandSpeed', clampModule.rubberbandSpeed, [500, 0, 400, 400]],
    ['detectAxis', gesturesModule.detectAxis, [10, 20]],
    ['detectAxis with a ratio', gesturesModule.detectAxis, [10, 20, 3]],
    ['panAxis', gesturesModule.panAxis, [0, 0, 40, 600]],
    ['shouldDismiss', gesturesModule.shouldDismiss, [200, 0]],
    [
      'shouldDismiss with a threshold',
      gesturesModule.shouldDismiss,
      [200, 0, { distance: 300, velocity: 800 }],
    ],
    ['dismissDirection', gesturesModule.dismissDirection, [0, -100]],
    ['visiblePages', pagingModule.visiblePages, [420, 400]],
    [
      'selectPage',
      pagingModule.selectPage,
      [
        {
          offset: 120,
          velocity: 1000,
          page: 0,
          pageSize: 400,
          first: 0,
          last: 2,
        },
      ],
    ],
    [
      'containSize',
      zoomModule.containSize,
      [{ width: 1000, height: 500 }, container],
    ],
    ['translateBounds', zoomModule.translateBounds, [content, container, 2.5]],
    [
      'clampTransform',
      zoomModule.clampTransform,
      [{ scale: 2.5, x: 900, y: 10 }, content, container],
    ],
    ['settleStart', motionModule.settleStart, [200, -9000, 18]],
    [
      'settleStep',
      motionModule.settleStep,
      [{ offset: 200, velocity: -900 }, 18, 0.016],
    ],
    ['flingTarget', motionModule.flingTarget, [100, 3000, 300]],
    ['exitMotion', motionModule.exitMotion, [600, 1500, 220]],
    ['exitProgress', motionModule.exitProgress, [0.5, 0.3]],
    ['resistScale', zoomModule.resistScale, [6, 4]],
    ['unresistScale', zoomModule.unresistScale, [0.8, 4]],
    [
      'scaleAround',
      zoomModule.scaleAround,
      [{ scale: 2, x: 0, y: 0 }, 1, { x: 100, y: 300 }, container],
    ],
    ['isZoomed', zoomModule.isZoomed, [1.5]],
    [
      'pinchTransform',
      zoomModule.pinchTransform,
      [
        {
          start: { scale: 1, x: 0, y: 0 },
          startFocal: { x: 100, y: 300 },
          focal: { x: 120, y: 320 },
          scaleChange: 2,
          container,
          maxScale: 4,
        },
      ],
    ],
    [
      'doubleTapTransform',
      zoomModule.doubleTapTransform,
      [
        {
          current: { scale: 1, x: 0, y: 0 },
          focal: { x: 100, y: 400 },
          targetScale: 2.5,
          content,
          container,
        },
      ],
    ],
    ['splitOverflow', zoomModule.splitOverflow, [350, 300]],
  ];

  it.each(cases)(
    'runs %s with only its captured values',
    (_name, worklet, args) => {
      const direct = (worklet as (...input: unknown[]) => unknown)(...args);

      expect(onUIRuntime(worklet)(...args)).toEqual(direct);
    }
  );
});
