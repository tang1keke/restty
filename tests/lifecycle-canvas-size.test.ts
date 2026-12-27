import { expect, test } from "bun:test";
import { createLifecycleCanvasHandlers } from "../src/runtime/create-runtime/lifecycle-theme-size/canvas";

test("hidden canvas defers a forced grid refresh until the first usable measurement", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { devicePixelRatio: 1 } });
  try {
    const rect = { width: 800, height: 480 };
    const canvas = { ...rect, getBoundingClientRect: () => rect };
    const resizeState = { cols: 80, rows: 24 };
    const grids: number[] = [];
    const { updateSize } = createLifecycleCanvasHandlers({
      getCanvas: () => canvas,
      getCurrentDpr: () => 1,
      setCurrentDpr() {},
      resizeState,
      computeCellMetrics: () => ({ cellW: 20, cellH: 20 }),
      updateGrid: () => grids.push(resizeState.cols),
      markNeedsRender() {},
      resetLastRenderTime() {},
    } as never);

    rect.width = 0;
    updateSize(true);
    rect.height = 0;
    updateSize();
    rect.width = 800;
    updateSize();
    expect([canvas.width, canvas.height]).toEqual([800, 480]);
    expect(grids).toEqual([]);

    rect.height = 480;
    updateSize();
    updateSize();
    expect(grids).toEqual([40]);

    rect.width = 1000;
    updateSize();
    expect(grids).toEqual([40, 50]);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("a fractional device pixel ratio keeps every physical pixel of the canvas", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { devicePixelRatio: 1.1 } });
  try {
    // Browsers lay out in 1/64 px, so 999 x 501 physical pixels measure slightly less.
    const rect = { width: 908.171875, height: 455.453125 };
    const canvas = { width: 0, height: 0, getBoundingClientRect: () => rect };
    const { updateSize } = createLifecycleCanvasHandlers({
      getCanvas: () => canvas,
      getCurrentDpr: () => 1.1,
      setCurrentDpr() {},
      resizeState: {},
      computeCellMetrics: () => null,
      updateGrid() {},
      markNeedsRender() {},
      resetLastRenderTime() {},
    } as never);
    updateSize();
    expect([canvas.width, canvas.height]).toEqual([999, 501]);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
