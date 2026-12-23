import { type AnimationObject, defineAnimation } from 'react-native-reanimated';

import { settleStart, settleStep } from './math/motion';

// A third of a pixel on a dense screen: close enough to stop without a jump.
const REST_DISTANCE = 0.1;
// A stalled frame slows the motion down rather than skipping part of it.
const MAX_FRAME = 64;

export type SettleConfig = {
  /** How quickly the value comes to rest, in 1/s. */
  rate: number;
  /**
   * The speed to start at, in either direction. Left out, the animation carries
   * on at the speed of the one it replaces.
   */
  velocity?: number;
  /** How close to the target counts as being there. */
  rest?: number;
};

type SettleAnimation = AnimationObject<number> & {
  velocity: number;
  rate: number;
  lastTimestamp: number;
};

/**
 * Brings a value to rest at `target` without passing it. Unlike `withSpring`,
 * which drops any speed away from the target, it always starts at the speed the
 * value already has, so nothing stops dead when a finger lets go.
 */
export function withSettle(
  target: number,
  config: SettleConfig,
  callback?: (finished?: boolean) => void
): number {
  'worklet';
  const rest = config.rest ?? REST_DISTANCE;

  const animation = defineAnimation<SettleAnimation>(
    target as unknown as SettleAnimation,
    () => {
      'worklet';
      return {
        toValue: target,
        // Set by `onStart`. Reanimated skips an animation whose `current` equals
        // the value it is assigned to.
        current: undefined,
        velocity: 0,
        rate: config.rate,
        lastTimestamp: 0,
        callback,
        onStart: (
          next: SettleAnimation,
          value: number,
          now: number,
          previous?: Partial<SettleAnimation> | null
        ) => {
          const start = settleStart(
            value - target,
            config.velocity ?? previous?.velocity ?? 0,
            config.rate
          );

          next.current = value;
          next.velocity = start.velocity;
          next.rate = start.rate;
          next.lastTimestamp = now;
        },
        onFrame: (current: SettleAnimation, now: number) => {
          const elapsed = Math.min(
            Math.max(now - current.lastTimestamp, 0),
            MAX_FRAME
          );
          const { offset, velocity } = settleStep(
            {
              offset: (current.current as number) - target,
              velocity: current.velocity,
            },
            current.rate,
            elapsed / 1000
          );

          current.lastTimestamp = now;

          // Done once the next moment would not move it visibly either.
          if (
            Math.abs(offset) < rest &&
            Math.abs(velocity) < rest * current.rate
          ) {
            current.current = target;
            current.velocity = 0;
            return true;
          }

          current.current = target + offset;
          current.velocity = velocity;
          return false;
        },
      };
    }
  );

  // Like the built-in animations, it is assigned to a shared value as a number.
  return animation as unknown as number;
}
