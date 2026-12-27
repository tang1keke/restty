import { expect, test } from "bun:test";
import { pushCellBackground } from "../src/runtime/create-runtime/render-tick-cell-background";
import { pushRect } from "../src/renderer";

test("cell backgrounds in the last column and row reach the canvas edge", () => {
  const deps = { pushRect, canvas: { width: 35, height: 48 } };
  const grid = { rows: 2, cols: 3, cellW: 10, cellH: 20 };
  const rect = (row: number, col: number) => {
    const target: number[] = [];
    pushCellBackground(deps, target, row, col, grid, [1, 0, 0, 1]);
    return target.slice(0, 4);
  };
  expect(rect(0, 0)).toEqual([0, 0, 10, 20]);
  expect(rect(0, 2)).toEqual([20, 0, 15, 20]);
  expect(rect(1, 0)).toEqual([0, 20, 10, 28]);
  expect(rect(1, 2)).toEqual([20, 20, 15, 28]);
});
