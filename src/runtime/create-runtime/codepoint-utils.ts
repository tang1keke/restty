import type { FontEntry } from "../../fonts";

export function isLikelyEmojiCodepoint(cp: number): boolean {
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return true;
  if (cp >= 0x1f300 && cp <= 0x1faff) return true;
  if (cp >= 0x2300 && cp <= 0x23ff) return true;
  if (cp >= 0x2600 && cp <= 0x27bf) return true;
  if (cp >= 0x2b50 && cp <= 0x2b55) return true;
  return false;
}

/** Whether a character takes two terminal cells (East Asian wide, fullwidth and emoji). */
export function isWideCodepoint(cp: number): boolean {
  if (cp < 0x1100) return false;
  if (cp <= 0x115f) return true;
  if (cp >= 0x2e80 && cp <= 0xa4cf) return cp !== 0x303f;
  if (cp >= 0xa960 && cp <= 0xa97f) return true;
  if (cp >= 0xac00 && cp <= 0xd7a3) return true;
  if (cp >= 0xf900 && cp <= 0xfaff) return true;
  if (cp >= 0xfe30 && cp <= 0xfe6f) return true;
  if (cp >= 0xff00 && cp <= 0xff60) return true;
  if (cp >= 0xffe0 && cp <= 0xffe6) return true;
  if (cp >= 0x1f300 && cp <= 0x1faff) return true;
  return cp >= 0x20000 && cp <= 0x3fffd;
}

/** Half of a flag. Two of them make one flag in two cells. */
export function isRegionalIndicator(cp: number): boolean {
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
}

export function isVariationSelectorCodepoint(cp: number): boolean {
  if (cp >= 0xfe00 && cp <= 0xfe0f) return true;
  if (cp >= 0xe0100 && cp <= 0xe01ef) return true;
  return false;
}

export function isCombiningMarkCodepoint(cp: number): boolean {
  if (cp >= 0x0300 && cp <= 0x036f) return true;
  if (cp >= 0x1ab0 && cp <= 0x1aff) return true;
  if (cp >= 0x1dc0 && cp <= 0x1dff) return true;
  if (cp >= 0x20d0 && cp <= 0x20ff) return true;
  if (cp >= 0xfe20 && cp <= 0xfe2f) return true;
  return false;
}

export function isEmojiModifierCodepoint(cp: number): boolean {
  return cp >= 0x1f3fb && cp <= 0x1f3ff;
}

export function isCoverageIgnorableCodepoint(cp: number): boolean {
  if (cp === 0x200c || cp === 0x200d) return true;
  if (isVariationSelectorCodepoint(cp)) return true;
  if (isCombiningMarkCodepoint(cp)) return true;
  if (cp >= 0xe0020 && cp <= 0xe007f) return true;
  return false;
}

export function shouldMergeTrailingClusterCodepoint(cp: number): boolean {
  if (cp === 0x200c || cp === 0x200d) return true;
  if (isVariationSelectorCodepoint(cp)) return true;
  if (isCombiningMarkCodepoint(cp)) return true;
  if (isEmojiModifierCodepoint(cp)) return true;
  return false;
}

export function resolvePresentationPreference(
  text: string,
  chars: string[],
): "emoji" | "text" | "auto" {
  if (text.includes("\ufe0f")) return "emoji";
  if (text.includes("\ufe0e")) return "text";
  if (text.includes("\u200d")) return "emoji";
  for (let i = 0; i < chars.length; i += 1) {
    const cp = chars[i].codePointAt(0) ?? 0;
    if (isLikelyEmojiCodepoint(cp)) return "emoji";
  }
  return "auto";
}

export function stylePreferenceFromFlags(
  bold: boolean,
  italic: boolean,
): "regular" | "bold" | "italic" | "bold_italic" {
  if (bold && italic) return "bold_italic";
  if (bold) return "bold";
  if (italic) return "italic";
  return "regular";
}

export function isAppleSymbolsFont(entry: FontEntry | undefined | null): boolean {
  return !!entry && /\bapple symbols\b/i.test(entry.label ?? "");
}

export function fontEntryHasBoldStyle(entry: FontEntry | undefined | null): boolean {
  return !!entry && /\bbold\b/i.test(entry.label ?? "");
}

/** Whether a face is the bold file of the primary face, named "<primary> bold". */
export function isPrimaryBoldFace(
  entry: FontEntry | undefined | null,
  primary: FontEntry | undefined | null,
): boolean {
  if (!entry || !primary) return false;
  return entry.label.toLowerCase() === `${primary.label.toLowerCase()} bold`;
}

export function fontEntryHasItalicStyle(entry: FontEntry | undefined | null): boolean {
  return !!entry && /\b(italic|oblique)\b/i.test(entry.label ?? "");
}
