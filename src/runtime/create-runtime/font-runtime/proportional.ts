import type { Font, FontEntry, FontManagerState } from "../../../fonts";
import { isPrimaryBoldFace } from "../codepoint-utils";

/** Match the primary face and its bold file when `patterns` name the primary as proportional. */
export function createProportionalFaceTest(
  fontState: Pick<FontManagerState, "fonts">,
  patterns: RegExp[],
) {
  // A g or y flag would make each test start where the last one ended.
  const tests = patterns.map(({ source, flags }) => new RegExp(source, flags.replace(/[gy]/g, "")));
  return (entry: FontEntry): boolean => {
    if (!tests.length) return false;
    const primary = fontState.fonts[0];
    if (!primary || !tests.some((pattern) => pattern.test(primary.label))) return false;
    return entry === primary || isPrimaryBoldFace(entry, primary);
  };
}

/**
 * Cell advance in font units for a proportional face: a common letter, a digit or half a
 * Hangul syllable. The widest glyph would leave most cells half empty.
 * Zero when the face has none of them.
 */
export function proportionalCellAdvance(font: Pick<Font, "advanceWidth" | "glyphIdForChar">) {
  const advance = (char: string) => {
    const glyphId = font.glyphIdForChar(char);
    return glyphId ? font.advanceWidth(glyphId) : 0;
  };
  return Math.max(advance("0"), advance("a"), advance("한") / 2);
}
