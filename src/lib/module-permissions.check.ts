/**
 * Self-check for the session permission helper (B2A / ADR-0102). No test runner is configured, so
 * this is a plain assert script compiled with the repo's own TypeScript, run from the repository
 * root:
 *
 *     npx tsc src/lib/module-permissions.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/module-permissions.check.js
 */
import assert from "node:assert/strict";
import { hasPermission, type SessionPermissions } from "./module-permissions";

const agent: SessionPermissions = {
  leads: { actions: ["view", "create", "edit", "export"], scope: "OWN" },
  orders: { actions: ["view", "edit"], scope: "OWN" },
};

assert.equal(hasPermission(agent, "leads", "view"), true);
assert.equal(hasPermission(agent, "leads", "create"), true);
assert.equal(hasPermission(agent, "orders", "edit"), true);
assert.equal(hasPermission(agent, "leads", "delete"), false);
assert.equal(hasPermission(agent, "orders", "approve"), false);
assert.equal(hasPermission(agent, "payments", "view"), false);
// No session, or an older backend that sends no permissions: nothing is held.
assert.equal(hasPermission(undefined, "leads", "view"), false);
assert.equal(hasPermission(null, "leads", "view"), false);
assert.equal(hasPermission({}, "dashboard", "view"), false);

console.log("module-permissions: all checks passed");
