/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Collector origin, set only for Vercel Production, e.g. `https://api.tellplot.com`. */
  readonly VITE_TELLPLOT_COLLECTOR_URL?: string;
  /** Short commit hash injected by `vite.config.ts` from `VERCEL_GIT_COMMIT_SHA`; empty when absent. */
  readonly VITE_TELLPLOT_APP_VERSION?: string;
}

interface Navigator {
  /** Global Privacy Control signal (https://globalprivacycontrol.org); absent in most browsers. */
  readonly globalPrivacyControl?: boolean;
}
