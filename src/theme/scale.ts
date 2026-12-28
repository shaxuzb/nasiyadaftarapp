import { PixelRatio } from "react-native";
import { scale } from "react-native-size-matters";

/** The width the design was drawn at (the artifact's phone frames). */
const DESIGN_WIDTH = 390;
/** react-native-size-matters measures against this width. */
const LIBRARY_WIDTH = 350;
/** How far a size follows the screen: 0 = fixed, 1 = fully proportional. */
const FACTOR = 0.3;

// This screen's short side against the design's, capped so a tablet does not
// blow everything up (its screens already centre a phone-width column).
const ratio = Math.min(Math.max((scale(1) * LIBRARY_WIDTH) / DESIGN_WIDTH, 0.85), 1.25);

/**
 * A font size, padding, margin or box size for this screen: the same as drawn
 * on a 390-wide phone, a little smaller on a narrow one, a little larger on a
 * big one. Computed once, when the styles are built.
 */
export function ms(size: number): number {
  return PixelRatio.roundToNearestPixel(size * (1 + (ratio - 1) * FACTOR));
}
