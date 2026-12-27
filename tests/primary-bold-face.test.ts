import { expect, test } from "bun:test";
import { createFontEntry } from "../src/fonts";
import { isPrimaryBoldFace } from "../src/runtime/create-runtime/codepoint-utils";

test("only the bold file of the primary face shares its metrics", () => {
  const face = (label: string) => createFontEntry({} as never, label);
  const primary = face("Hack");
  expect(isPrimaryBoldFace(face("Hack Bold"), primary)).toBe(true);
  expect(isPrimaryBoldFace(face("Hack bold italic"), primary)).toBe(false);
  expect(isPrimaryBoldFace(face("Noto Sans CJK bold"), primary)).toBe(false);
  expect(isPrimaryBoldFace(primary, primary)).toBe(false);
});
