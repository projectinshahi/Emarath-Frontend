/**
 * Self-check for the member wizard's Role choices (RA-1). No test runner is configured, so this
 * is a plain assert script compiled with the repo's own TypeScript (the `format.check.ts` rule),
 * run from the repository root:
 *
 *     npx tsc src/lib/role-options.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/role-options.check.js
 */
import assert from "node:assert/strict";
import { assignableRoleOptions } from "./role-options";

const AGENT = { id: "agent", name: "Sales Agent", assignable: true };
const MIS = { id: "mis", name: "MIS", assignable: false };
const BDM = { id: "bdm", name: "BDM", assignable: false };
const OLDER_SERVER = { id: "older", name: "Accounts Executive" };
const ROLES = [AGENT, MIS, BDM, OLDER_SERVER];

// A new member is offered only what the server lets an account be given.
assert.deepEqual(
  assignableRoleOptions(ROLES, null).map((role) => role.id),
  ["agent", "older"],
  "held roles are not offered to a new member",
);

// An existing member keeps the role they are saved with, even a held one.
assert.deepEqual(
  assignableRoleOptions(ROLES, "mis").map((role) => role.id),
  ["agent", "mis", "older"],
  "the saved role stays selectable",
);

// Only the saved role is kept: another held role is still not offered.
assert.equal(
  assignableRoleOptions(ROLES, "mis").some((role) => role.id === "bdm"),
  false,
  "a different held role is not offered",
);

// A server without the field (before RA-1) leaves every role selectable.
assert.deepEqual(
  assignableRoleOptions([OLDER_SERVER], null).map((role) => role.id),
  ["older"],
  "a missing flag means assignable",
);

// Order and objects are the server's, untouched.
const kept = assignableRoleOptions(ROLES, null);
assert.equal(kept[0], AGENT, "the same objects, in the server's order");

console.log("role-options.check: all assertions passed");
