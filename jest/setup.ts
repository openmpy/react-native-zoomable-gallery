import 'react-native-gesture-handler/jestSetup';

import { jest } from '@jest/globals';
import { setUpTests } from 'react-native-reanimated';

// Worklets runs its web build under Jest, which has no UI runtime for Gesture
// Handler to bind to.
jest.mock(
  'react-native-gesture-handler/lib/module/handlers/gestures/installUIRuntimeBindings',
  () => ({ installUIRuntimeBindings: () => {} })
);

setUpTests();
