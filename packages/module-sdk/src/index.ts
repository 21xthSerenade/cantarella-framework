export type RiskLevel = "info" | "low" | "medium" | "high" | "critical";
export type ModuleKind = "native" | "wrapper";

export interface ModuleOption {
  name: string;
  type: "string" | "number" | "boolean";
  description: string;
  required?: boolean;
  default?: string | number | boolean;
}

export interface ExternalToolRequirement {
  name: string;
  command: string;
  supported_versions?: string;
  install_hint?: string;
  install?: ToolInstallRecipe;
}

// Where an external tool comes from. The source is explicit in the
// recipe and shown to the user before anything is installed, so a Mac
// user always sees their own path (brew, go, pipx, npm, GitHub
// releases) instead of a Linux only instruction.
export type InstallSource =
  | "apt"
  | "brew"
  | "pkg"
  | "go"
  | "pipx"
  | "gem"
  | "npm"
  | "cargo"
  | "github"
  | "manual";

// One install step for one platform. `package` is the system package,
// pipx, gem, npm or cargo name. `module` is the Go module path for
// `go install <module>@latest`. `repo` and `asset` name a GitHub
// release: `asset` may use {version} for the release tag without a
// leading v and {arch} for the machine architecture (x86_64 or
// arm64, remapped through `arch_map` when a project uses other
// tokens). `bin_path` is the executable inside the downloaded
// archive, relative to the archive root, when it is not at the top
// level. `checksum` names a checksum file published in the same
// release (for example `trivy_{version}_checksums.txt`); the engine
// verifies the downloaded asset against it when present. `fallback`
// is a second step to try when the first one fails, for example apt
// on Kali with a Go install as the fallback on plain Debian.
export interface InstallStep {
  source: InstallSource;
  package?: string;
  module?: string;
  repo?: string;
  asset?: string;
  bin_path?: string;
  checksum?: string;
  url?: string;
  note?: string;
  arch_map?: Record<string, string>;
  fallback?: InstallStep;
}

// A platform the tool cannot be installed on, with the honest reason.
export interface UnavailableStep {
  available: false;
  reason: string;
}

export type InstallPlatformStep = InstallStep | UnavailableStep;

// The install recipe for one external tool. A missing platform key
// means the tool is not installable there. `wsl` is the Windows
// path: installs run inside WSL exactly like Linux, so it usually
// mirrors `linux`, except for tools that need real hardware. The
// optional `warning` is shown in the picker before install, for
// example that wireless tools need real wifi hardware.
export interface ToolInstallRecipe {
  linux?: InstallPlatformStep;
  macos?: InstallPlatformStep;
  termux?: InstallPlatformStep;
  wsl?: InstallPlatformStep;
  warning?: string;
}

export const INSTALL_SOURCES: InstallSource[] = [
  "apt",
  "brew",
  "pkg",
  "go",
  "pipx",
  "gem",
  "npm",
  "cargo",
  "github",
  "manual",
];

