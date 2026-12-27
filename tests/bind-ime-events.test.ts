import { expect, test } from "bun:test";
import type { InputHandler } from "../src/input";
import { createRuntimeInteraction } from "../src/runtime/create-runtime/interaction-runtime";
import { bindImeEvents } from "../src/runtime/create-runtime/interaction-runtime/bind-ime-events";

type Listener = EventListenerOrEventListenerObject;

class FakeTextArea {
  value = "";
  selectionStart = 0;
  selectionEnd = 0;

  private listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener | null): void {
    if (!listener) return;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set<Listener>();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: Listener | null): void {
    if (!listener) return;
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, event: Event): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const listener of set) {
      if (typeof listener === "function") {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
    }
  }
}

function createInputHandlerStub(): InputHandler {
  return {
    sequences: {
      enter: "\r",
      backspace: "\x7f",
      delete: "\x1b[3~",
      tab: "\t",
      shiftTab: "\x1b[Z",
      escape: "\x1b",
    },
    encodeKeyEvent: () => "",
    encodeBeforeInput: (event: InputEvent) =>
      event.inputType === "deleteContentBackward" ? "\x7f" : "",
    mapKeyForPty: (seq: string) => (seq === "\x1b[127u" ? "\x7f" : seq),
    filterOutput: (output: string) => output,
    setReplySink: () => {},
    setCursorProvider: () => {},
    setPositionToCell: () => {},
    setPositionToPixel: () => {},
    setWindowOpHandler: () => {},
    setMouseMode: () => {},
    getMouseStatus: () => ({
      mode: "off",
      active: false,
      detail: "sgr",
      enabled: false,
    }),
    isMouseActive: () => false,
    isBracketedPaste: () => false,
    isFocusReporting: () => false,
    isAltScreen: () => false,
    isSynchronizedOutput: () => false,
    releaseSynchronizedOutput: () => {},
    isPromptClickEventsEnabled: () => false,
    encodePromptClickEvent: (_cell) => "",
    sendMouseEvent: (_kind, _event) => false,
  };
}

