import { expect, test } from "bun:test";
import {
  flattenCellBackgrounds,
  normalizeOpacity,
  resolveClearColor,
  scaleGlyphAlpha,
  scaleRectAlpha,
} from "../src/runtime/create-runtime/render-opacity";

test("a translucent canvas is cleared with a premultiplied background", () => {
  const color: [number, number, number, number] = [0.5, 0.25, 1, 1];
  expect(resolveClearColor(color, null)).toBe(color);
  expect(resolveClearColor(color, { foreground: 1, background: 0.5 })).toEqual([
    0.25, 0.125, 0.5, 0.5,
  ]);
});

test("cell backgrounds end with the background opacity, once", () => {
  const opaque = [0, 0, 10, 20, 1, 0, 0, 1];
  const half = [10, 0, 10, 20, 1, 0, 0, 0.5];
  // Half red over the default blue is one opaque color before opacity applies.
  expect(flattenCellBackgrounds([...opaque, ...half], [0, 0, 1, 1], 0.4)).toEqual([
    0, 0, 10, 20, 1, 0, 0, 0.4, 10, 0, 10, 20, 0.5, 0, 0.5, 0.4,
  ]);
});

test("opacity scales only the alpha of rects and glyphs", () => {
  const glyph = Array.from({ length: 36 }, () => 1);
  scaleGlyphAlpha(glyph, 0.5);
  expect(glyph.flatMap((value, index) => (value === 1 ? [] : [[index, value]]))).toEqual([
    [11, 0.5],
    [29, 0.5],
  ]);
  expect(scaleRectAlpha([1, 1, 1, 1, 1, 1, 1, 0.8], 0.5)).toEqual([1, 1, 1, 1, 1, 1, 1, 0.4]);
});

test("opacity values are limited to 0 through 1", () => {
  expect(normalizeOpacity({ foreground: 3, background: -1 })).toEqual({
    foreground: 1,
    background: 0,
  });
  expect(normalizeOpacity({ foreground: Number.NaN, background: 0.3 })).toEqual({
    foreground: 1,
    background: 0.3,
  });
});
