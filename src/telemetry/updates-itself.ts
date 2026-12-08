/**
 * False on Linux, where Lattice ships as an AppImage that updates by hand: its
 * release has no updater archive, latest.json has no Linux entry, and the
 * backend does not register the updater plugin there (lib.rs). False on the
 * experimental Windows host too. An Android browser opening the web demo is
 * not the Linux desktop (`hostPlatform`).
 *
 * False everywhere in this fork's builds (`LATTICE_SELF_UPDATE`,
 * vite.config.ts): the feed the updater reads is upstream's, so "Update now"
 * would install upstream Lattice over the fork. The same answer keeps the move
 * to upstream's native app from being offered (app-overlays.tsx). The suite
 * leaves the flag unset and still runs the updater as upstream ships it.
 */
import { hostPlatform } from "../platform/host-platform";

export function updatesItself(): boolean {
  return import.meta.env.LATTICE_SELF_UPDATE !== false && hostPlatform() === "mac";
}
