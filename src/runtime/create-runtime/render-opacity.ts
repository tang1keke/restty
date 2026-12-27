import type { Color } from "../../renderer";
import type { ResttyTerminalOpacity } from "../core/models";

const RECT_FLOATS = 8;
const RECT_ALPHA = 7;
const GLYPH_FLOATS = 18;
const GLYPH_ALPHA = 11;

export function normalizeOpacity(value: ResttyTerminalOpacity): ResttyTerminalOpacity {
  const unit = (part: number) => (Number.isFinite(part) ? Math.max(0, Math.min(1, part)) : 1);
  return { foreground: unit(value.foreground), background: unit(value.background) };
}

/** Clear color for the canvas, premultiplied when it is translucent. */
export function resolveClearColor(color: Color, opacity: ResttyTerminalOpacity | null): Color {
  if (!opacity) return color;
  const alpha = color[3] * opacity.background;
  return [color[0] * alpha, color[1] * alpha, color[2] * alpha, alpha];
}

/** Scale the alpha of rect instances in place. */
export function scaleRectAlpha(data: number[], factor: number): number[] {
  if (factor === 1) return data;
  for (let i = RECT_ALPHA; i < data.length; i += RECT_FLOATS) data[i] *= factor;
  return data;
}

/** Scale the alpha of glyph and image instances in place. */
export function scaleGlyphAlpha(data: number[], factor: number): number[] {
  if (factor === 1) return data;
  for (let i = GLYPH_ALPHA; i < data.length; i += GLYPH_FLOATS) data[i] *= factor;
  return data;
}

/**
 * Prepare cell backgrounds that replace the cleared pixels instead of blending with them,
 * which would add the two opacities. Each color is flattened over the default background
 * first, then scaled once. Changes the data in place.
 */
export function flattenCellBackgrounds(data: number[], base: Color, factor: number): number[] {
  if (factor === 1) return data;
  for (let i = 0; i + RECT_ALPHA < data.length; i += RECT_FLOATS) {
    const alpha = data[i + RECT_ALPHA];
    const under = base[3] * (1 - alpha);
    const combined = alpha + under;
    for (let channel = 0; channel < 3; channel += 1) {
      const at = i + 4 + channel;
      data[at] = combined ? (data[at] * alpha + base[channel] * under) / combined : 0;
    }
    data[i + RECT_ALPHA] = combined * factor;
  }
  return data;
}
