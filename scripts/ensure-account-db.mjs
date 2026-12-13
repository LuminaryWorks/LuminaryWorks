#!/usr/bin/env node
/**
 * Create the account database on the already-running control-plane Postgres.
 * Does not print passwords.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = join(root, "deploy", "env", "control-plane.env");
const script = join(root, "deploy", "compose", "init", "add-account-db.sh");

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!existsSync(envFile)) {
  fail("Missing deploy/env/control-plane.env. Copy the example and fill secrets first.");
}

let envText = readFileSync(envFile, "utf8");
function readKey(name) {
  const match = envText.match(new RegExp(`^${name}=(.*)$`, "m"));
  return match?.[1]?.trim() ?? "";
}

function upsert(name, value) {
  const line = `${name}=${value}`;
  if (new RegExp(`^${name}=`, "m").test(envText)) {
    envText = envText.replace(new RegExp(`^${name}=.*$`, "m"), line);
  } else {
    envText = `${envText.replace(/\s*$/, "")}\n${line}\n`;
  }
}

if (!readKey("ACCOUNT_DB_USER")) upsert("ACCOUNT_DB_USER", "account");
if (!readKey("ACCOUNT_DB_NAME")) upsert("ACCOUNT_DB_NAME", "account");
if (!readKey("ACCOUNT_DB_PASSWORD")) {
  upsert("ACCOUNT_DB_PASSWORD", randomBytes(24).toString("hex"));
  console.log("Wrote a new ACCOUNT_DB_PASSWORD into deploy/env/control-plane.env");
}
writeFileSync(envFile, envText, { encoding: "utf8" });

const project = readKey("CONTROL_PLANE_PROJECT") || "luminary-works";
const password = readKey("ACCOUNT_DB_PASSWORD");
const user = readKey("ACCOUNT_DB_USER") || "account";
const db = readKey("ACCOUNT_DB_NAME") || "account";
const admin = readKey("CONTROL_PLANE_DB_ADMIN_USER") || "lw_pg";

const result = spawnSync(
  "docker",
  [
    "compose",
    "--env-file",
    envFile,
    "-p",
    project,
    "-f",
    join(root, "deploy", "compose", "control-plane.yaml"),
    "-f",
    join(root, "deploy", "compose", "control-plane.dev-ports.yaml"),
    "exec",
    "-T",
    "control-plane-db",
    "env",
    `ACCOUNT_DB_PASSWORD=${password}`,
    `ACCOUNT_DB_USER=${user}`,
    `ACCOUNT_DB_NAME=${db}`,
    `CONTROL_PLANE_DB_ADMIN_USER=${admin}`,
    "sh",
  ],
  {
    cwd: root,
    input: readFileSync(script),
    stdio: ["pipe", "inherit", "inherit"],
  },
);
if (result.status !== 0) process.exit(result.status || 1);
console.log(`account db ready on 127.0.0.1:5433/${db} (password is ACCOUNT_DB_PASSWORD, not printed)`);
