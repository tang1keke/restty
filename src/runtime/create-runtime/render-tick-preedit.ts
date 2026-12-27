import {
  isRegionalIndicator,
  isWideCodepoint,
  shouldMergeTrailingClusterCodepoint,
} from "./codepoint-utils";
import type { GlyphQueueItem, RuntimeTickDeps, SharedTickDeps } from "./render-tick-webgpu.types";

export type PreeditCell = {
  text: string;
  col: number;
  span: number;
  /** Part of the segment the input method is converting. */
  active: boolean;
  /** Already committed and only waiting for the program. */
  held: boolean;
  /** Offset in the composed text. */
  offset: number;
};

export type PreeditLayout = {
  row: number;
  cells: PreeditCell[];
  /** Columns the text covers, end excluded. */
  start: number;
  end: number;
  /** Column of the insertion point, or null while a segment is being converted. */
  caretCol: number | null;
};

type PreeditState = RuntimeTickDeps["imeState"];

/** Committed text that is still held on screen. */
export function heldCommit(state: Pick<PreeditState, "held">, now = performance.now()): string {
  return state.held && now < state.held.until ? state.held.text : "";
}

/** Whether composed or held text is drawn at the cursor. */
export function hasPreedit(state: PreeditState): boolean {
  return state.preedit !== "" || heldCommit(state) !== "";
}

export type DrawPreeditParams = {
  deps: SharedTickDeps;
  preedit: PreeditLayout;
  cols: number;
  cellW: number;
  cellH: number;
  yPad: number;
  baselineOffset: number;
  underlineOffsetPx: number;
  underlineThicknessPx: number;
  primaryScale: number;
  scaleByFont: number[];
  glyphQueueByFont: Map<number, GlyphQueueItem[]>;
  bgData: number[];
  underlineData: number[];
  cursorData: number[];
  getGlyphSet: (fontIndex: number) => Set<number>;
  getGlyphQueue: (fontIndex: number) => GlyphQueueItem[];
};

/**
 * Place composed text on the grid as the characters it will become. Text that does not
 * fit after the cursor moves left, and only its tail stays when it is longer than the row.
 */
export function layoutPreedit(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  cursorCol: number,
  cols: number,
  heldText = "",
): PreeditCell[] {
  const cells: PreeditCell[] = [];
  let width = 0;
  // Offsets count from the start of the composed text, so held text has negative ones.
  let offset = -heldText.length;
  for (const char of heldText + text) {
    const cp = char.codePointAt(0) ?? 0;
    const last = cells[cells.length - 1];
    const flagHalf = isRegionalIndicator(cp);
    const endsFlag =
      flagHalf && last?.text.length === 2 && isRegionalIndicator(last.text.codePointAt(0) ?? 0);
    if (
      last &&
      (endsFlag || last.text.endsWith("\u200d") || shouldMergeTrailingClusterCodepoint(cp))
    ) {
      last.text += char;
    } else {
      const span = flagHalf || isWideCodepoint(cp) ? 2 : 1;
      const active = offset >= selectionStart && offset < selectionEnd;
      cells.push({ text: char, col: width, span, active, held: offset < 0, offset });
      width += span;
    }
    offset += char.length;
  }

  let first = 0;
  let dropped = 0;
  while (first < cells.length && width - dropped > cols) {
    dropped += cells[first].span;
    first += 1;
  }
  const start = Math.max(0, Math.min(cursorCol, cols - (width - dropped))) - dropped;
  const visible = first > 0 ? cells.slice(first) : cells;
  for (const cell of visible) cell.col += start;
  return visible;
}

/** Lay out composed and held text at the cursor, or return null when there is none. */
export function resolvePreedit(
  state: PreeditState,
  anchor: { row: number; col: number } | null | undefined,
  cols: number,
): PreeditLayout | null {
  if (!anchor) return null;
  const { preedit, selectionStart, selectionEnd } = state;
  const cells = layoutPreedit(
    preedit,
    selectionStart,
    selectionEnd,
    anchor.col,
    cols,
    heldCommit(state),
  );
  if (!cells.length) return null;
  const last = cells[cells.length - 1];
  const end = last.col + last.span;
  const caretCol =
    preedit && selectionEnd <= selectionStart
      ? (cells.find((cell) => cell.offset >= selectionStart)?.col ?? end)
      : null;
  return { row: anchor.row, cells, start: cells[0].col, end, caretCol };
}

/** Whether a step between two columns goes under the preedit or leaves it. */
export function crossesPreeditEdge(
  preedit: PreeditLayout | null,
  row: number,
  from: number,
  to: number,
): boolean {
  if (!preedit || preedit.row !== row) return false;
  const covered = (col: number) => col >= preedit.start && col < preedit.end;
  return covered(from) !== covered(to);
}

/** Draw the text an input method is composing over the cells it covers. */
export function drawPreedit(params: DrawPreeditParams): void {
  const { deps, cellW, cellH, yPad, glyphQueueByFont, bgData, underlineData } = params;
  const { row, cells, caretCol } = params.preedit;
  const { fontState, pushRect } = deps;

  const rowY = row * cellH;
  const baseY = rowY + yPad + params.baselineOffset;
  const left = params.preedit.start * cellW;
  const right = params.preedit.end * cellW;
  for (const [fontIndex, queue] of glyphQueueByFont) {
    glyphQueueByFont.set(
      fontIndex,
      queue.filter(
        (item) => item.baseY !== baseY || item.x + item.cellWidth <= left || item.x >= right,
      ),
    );
  }

  const thickness = params.underlineThicknessPx;
  const underlineY = deps.clamp(
    baseY + params.underlineOffsetPx,
    rowY + 1,
    rowY + cellH - thickness - 1,
  );
  for (const { text, col, span, active, held } of cells) {
    const x = col * cellW;
    const cellWidth = span * cellW;
    const bg = active ? deps.PREEDIT_ACTIVE_BG : deps.PREEDIT_BG;
    pushRect(bgData, x, rowY, cellWidth, cellH, bg);
    if (!held) pushRect(underlineData, x, underlineY, cellWidth, thickness, deps.PREEDIT_UL);

    const fontIndex = deps.pickFontIndexForText(text, span);
    const entry = fontState.fonts[fontIndex] ?? fontState.fonts[0];
    const shaped = deps.shapeClusterWithFont(entry, text);
    deps.noteColorGlyphText(entry, text, shaped);
    const glyphSet = params.getGlyphSet(fontIndex);
    for (const glyph of shaped.glyphs) glyphSet.add(glyph.glyphId);
    params.getGlyphQueue(fontIndex).push({
      x,
      baseY,
      xPad: 0,
      fg: deps.PREEDIT_FG,
      bg,
      shaped,
      fontIndex,
      scale: params.scaleByFont[fontIndex] ?? params.primaryScale,
      cellWidth,
      symbolLike: false,
    });
  }

  if (caretCol !== null) {
    const width = Math.max(1, Math.floor(cellW * 0.1));
    const x = Math.min(caretCol * cellW, params.cols * cellW - width);
    pushRect(params.cursorData, x, rowY + 2, width, cellH - 4, deps.PREEDIT_CARET);
  }
}
