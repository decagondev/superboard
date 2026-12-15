import { PNG } from "pngjs";
import pixelmatch from "pixelmatch";

/** Fraction of differing pixels below which two captures count as "the same picture". */
export const SAME_THRESHOLD = 0.0005; // 0.05%: a few anti-aliased pixels, never a content change

/**
 * Compares two PNG buffers. Different dimensions are always "different".
 * @returns {{ same: boolean, diffPixels: number, ratio: number, reason?: string }}
 */
export function comparePng(a, b, threshold = SAME_THRESHOLD) {
  const pa = PNG.sync.read(a);
  const pb = PNG.sync.read(b);
  if (pa.width !== pb.width || pa.height !== pb.height) {
    return { same: false, diffPixels: Infinity, ratio: 1, reason: "size changed" };
  }
  const diffPixels = pixelmatch(pa.data, pb.data, undefined, pa.width, pa.height, { threshold: 0.1 });
  const ratio = diffPixels / (pa.width * pa.height);
  return { same: ratio <= threshold, diffPixels, ratio };
}
