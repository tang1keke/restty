import { expect, test } from "bun:test";
import { createFontEntry } from "../src/fonts";
import {
  createProportionalFaceTest,
  proportionalCellAdvance,
} from "../src/runtime/create-runtime/font-runtime/proportional";

const face = (label: string) => createFontEntry({} as never, label);

test("a proportional pattern applies to the primary face and its bold file only", () => {
  const primary = face("Pixel 12");
  const bold = face("Pixel 12 bold");
  const fallback = face("Pixel 15");
  const fontState = { fonts: [primary, bold, fallback] };
  const matches = createProportionalFaceTest(fontState, [/^pixel/i]);
  expect(fontState.fonts.map(matches)).toEqual([true, true, false]);

  fontState.fonts = [face("Hack"), primary];
  expect(fontState.fonts.map(matches)).toEqual([false, false]);
  expect(createProportionalFaceTest({ fonts: [primary] }, [])(primary)).toBe(false);
  for (const pattern of [/pixel/gi, /pixel/iy]) {
    const repeated = createProportionalFaceTest({ fonts: [primary] }, [pattern]);
    expect([repeated(primary), repeated(primary), repeated(primary)]).toEqual([true, true, true]);
  }
});

test("proportional cells fit a letter, a digit and half a syllable, not the widest glyph", () => {
  const font = (widths: Record<string, number>) => ({
    glyphIdForChar: (char: string) => (char in widths ? char.codePointAt(0)! : 0),
    // The missing-glyph box is wide.
    advanceWidth: (id: number) => (id ? widths[String.fromCodePoint(id)] : 40),
  });
  expect(proportionalCellAdvance(font({ "0": 6, a: 5, 한: 13, W: 11 }))).toBe(6.5);
  expect(proportionalCellAdvance(font({ "0": 6, a: 7, W: 11 }))).toBe(7);
  expect(proportionalCellAdvance(font({ W: 11 }))).toBe(0);
});
