import { initWebGPUCore, type WebGPUCoreOptions, type WebGPUCoreState } from "../../renderer";
import { loadResttyWasm, type ResttyWasm } from "../../wasm";
import { createResttyFontResourceStore } from "../fonts/font-resource-store";
import type { ResttyRuntimeSession, ResttyWasmLogListener } from "./resources";

/**
 * Create a new runtime session that lazily loads the WASM module and
 * initializes the WebGPU core on first use. Multiple panes can
 * share a single session to avoid duplicate resource loading.
 */
export function createResttyRuntimeSession(): ResttyRuntimeSession {
  let wasmPromise: Promise<ResttyWasm> | null = null;
  // Opaque and translucent canvases need pipelines for different formats.
  const webgpuCorePromises = new Map<boolean, Promise<WebGPUCoreState | null>>();
  const wasmLogListeners = new Set<ResttyWasmLogListener>();
  const fontResourceStore = createResttyFontResourceStore();

  const forwardWasmLog = (message: string) => {
    for (const listener of wasmLogListeners) {
      listener(message);
    }
  };

  return {
    getWasm: () => {
      if (!wasmPromise) {
        wasmPromise = loadResttyWasm({ log: forwardWasmLog });
      }
      return wasmPromise;
    },
    getWebGPUCore: (canvas: HTMLCanvasElement, options: WebGPUCoreOptions = {}) => {
      const transparent = options.transparent === true;
      let core = webgpuCorePromises.get(transparent);
      if (!core) {
        core = initWebGPUCore(canvas, { transparent });
        webgpuCorePromises.set(transparent, core);
      }
      return core;
    },
    getFontResourceStore: () => fontResourceStore,
    addWasmLogListener: (listener: ResttyWasmLogListener) => {
      wasmLogListeners.add(listener);
    },
    removeWasmLogListener: (listener: ResttyWasmLogListener) => {
      wasmLogListeners.delete(listener);
    },
  };
}

let defaultResttyRuntimeSession: ResttyRuntimeSession | null = null;

/** Return the global default session, creating it on first call. */
export function getDefaultResttyRuntimeSession(): ResttyRuntimeSession {
  if (!defaultResttyRuntimeSession) {
    defaultResttyRuntimeSession = createResttyRuntimeSession();
  }
  return defaultResttyRuntimeSession;
}
