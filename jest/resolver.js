// Reanimated and Worklets need their own resolver in Jest, and React Native's
// preset needs its own too. Run Reanimated's first and hand the rest to React
// Native's.
const reanimatedResolver = require('react-native-reanimated/jest/resolver');
const reactNativeResolver = require('@react-native/jest-preset/jest/resolver');

module.exports = (request, options) =>
  reanimatedResolver(request, {
    ...options,
    defaultResolver: (nextRequest, nextOptions) =>
      reactNativeResolver(nextRequest, {
        ...nextOptions,
        defaultResolver: options.defaultResolver,
      }),
  });
