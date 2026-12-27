import { afterEach, expect, test } from "bun:test";
import { createInputHandler } from "../src/input";
import { bindImeEvents } from "../src/runtime/create-runtime/interaction-runtime/bind-ime-events";
import { attachRuntimeControllerKeyboardEvents } from "../src/runtime/create-runtime/runtime-controller.keyboard";
import type { RuntimeControllerSharedState } from "../src/runtime/create-runtime/runtime-controller.state.types";

const KITTY_FLAG_DISAMBIGUATE = 1 << 0;
const KITTY_FLAG_REPORT_EVENTS = 1 << 1;
const KITTY_FLAG_REPORT_ALL = 1 << 3;

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const originalRaf = Object.getOwnPropertyDescriptor(globalThis, "requestAnimationFrame");

afterEach(() => {
  for (const [name, descriptor] of [
    ["window", originalWindow],
    ["document", originalDocument],
    ["requestAnimationFrame", originalRaf],
  ] as const) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

type HarnessOptions = {
  isMac?: boolean;
  kittyFlags?: number;
  selection?: boolean;
  ime?: boolean;
  clipboardShortcuts?: "ctrl" | "ctrl-shift";
  keyboardTarget?: EventTarget;
};
type KeyInit = Partial<KeyboardEvent> & { key: string; altGraph?: boolean };

function createHarness(options: HarnessOptions = {}) {
  const { isMac = false, kittyFlags = 0, selection = false, ime = true } = options;
  const fakeWindow = new EventTarget();
  const imeInput = Object.assign(new EventTarget(), {
    tagName: "TEXTAREA",
    value: "",
    focus: () => {},
  }) as unknown as HTMLTextAreaElement;
  const canvas = {} as HTMLCanvasElement;
  const fakeDocument = { activeElement: (ime ? imeInput : canvas) as unknown };
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDocument });
  Object.defineProperty(globalThis, "requestAnimationFrame", {
    configurable: true,
    value: () => 0,
  });

  const sent: string[] = [];
  let copies = 0;
  let pastes = 0;
  const sendKeyInput = (text: string) => {
    sent.push(text);
  };
  const inputHandler = createInputHandler({ getKittyKeyboardFlags: () => kittyFlags });
  const imeState = { composing: false, preedit: "", selectionStart: 0, selectionEnd: 0 };
  const shared = {
    wasm: { getKittyKeyboardFlags: () => kittyFlags },
    wasmReady: true,
    wasmHandle: 1,
    lastKeydownSeq: "",
    lastKeydownSeqAt: 0,
  } as unknown as RuntimeControllerSharedState;

  attachRuntimeControllerKeyboardEvents({
    cleanupFns: [],
    imeInput: ime ? imeInput : null,
    clipboardShortcuts: options.clipboardShortcuts,
    keyboardTarget: options.keyboardTarget as HTMLElement | undefined,
    isMacPlatform: isMac,
    inputHandler,
    ptyInputRuntime: { sendKeyInput } as never,
    interaction: { imeState, selectionState: { active: selection } } as never,
    readState: () => shared,
    writeState: (patch) => Object.assign(shared, patch),
    getCanvas: () => canvas,
    copySelectionToClipboard: async () => {
      copies += 1;
      return true;
    },
    pasteFromClipboard: async () => {
      pastes += 1;
      return true;
    },
    KITTY_FLAG_REPORT_EVENTS,
  });
  bindImeEvents({
    bindOptions: {
      inputHandler,
      sendKeyInput,
      sendPasteText: () => {},
      sendPastePayloadFromDataTransfer: () => false,
      getLastKeydownSeq: () => shared.lastKeydownSeq,
      getLastKeydownSeqAt: () => shared.lastKeydownSeqAt,
      keydownBeforeinputDedupeMs: 80,
      openLink: () => {},
    },
    imeInput,
    imeState,
    cleanupCanvasFns: [],
    getWasmReady: () => true,
    getWasmHandle: () => 1,
    setPreedit: (text) => {
      imeState.preedit = text;
    },
    syncImeSelection: () => {},
  });

  const dispatchKey = (type: "keydown" | "keyup", init: KeyInit) => {
    const { altGraph = false, ...rest } = init;
    const event = Object.assign(new Event(type, { cancelable: true }), {
      code: "",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      repeat: false,
      isComposing: false,
      getModifierState: (name: string) => name === "AltGraph" && altGraph,
      ...rest,
    });
    Object.defineProperty(event, "target", { value: fakeDocument.activeElement });
    if (fakeDocument.activeElement === imeInput) imeInput.dispatchEvent(event);
    (options.keyboardTarget ?? fakeWindow).dispatchEvent(event);
    return event;
  };
  const input = (inputType: string, data: string | null = null) => {
    const init = { inputType, data, dataTransfer: null };
    const before = Object.assign(new Event("beforeinput", { cancelable: true }), init);
    imeInput.dispatchEvent(before);
    if (!before.defaultPrevented) {
      imeInput.value = data ?? "";
      imeInput.dispatchEvent(Object.assign(new Event("input"), init));
    }
  };

  const composition = (type: "start" | "update" | "end", data: string) =>
    imeInput.dispatchEvent(Object.assign(new Event(`composition${type}`), { data }));

  return {
    sent,
    input,
    composition,
    copies: () => copies,
    pastes: () => pastes,
    focusCanvas: () => {
      fakeDocument.activeElement = canvas;
    },
    focusElsewhere: () => {
      fakeDocument.activeElement = { tagName: "INPUT" };
    },
    keydown: (init: KeyInit) => dispatchKey("keydown", init),
    keyup: (init: KeyInit) => dispatchKey("keyup", init),
    /** Press a key as a browser does: an unhandled keydown inserts its character. */
    press: (init: KeyInit) => {
      const event = dispatchKey("keydown", init);
      if (!event.defaultPrevented && init.key.length === 1) input("insertText", init.key);
      return event;
    },
  };
}

