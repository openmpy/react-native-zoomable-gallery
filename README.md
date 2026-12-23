# react-native-zoomable-gallery

A zoomable, swipeable photo gallery for React Native with pinch, double-tap and pull-to-dismiss.

| iOS | Android |
| --- | --- |
| <img src="https://raw.githubusercontent.com/openmpy/react-native-zoomable-gallery/main/.github/assets/demo-ios.webp" width="300" alt="The example app on iOS: swiping between photos, double-tap zoom, pinch zoom, swiping on from the edge of a zoomed photo and pulling down to dismiss" /> | <img src="https://raw.githubusercontent.com/openmpy/react-native-zoomable-gallery/main/.github/assets/demo-android.webp" width="300" alt="The same gestures in the example app on Android" /> |

## Features

- Swipe between photos without a `FlatList`, with velocity-aware paging
- Pinch and double-tap zoom, with separate limits for each
- Swipe to the next photo from the edge of a zoomed photo
- Pull up or down to dismiss, handled end to end by the gallery
- Every motion carries on from the speed the finger let go at, and looks the same at 60 Hz and 120 Hz
- Keeps the current photo when `data` changes
- One view update per frame while swiping, and the same cost for 10 photos or 10,000
- Built on React Native Gesture Handler 3 and Reanimated 4, with no native code

## Requirements

- React Native New Architecture
- `react-native-reanimated` 4, `react-native-worklets` 0.5 or later, `react-native-gesture-handler` 3

## Installation

```sh
npm install react-native-zoomable-gallery
```

Install the peer dependencies if your app does not have them yet. With Expo:

```sh
npx expo install react-native-gesture-handler react-native-reanimated react-native-worklets
```

Then follow the setup guides of [Reanimated](https://docs.swmansion.com/react-native-reanimated/docs/fundamentals/getting-started) and [Gesture Handler](https://docs.swmansion.com/react-native-gesture-handler/docs/fundamentals/installation).

## Usage

```tsx
import { Image } from 'react-native';
import { Gallery } from 'react-native-zoomable-gallery';

type Photo = { uri: string; width: number; height: number };

function PhotoViewer({ photos, onClose }: { photos: Photo[]; onClose: () => void }) {
  return (
    <Gallery
      data={photos}
      keyExtractor={(photo) => photo.uri}
      itemSize={(photo) => ({ width: photo.width, height: photo.height })}
      renderItem={({ item }) => (
        <Image source={{ uri: item.uri }} style={{ width: '100%', height: '100%' }} />
      )}
      onDismiss={onClose}
    />
  );
}
```

The gallery fills its parent. Wrap your app in `GestureHandlerRootView`, and wrap the content of a `Modal` in one too, because a modal is a separate native root.

### Sizing items

Zooming needs to know how large each item is on screen.

- **Pass `itemSize`** when you know an item's intrinsic size, such as a photo's pixel size. The gallery fits it inside the screen and renders the item in a box of that size, so the item can fill the box with `width: '100%'` and `height: '100%'`.
- **Otherwise**, give the item its own size. The gallery measures it. An item that fills the screen this way can be panned into its empty margins when zoomed.

### Rendering less

The gallery renders the current item and its neighbours, and an item renders again only when its `item`, `index`, `isActive`, size or `renderItem` changes. Keep `renderItem` stable, with `useCallback` or by defining it outside the component, so that state changes in the parent, such as a page counter, do not render the photos again. Keep `keyExtractor` and `itemSize` stable too.

### Fading a backdrop while pulling

```tsx
const pullOffset = useSharedValue(0);
const backdropStyle = useAnimatedStyle(() => ({
  opacity: interpolate(Math.abs(pullOffset.value), [0, 300], [1, 0], Extrapolation.CLAMP),
}));

<Gallery pullOffset={pullOffset} onDismiss={onClose} /* ... */ />;
```

## Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `data` | `readonly T[]` | required | The items to show. |
| `renderItem` | `({ item, index, isActive }) => ReactElement` | required | Renders an item. `isActive` is true for the item on screen. |
| `keyExtractor` | `(item, index) => string` | index | A stable key. The gallery uses it to stay on the current item when `data` changes. |
| `initialIndex` | `number` | `0` | The item to show first. Read once, on mount. |
| `itemSize` | `(item, index) => Size \| undefined` | | The intrinsic size of an item. See [Sizing items](#sizing-items). |
| `maxScale` | `number` | `4` | The largest scale a pinch can reach. |
| `doubleTapScale` | `number` | `2.5` | The scale a double tap zooms in to. |
| `gap` | `number` | `0` | Space between items, in points, rounded to whole pixels. |
| `windowSize` | `number` | `1` | How many items to keep rendered on each side of the current one. |
| `onIndexChange` | `(index) => void` | | Called when the current item changes. |
| `onTap` | `(index) => void` | | Called on a single tap, after a double tap has had time to fail. A tap that stops a gliding photo does not count. |
| `onDismiss` | `() => void` | | Called once a pull has dismissed the item and it has left the screen. Hide or unmount the gallery here. Pull to dismiss is off without it. |
| `dismissThreshold` | `{ distance, velocity }` | `{ distance: 120, velocity: 800 }` | How far, in points, or how fast, in points per second, a pull must go to dismiss. A fast fling back toward the start cancels. |
| `pullOffset` | `SharedValue<number>` | | Receives the current pull distance. |
| `style` | `StyleProp<ViewStyle>` | | Style for the container. |
| `testID` | `string` | | Test ID for the container. |

## Ref

```tsx
const gallery = useRef<GalleryRef>(null);

gallery.current?.scrollToIndex(3, { animated: true });
gallery.current?.resetZoom();
```

An animated `scrollToIndex` to a far item slides straight to it, without passing the items in between.

## Contributing

- [Development workflow](CONTRIBUTING.md#development-workflow)
- [Sending a pull request](CONTRIBUTING.md#sending-a-pull-request)
- [Code of conduct](CODE_OF_CONDUCT.md)

## License

MIT
