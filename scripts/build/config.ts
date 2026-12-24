/**
 * Build CLI Configuration
 *
 * Loads from data/config.json.
 * Defaults applied for all optional settings.
 */

import { loadConfig, DocConfig } from "../../src/naming.js";
import { WORKSPACE as ROOT } from "../../src/paths.js";


// ─── Build Config ───────────────────────────────────────────────────────────

export interface BuildConfig {
  /** Project root directory. */
  root: string;
  /** Naming config (name, dirs, separators). */
  naming: DocConfig;
  /** Directories to scan for source files. */
  sourceDirs: readonly string[];
  /** Valid source extensions. */
  sourceExts: readonly string[];
}

// ─── Defaults ───────────────────────────────────────────────────────────────

const DEFAULTS = {
  sourceExts: [".typ"],
} as const;

// ─── Config Loader ──────────────────────────────────────────────────────────

export function loadBuildConfig(): BuildConfig {
  const naming = loadConfig();

  return {
    root: ROOT,
    naming,
    sourceDirs: [naming.cvDir, naming.coverDir],
    sourceExts: DEFAULTS.sourceExts,
  };
}
