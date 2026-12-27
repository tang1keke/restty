import type { WebGLState } from "../../renderer";
import { buildWebGLTickContext } from "./render-tick-webgl-context";
import { renderWebGLGlyphPipeline } from "./render-tick-webgl-glyph-pipeline";
import { populateWebGLOverlays } from "./render-tick-webgl-overlays";
import { populateWebGLSceneData } from "./render-tick-webgl-scene";
import type { WebGLTickDeps } from "./render-tick-webgl.types";

/** Draw one frame. Returns false when there was nothing to draw. */
export function tickWebGL(deps: WebGLTickDeps, state: WebGLState): boolean {
  const ctx = buildWebGLTickContext(deps, state);
  if (!ctx) return false;

  populateWebGLSceneData(ctx);
  populateWebGLOverlays(ctx);
  renderWebGLGlyphPipeline(ctx);
  return true;
}
