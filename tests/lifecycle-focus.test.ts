import { expect, test } from "bun:test";
import { createLifecycleCanvasHandlers } from "../src/runtime/create-runtime/lifecycle-theme-size/canvas";

type FakeDoc = {
  activeElement: unknown;
  hasFocus?: () => boolean;
};

class FakeFocusable {
  focusCalls = 0;
  blurCalls = 0;
  width = 1;
  height = 1;
  id = "";
  className = "";
  parentElement: HTMLElement | null = null;
  tabIndex = 0;

  constructor(
    private readonly doc: FakeDoc,
    private readonly focusPredicate: (callCount: number) => boolean = () => true,
  ) {}

  focus(): void {
    this.focusCalls += 1;
    if (this.doc.activeElement === this || !this.focusPredicate(this.focusCalls)) return;
    const previous = this.doc.activeElement;
    this.doc.activeElement = null;
    if (previous instanceof FakeFocusable) previous.emit("blur");
    this.doc.activeElement = this;
    this.emit("focus");
  }

  blur(): void {
    this.blurCalls += 1;
    if (this.doc.activeElement === this) {
      this.doc.activeElement = null;
    }
  }

  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

function withFakeDocument(run: (doc: FakeDoc) => void): void {
  const fakeDocument: FakeDoc = { activeElement: null, hasFocus: () => true };
  const originalDocument = globalThis.document;
  globalThis.document = fakeDocument as unknown as Document;
  try {
    run(fakeDocument);
  } finally {
    globalThis.document = originalDocument;
  }
}

function createFocusHarness(canvas: FakeFocusable, imeInput: FakeFocusable | null) {
  const sent: string[] = [];
  const handlers = createLifecycleCanvasHandlers({
    attachCanvasEvents: true,
    cleanupCanvasFns: [],
    getCanvas: () => canvas as unknown as HTMLCanvasElement,
    imeInput: imeInput as unknown as HTMLTextAreaElement | null,
    getInputHandler: () => ({ isFocusReporting: () => true }),
    sendKeyInput: (text: string) => {
      sent.push(text);
    },
    setIsFocused: () => {},
    markNeedsRender: () => {},
    resetLastRenderTime: () => {},
  } as never);
  handlers.bindFocusEvents();
  return { handlers, sent };
}

test("focusTypingInput retries IME focus when first focus attempt is ignored", () => {
  const fakeDocument: FakeDoc = { activeElement: null };
  const originalDocument = (globalThis as { document?: Document }).document;
  const originalRaf = globalThis.requestAnimationFrame;
  const originalSetTimeout = globalThis.setTimeout;

  (globalThis as { document?: Document }).document = fakeDocument as unknown as Document;
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  }) as typeof requestAnimationFrame;
  globalThis.setTimeout = ((handler: TimerHandler) => {
    if (typeof handler === "function") {
      handler();
    }
    return 1 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;

  try {
    const canvas = new FakeFocusable(fakeDocument);
    const imeInput = new FakeFocusable(fakeDocument, (callCount) => callCount >= 2);
    const handlers = createLifecycleCanvasHandlers({
      getCanvas: () => canvas as unknown as HTMLCanvasElement,
      imeInput: imeInput as unknown as HTMLTextAreaElement,
    } as never);

    handlers.focusTypingInput();

    expect(canvas.focusCalls).toBe(0);
    expect(imeInput.focusCalls).toBeGreaterThanOrEqual(2);
    expect(fakeDocument.activeElement).toBe(imeInput);
  } finally {
    (globalThis as { document?: Document }).document = originalDocument;
    globalThis.requestAnimationFrame = originalRaf;
    globalThis.setTimeout = originalSetTimeout;
  }
});

test("focusing again during a composition does not blur the IME input", () => {
  withFakeDocument((doc) => {
    const canvas = new FakeFocusable(doc);
    const imeInput = new FakeFocusable(doc);
    const { handlers, sent } = createFocusHarness(canvas, imeInput);
    imeInput.focus();
    let blurs = 0;
    imeInput.addEventListener("blur", () => {
      blurs += 1;
    });

    handlers.focusTypingInput();
    handlers.focus();
    canvas.emit("pointerdown");

    expect(blurs).toBe(0);
    expect(canvas.focusCalls).toBe(0);
    expect(doc.activeElement).toBe(imeInput);
    expect(sent).toEqual([]);
  });
});

test("focusing the IME input directly still reports terminal focus", () => {
  withFakeDocument((doc) => {
    const canvas = new FakeFocusable(doc);
    const imeInput = new FakeFocusable(doc);
    const { handlers, sent } = createFocusHarness(canvas, imeInput);

    handlers.focus();

    expect(doc.activeElement).toBe(imeInput);
    expect(canvas.focusCalls).toBe(0);
    expect(sent).toEqual(["\x1b[I"]);
  });
});

test("focusing the IME input in an unfocused window does not report terminal focus", () => {
  withFakeDocument((doc) => {
    doc.hasFocus = () => false;
    const canvas = new FakeFocusable(doc);
    const imeInput = new FakeFocusable(doc);
    const { handlers, sent } = createFocusHarness(canvas, imeInput);

    handlers.focus();

    expect(doc.activeElement).toBe(imeInput);
    expect(sent).toEqual([]);
  });
});

test("canvas focus moves to the IME input and reports focus gained once", () => {
  withFakeDocument((doc) => {
    const canvas = new FakeFocusable(doc);
    const imeInput = new FakeFocusable(doc);
    const { sent } = createFocusHarness(canvas, imeInput);

    canvas.focus();

    expect(doc.activeElement).toBe(imeInput);
    expect(sent.filter((text) => text === "\x1b[I")).toHaveLength(1);
  });
});

test("focusTypingInput focuses the canvas without an IME input", () => {
  withFakeDocument((doc) => {
    const canvas = new FakeFocusable(doc);
    const { handlers, sent } = createFocusHarness(canvas, null);

    handlers.focusTypingInput();

    expect(doc.activeElement).toBe(canvas);
    expect(sent).toEqual(["\x1b[I"]);
  });
});