test("bindImeEvents dedupes beforeinput erase against kitty keydown sequence", () => {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();
  let prevented = false;

  bindImeEvents({
    bindOptions: {
      inputHandler: createInputHandlerStub(),
      sendKeyInput: (text) => {
        sent.push(text);
        return true;
      },
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => "\x1b[127u",
      getLastKeydownSeqAt: () => performance.now(),
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    imeState: {
      composing: false,
      preedit: "",
      selectionStart: 0,
      selectionEnd: 0,
    },
    cleanupCanvasFns: [],
    getWasmReady: () => true,
    getWasmHandle: () => 1,
    setPreedit: () => {},
    syncImeSelection: () => {},
    markNeedsRender: () => {},
  });

  imeInput.emit(
    "beforeinput",
    {
      inputType: "deleteContentBackward",
      data: null,
      dataTransfer: null,
      preventDefault: () => {
        prevented = true;
      },
    } as InputEvent,
  );

  expect(prevented).toBe(true);
  expect(sent).toEqual([]);
});

test("bindImeEvents forwards beforeinput erase when keydown dedupe window has elapsed", () => {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();

  bindImeEvents({
    bindOptions: {
      inputHandler: createInputHandlerStub(),
      sendKeyInput: (text) => {
        sent.push(text);
        return true;
      },
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => "\x1b[127u",
      getLastKeydownSeqAt: () => performance.now() - 1000,
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    imeState: {
      composing: false,
      preedit: "",
      selectionStart: 0,
      selectionEnd: 0,
    },
    cleanupCanvasFns: [],
    getWasmReady: () => true,
    getWasmHandle: () => 1,
    setPreedit: () => {},
    syncImeSelection: () => {},
    markNeedsRender: () => {},
  });

  imeInput.emit(
    "beforeinput",
    {
      inputType: "deleteContentBackward",
      data: null,
      dataTransfer: null,
      preventDefault: () => {},
    } as InputEvent,
  );

  expect(sent).toEqual(["\x7f"]);
});

test("bindImeEvents falls back to imeInput value on compositionend", () => {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();
  imeInput.value = "に";

  bindImeEvents({
    bindOptions: {
      inputHandler: createInputHandlerStub(),
      sendKeyInput: (text) => {
        sent.push(text);
        return true;
      },
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => "",
      getLastKeydownSeqAt: () => 0,
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    imeState: {
      composing: true,
      preedit: "",
      selectionStart: 0,
      selectionEnd: 0,
    },
    cleanupCanvasFns: [],
    getWasmReady: () => true,
    getWasmHandle: () => 1,
    setPreedit: () => {},
    syncImeSelection: () => {},
    markNeedsRender: () => {},
  });

  imeInput.emit(
    "compositionend",
    {
      data: "",
    } as CompositionEvent,
  );

  expect(sent).toEqual(["に"]);
  expect(imeInput.value).toBe("");
});

test("bindImeEvents does not suppress follow-up input when compositionend fires before wasm is ready", () => {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();
  let wasmReady = false;
  imeInput.value = "你";

  bindImeEvents({
    bindOptions: {
      inputHandler: createInputHandlerStub(),
      sendKeyInput: (text) => {
        sent.push(text);
        return true;
      },
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => "",
      getLastKeydownSeqAt: () => 0,
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    imeState: {
      composing: true,
      preedit: "",
      selectionStart: 0,
      selectionEnd: 0,
    },
    cleanupCanvasFns: [],
    getWasmReady: () => wasmReady,
    getWasmHandle: () => (wasmReady ? 1 : 0),
    setPreedit: () => {},
    syncImeSelection: () => {},
    markNeedsRender: () => {},
  });

  imeInput.emit(
    "compositionend",
    {
      data: "你",
    } as CompositionEvent,
  );

  expect(sent).toEqual([]);

  wasmReady = true;
  imeInput.value = "你";
  imeInput.emit(
    "input",
    {
      data: "你",
    } as InputEvent,
  );

  expect(sent).toEqual(["你"]);
  expect(imeInput.value).toBe("");
});

test("compositionend with empty data sends the input value through the real binding", () => {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();
  const canvas = Object.assign(new FakeTextArea(), { style: {} });
  const interaction = createRuntimeInteraction({
    attachCanvasEvents: true,
    touchSelectionMode: "off",
    touchSelectionLongPressMs: 450,
    touchSelectionMoveThresholdPx: 10,
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    cleanupCanvasFns: [],
    getCanvas: () => canvas as unknown as HTMLCanvasElement,
    getCurrentDpr: () => 1,
    getGridState: () => ({ cols: 80, rows: 24, cellW: 10, cellH: 20 }),
    getLastRenderState: () => null,
    getWasmReady: () => true,
    getWasm: () => null,
    getWasmHandle: () => 1,
    getWasmExports: () => null,
    updateLinkHover: () => {},
    markNeedsRender: () => {},
  });
  interaction.bindCanvasEvents({
    inputHandler: createInputHandlerStub(),
    sendKeyInput: (text) => {
      sent.push(text);
    },
    sendPasteText: () => {},
    sendPastePayloadFromDataTransfer: () => false,
    getLastKeydownSeq: () => "",
    getLastKeydownSeqAt: () => 0,
    keydownBeforeinputDedupeMs: 80,
    openLink: () => {},
  });

  imeInput.value = "に";
  imeInput.emit("compositionend", { data: "" } as CompositionEvent);
  // A cancelled composition leaves the input empty.
  imeInput.emit("compositionend", { data: "" } as CompositionEvent);

  expect(sent).toEqual(["に"]);
  expect(imeInput.value).toBe("");
});

function createHoldHarness(send: (text: string) => boolean) {
  const imeInput = new FakeTextArea();
  const imeState = {
    composing: false,
    preedit: "",
    selectionStart: 0,
    selectionEnd: 0,
    held: null as { text: string; until: number } | null,
  };
  const cleanupCanvasFns: Array<() => void> = [];
  let redraws = 0;
  bindImeEvents({
    bindOptions: {
      inputHandler: createInputHandlerStub(),
      sendKeyInput: send,
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => "",
      getLastKeydownSeqAt: () => 0,
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    imeState,
    imeCommitHoldMs: 40,
    cleanupCanvasFns,
    getWasmReady: () => true,
    getWasmHandle: () => 1,
    setPreedit: () => {},
    syncImeSelection: () => {},
    markNeedsRender: () => {
      redraws += 1;
    },
  });
  return {
    imeState,
    redraws: () => redraws,
    commit: (data: string) => {
      imeState.composing = true;
      imeInput.emit("compositionend", { data } as CompositionEvent);
    },
    cleanup: () => {
      for (const cleanup of cleanupCanvasFns) cleanup();
    },
  };
}

test("held text is redrawn away when its time is up, counted from the last commit", () => {
  const original = {
    now: performance.now,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };
  let now = 1000;
  let nextId = 1;
  const timers = new Map<number, { at: number; run: () => void }>();
  const advance = (ms: number) => {
    now += ms;
    for (const [id, timer] of timers) {
      if (timer.at > now) continue;
      timers.delete(id);
      timer.run();
    }
  };
  performance.now = () => now;
  globalThis.setTimeout = ((run: () => void, ms: number) => {
    timers.set(nextId, { at: now + ms, run });
    return nextId++;
  }) as never;
  globalThis.clearTimeout = ((id: number) => timers.delete(id)) as never;
  try {
    const harness = createHoldHarness(() => true);
    harness.commit("한");
    advance(25);
    harness.commit("글");
    advance(39);
    expect(harness.imeState.held?.text).toBe("한글");
    expect(harness.redraws()).toBe(0);
    advance(1);
    expect(harness.imeState.held).toBeNull();
    expect(harness.redraws()).toBe(1);

    harness.commit("한");
    harness.cleanup();
    expect(harness.imeState.held).toBeNull();
    expect(timers.size).toBe(0);
  } finally {
    performance.now = original.now;
    globalThis.setTimeout = original.setTimeout;
    globalThis.clearTimeout = original.clearTimeout;
  }
});

test("text that did not go to the PTY is not held", () => {
  const harness = createHoldHarness(() => false);
  harness.commit("한");
  expect(harness.imeState.held).toBeNull();
});
