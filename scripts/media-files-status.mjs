#!/usr/bin/env node
/**
 * Disk watermark helper for OBJECT_STORAGE_DATA_DIR (replaces mc quota status).
 *
 *   node scripts/media-files-status.mjs --data-path ./.data/object-storage
 *   node scripts/media-files-status.mjs --used-bytes 0
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const BUDGET_BYTES = 120 * 1024 * 1024 * 1024;
const WATERMARKS = { warn70: 0.7, stopTrial80: 0.8, stopWrites90: 0.9 };

function parseArgs(argv) {
  const options = { dataPath: "", usedBytes: null, budgetBytes: BUDGET_BYTES };
  for (let i = 2; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--data-path") options.dataPath = argv[++i];
    else if (arg === "--used-bytes") options.usedBytes = Number(argv[++i]);
    else if (arg === "--budget-bytes") options.budgetBytes = Number(argv[++i]);
    else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: node scripts/media-files-status.mjs [--data-path DIR] [--used-bytes N] [--budget-bytes N]
Default budget: 120 GiB (${BUDGET_BYTES})`);
      process.exit(0);
    }
  }
  return options;
}

function duBytes(root) {
  if (!existsSync(root)) return 0;
  // Prefer `du -sk` when available
  const result = spawnSync("du", ["-sk", root], { encoding: "utf8" });
  if (result.status === 0) {
    const kb = Number(String(result.stdout).trim().split(/\s+/)[0]);
    if (Number.isFinite(kb)) return kb * 1024;
  }
  let total = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, name.name);
      if (name.isDirectory()) walk(full);
      else if (name.isFile()) total += statSync(full).size;
    }
  };
  walk(root);
  return total;
}

function main() {
  const options = parseArgs(process.argv);
  const used =
    options.usedBytes != null && Number.isFinite(options.usedBytes)
      ? options.usedBytes
      : options.dataPath
        ? duBytes(options.dataPath)
        : 0;
  const budget = options.budgetBytes;
  const ratio = budget > 0 ? used / budget : 0;
  const report = {
    usedBytes: used,
    budgetBytes: budget,
    ratio,
    watermarks: WATERMARKS,
    stopNewTrialRecording: ratio >= WATERMARKS.warn70,
    stopAllTrialUploads: ratio >= WATERMARKS.stopTrial80,
    stopNonDeleteWrites: ratio >= WATERMARKS.stopWrites90,
    dataPath: options.dataPath || null,
  };
  console.log(JSON.stringify(report, null, 2));
  if (ratio >= WATERMARKS.stopWrites90) process.exit(2);
  if (ratio >= WATERMARKS.stopTrial80) process.exit(1);
}

main();
