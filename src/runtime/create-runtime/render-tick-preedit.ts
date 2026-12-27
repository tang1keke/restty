import { isWideCodepoint, shouldMergeTrailingClusterCodepoint } from "./codepoint-utils";
import type { GlyphQueueItem, RuntimeTickDeps, SharedTickDeps } from "./render-tick-webgpu.types";

export type PreeditCell = {
  text: string;
  col: number;
  span: number;
  /** Part of the segment the input method is converting. */
  active: boolean;
  /** Already committed and only waiting for the program. */
  held: boolean;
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
  deps: SharedTickDeps & { imeState: RuntimeTickDeps["imeState"] };
  row: number;
  col: number;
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
    if (last && (last.text.endsWith("\u200d") || shouldMergeTrailingClusterCodepoint(cp))) {
      last.text += char;
    } else {
      const span = isWideCodepoint(cp) ? 2 : 1;
      const active = offset >= selectionStart && offset < selectionEnd;
      cells.push({ text: char, col: width, span, active, held: offset < 0 });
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

/** Draw the text an input method is composing over the cells it covers. */
export function drawPreedit(params: DrawPreeditParams): void {
  const { deps, row, cellW, cellH, yPad, glyphQueueByFont, bgData, underlineData } = params;
  const { imeState, fontState, pushRect } = deps;
  const cells = layoutPreedit(
    imeState.preedit,
    imeState.selectionStart,
    imeState.selectionEnd,
    params.col,
    params.cols,
    heldCommit(imeState),
  );
  if (!cells.length) return;

  const rowY = row * cellH;
  const baseY = rowY + yPad + params.baselineOffset;
  const last = cells[cells.length - 1];
  const left = cells[0].col * cellW;
  const right = (last.col + last.span) * cellW;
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
}
