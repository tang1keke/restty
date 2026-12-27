import { heldCommit } from "../render-tick-preedit";
import type { BindCanvasEventsOptions } from "./runtime.types";
import type { RuntimeImeState } from "./state.types";

export type BindImeEventsOptions = {
  bindOptions: BindCanvasEventsOptions;
  imeInput: HTMLTextAreaElement;
  imeState: RuntimeImeState;
  imeCommitHoldMs?: number;
  cleanupCanvasFns: Array<() => void>;
  getWasmReady: () => boolean;
  getWasmHandle: () => number;
  setPreedit: (text: string, updateInput?: boolean) => void;
  syncImeSelection: () => void;
  markNeedsRender: () => void;
};

// Keys that end a composition when the input method passes them on instead of using them.
const COMPOSITION_ENDING_KEYS = new Set([
  "Enter",
  "Tab",
  "Escape",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Delete",
]);

export function bindImeEvents(options: BindImeEventsOptions) {
  const {
    bindOptions,
    imeInput,
    imeState,
    imeCommitHoldMs = 0,
    cleanupCanvasFns,
    getWasmReady,
    getWasmHandle,
    setPreedit,
    syncImeSelection,
    markNeedsRender,
  } = options;

  const {
    inputHandler,
    sendKeyInput,
    sendPasteText,
    sendPastePayloadFromDataTransfer,
    getLastKeydownSeq,
    getLastKeydownSeqAt,
    keydownBeforeinputDedupeMs,
  } = bindOptions;

  let suppressNextInput = false;
  // Text committed by a passed-on key. The input method can still commit it itself.
  let committedByKey = "";
  let lastNormalizedKeydownSeq = "";
  let lastNormalizedKeydownSeqSource = "";

  const getNormalizedLastKeydownSeq = () => {
    const source = getLastKeydownSeq();
    if (!source) {
      lastNormalizedKeydownSeqSource = "";
      lastNormalizedKeydownSeq = "";
      return "";
    }
    if (source === lastNormalizedKeydownSeqSource) return lastNormalizedKeydownSeq;
    lastNormalizedKeydownSeqSource = source;
    lastNormalizedKeydownSeq = inputHandler.mapKeyForPty(source);
    return lastNormalizedKeydownSeq;
  };

  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  const dropHeld = () => {
    if (!imeState.held) return;
    imeState.held = null;
    markNeedsRender();
  };

  const commitText = (text: string) => {
    imeState.composing = false;
    setPreedit("", true);
    imeState.selectionStart = 0;
    imeState.selectionEnd = 0;
    if (!text || !getWasmReady() || !getWasmHandle()) return false;
    if (imeCommitHoldMs <= 0) {
      sendKeyInput(text);
      return true;
    }
    // Hold it first, because a local PTY can answer before sendKeyInput returns.
    const previous = imeState.held;
    const now = performance.now();
    imeState.held = { text: heldCommit(imeState, now) + text, until: now + imeCommitHoldMs };
    if (sendKeyInput(text)) {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(dropHeld, imeCommitHoldMs);
    } else {
      imeState.held = previous;
    }
    return true;
  };

  // Runs before the terminal's own key handler, which then sends the key itself.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.keyCode === 229) return;
    if (!imeState.composing) {
      committedByKey = "";
      return;
    }
    if (event.key.length !== 1 && !COMPOSITION_ENDING_KEYS.has(event.key)) return;
    const text = imeState.preedit;
    if (commitText(text)) committedByKey = text;
  };

  const onCompositionStart = (event: CompositionEvent) => {
    committedByKey = "";
    imeState.composing = true;
    setPreedit(event.data || imeInput.value || "");
    requestAnimationFrame(syncImeSelection);
  };

  const onCompositionUpdate = (event: CompositionEvent) => {
    if (!imeState.composing) return;
    setPreedit(event.data || imeInput.value || "");
    requestAnimationFrame(syncImeSelection);
  };

  const onCompositionEnd = (event: CompositionEvent) => {
    // Some browsers can deliver empty compositionend.data for committed text.
    // Read the input before setPreedit clears it.
    const text = event.data || imeInput.value || "";
    if (!imeState.composing && committedByKey) {
      imeInput.value = "";
      return;
    }
    if (commitText(text)) suppressNextInput = true;
    imeInput.value = "";
  };

  const onBeforeInput = (event: InputEvent) => {
    if (!getWasmReady() || !getWasmHandle()) return;
    if (imeState.composing) return;

    if (committedByKey && event.data === committedByKey) {
      event.preventDefault();
      imeInput.value = "";
      return;
    }

    if (event.inputType === "insertFromPaste") {
      event.preventDefault();
      suppressNextInput = true;
      const pasteText = event.dataTransfer?.getData("text/plain") || event.data || "";
      if (pasteText) {
        sendPasteText(pasteText);
        imeInput.value = "";
        return;
      }
      sendPastePayloadFromDataTransfer(event.dataTransfer);
      imeInput.value = "";
      return;
    }

    const text = inputHandler.encodeBeforeInput(event);

    if (text) {
      const normalizedText = inputHandler.mapKeyForPty(text);
      const normalizedLastKeydownSeq = getNormalizedLastKeydownSeq();
      const now = performance.now();
      if (
        normalizedLastKeydownSeq &&
        normalizedText === normalizedLastKeydownSeq &&
        now - getLastKeydownSeqAt() <= keydownBeforeinputDedupeMs
      ) {
        event.preventDefault();
        suppressNextInput = true;
        imeInput.value = "";
        return;
      }
      event.preventDefault();
      suppressNextInput = true;
      sendKeyInput(text);
      imeInput.value = "";
    }
  };

  const onInput = (event: InputEvent) => {
    if (!getWasmReady() || !getWasmHandle()) return;
    if (imeState.composing) {
      // The input now has the composed text, so its caret is right before the next frame.
      syncImeSelection();
      return;
    }
    if (suppressNextInput) {
      suppressNextInput = false;
      imeInput.value = "";
      return;
    }
    const text = event.data || imeInput.value;
    if (text) {
      sendKeyInput(text);
      imeInput.value = "";
    }
  };

  const onPaste = (event: ClipboardEvent) => {
    if (!getWasmReady() || !getWasmHandle()) return;
    event.preventDefault();
    suppressNextInput = true;
    const text = event.clipboardData?.getData("text/plain") || "";
    if (text) {
      sendPasteText(text);
      imeInput.value = "";
      return;
    }
    sendPastePayloadFromDataTransfer(event.clipboardData);
    imeInput.value = "";
  };

  imeInput.addEventListener("keydown", onKeyDown);
  imeInput.addEventListener("compositionstart", onCompositionStart);
  imeInput.addEventListener("compositionupdate", onCompositionUpdate);
  imeInput.addEventListener("compositionend", onCompositionEnd);
  imeInput.addEventListener("beforeinput", onBeforeInput);
  imeInput.addEventListener("input", onInput);
  imeInput.addEventListener("paste", onPaste);

  cleanupCanvasFns.push(() => {
    clearTimeout(holdTimer);
    imeState.held = null;
    imeInput.removeEventListener("keydown", onKeyDown);
    imeInput.removeEventListener("compositionstart", onCompositionStart);
    imeInput.removeEventListener("compositionupdate", onCompositionUpdate);
    imeInput.removeEventListener("compositionend", onCompositionEnd);
    imeInput.removeEventListener("beforeinput", onBeforeInput);
    imeInput.removeEventListener("input", onInput);
    imeInput.removeEventListener("paste", onPaste);
  });
}
