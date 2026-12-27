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

test("maxCanvasSize lowers the pixel ratio of a canvas that exceeds it", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { devicePixelRatio: 2 } });
  try {
    const measure = (width: number, height: number) => {
      let dpr = 0;
      const canvas = { width: 0, height: 0, getBoundingClientRect: () => ({ width, height }) };
      const { updateSize } = createLifecycleCanvasHandlers({
        maxCanvasSize: { dimension: 4096, area: 4_000_000 },
        getCanvas: () => canvas,
        getCurrentDpr: () => dpr,
        setCurrentDpr: (value: number) => {
          dpr = value;
        },
        resizeState: {},
        computeCellMetrics: () => null,
        updateGrid() {},
        markNeedsRender() {},
        resetLastRenderTime() {},
      } as never);
      updateSize();
      return { width: canvas.width, height: canvas.height, dpr };
    };
    expect(measure(800, 600)).toEqual({ width: 1600, height: 1200, dpr: 2 });
    expect(measure(4096, 100)).toEqual({ width: 4096, height: 100, dpr: 1 });
    const limited = measure(1500, 1500);
    expect(limited.width * limited.height).toBeLessThanOrEqual(4_000_000);
    expect(limited.width).toBeGreaterThan(1990);
    // Within the area at pixel ratio 2, but not once both sides are rounded up.
    const rounded = measure(500.296875, 1998.796875);
    expect(rounded).toEqual({ width: 1000, height: 3997, dpr: 2 });
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("maxCanvasSize lowers the font size of a grid that exceeds it, and only then", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { devicePixelRatio: 2 } });
  try {
    let dpr = 2;
    const limit = { dimension: 4096, area: 4_000_000 };
    const canvas = { width: 0, height: 0 };
    const metrics = () => {
      const fontSizePx = Math.max(1, Math.round(15 * dpr));
      return {
        fontSizePx,
        cellW: Math.max(1, Math.round(fontSizePx * 0.5)),
        cellH: Math.max(1, Math.round(fontSizePx * 1.07)),
      };
    };
    const { resize } = createLifecycleCanvasHandlers({
      maxCanvasSize: limit,
      getCanvas: () => canvas,
      getCurrentDpr: () => dpr,
      setCurrentDpr: (value: number) => {
        dpr = value;
      },
      resizeState: {},
      computeCellMetrics: metrics,
      updateGrid() {},
      markNeedsRender() {},
      resetLastRenderTime() {},
    } as never);

    for (const [cols, rows] of [
      [600, 100],
      [80, 200],
      [240, 100],
      [2000, 2],
    ]) {
      resize(cols, rows);
      expect(canvas.width).toBeLessThanOrEqual(limit.dimension);
      expect(canvas.height).toBeLessThanOrEqual(limit.dimension);
      expect(canvas.width * canvas.height).toBeLessThanOrEqual(limit.area);
      expect(dpr).toBeLessThan(2);
      const { cellW, cellH } = metrics();
      expect([canvas.width / cellW, canvas.height / cellH]).toEqual([cols, rows]);
    }

    resize(80, 24);
    expect([canvas.width, canvas.height, dpr]).toEqual([1200, 768, 2]);
  } finally {
    if (saved) Object.defineProperty(globalThis, "window", saved);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