test.each([
  [{ key: "b", code: "KeyB" }, "\x1bb"],
  [{ key: "B", code: "KeyB", shiftKey: true }, "\x1bB"],
  [{ key: ".", code: "Period" }, "\x1b."],
  [{ key: "1", code: "Digit1" }, "\x1b1"],
  [{ key: "ㅠ", code: "KeyB" }, "\x1bb"],
])("Alt+character is sent once, as ESC and the character: %o", (init, expected) => {
  const harness = createHarness();
  const event = harness.press({ ...init, altKey: true });
  expect(event.defaultPrevented).toBe(true);
  expect(harness.sent).toEqual([expected]);

  harness.press({ ...init, altKey: true, repeat: true });
  expect(harness.sent).toEqual([expected, expected]);
});

test("plain characters are sent once, through beforeinput", () => {
  const harness = createHarness();
  expect(harness.press({ key: "b", code: "KeyB" }).defaultPrevented).toBe(false);
  harness.press({ key: "ㅋ", code: "KeyZ" });
  expect(harness.sent).toEqual(["b", "ㅋ"]);
});

test.each([false, true])("macOS Option composes text (canvas focused: %p)", (canvasFocused) => {
  const harness = createHarness({ isMac: true });
  if (canvasFocused) harness.focusCanvas();
  const init = { key: "∫", code: "KeyB", altKey: true, altGraph: true };
  harness.press(init);
  harness.press({ ...init, repeat: true });
  expect(harness.sent).toEqual(["∫", "∫"]);
});

test("macOS Ctrl+Option and Option+arrow stay chords", () => {
  const harness = createHarness({ isMac: true });
  harness.press({ key: "c", code: "KeyC", ctrlKey: true, altKey: true, altGraph: true });
  harness.press({ key: "ArrowUp", code: "ArrowUp", altKey: true, altGraph: true });
  expect(harness.sent).toEqual(["\x1b\x03", "\x1b[1;3A"]);
});

test("macOS Cmd+Option+character sends nothing", () => {
  const harness = createHarness({ isMac: true });
  const event = harness.keydown({ key: "π", code: "KeyP", altKey: true, metaKey: true });
  expect(event.defaultPrevented).toBe(false);
  expect(harness.sent).toEqual([]);
});

test.each([0, KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS])(
  "Alt+numpad digits compose one character (kitty flags %d)",
  (kittyFlags) => {
    const harness = createHarness({ kittyFlags });
    for (const digit of ["0", "2", "3", "3"]) {
      const init = { key: digit, code: `Numpad${digit}`, altKey: true };
      expect(harness.keydown(init).defaultPrevented).toBe(false);
      harness.keyup(init);
    }
    expect(harness.sent).toEqual([]);
    harness.input("insertText", "é");
    expect(harness.sent).toEqual(["é"]);
  },
);

