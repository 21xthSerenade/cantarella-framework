export { CATEGORIES, type Category } from "./categories.js";
export { discoverModules, findModule, type LoadedModule } from "./modules.js";
export { runModule, type RunOutcome } from "./runner.js";
export { listHistory, readRunResults, workspaceDir, type RunRecord } from "./store.js";
export { writeReport, type ReportTemplate } from "./report.js";
export { correlate, diffRuns, type Correlation } from "./correlate.js";
export {
  checksumDirectory,
  installModuleFromFolder,
  installModuleFromNpm,
  readInstalled,
  verifyInstalled,
  type InstalledModule,
} from "./install.js";
export { createModuleTemplate, type TemplateName } from "./scaffold.js";
export { checkForUpdate, installLatest, type UpdateStatus } from "./update.js";
