import type { PtyTransport } from "../../pty";
import type {
  ResttyRuntimeInputPayload,
  ResttyFontHintTarget,
  ResttyFontInput,
  ResttyShaderStage,
  ResttyTerminalOpacity,
  ResttyTouchSelectionMode,
} from "./models";
import type { ResttyRuntimeCallbacks, ResttyRuntimeSession } from "./resources";
import type { GhosttyTheme } from "../../theme";

/**
 * DOM/session fields required to mount a runtime instance.
 */
export type ResttyRuntimeMountConfig = {
  /** Target canvas element for terminal rendering. */
  canvas: HTMLCanvasElement;
  /** Shared session for WASM/WebGPU resource reuse across panes. */
  session?: ResttyRuntimeSession;
  /** Hidden textarea for IME composition input. */
  imeInput?: HTMLTextAreaElement | null;
  /**
   * Ancestor of the canvas and IME input that receives the terminal's keyboard events
   * instead of the window. Keys typed in the terminal do not propagate past it.
   */
  keyboardTarget?: HTMLElement;
};

/**
 * Advanced runtime service hooks and adapters.
 */
export type ResttyRuntimeServicesConfig = {
  /** Callbacks for state-change notifications. */
  callbacks?: ResttyRuntimeCallbacks;
  /** PTY transport layer for terminal I/O. */
  ptyTransport?: PtyTransport;
  /**
   * Optional hook to transform or suppress terminal/program input
   * before it is written to the terminal core.
   */
  beforeInput?: (payload: ResttyRuntimeInputPayload) => string | null | void;
  /**
   * Optional hook to transform or suppress PTY output before it is
   * written to the terminal core. Some queries, such as device attributes and
   * window size, are answered before the hook. One that reaches it, such as a
   * cursor position request, gets no reply when its output is suppressed.
   */
  beforeRenderOutput?: (payload: ResttyRuntimeInputPayload) => string | null | void;
};

/**
 * Terminal behavior/config shared across panes and runtime creation.
 */
export type ResttyTerminalConfig = {
  /** Renderer backend preference (default "auto"). */
  renderer?: "auto" | "webgpu" | "webgl2";
  /** Font size in CSS pixels. */
  fontSize?: number;
  /** Enable programming ligature shaping across adjacent operator cells (default true). */
  ligatures?: boolean;
  /** Enable TrueType hinting during atlas rasterization (default false). */
  fontHinting?: boolean;
  /**
   * Hinting target mode passed to text-shaper when hinting is enabled.
   * - auto: infer from pixel mode
   * - light: prefer light/subpixel-like vertical hinting
   * - normal: prefer full hinting
   */
  fontHintTarget?: ResttyFontHintTarget;
  /**
   * Font sizing mode used by text-shaper scale resolution.
   * - em: interpret fontSize as EM size
   * - height: interpret fontSize as full font height (ascender-descender-lineGap)
   */
  fontSizeMode?: "em" | "height";
  /**
   * Alpha blending strategy.
   * - native: GPU-native premultiplied alpha
   * - linear: linear-space blending
   * - linear-corrected: linear-space with gamma correction
   */
  alphaBlending?: "native" | "linear" | "linear-corrected";
  /**
   * Render to a translucent canvas with this opacity, composited by the page.
   * Omit for an opaque canvas. With an opacity, WebGPU blends in sRGB.
   */
  opacity?: ResttyTerminalOpacity;
  /** Ordered terminal fonts. Omit to use the built-in local-first fallback chain. */
  fonts?: ResttyFontInput[];
  /** Initial Ghostty-compatible color theme applied before the runtime becomes ready. */
  theme?: GhosttyTheme;
  /** Maximum scale factor for the symbol atlas texture. */
  maxSymbolAtlasScale?: number;
  /** Per-glyph scale overrides matched by regex. */
  fontScaleOverrides?: { match: RegExp; scale: number }[];
  /**
   * Fonts with proportional glyphs, matched by label. As the primary font, such a face
   * gets cells the width of a common letter and its glyphs are centered in them.
   */
  proportionalFonts?: RegExp[];
  /** Scale factor applied to Nerd Font icons. */
  nerdIconScale?: number;
  /** Automatically resize the terminal on container/window changes (default true). */
  autoResize?: boolean;
  /**
   * Limit the canvas backing size in physical pixels. A larger terminal is drawn at a
   * lower pixel ratio and scaled by the browser. A grid set with `resize(cols, rows)`
   * keeps its size and gets smaller cells.
   */
  maxCanvasSize?: { dimension: number; area: number };
  /** Show the centered cols x rows badge while resizing (default true). */
  showResizeOverlay?: boolean;
  /**
   * Forward terminal-generated reply bytes to the PTY transport (default true).
   * Set false when a backend/headless terminal is authoritative for replies.
   */
  forwardTerminalReplies?: boolean;
  /** Let programs read and write the clipboard with OSC 52 (default true). */
  programClipboardAccess?: boolean;
  /**
   * Copy and paste shortcuts outside macOS.
   * - ctrl: Ctrl+C copies a selection and Ctrl+V pastes, with or without Shift (default)
   * - ctrl-shift: only Ctrl+Shift+C, Ctrl+Shift+V and Shift+Insert; Ctrl+C and Ctrl+V
   *   always go to the program
   */
  clipboardShortcuts?: "ctrl" | "ctrl-shift";
  /**
   * Keep text committed by an input method on screen until the program answers, for at most
   * this many milliseconds (default 0). The next composition then starts after it, not over it.
   */
  imeCommitHoldMs?: number;
  /** Attach resize/focus listeners to the window object. */
  attachWindowEvents?: boolean;
  /** Attach pointer/keyboard listeners to the canvas. */
  attachCanvasEvents?: boolean;
  /**
   * Touch selection behavior on pointerType=touch:
   * - drag: immediate drag-selection (legacy behavior)
   * - long-press: selection starts after press timeout (default)
   * - off: disable touch selection, keep touch scrolling
   */
  touchSelectionMode?: ResttyTouchSelectionMode;
  /**
   * Long-press timeout in ms for touch selection intent.
   * Only used when touchSelectionMode is "long-press".
   */
  touchSelectionLongPressMs?: number;
  /**
   * Pointer move threshold in CSS pixels before long-press selection is
   * canceled and touch pan-scroll takes priority.
   */
  touchSelectionMoveThresholdPx?: number;
  /** Optional render-stage shader chain. */
  shaderStages?: ResttyShaderStage[];
  /**
   * Maximum scrollback buffer size in bytes passed to the WASM terminal.
   * Default is 10_000_000 (10MB).
   */
  maxScrollbackBytes?: number;
  /**
   * Deprecated alias for maxScrollbackBytes.
   * If both are set, maxScrollbackBytes takes precedence.
   */
  maxScrollback?: number;
};

/**
 * Configuration for creating a Restty runtime instance.
 */
export type ResttyRuntimeConfig = {
  /** DOM/session fields required to mount the runtime. */
  mount: ResttyRuntimeMountConfig;
  /** Terminal behavior/config applied to the runtime instance. */
  terminal?: ResttyTerminalConfig;
  /** Service hooks and adapters used by the runtime. */
  services?: ResttyRuntimeServicesConfig;
};
