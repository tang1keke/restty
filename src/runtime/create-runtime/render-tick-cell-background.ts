import type { Color } from "../../renderer";
import type { SharedTickDeps } from "./render-tick-webgpu.types";

/**
 * Fill one cell's background. The canvas rarely divides evenly into cells, so the last
 * column and row extend to its edge instead of leaving a strip in the default color.
 */
export function pushCellBackground(
  deps: Pick<SharedTickDeps, "pushRect"> & { canvas: { width: number; height: number } },
  target: number[],
  row: number,
  col: number,
  grid: { rows: number; cols: number; cellW: number; cellH: number },
  color: Color,
): void {
  const { rows, cols, cellW, cellH } = grid;
  const x = col * cellW;
  const y = row * cellH;
  const width = col === cols - 1 ? Math.max(cellW, deps.canvas.width - x) : cellW;
  const height = row === rows - 1 ? Math.max(cellH, deps.canvas.height - y) : cellH;
  deps.pushRect(target, x, y, width, height, color);
}
