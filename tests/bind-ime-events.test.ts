import { expect, test } from "bun:test";
import { createInputHandler, type InputHandler } from "../src/input";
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

function createCompositionHarness() {
  const sent: string[] = [];
  const imeInput = new FakeTextArea();
  const canvas = Object.assign(new FakeTextArea(), { style: {} });
  const cleanupCanvasFns: Array<() => void> = [];
  const interaction = createRuntimeInteraction({
    attachCanvasEvents: true,
    touchSelectionMode: "off",
    touchSelectionLongPressMs: 450,
    touchSelectionMoveThresholdPx: 10,
    imeInput: imeInput as unknown as HTMLTextAreaElement,
    cleanupCanvasFns,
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
    inputHandler: createInputHandler(),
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

  const update = (text: string) => {
    imeInput.emit("compositionupdate", { data: text } as CompositionEvent);
    imeInput.value = text;
    imeInput.emit("input", {
      data: text,
      inputType: "insertCompositionText",
      isComposing: true,
    } as InputEvent);
  };

  return {
    sent,
    imeInput,
    imeState: interaction.imeState,
    update,
    compose: (text: string) => {
      imeInput.emit("compositionstart", { data: "" } as CompositionEvent);
      update(text);
    },
    end: (data: string) => imeInput.emit("compositionend", { data } as CompositionEvent),
    blur: () => imeInput.emit("blur", {} as FocusEvent),
    focus: () => imeInput.emit("focus", {} as FocusEvent),
    type: (text: string) =>
      imeInput.emit("beforeinput", {
        data: text,
        inputType: "insertText",
        isComposing: false,
        preventDefault: () => {},
      } as InputEvent),
  };
}

function withAnimationFrame(run: () => void): void {
  const originalRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = ((callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  }) as typeof requestAnimationFrame;
  try {
    run();
  } finally {
    globalThis.requestAnimationFrame = originalRaf;
  }
}

function compositionTest(
  name: string,
  run: (harness: ReturnType<typeof createCompositionHarness>) => void,
): void {
  test(name, () => withAnimationFrame(() => run(createCompositionHarness())));
}

compositionTest("a composition that ends before blur is sent once", (ime) => {
  ime.compose("가");
  ime.end("가");
  ime.blur();
  ime.focus();
  ime.type("a");

  expect(ime.sent).toEqual(["가", "a"]);
  expect(ime.imeState).toMatchObject({ composing: false, preedit: "" });
});

compositionTest("blur commits a composition whose compositionend never arrives", (ime) => {
  ime.compose("가");
  ime.blur();

  expect(ime.sent).toEqual(["가"]);
  expect(ime.imeState).toEqual({
    composing: false,
    preedit: "",
    selectionStart: 0,
    selectionEnd: 0,
  });
  expect(ime.imeInput.value).toBe("");

  ime.focus();
  ime.type("a");
  expect(ime.sent).toEqual(["가", "a"]);
});

compositionTest("a compositionend after blur does not send the text again", (ime) => {
  ime.compose("가");
  ime.blur();
  ime.update("가");
  ime.end("가");
  ime.imeInput.value = "가";
  ime.imeInput.emit("input", {
    data: "가",
    inputType: "insertCompositionText",
    isComposing: false,
  } as InputEvent);

  expect(ime.sent).toEqual(["가"]);
  expect(ime.imeState).toMatchObject({ composing: false, preedit: "" });
  expect(ime.imeInput.value).toBe("");

  ime.type("a");
  expect(ime.sent).toEqual(["가", "a"]);
});

compositionTest("a composition started right after refocus is sent on its own", (ime) => {
  ime.compose("가");
  ime.blur();
  ime.focus();
  ime.compose("나");
  ime.end("나");
  ime.compose("가");
  ime.end("가");

  expect(ime.sent).toEqual(["가", "나", "가"]);
  expect(ime.imeState).toMatchObject({ composing: false, preedit: "" });
});

compositionTest("a late compositionend does not end the next composition", (ime) => {
  ime.compose("가");
  ime.blur();
  ime.focus();
  ime.compose("나");
  ime.end("가");

  expect(ime.sent).toEqual(["가"]);
  expect(ime.imeState).toMatchObject({ composing: true, preedit: "나" });
  expect(ime.imeInput.value).toBe("나");

  ime.update("난");
  ime.end("난");
  expect(ime.sent).toEqual(["가", "난"]);
  expect(ime.imeState.composing).toBe(false);
});

compositionTest("an empty compositionend sends the text left in the input", (ime) => {
  ime.compose("に");
  ime.end("");

  expect(ime.sent).toEqual(["に"]);
  expect(ime.imeInput.value).toBe("");
});

compositionTest("a cancelled composition sends nothing", (ime) => {
  ime.compose("가");
  ime.update("");
  ime.end("");
  ime.compose("나");
  ime.update("");
  ime.blur();
  ime.end("");

  expect(ime.sent).toEqual([]);
  expect(ime.imeState).toMatchObject({ composing: false, preedit: "" });

  ime.type("a");
  expect(ime.sent).toEqual(["a"]);
});

compositionTest("leaving and returning to the window keeps typing alive", (ime) => {
  for (const text of ["가", "나"]) {
    ime.compose(text);
    // The input stays document.activeElement; only blur and focus fire.
    ime.blur();
    ime.focus();
  }
  ime.type("a");

  expect(ime.sent).toEqual(["가", "나", "a"]);
  expect(ime.imeState).toMatchObject({ composing: false, preedit: "" });
});
