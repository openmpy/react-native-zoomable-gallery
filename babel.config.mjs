export default {
  overrides: [
    {
      exclude: /\/node_modules\//,
      presets: ['module:react-native-builder-bob/babel-preset'],
    },
    {
      include: /\/node_modules\//,
      presets: ['module:@react-native/babel-preset'],
    },
  ],
  env: {
    // The published code keeps its worklet directives for the app's own
    // Babel plugin. Only tests run the plugin here.
    test: {
      plugins: ['react-native-worklets/plugin'],
    },
  },
};
