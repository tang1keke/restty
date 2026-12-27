import type { Font, FontEntry, FontManagerState } from "../../../fonts";
import { isPrimaryBoldFace } from "../codepoint-utils";

/** Match the primary face and its bold file when `patterns` name the primary as proportional. */
export function createProportionalFaceTest(
  fontState: Pick<FontManagerState, "fonts">,
  patterns: RegExp[],
) {
  return (entry: FontEntry): boolean => {
    if (!patterns.length) return false;
    const primary = fontState.fonts[0];
    if (!primary || !patterns.some((pattern) => pattern.test(primary.label))) return false;
    return entry === primary || isPrimaryBoldFace(entry, primary);
  };
}

/**
 * Cell advance in font units for a proportional face: a common letter, a digit or half a
 * Hangul syllable. The widest glyph would leave most cells half empty.
 */
export function proportionalCellAdvance(font: Pick<Font, "advanceWidth" | "glyphIdForChar">) {
  const advance = (char: string) => font.advanceWidth(font.glyphIdForChar(char) || 0);
  return Math.max(advance("0"), advance("a"), advance("한") / 2);
}
