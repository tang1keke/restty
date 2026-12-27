import type { InputHandlerConfig } from "./types";
import { encodeBeforeInputEvent } from "./keymap/before-input";
import { ctrlCharForKey, encodeCtrlShiftKey } from "./keymap/control";
import { encodeModifyOtherKey } from "./keymap/modify-other-keys";
import { DEFAULT_CONFIG, sequences } from "./keymap/constants";
import { encodeCommandNavigationKeyEvent, encodeDefaultKeyEvent } from "./keymap/default-mapping";
import { encodeKittyKeyEvent } from "./keymap/kitty";
import { deriveChordKey } from "./keymap/normalization";
import { mapKeySequenceForPty } from "./keymap/pty-map";

export { sequences };

/**
 * Encode a KeyboardEvent into a terminal byte sequence.
 */
export function encodeKeyEvent(
  event: KeyboardEvent,
  config: InputHandlerConfig = DEFAULT_CONFIG,
  kittyFlags = 0,
  modifyOtherKeys = false,
): string {
  if (!event) return "";
  // keyCode 229 marks a key the input method took. It passed any other key on.
  if (event.isComposing && event.keyCode === 229) return "";
  if (kittyFlags !== 0) {
    return encodeKittyKeyEvent(event, kittyFlags);
  }
  if (event.metaKey) return encodeCommandNavigationKeyEvent(event);

  const cfg = { ...DEFAULT_CONFIG, ...config };
  const key = deriveChordKey(event);
  let seq = "";

  // Ctrl+Shift+letter has one form in every state.
  const ctrlShiftSeq = cfg.enableCtrlCombos ? encodeCtrlShiftKey(event, key) : "";
  if (ctrlShiftSeq) return ctrlShiftSeq;
  if (modifyOtherKeys) {
    const otherSeq = encodeModifyOtherKey(event, key);
    if (otherSeq) return otherSeq;
  }

  if (cfg.enableCtrlCombos && event.ctrlKey) {
    seq = ctrlCharForKey(key);
    if (event.altKey && seq) seq = `\x1b${seq}`;
  }

  if (!seq) {
    seq = encodeDefaultKeyEvent(event, key);
  }

  return seq;
}

/**
 * Encode beforeinput events (IME/paste/backspace) into terminal sequences.
 */
export function encodeBeforeInput(event: InputEvent): string {
  return encodeBeforeInputEvent(event);
}

/**
 * Map input sequences to PTY expectations (e.g., DEL vs backspace).
 */
export function mapKeyForPty(seq: string): string {
  return mapKeySequenceForPty(seq);
}
