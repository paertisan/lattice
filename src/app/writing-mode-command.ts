/**
 * Writing mode's switch as the command table throws it. The mode itself
 * (editor/latex/latex-writing-mode.ts) loads here, when the switch is first
 * thrown, so the app's startup carries one call and none of it.
 */
import type { TrellisController } from "../trellis/trellis-controller";

/** Enter writing mode, or leave it. */
export function toggleWritingMode(trellis: TrellisController): void {
  void import("../editor/latex/latex-writing-mode").then((mode) => mode.setWritingMode(trellis, !mode.writingMode()));
}