test.each([
  [0, "\x1b1"],
  [KITTY_FLAG_DISAMBIGUATE, "\x1b[57400;3u"],
])(
  "a held Alt+numpad digit never repeats as plain text (kitty flags %d)",
  (kittyFlags, expected) => {
    const harness = createHarness({ kittyFlags });
    const init = { key: "1", code: "Numpad1", altKey: true };
    harness.keydown(init);
    harness.keydown({ ...init, repeat: true });
    expect(harness.sent).toEqual([expected]);
  },
);

test.each([
  { ctrlKey: false, altKey: false },
  { ctrlKey: true, altKey: true },
])("AltGr composes text when the browser reports %o", (modifiers) => {
  const harness = createHarness();
  const init = { key: "@", code: "KeyQ", altGraph: true, ...modifiers };
  harness.press(init);
  harness.press({ ...init, repeat: true });
  expect(harness.sent).toEqual(["@", "@"]);
});

test("kitty mode reports Alt+character press and release", () => {
  const harness = createHarness({
    kittyFlags: KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS,
  });
  const init = { key: "b", code: "KeyB", altKey: true };
  harness.press(init);
  harness.keyup(init);
  expect(harness.sent).toEqual(["\x1b[98;3:1u", "\x1b[98;3:3u"]);
});

const OPTION_B = { key: "∫", code: "KeyB", altKey: true, altGraph: true };
const ALTGR_Q = { key: "@", code: "KeyQ", altGraph: true };
const CTRL_ALT_Q = { ...ALTGR_Q, ctrlKey: true, altKey: true };
// Press, repeat and release. The textarea takes a first press without Ctrl; the encoder gets the rest.
test.each([
  {
    name: "Option",
    isMac: true,
    ime: true,
    init: OPTION_B,
    plain: ["∫", "\x1b[98;3u"],
    events: ["∫", "\x1b[98;3:2u", "\x1b[98;3:3u"],
  },
  {
    name: "Option",
    isMac: true,
    ime: false,
    init: OPTION_B,
    plain: ["\x1b[98;3u", "\x1b[98;3u"],
    events: ["\x1b[98;3:1u", "\x1b[98;3:2u", "\x1b[98;3:3u"],
  },
  { name: "AltGr", isMac: false, ime: true, init: ALTGR_Q, plain: ["@", "@"], events: ["@", "@"] },
  { name: "AltGr", isMac: false, ime: false, init: ALTGR_Q, plain: ["@", "@"], events: ["@", "@"] },
  {
    name: "AltGr as Ctrl+Alt",
    isMac: false,
    ime: true,
    init: CTRL_ALT_Q,
    plain: ["\x1b[113;7u", "\x1b[113;7u"],
    events: ["\x1b[113;7:1u", "\x1b[113;7:2u", "\x1b[113;7:3u"],
  },
  {
    name: "AltGr as Ctrl+Alt",
    isMac: false,
    ime: false,
    init: CTRL_ALT_Q,
    plain: ["\x1b[113;7u", "\x1b[113;7u"],
    events: ["\x1b[113;7:1u", "\x1b[113;7:2u", "\x1b[113;7:3u"],
  },
])("kitty mode encodes $name (textarea: $ime)", ({ isMac, ime, init, plain, events }) => {
  for (const [kittyFlags, expected] of [
    [KITTY_FLAG_DISAMBIGUATE, plain],
    [KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS, events],
  ] as const) {
    const harness = createHarness({ isMac, ime, kittyFlags });
    harness.press(init);
    harness.press({ ...init, repeat: true });
    harness.keyup(init);
    expect(harness.sent).toEqual([...expected]);
  }
});

test.each([
  ["Delete", "deleteWordForward", "\x1b[3;5~"],
  ["Backspace", "deleteWordBackward", "\x7f"],
])("Ctrl+%s is not repeated by a late %s", (key, inputType, expected) => {
  const harness = createHarness();
  harness.press({ key, code: key, ctrlKey: true });
  harness.input(inputType);
  expect(harness.sent).toEqual([expected]);
});

test("kitty mode releases a sent key after its modifier was released", () => {
  const harness = createHarness({ kittyFlags: KITTY_FLAG_REPORT_EVENTS | KITTY_FLAG_REPORT_ALL });
  const init = { key: "b", code: "KeyB", altKey: true };
  harness.press(init);
  harness.keyup({ ...init, altKey: false });
  harness.keyup({ ...init, altKey: false });
  expect(harness.sent).toEqual(["\x1b[98;3:1u", "\x1b[98;1:3u"]);
});

