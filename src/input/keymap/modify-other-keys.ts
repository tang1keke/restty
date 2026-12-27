import { modifierCode } from "./control";

const CONTROL_KEY_CODES: Record<string, number> = {
  Tab: 9,
  Enter: 13,
  Escape: 27,
  Backspace: 127,
};

/**
 * `CSI 27 ; modifiers ; code ~` for a key that the legacy encoding cannot tell apart,
 * as Ghostty sends it in modifyOtherKeys state 2. Empty when the legacy encoding applies.
 */
export function encodeModifyOtherKey(event: KeyboardEvent, key: string): string {
  const modifiers = modifierCode(event);
  if (modifiers === 1) return "";
  const controlCode = CONTROL_KEY_CODES[key];
  if (controlCode !== undefined) {
    // Ghostty sends BS for Ctrl+Backspace, which the PTY mapping turns into plain Backspace.
    return `\x1b[27;${modifiers};${controlCode}~`;
  }

  const codepoint = key.codePointAt(0) ?? 0;
  if (key !== String.fromCodePoint(codepoint)) return "";
  // Shift alone only selected the character, except where xterm counts it as a control input.
  const shiftOnly = modifiers === 2;
  if (shiftOnly && key !== " " && (codepoint < 0x40 || codepoint > 0x7f)) return "";
  return `\x1b[27;${modifiers};${codepoint}~`;
}
