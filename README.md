# react-native-zoomable-gallery

A zoomable, swipeable photo gallery for React Native with pinch, double-tap and pull-to-dismiss.

> **Work in progress.** This package is not published yet and the API may change.

## Planned features

- Swipe between photos without a `FlatList`, with velocity-aware paging
- Pinch and double-tap zoom, with separate limits for each
- Swipe to the next photo from the edge of a zoomed photo
- Pull up or down to dismiss, handled end to end by the gallery
- Keeps the current photo when `data` changes
- Built on React Native Gesture Handler 3 and Reanimated 4, with no native code

## Requirements

- React Native New Architecture
- `react-native-reanimated` 4, `react-native-worklets` 0.5 or later, `react-native-gesture-handler` 3

## Contributing

- [Development workflow](CONTRIBUTING.md#development-workflow)
- [Sending a pull request](CONTRIBUTING.md#sending-a-pull-request)
- [Code of conduct](CODE_OF_CONDUCT.md)

## License

MIT
