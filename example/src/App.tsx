import { useCallback, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import {
  Gallery,
  type GalleryRenderItemInfo,
} from 'react-native-zoomable-gallery';

type Photo = { kind: 'photo'; id: string; width: number; height: number };
type Card = { kind: 'card'; id: string };
type Item = Photo | Card;

const COLUMNS = 3;

function photo(id: number, width: number, height: number): Photo {
  return { kind: 'photo', id: String(id), width, height };
}

const INITIAL_ITEMS: Item[] = [
  photo(10, 1500, 1000),
  photo(1015, 1000, 1500),
  photo(1016, 1200, 1200),
  photo(1018, 2000, 900),
  // Not a photo: checks that buttons inside an item still get taps.
  { kind: 'card', id: 'card' },
  photo(1020, 900, 1600),
  photo(1024, 1400, 1000),
  photo(1025, 1000, 1300),
  photo(1035, 1600, 900),
  photo(1039, 1100, 1100),
  photo(1043, 1000, 1500),
  photo(1047, 1500, 1000),
];

// Picsum ids that are not in the initial list, used by "Add before".
const EXTRA_IDS = [1050, 1053, 1056, 1059, 1062, 1067, 1069, 1074];

function photoUri(item: Photo, width: number, height: number) {
  return `https://picsum.photos/id/${item.id}/${width}/${height}`;
}

export default function App() {
  const [items, setItems] = useState(INITIAL_ITEMS);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  const thumb = width / COLUMNS;

  const close = useCallback(() => setOpenAt(null), []);

  const addBefore = useCallback(() => {
    setItems((current) => {
      const used = new Set(current.map((item) => item.id));
      const id = EXTRA_IDS.find((extra) => !used.has(String(extra)));
      return id === undefined ? current : [photo(id, 1200, 900), ...current];
    });
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        numColumns={COLUMNS}
        contentContainerStyle={styles.grid}
        ListHeaderComponent={
          <Text style={styles.title}>react-native-zoomable-gallery</Text>
        }
        renderItem={({ item, index }) => (
          <Pressable
            style={{ width: thumb, height: thumb }}
            onPress={() => setOpenAt(index)}
          >
            {item.kind === 'photo' ? (
              <Image
                source={{ uri: photoUri(item, 300, 300) }}
                style={styles.thumb}
              />
            ) : (
              <View style={[styles.thumb, styles.cardThumb]}>
                <Text style={styles.cardThumbText}>Card</Text>
              </View>
            )}
          </Pressable>
        )}
      />
      <Modal
        visible={openAt !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={close}
      >
        {openAt !== null && (
          <Viewer
            items={items}
            initialIndex={openAt}
            onAddBefore={addBefore}
            onClose={close}
          />
        )}
      </Modal>
    </GestureHandlerRootView>
  );
}

// Outside the component, so that turning a page or showing the controls does
// not render the photos again.
function keyOf(item: Item) {
  return item.id;
}

function sizeOf(item: Item) {
  return item.kind === 'photo'
    ? { width: item.width, height: item.height }
    : undefined;
}

function renderItem({ item }: GalleryRenderItemInfo<Item>) {
  return item.kind === 'photo' ? (
    <Image
      source={{ uri: photoUri(item, item.width, item.height) }}
      style={styles.fill}
    />
  ) : (
    <CounterCard />
  );
}

type ViewerProps = {
  items: Item[];
  initialIndex: number;
  onAddBefore: () => void;
  onClose: () => void;
};

function Viewer({ items, initialIndex, onAddBefore, onClose }: ViewerProps) {
  const pullOffset = useSharedValue(0);
  const [index, setIndex] = useState(initialIndex);
  const [showControls, setShowControls] = useState(true);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      Math.abs(pullOffset.value),
      [0, 300],
      [1, 0],
      Extrapolation.CLAMP
    ),
  }));

  return (
    // A modal is a separate native root, so it needs its own gesture root.
    <GestureHandlerRootView style={styles.root}>
      <Animated.View style={[styles.backdrop, backdropStyle]} />
      <Gallery
        data={items}
        keyExtractor={keyOf}
        initialIndex={initialIndex}
        itemSize={sizeOf}
        renderItem={renderItem}
        gap={16}
        onIndexChange={setIndex}
        onTap={() => setShowControls((shown) => !shown)}
        onDismiss={onClose}
        pullOffset={pullOffset}
      />
      {showControls && (
        <View style={styles.header} pointerEvents="box-none">
          <Text style={styles.headerText}>
            {index + 1} / {items.length}
          </Text>
          <View style={styles.headerActions}>
            <Pressable hitSlop={12} onPress={onAddBefore}>
              <Text style={styles.headerText}>Add before</Text>
            </Pressable>
            <Pressable hitSlop={12} onPress={onClose}>
              <Text style={styles.headerText}>Close</Text>
            </Pressable>
          </View>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

function CounterCard() {
  const [count, setCount] = useState(0);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Any view works</Text>
      <Text style={styles.cardBody}>
        Pinch and double tap zoom this card too. The button below should still
        respond to taps.
      </Text>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => setCount((value) => value + 1)}
      >
        <Text style={styles.buttonText}>Pressed {count} times</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  grid: {
    paddingTop: 64,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  thumb: {
    flex: 1,
    margin: 1,
    backgroundColor: '#e5e5e5',
  },
  cardThumb: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardThumbText: {
    color: '#555',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'black',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 56,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 20,
  },
  headerText: {
    color: 'white',
    fontSize: 16,
  },
  card: {
    width: 300,
    padding: 24,
    gap: 12,
    borderRadius: 16,
    backgroundColor: 'white',
  },
  cardTitle: {
    fontSize: 20,
    fontWeight: '600',
  },
  cardBody: {
    fontSize: 15,
    color: '#444',
    lineHeight: 21,
  },
  button: {
    marginTop: 8,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#3182f6',
  },
  pressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
});
