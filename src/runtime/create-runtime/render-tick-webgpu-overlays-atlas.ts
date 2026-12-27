import { drawPreedit, hasPreedit } from "./render-tick-preedit";
import type { AugmentWebGPUFrameParams } from "./render-tick-webgpu.types";

export function augmentWebGPUFrameWithOverlaysAndAtlas(params: AugmentWebGPUFrameParams) {
  const {
    deps,
    state,
    frame,
    cursor,
    cursorImeAnchor,
    cellW,
    cellH,
    yPad,
    baselineOffset,
    lineHeight,
    primaryScale,
    fontSizePx,
  } = params;

  const {
    fontState,
    imeState,
    shapeClusterWithFont,
    resizeState,
    RESIZE_OVERLAY_HOLD_MS,
    RESIZE_OVERLAY_FADE_MS,
    clamp,
    pushRectBox,
    ensureAtlasForFont,
  } = deps;

  if (cursor && hasPreedit(imeState)) {
    const anchor = cursorImeAnchor ?? params.cursorCell ?? cursor;
    drawPreedit({ ...params, ...frame, row: anchor.row, col: anchor.col });
  }

  const resizeAge = performance.now() - resizeState.lastAt;
  if (
    resizeState.cols > 0 &&
    resizeState.rows > 0 &&
    resizeAge >= 0 &&
    resizeAge < RESIZE_OVERLAY_HOLD_MS + RESIZE_OVERLAY_FADE_MS
  ) {
    const fade =
      resizeAge <= RESIZE_OVERLAY_HOLD_MS
        ? 1
        : 1 - (resizeAge - RESIZE_OVERLAY_HOLD_MS) / RESIZE_OVERLAY_FADE_MS;
    const alpha = clamp(fade, 0, 1);
    if (alpha > 0.01) {
      const overlayText = `${resizeState.cols}x${resizeState.rows}`;
      const overlayEntry = fontState.fonts[0];
      if (overlayEntry?.font) {
        const shaped = shapeClusterWithFont(overlayEntry, overlayText);
        const glyphSet = frame.getGlyphSet(0);
        for (const glyph of shaped.glyphs) glyphSet.add(glyph.glyphId);
        const textWidth = shaped.advance * primaryScale;
        const padX = Math.max(8, cellW * 0.6);
        const padY = Math.max(6, cellH * 0.4);
        const boxW = textWidth + padX * 2;
        const boxH = lineHeight + padY * 2;
        const boxX = (deps.canvas.width - boxW) * 0.5;
        const boxY = (deps.canvas.height - boxH) * 0.5;
        const overlayBg = [0, 0, 0, 0.6 * alpha] as [number, number, number, number];
        pushRectBox(frame.overlayData, boxX, boxY, boxW, boxH, overlayBg);
        pushRectBox(frame.overlayData, boxX, boxY, boxW, 1, [1, 1, 1, 0.12 * alpha]);
        const textRowY = boxY + (boxH - lineHeight) * 0.5;
        const baseY = textRowY + yPad + baselineOffset;
        frame.getOverlayGlyphQueue(0).push({
          x: boxX + padX,
          baseY,
          xPad: 0,
          fg: [1, 1, 1, alpha],
          bg: overlayBg,
          shaped,
          fontIndex: 0,
          scale: primaryScale,
          cellWidth: textWidth,
          symbolLike: false,
        });
      }
    }
  }

  for (const [fontIndex, neededSet] of frame.neededGlyphIdsByFont.entries()) {
    const entry = fontState.fonts[fontIndex];
    if (!entry) continue;
    const atlasScale = frame.bitmapScaleByFont[fontIndex] ?? 1;
    const meta = frame.neededGlyphMetaByFont.get(fontIndex);
    const constraintContext = meta
      ? {
          cellW,
          cellH,
          yPad,
          baselineOffset,
          baselineAdjust: frame.baselineAdjustByFont[fontIndex] ?? 0,
          fontScale: frame.scaleByFont[fontIndex] ?? primaryScale,
          nerdMetrics: frame.nerdMetrics,
          fontEntry: entry,
        }
      : null;
    ensureAtlasForFont(
      state.device,
      state,
      entry,
      neededSet,
      fontSizePx,
      fontIndex,
      atlasScale,
      meta,
      constraintContext,
    );
  }
}
