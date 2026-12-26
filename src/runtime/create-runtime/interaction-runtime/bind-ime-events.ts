import type { BindCanvasEventsOptions } from "./runtime.types";
import type { RuntimeImeState } from "./state.types";

export type BindImeEventsOptions = {
  bindOptions: BindCanvasEventsOptions;
  imeInput: HTMLTextAreaElement;
  imeState: RuntimeImeState;
  cleanupCanvasFns: Array<() => void>;
  getWasmReady: () => boolean;
  getWasmHandle: () => number;
  setPreedit: (text: string, updateInput?: boolean) => void;
  syncImeSelection: () => void;
};

export function bindImeEvents(options: BindImeEventsOptions) {
  const {
    bindOptions,
    imeInput,
    imeState,
    cleanupCanvasFns,
    getWasmReady,
    getWasmHandle,
    setPreedit,
    syncImeSelection,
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
  // Text committed on blur whose compositionend may still arrive.
  let committedOnBlur = "";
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

  const onCompositionStart = (event: CompositionEvent) => {
    imeState.composing = true;
    setPreedit(event.data || imeInput.value || "");
    requestAnimationFrame(syncImeSelection);
  };

  const onCompositionUpdate = (event: CompositionEvent) => {
    if (!imeState.composing) return;
    setPreedit(event.data || imeInput.value || "");
    requestAnimationFrame(syncImeSelection);
  };

  const finishComposition = (text: string) => {
    imeState.composing = false;
    setPreedit("", true);
    imeState.selectionStart = 0;
    imeState.selectionEnd = 0;
    imeInput.value = "";
    if (!text || !getWasmReady() || !getWasmHandle()) return false;
    sendKeyInput(text);
    return true;
  };

  const onCompositionEnd = (event: CompositionEvent) => {
    const lateText = committedOnBlur;
    committedOnBlur = "";
    if (!imeState.composing) {
      // Blur already committed this composition; also drop an input event that follows.
      if (event.data) suppressNextInput = true;
      imeInput.value = "";
      return;
    }
    // The composition committed on blur ended after a new one started.
    if (lateText && event.data === lateText && event.data !== imeState.preedit) return;
    // Some browsers can deliver empty compositionend.data for committed text.
    if (finishComposition(event.data || imeInput.value)) suppressNextInput = true;
  };

  const onBlur = () => {
    if (!imeState.composing) return;
    // compositionend can go to the newly focused element, or never arrive.
    committedOnBlur = imeInput.value;
    finishComposition(committedOnBlur);
  };

  const onBeforeInput = (event: InputEvent) => {
    if (!getWasmReady() || !getWasmHandle()) return;
    if (imeState.composing) return;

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
    if (imeState.composing || event.isComposing) return;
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

  imeInput.addEventListener("compositionstart", onCompositionStart);
  imeInput.addEventListener("compositionupdate", onCompositionUpdate);
  imeInput.addEventListener("compositionend", onCompositionEnd);
  imeInput.addEventListener("blur", onBlur);
  imeInput.addEventListener("beforeinput", onBeforeInput);
  imeInput.addEventListener("input", onInput);
  imeInput.addEventListener("paste", onPaste);

  cleanupCanvasFns.push(() => {
    imeInput.removeEventListener("compositionstart", onCompositionStart);
    imeInput.removeEventListener("compositionupdate", onCompositionUpdate);
    imeInput.removeEventListener("compositionend", onCompositionEnd);
    imeInput.removeEventListener("blur", onBlur);
    imeInput.removeEventListener("beforeinput", onBeforeInput);
    imeInput.removeEventListener("input", onInput);
    imeInput.removeEventListener("paste", onPaste);
  });
}
