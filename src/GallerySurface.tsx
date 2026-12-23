import { createContext, memo, type ReactNode, useContext } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
} from 'react-native-reanimated';

import type { GalleryCallbacks } from './motion';
import type { GalleryState } from './state';
import { useGalleryGesture } from './useGalleryGesture';

export type TrackContent = {
  /** The rendered pages, placed from the left edge of the track. */
  pages: ReactNode;
  /**
   * The stretch of the track that holds them. Pages that stuck out of it would
   * still be drawn, but accessibility tools would take them for off screen.
   */
  left: number;
  width: number;
};

/**
 * What is on the track. It goes through a context so that turning a page renders
 * the track alone, and not the gesture detector around it.
 */
export const TrackContext = createContext<TrackContent | null>(null);

type GallerySurfaceProps = {
  state: GalleryState;
  callbacks: GalleryCallbacks;
  onLayout: (event: LayoutChangeEvent) => void;
  style: StyleProp<ViewStyle>;
  testID: string | undefined;
};

function Surface({
  state,
  callbacks,
  onLayout,
  style,
  testID,
}: GallerySurfaceProps) {
  const gesture = useGalleryGesture(state, callbacks);

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.root, style]} testID={testID} onLayout={onLayout}>
        <GalleryTrack scroll={state.scroll} pullY={state.pullY} />
      </View>
    </GestureDetector>
  );
}

export const GallerySurface = memo(Surface);

type GalleryTrackProps = {
  scroll: SharedValue<number>;
  pullY: SharedValue<number>;
};

/** Moves every page at once, so sliding costs one style update per frame. */
function GalleryTrack({ scroll, pullY }: GalleryTrackProps) {
  const content = useContext(TrackContext);
  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -scroll.value }, { translateY: pullY.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.track,
        content && { left: content.left, width: content.width },
        trackStyle,
      ]}
    >
      {content?.pages}
    </Animated.View>
  );
}

type PullMirrorProps = {
  from: SharedValue<number>;
  to: SharedValue<number>;
};

export function PullMirror({ from, to }: PullMirrorProps) {
  useAnimatedReaction(
    () => from.value,
    (value) => {
      to.value = value;
    }
  );

  return null;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
  },
  track: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
});
