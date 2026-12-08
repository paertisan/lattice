/// <reference types="vite/client" />

/** The embedded fonts' LICENSE.pdf, as an app asset URL (scripts/private-fonts.ts); null without them. */
declare module "virtual:lattice-private-fonts-license" {
  export const fontLicenseUrl: string | null;
}

/** public/polyfills.js, imported for its side effects (vite.config.ts). */
declare module "virtual:webkit-polyfills" {}

declare module "*.po" {
  import type { Messages } from "@lingui/core";
  export const messages: Messages;
}

interface ImportMetaEnv {
  readonly VITE_SYNARA_EMBED_URL?: string;
  /** "1" only in perf-lab builds (scripts/perf-lab.mjs). */
  readonly VITE_PERF_LAB?: string;
  /** "beta" in Lattice Tauri Beta builds, else empty (vite.config.ts). */
  readonly LATTICE_FLAVOR: string;
  /** False in this fork's builds, which never take upstream's updates (vite.config.ts); unset under test. */
  readonly LATTICE_SELF_UPDATE?: boolean;
  /** True in this fork's builds, which hide the features src/platform/fork-features.ts switches off (vite.config.ts); unset under test. */
  readonly LATTICE_FORK_FEATURES?: boolean;
  /** True only in the website's demo build (vite.config.ts, src/web-demo/). */
  readonly LATTICE_WEB_DEMO: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  /** Set by the perf-lab harness while it drives a measurement run. */
  __latticeLab?: boolean;
  __LATTICE_BROWSER_HOST_CONFIG__?: {
    token: string;
    port: number;
  };
}