export const INSTALL_PLATFORMS = ["linux", "macos", "termux", "wsl"] as const;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function validateInstallStep(value: unknown, label: string): InstallStep {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an install step object.`);
  }
  const step = value as Partial<InstallStep> & { available?: unknown };
  if (step.available === false) {
    throw new Error(`${label} is marked unavailable; use the platform step shape instead.`);
  }
  if (step.source === undefined || !INSTALL_SOURCES.includes(step.source as InstallSource)) {
    throw new Error(`${label} has an invalid install source: ${String(step.source)}.`);
  }
  const source = step.source as InstallSource;
  if (
    (source === "apt" ||
      source === "brew" ||
      source === "pkg" ||
      source === "pipx" ||
      source === "gem" ||
      source === "npm" ||
      source === "cargo") &&
    !isNonEmptyString(step.package)
  ) {
    throw new Error(`${label} uses ${source} but has no package name.`);
  }
  if (source === "go" && !isNonEmptyString(step.module)) {
    throw new Error(`${label} uses go but has no module path.`);
  }
  if (source === "github") {
    if (!isNonEmptyString(step.repo) || !/^[^/\s]+\/[^/\s]+$/.test(step.repo)) {
      throw new Error(`${label} uses github but has no owner/repo.`);
    }
    if (step.asset !== undefined && !isNonEmptyString(step.asset)) {
      throw new Error(`${label} has an empty github asset pattern.`);
    }
  }
  if (source === "manual" && !isNonEmptyString(step.note) && !isNonEmptyString(step.url)) {
    throw new Error(`${label} uses manual but has no instructions.`);
  }
  for (const field of ["bin_path", "checksum", "url", "note"] as const) {
    if (step[field] !== undefined && !isNonEmptyString(step[field])) {
      throw new Error(`${label} has an empty ${field}.`);
    }
  }
  if (step.arch_map !== undefined) {
    if (typeof step.arch_map !== "object" || step.arch_map === null || Array.isArray(step.arch_map)) {
      throw new Error(`${label} has an invalid arch_map.`);
    }
    for (const [key, token] of Object.entries(step.arch_map)) {
      if (!isNonEmptyString(key) || !isNonEmptyString(token)) {
        throw new Error(`${label} has an invalid arch_map entry.`);
      }
    }
  }
  if (step.fallback !== undefined) {
    const fallback = step.fallback as Partial<InstallStep> & { available?: unknown };
    if (fallback.available === false) {
      throw new Error(`${label} fallback must be an install step, not an unavailable step.`);
    }
    if (fallback.fallback !== undefined) {
      throw new Error(`${label} fallback must not have its own fallback.`);
    }
    validateInstallStep(step.fallback, `${label} fallback`);
  }
  return step as InstallStep;
}

// Validate one tool install recipe. Unknown top level keys are
// rejected so a typo in a platform name fails loudly instead of
// silently dropping a platform.
export function validateToolInstall(value: unknown): ToolInstallRecipe {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Install recipe must be an object.");
  }
  const recipe = value as Partial<ToolInstallRecipe> & Record<string, unknown>;
  for (const key of Object.keys(recipe)) {
    if (key !== "warning" && !(INSTALL_PLATFORMS as readonly string[]).includes(key)) {
      throw new Error(`Install recipe has an unknown key: ${key}.`);
    }
  }
  if (recipe.warning !== undefined && !isNonEmptyString(recipe.warning)) {
    throw new Error("Install recipe has an empty warning.");
  }
  for (const platform of INSTALL_PLATFORMS) {
    const step = recipe[platform];
    if (step === undefined) continue;
    if (typeof step !== "object" || step === null || Array.isArray(step)) {
      throw new Error(`Install recipe for ${platform} must be a step object.`);
    }
    const candidate = step as Partial<InstallStep> & { available?: unknown; reason?: unknown };
    if (candidate.available === false) {
      if (!isNonEmptyString(candidate.reason)) {
        throw new Error(`Install recipe for ${platform} is unavailable but has no reason.`);
      }
      continue;
    }
    if (candidate.available !== undefined) {
      throw new Error(`Install recipe for ${platform} has an invalid available flag.`);
    }
    validateInstallStep(step, `Install recipe for ${platform}`);
  }
  return recipe as ToolInstallRecipe;
}

export interface ModuleManifest {
  schema_version: 1;
  id: string;
  name: string;
  version: string;
  category: string;
  kind: ModuleKind;
  risk: RiskLevel;
  description: string;
  entry: string;
  core_api: string;
  maintenance?: "active" | "deprecated" | "discontinued";
  options?: ModuleOption[];
  external_tools?: ExternalToolRequirement[];
}

export interface ModuleRunRequest {
  schema_version: 1;
  run_id: string;
  module_id: string;
  target: string;
  options: Record<string, string | number | boolean>;
  workspace: string;
}

export type ModuleEvent =
  | { type: "progress"; message: string; percent?: number; at?: string }
  | { type: "result"; summary: string; data: Record<string, unknown>; at?: string }
  | { type: "finding"; title: string; severity: RiskLevel; description: string; at?: string }
  | { type: "done"; summary: string; at?: string }
  | { type: "error"; message: string; at?: string };

const RISK_LEVELS: RiskLevel[] = ["info", "low", "medium", "high", "critical"];

export function validateManifest(value: unknown): ModuleManifest {
  if (typeof value !== "object" || value === null) {
    throw new Error("Manifest must be a JSON object.");
  }
  const manifest = value as Partial<ModuleManifest>;
  const required = [
    "schema_version",
    "id",
    "name",
    "version",
    "category",
    "kind",
    "risk",
    "description",
    "entry",
    "core_api",
  ] as const;
  for (const field of required) {
    if (manifest[field] === undefined || manifest[field] === "") {
      throw new Error(`Manifest is missing required field: ${field}`);
    }
  }
  if (manifest.schema_version !== 1) {
    throw new Error(`Unsupported manifest schema_version: ${String(manifest.schema_version)}`);
  }
  if (manifest.kind !== "native" && manifest.kind !== "wrapper") {
    throw new Error(`Invalid module kind: ${String(manifest.kind)}`);
  }
  if (!RISK_LEVELS.includes(manifest.risk as RiskLevel)) {
    throw new Error(`Invalid risk level: ${String(manifest.risk)}`);
  }
  if (!/^[a-z0-9][a-z0-9/_-]*$/.test(manifest.id as string)) {
    throw new Error(`Invalid module id: ${String(manifest.id)}`);
  }
  return manifest as ModuleManifest;
}