test.each([
  ["copy", { key: "ㅊ", code: "KeyC", ctrlKey: true }, false],
  ["paste", { key: "ㅍ", code: "KeyV", ctrlKey: true }, false],
  ["copy", { key: "ㅊ", code: "KeyC", metaKey: true }, true],
])("kitty mode sends nothing for a %s shortcut: %o", (_action, init, isMac) => {
  const harness = createHarness({
    isMac,
    selection: true,
    kittyFlags: KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS,
  });
  harness.keydown(init);
  harness.keyup(init);
  expect(harness.sent).toEqual([]);
});

test("kitty mode releases only keys the program saw go down", () => {
  const harness = createHarness({
    kittyFlags: KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS,
  });
  const init = { key: "ArrowUp", code: "ArrowUp" };
  // Pressed and released around a focus change into the terminal.
  harness.keyup(init);
  expect(harness.sent).toEqual([]);
  // Still held when the terminal got focus, so the program saw a repeat.
  harness.keydown({ ...init, repeat: true });
  harness.keyup(init);
  expect(harness.sent).toEqual(["\x1b[1;1:2A", "\x1b[1;1:3A"]);
});

test("a key released after focus left the terminal sends no release", () => {
  const harness = createHarness({
    kittyFlags: KITTY_FLAG_DISAMBIGUATE | KITTY_FLAG_REPORT_EVENTS,
  });
  const init = { key: "ArrowUp", code: "ArrowUp" };
  harness.keydown(init);
  harness.focusElsewhere();
  harness.keyup(init);
  expect(harness.sent).toEqual(["\x1b[1;1:1A"]);
});

test("a composing key on the canvas is not sent as text", () => {
  const harness = createHarness({ isMac: true, ime: false });
  const event = harness.keydown({ ...OPTION_B, isComposing: true, keyCode: 229 });
  expect(event.defaultPrevented).toBe(false);
  expect(harness.sent).toEqual([]);
});

test.each([
  [{ key: "Enter", code: "Enter" }, "\r"],
  [{ key: "ArrowLeft", code: "ArrowLeft" }, "\x1b[D"],
  [{ key: "c", code: "KeyC", ctrlKey: true }, "\x03"],
])("a key the input method passes on commits the text once and is sent: %o", (init, expected) => {
  const harness = createHarness();
  harness.composition("start", "");
  harness.composition("update", "한");
  const event = harness.keydown({ ...init, isComposing: true, keyCode: 13 });
  expect(event.defaultPrevented).toBe(true);
  expect(harness.sent).toEqual(["한", expected]);

  // The input method's own commit of the same text.
  harness.input("insertText", "한");
  harness.composition("end", "한");
  expect(harness.sent).toEqual(["한", expected]);

  harness.composition("start", "");
  harness.composition("update", "한");
  harness.composition("end", "한");
  expect(harness.sent).toEqual(["한", expected, "한"]);
});

test("a character passed on during a composition follows the committed text", () => {
  const harness = createHarness();
  harness.composition("start", "");
  harness.composition("update", "한");
  harness.press({ key: " ", code: "Space", isComposing: true, keyCode: 32 });
  expect(harness.sent).toEqual(["한", " "]);
});

test("keys that belong to the composition leave it open", () => {
  const harness = createHarness();
  harness.composition("start", "");
  harness.composition("update", "한");
  harness.keydown({ key: "Shift", code: "ShiftLeft", isComposing: true, keyCode: 16 });
  harness.keydown({ key: "Backspace", code: "Backspace", isComposing: true, keyCode: 229 });
  harness.keydown({ key: "Enter", code: "Enter", isComposing: true, keyCode: 229 });
  expect(harness.sent).toEqual([]);
});

test("Cmd+C and Cmd+V on a Hangul layout are clipboard shortcuts on macOS", () => {
  const harness = createHarness({ isMac: true, selection: true });
  expect(harness.keydown({ key: "ㅊ", code: "KeyC", metaKey: true }).defaultPrevented).toBe(true);
  expect(harness.copies()).toBe(1);
  expect(harness.keydown({ key: "ㅍ", code: "KeyV", metaKey: true }).defaultPrevented).toBe(false);
  expect(harness.sent).toEqual([]);
});

