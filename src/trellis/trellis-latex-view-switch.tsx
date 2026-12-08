/**
 * A .tex file's Source / Visual switch in its panel header: how its editor
 * draws it (latex-view-choice.ts). Only the active document's is live;
 * another tab's keeps its room, inert, as the view modes do (see
 * trellis-header-tools.tsx).
 *
 * Writing sits beside them as the way into writing mode
 * (editor/latex/latex-writing-mode.ts), which loads when first asked for. It
 * is never the selected one: writing mode is focus mode, where this header is
 * not drawn, and leaving it brings back the Source or Visual chosen before.
 *
 * Memoized: the header beside it renders again with each step of a build,
 * and the switch has nothing to draw for those.
 */
import { memo, type ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { CodeXml, PenLine, Type } from "lucide-react";
import { SegmentedControl } from "../components/ui/segmented-control";
import { chooseLatexView, useLatexView, type LatexView } from "../editor/latex/latex-view-choice";
import type { TrellisController } from "./trellis-controller";

type Choice = LatexView | "writing";

/** Outside the component: React Compiler does not compile one that holds an import(). */
function choose(controller: TrellisController, choice: Choice): void {
  if (choice !== "writing") return chooseLatexView(choice);
  void import("../editor/latex/latex-writing-mode").then((mode) => mode.setWritingMode(controller, true));
}

export const LatexViewSwitch = memo(function LatexViewSwitch({ controller, active, reserve }: {
  controller: TrellisController;
  active: boolean;
  /** Wraps the switch when it only holds its place (the header's inert reserve). */
  reserve: (children: ReactNode) => ReactNode;
}) {
  const { t } = useLingui();
  const view = useLatexView();
  const sourceName = t({ context: "LaTeX editor view", message: "Source" });
  const visualName = t({ context: "LaTeX editor view", message: "Visual" });
  const writingName = t({ context: "LaTeX editor view", message: "Writing" });
  const items = [
    { value: "source" as const, label: <><CodeXml size={14} /><span className="trellis-mode-name">{sourceName}</span></>, title: sourceName },
    { value: "visual" as const, label: <><Type size={14} /><span className="trellis-mode-name">{visualName}</span></>, title: visualName },
    { value: "writing" as const, label: <><PenLine size={14} /><span className="trellis-mode-name">{writingName}</span></>, title: writingName },
  ];
  if (!active) return reserve(<SegmentedControl<Choice> value="source" onChange={() => {}} ariaLabel="" className="trellis-view-switcher" items={items} />);
  return <SegmentedControl<Choice> value={view} onChange={(choice) => choose(controller, choice)} ariaLabel={t`LaTeX editor view`} className="trellis-view-switcher" items={items} />;
});
