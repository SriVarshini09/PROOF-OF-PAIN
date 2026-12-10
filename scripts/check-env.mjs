#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  checkEnvironment,
  formatEnvCheckReport,
  parseEnvFileContent,
} from "../lib/env/check-core.mts";

function loadMergedEnv(cwd) {
  const fileValues = {};
  const envFiles = [".env", ".env.local"];

  for (const fileName of envFiles) {
    const fullPath = path.join(cwd, fileName);
    if (!existsSync(fullPath)) {
      continue;
    }
    const content = readFileSync(fullPath, "utf8");
    const parsed = parseEnvFileContent(content);
    for (const [key, value] of Object.entries(parsed)) {
      fileValues[key] = value;
    }
  }

  return {
    ...fileValues,
    ...process.env,
  };
}

const mergedEnv = loadMergedEnv(process.cwd());
const report = checkEnvironment(mergedEnv);
console.log(formatEnvCheckReport(report));
process.exitCode = report.ok ? 0 : 1;
