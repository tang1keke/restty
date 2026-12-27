import { modifierCode } from "./control";

const CONTROL_KEY_CODES: Record<string, number> = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  Backspace: 127,
};

/**
 * `CSI 27 ; modifiers ; code ~` for a key that the legacy encoding cannot tell apart,
 * for modifyOtherKeys state 2. Empty when the legacy encoding applies.
 */
export function encodeModifyOtherKey(event: KeyboardEvent, key: string): string {
  const modifiers = modifierCode(event);
  if (modifiers === 1) return "";
  const controlCode = CONTROL_KEY_CODES[key];
  if (controlCode !== undefined) {
    // Ctrl+Backspace is reported too. Ghostty sends BS for it, which a program behind the PTY
    // mapping could not tell from plain Backspace.
    return `\x1b[27;${modifiers};${controlCode}~`;
  }

  const codepoint = key.codePointAt(0) ?? 0;
  if (key !== String.fromCodePoint(codepoint)) return "";
  // Shift alone types text. A first press reaches the program as text input, so a repeat must too.
  if (modifiers === 2) return "";
  return `\x1b[27;${modifiers};${codepoint}~`;
}
