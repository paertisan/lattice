/**
 * The live preview's state, as a small pill over the PDF: downloading rtex,
 * starting, the first layout, live, a layout catching up, or stopped; a first
 * layout that never comes says so a minute after the preamble loaded and, if it
 * persists, offers to reinstall rtex (a fresh download and build folders). Its dot
 * pulses while a quiet build brings the full PDF up to date. It
 * floats over the pages rather than joining the PDF toolbar, so it costs the
 * toolbar no width in a narrow panel. Live preview is on by default, so a Mac
 * that cannot run it or a download that failed shows nothing here: the PDF
 * just updates with each build, and Settings says why.
 */
import { useSyncExternalStore } from "react";
import { useLingui } from "@lingui/react/macro";
import { RotateCw } from "lucide-react";
import { Tip } from "../components/icon-tip";
import type { LivePreviewSession, LivePreviewSnapshot } from "./live-preview-session";
import type { LivePreviewState } from "./use-live-preview";
import "./live-preview.css";

type Tone = "busy" | "live" | "pending" | "stopped";

type Actions = { onRetry: () => void; onReinstall: () => void };

export function LivePreviewStatus({ state, ...actions }: { state: LivePreviewState } & Actions) {
  if (state.kind === "off" || state.kind === "unavailable" || state.kind === "download-failed") return null;
  if (state.kind === "running") return <RunningStatus session={state.session} {...actions} />;
  return <StatusPill state={state} snapshot={null} {...actions} />;
}

function RunningStatus({ session, ...actions }: { session: LivePreviewSession } & Actions) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  return <StatusPill state={{ kind: "running", session }} snapshot={snapshot} {...actions} />;
}

function StatusPill({ state, snapshot, onRetry, onReinstall }: {
  state: LivePreviewState;
  snapshot: LivePreviewSnapshot | null;
} & Actions) {
  const { t } = useLingui();
  let tone: Tone = "busy";
  let label: string;
  let detail: string | null = null;
  // A click restarts a stopped preview, and reinstalls one still without a
  // first layout after a minute.
  let action: (() => void) | null = null;
  let actionLabel = t`Restart live preview`;
  if (state.kind === "downloading") {
    const percent = Math.round(state.progress * 100);
    label = t`Setting up live preview… ${percent}%`;
    detail = t`Downloading rtex, about 4 MB`;
  } else if (snapshot?.overdue) {
    tone = "pending";
    action = onReinstall;
    actionLabel = t`Reinstall live preview`;
    label = t`Live preview is taking long`;
    detail = [
      t`Something in the document may keep LuaLaTeX busy, such as a loop or a package waiting for input: that needs a fix in the document, which a reinstall will not bring. The PDF still updates with each build.`,
      t`If it persists with a document that compiles, click to reinstall live preview: rtex downloads again and lays the document out from scratch. You can also turn it off in Settings › Editor & builds.`,
    ].join("\n\n");
  } else if (state.kind === "starting" || snapshot?.phase === "starting") {
    label = t`Starting live preview…`;
  } else if (state.kind === "failed") {
    tone = "stopped";
    label = t`Live preview stopped`;
    detail = state.message;
  } else if (snapshot?.phase === "first-layout") {
    label = t`First layout…`;
  } else if (snapshot?.phase === "exited") {
    tone = "stopped";
    label = t`Live preview stopped`;
    detail = snapshot.detail;
  } else if (snapshot?.phase === "uncompiled") {
    tone = "pending";
    label = t`Waiting for the document to compile`;
  } else if (snapshot?.phase === "paused") {
    tone = "pending";
    label = t`Live typing paused`;
    detail = t`rtex could not load the preamble for live typing. The preview still updates after each full layout and build.`;
  } else if (snapshot?.layoutPending) {
    tone = "pending";
    label = t`Layout updating`;
  } else {
    tone = "live";
    label = t`Live`;
  }
  const stopped = tone === "stopped";
  if (stopped) action = onRetry;
  // The pulse stands in for the Build button's spinner and the PDF's
  // "Updating…", which a quiet build does not show (quiet-builds.ts).
  const rebuilding = !stopped && snapshot?.rebuilding === true;
  const rebuildNote = rebuilding ? t`The full PDF is rebuilding in the background. Page breaks, references and jumps to the source catch up when it finishes.` : null;
  // Only what the pill does not already say: with nothing to add there is no tip, and a click is named when nothing else explains it.
  const more = [detail ?? (action ? actionLabel : null), rebuildNote].filter(Boolean);
  const tip = more.length > 0 ? [label, ...more].join("\n\n") : null;
  return (
    <div className="live-preview-status-host" data-rebuilding={rebuilding || undefined}>
      <Tip label={tip && <span className="live-preview-status-tip">{tip}</span>} side="top">
        {action ? (
          <button type="button" className="live-preview-status" data-tone={tone} onClick={action} aria-label={t`${label}. ${actionLabel}`}>
            <span className="live-preview-status-dot" aria-hidden="true" />
            <span className="live-preview-status-label">{label}</span>
            <RotateCw size={11} aria-hidden="true" />
          </button>
        ) : (
          <span className="live-preview-status" data-tone={tone} role="status" tabIndex={0} aria-label={label}>
            <span className="live-preview-status-dot" aria-hidden="true" />
            <span className="live-preview-status-label">{label}</span>
          </span>
        )}
      </Tip>
    </div>
  );
}
