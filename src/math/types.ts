export type Size = {
  width: number;
  height: number;
};

export type Point = {
  x: number;
  y: number;
};

/**
 * A zoom state. `x` and `y` translate the content in screen points after it is
 * scaled around the container center, so a content point `p` (relative to the
 * center) lands on screen at `p * scale + (x, y)`.
 */
export type ZoomTransform = {
  scale: number;
  x: number;
  y: number;
};