test.each([true, false])("Ctrl+Shift+C copies a selection (selected: %p)", (selection) => {
  const harness = createHarness({ selection });
  harness.press({ key: "C", code: "KeyC", ctrlKey: true, shiftKey: true });
  expect(harness.copies()).toBe(selection ? 1 : 0);
  expect(harness.sent).toEqual(selection ? [] : ["\x1b[99;6u"]);
});

test("Ctrl+Shift+V is left to the browser paste", () => {
  const harness = createHarness();
  const init = { key: "V", code: "KeyV", ctrlKey: true, shiftKey: true };
  expect(harness.keydown(init).defaultPrevented).toBe(false);
  expect(harness.sent).toEqual([]);
});

test("Ctrl+C and Ctrl+V on a Hangul layout keep the clipboard shortcuts", () => {
  const harness = createHarness({ selection: true });
  harness.press({ key: "ㅊ", code: "KeyC", ctrlKey: true });
  expect(harness.copies()).toBe(1);
  expect(harness.sent).toEqual([]);

  // Left to the browser, which answers with a paste event.
  const paste = harness.keydown({ key: "ㅍ", code: "KeyV", ctrlKey: true });
  expect(paste.defaultPrevented).toBe(false);
  expect(harness.sent).toEqual([]);
});

const chord = (key: string, shiftKey: boolean) => ({
  key: shiftKey ? key.toUpperCase() : key,
  code: `Key${key.toUpperCase()}`,
  ctrlKey: true,
  shiftKey,
});

test("ctrl-shift clipboard shortcuts leave Ctrl+C and Ctrl+V to the program", () => {
  const harness = createHarness({ selection: true, clipboardShortcuts: "ctrl-shift" });
  harness.keydown(chord("c", false));
  harness.keydown(chord("v", false));
  expect(harness.sent).toEqual(["\x03", "\x16"]);
  expect(harness.copies()).toBe(0);

  expect(harness.keydown(chord("c", true)).defaultPrevented).toBe(true);
  expect(harness.copies()).toBe(1);
  // Pasting is left to the browser, which fires a paste event.
  const insert = { key: "Insert", code: "Insert", shiftKey: true };
  for (const init of [chord("v", true), insert]) {
    expect(harness.keydown(init).defaultPrevented).toBe(false);
  }
  expect(harness.sent).toEqual(["\x03", "\x16"]);
});

test.each([true, false])("ctrl-shift paste reads the clipboard only without an input (input: %p)", (ime) => {
  const harness = createHarness({ clipboardShortcuts: "ctrl-shift", ime });
  for (const init of [
    { key: "V", code: "KeyV", ctrlKey: true, shiftKey: true },
    { key: "Insert", code: "Insert", shiftKey: true },
  ]) {
    // With an input the browser pastes into it.
    expect(harness.keydown(init).defaultPrevented).toBe(!ime);
  }
  expect(harness.pastes()).toBe(ime ? 0 : 2);
  expect(harness.sent).toEqual([]);

  harness.keydown({ key: "v", code: "KeyV", ctrlKey: true });
  expect(harness.sent).toEqual(["\x16"]);
});

test("Ctrl+Shift+C reaches the program when nothing is selected", () => {
  const harness = createHarness({ clipboardShortcuts: "ctrl-shift" });
  harness.keydown(chord("c", true));
  expect(harness.sent).toEqual(["\x1b[99;6u"]);
});

test("a keyboard target takes the terminal's keys and leaves others alone", () => {
  const keyboardTarget = new EventTarget();
  const harness = createHarness({ keyboardTarget });
  let stopped = 0;
  const track = (event: Event) => {
    const stop = event.stopPropagation.bind(event);
    event.stopPropagation = () => {
      stopped += 1;
      stop();
    };
  };
  keyboardTarget.addEventListener("keydown", track, true);
  // A key left to the textarea must not escape either.
  harness.keydown({ key: "a", code: "KeyA" });
  harness.keydown({ key: "ArrowUp", code: "ArrowUp" });
  expect(harness.sent).toEqual(["\x1b[A"]);
  expect(stopped).toBe(2);

  harness.focusElsewhere();
  harness.keydown({ key: "ArrowUp", code: "ArrowUp" });
  expect(harness.sent).toEqual(["\x1b[A"]);
  expect(stopped).toBe(2);
});
