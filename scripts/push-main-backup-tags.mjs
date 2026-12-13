#!/usr/bin/env node
/**
 * Push annotated backup tags at pre–dev→main-sync tips (see sync-commit-branches log).
 *
 *   node scripts/push-main-backup-tags.mjs --tag=backup/pre-creem-subscription-2026-12-13
 *   node scripts/push-main-backup-tags.mjs --tag=... --log=/tmp/sync-commit-branches.log
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { metaRoot, workspaceRoot } from "./lib/workspace.mjs";

const tagArg = process.argv.find((a) => a.startsWith("--tag="));
const logArg = process.argv.find((a) => a.startsWith("--log="));
const TAG = tagArg ? tagArg.slice("--tag=".length) : "";
const LOG = logArg ? logArg.slice("--log=".length) : "/tmp/sync-commit-branches.log";

if (!TAG) {
  console.error("Usage: --tag=backup/pre-creem-subscription-2026-12-13");
  process.exit(1);
}

const MAIN_AHEAD = new Map();
if (fs.existsSync(LOG)) {
  let current = null;
  for (const line of fs.readFileSync(LOG, "utf8").split("\n")) {
    const sec = line.match(/^=== (.+) ===$/);
    if (sec) current = sec[1].trim();
    const upd = line.match(/update remote main from dev \((\d+) commits/);
    if (current && upd) {
      const n = Number(upd[1]);
      MAIN_AHEAD.set(current, Math.max(MAIN_AHEAD.get(current) || 0, n));
    }
  }
}

function run(cmd, cwd) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: "utf8" });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  return { ok: r.status === 0, out };
}

function rel(dir) {
  return path.relative(workspaceRoot, dir) || ".";
}

function isGitRepo(dir) {
  try {
    return fs.statSync(path.join(dir, ".git")).isDirectory();
  } catch {
    return false;
  }
}

const ORG =
  /github\.com[^:/]*[/:](LuminaryWorks|DataLuminary|BlockyEdu|DoerFlow|VistaCast|VistaRemote|SyncroBrain)\//i;

const SCAN_ROOTS = [
  metaRoot,
  path.join(workspaceRoot, "DataLuminary"),
  path.join(workspaceRoot, "BlockyEdu"),
  path.join(workspaceRoot, "DoerFlow"),
  path.join(workspaceRoot, "VistaCast"),
  path.join(workspaceRoot, "VistaRemote"),
  path.join(workspaceRoot, "SyncroBrain"),
  path.join(workspaceRoot, "deployment"),
];

function walk(dir, found, depth = 0) {
  if (depth > 8 || !fs.existsSync(dir)) return;
  if (isGitRepo(dir)) found.add(path.resolve(dir));
  for (const name of fs.readdirSync(dir)) {
    if (name === "node_modules" || name === ".git" || name === ".worktrees") continue;
    const child = path.join(dir, name);
    try {
      if (fs.statSync(child).isDirectory()) walk(child, found, depth + 1);
    } catch {
      /* ignore */
    }
  }
}

const repos = new Set();
for (const root of SCAN_ROOTS) walk(root, repos);

let ok = 0;
let skip = 0;
let fail = 0;

for (const repoPath of [...repos].sort()) {
  const origin = run("git remote get-url origin", repoPath);
  if (!origin.ok || !ORG.test(origin.out)) continue;
  if (!run("git rev-parse origin/main", repoPath).ok) {
    console.log(`skip ${rel(repoPath)}: no origin/main`);
    skip++;
    continue;
  }
  run("git fetch origin --prune", repoPath);
  if (run(`git ls-remote --tags origin "refs/tags/${TAG}"`, repoPath).out.trim()) {
    console.log(`skip ${rel(repoPath)}: tag exists on origin`);
    skip++;
    continue;
  }

  const label = rel(repoPath);
  const behind = MAIN_AHEAD.get(label) || 0;
  const ref = behind > 0 ? `origin/main~${behind}` : "origin/main";
  const sha = run(`git rev-parse ${ref}`, repoPath);
  if (!sha.ok) {
    console.log(`FAIL ${label}: cannot resolve ${ref}`);
    fail++;
    continue;
  }
  const fullSha = sha.out.trim();
  const create = run(
    `git tag -a "${TAG}" ${fullSha} -m "backup: main before dev sync (Creem subscription release)"`,
    repoPath,
  );
  if (!create.ok) {
    console.log(`FAIL ${label}: tag create: ${create.out.split("\n")[0]}`);
    fail++;
    continue;
  }
  const push = run(`git push origin "refs/tags/${TAG}"`, repoPath);
  if (!push.ok) {
    console.log(`FAIL ${label}: push: ${push.out.split("\n")[0]}`);
    fail++;
    continue;
  }
  console.log(`OK ${label} @ ${fullSha.slice(0, 7)}${behind ? ` (${ref})` : ""}`);
  ok++;
}

console.log(`\nTags: ${ok} pushed, ${skip} skipped, ${fail} failed.`);