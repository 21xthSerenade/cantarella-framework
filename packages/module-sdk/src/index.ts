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
