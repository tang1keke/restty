import { expect, test } from "bun:test";
import {
  drawPreedit,
  hasPreedit,
  heldCommit,
  layoutPreedit,
  resolvePreedit,
} from "../src/runtime/create-runtime/render-tick-preedit";

const place = (text: string, col: number, cols: number) =>
  layoutPreedit(text, 0, 0, col, cols).map((cell) => [cell.text, cell.col, cell.span]);

test("preedit characters take the cells the committed text will take", () => {
  expect(place("a한b", 3, 80)).toEqual([
    ["a", 3, 1],
    ["한", 4, 2],
    ["b", 6, 1],
  ]);
  expect(place("e\u0301か", 0, 80)).toEqual([
    ["e\u0301", 0, 1],
    ["か", 1, 2],
  ]);
  expect(place("👩\u200d💻a", 0, 80)).toEqual([
    ["👩\u200d💻", 0, 2],
    ["a", 2, 1],
  ]);
  expect(place("🇰🇷🇯🇵🇺a", 0, 80)).toEqual([
    ["🇰🇷", 0, 2],
    ["🇯🇵", 2, 2],
    ["🇺", 4, 2],
    ["a", 6, 1],
  ]);
});

test("preedit text stays inside the row", () => {
  expect(place("한글", 78, 80)).toEqual([
    ["한", 76, 2],
    ["글", 78, 2],
  ]);
  // Longer than the row: the tail stays, and a wide character is never cut in half.
  expect(place("가나다", 2, 5)).toEqual([
    ["나", 1, 2],
    ["다", 3, 2],
  ]);
});

test("the segment being converted is marked", () => {
  const cells = layoutPreedit("かな漢字", 2, 4, 0, 80);
  expect(cells.map((cell) => cell.active)).toEqual([false, false, true, true]);
});

test("preedit picks a font per character and hides the glyphs beneath", () => {
  const glyph = (x: number, baseY: number) => ({ x, baseY, cellWidth: 10 });
  const glyphQueueByFont = new Map<number, unknown[]>([
    [0, [glyph(0, 15), glyph(10, 15), glyph(20, 15), glyph(30, 15), glyph(10, 35)]],
    [1, []],
  ]);
  const bgData: number[] = [];
  const cursorData: number[] = [];
  drawPreedit({
    deps: {
      fontState: { fonts: [{}, {}] },
      pickFontIndexForText: (_text: string, span: number) => span - 1,
      shapeClusterWithFont: () => ({ advance: 1, glyphs: [{ glyphId: 7 }] }),
      noteColorGlyphText: () => {},
      clamp: (value: number, min: number, max: number) => Math.min(max, Math.max(min, value)),
      pushRect: (target: number[], ...rect: unknown[]) => {
        target.push(...(rect.slice(0, 4) as number[]));
      },
      PREEDIT_BG: [0, 0, 0, 1],
      PREEDIT_ACTIVE_BG: [0, 0, 0, 1],
      PREEDIT_FG: [1, 1, 1, 1],
      PREEDIT_UL: [1, 1, 1, 1],
      PREEDIT_CARET: [1, 1, 1, 1],
    },
    preedit: resolvePreedit(
      { preedit: "한", selectionStart: 1, selectionEnd: 1 },
      { row: 0, col: 1 },
      80,
    ),
    cols: 80,
    cellW: 10,
    cellH: 20,
    yPad: 0,
    baselineOffset: 15,
    underlineOffsetPx: 1,
    underlineThicknessPx: 1,
    primaryScale: 1,
    scaleByFont: [1, 0.5],
    glyphQueueByFont,
    bgData,
    underlineData: [],
    cursorData,
    getGlyphSet: () => new Set(),
    getGlyphQueue: (fontIndex: number) => glyphQueueByFont.get(fontIndex)!,
  } as never);

  expect(bgData).toEqual([10, 0, 20, 20]);
  expect(cursorData).toEqual([30, 2, 1, 16]);
  expect(glyphQueueByFont.get(0)).toEqual([glyph(0, 15), glyph(30, 15), glyph(10, 35)]);
  expect(glyphQueueByFont.get(1)).toMatchObject([{ x: 10, cellWidth: 20, scale: 0.5 }]);
});

test("held committed text comes first and moves the composition behind it", () => {
  const cells = layoutPreedit("글", 0, 1, 4, 80, "한");
  expect(cells).toEqual([
    { text: "한", col: 4, span: 2, active: false, held: true, offset: -1 },
    { text: "글", col: 6, span: 2, active: true, held: false, offset: 0 },
  ]);
});

test("held text is drawn until its time is up", () => {
  const state = { preedit: "", selectionStart: 0, selectionEnd: 0, held: { text: "한", until: 50 } };
  expect(heldCommit(state, 49)).toBe("한");
  expect(heldCommit(state, 50)).toBe("");
  expect(hasPreedit({ ...state, held: null })).toBe(false);
  expect(hasPreedit({ ...state, held: null, preedit: "글" })).toBe(true);
});

test("the caret follows a collapsed selection, also when the text moves or is cut", () => {
  const caret = (preedit: string, at: number, col: number, cols: number, end = at) =>
    resolvePreedit({ preedit, selectionStart: at, selectionEnd: end }, { row: 0, col }, cols)
      ?.caretCol;
  expect(caret("abc", 1, 4, 80)).toBe(5);
  expect(caret("각", 1, 4, 80)).toBe(6);
  expect(caret("한글", 1, 78, 80)).toBe(78);
  expect(caret("가나다", 0, 2, 5)).toBe(1);
  expect(caret("가나다", 3, 2, 5)).toBe(5);
  expect(caret("漢字", 0, 4, 80, 2)).toBeNull();
  const held = { preedit: "", selectionStart: 0, selectionEnd: 0, held: { text: "한", until: Infinity } };
  expect(resolvePreedit(held, { row: 0, col: 0 }, 80)?.caretCol).toBeNull();
});
