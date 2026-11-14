// Per-role navigation matrix: for every account, where the app lands after sign-in, which sidebar
// items it shows, and where each typed URL ends up. Compare two runs (before/after a change) to
// prove no role's navigation changed except where approved.
//
//   node scripts/verify/nav-matrix.mjs --app http://localhost:3091 --api http://localhost:5091/api \
//        --accounts <run>/accounts.json --out <run>/nav-<label>.json [--roles MIS,QC] [--compare <old.json>]
//
// Run it against a production build of this app (`next build && next start`) whose
// NEXT_PUBLIC_API_BASE_URL points at a disposable backend (emarath-backend/test/harness), never at a
// shared one. Sessions are made by signing in through the API from this process and handing the
// cookies to the browser; passwords come from the accounts file and are never printed.
import fs from "node:fs";
import path from "node:path";
import { launch, openPage } from "./cdp.mjs";

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i].replace(/^--/, "");
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.app || !args.api || !args.accounts || !args.out) {
  console.error(
    "usage: nav-matrix.mjs --app <url> --api <url> --accounts <file> --out <file> [--roles A,B] [--compare <old.json>]",
  );
  process.exit(2);
}
for (const url of [args.app, args.api]) {
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
    throw new Error(`${url} must be on this machine`);
  }
}

/** Every page route of the app (src/app), visited as a typed URL by every role. */
const PATHS = [
  "/dashboard",
  "/leads",
  "/leads/kanban",
  "/leads/import",
  "/leads/import/history",
  "/activities",
  "/calls",
  "/documents",
  "/reports",
  "/analytics",
  "/integrations",
  "/logistics",
  "/accounts",
  "/settings",
  "/settings/users-access/team-members",
  "/settings/users-access/roles-permissions",
  "/settings/users-access/audit-log",
  "/settings/organization/company-details",
  "/settings/sales-crm/sales-pipeline",
];

async function signIn(account) {
  const response = await fetch(`${args.api}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: args.app },
    body: JSON.stringify({ email: account.email, password: account.password }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok)
    throw new Error(`sign-in failed for ${account.role}: ${response.status}`);
  return response.headers.getSetCookie().map((line) => {
    const [pair, ...attributes] = line.split(";").map((part) => part.trim());
    const [name, ...value] = pair.split("=");
    const cookiePath =
      attributes.find((a) => a.toLowerCase().startsWith("path="))?.slice(5) ??
      "/";
    return {
      name,
      value: value.join("="),
      domain: "localhost",
      path: cookiePath,
      httpOnly: true,
    };
  });
}

const NAV = `[...document.querySelectorAll('nav[aria-label="Main"] a')].map((a) => a.getAttribute('aria-label') || a.textContent.trim())`;
const HEADING = `(document.querySelector('main h1, h1')?.textContent || '').trim().slice(0, 80)`;

(async () => {
  const accounts = JSON.parse(fs.readFileSync(args.accounts, "utf8")).filter(
    (account) => !args.roles || args.roles.split(",").includes(account.role),
  );
  const browser = await launch({ browser: args.browser });
  const result = {};
  try {
    for (const account of accounts) {
      const page = await openPage(browser);
      await page.send("Network.setCookies", { cookies: await signIn(account) });
      await page.goto(`${args.app}/`);
      const home = new URL(await page.settle()).pathname;
      const nav = await page.evaluate(NAV);
      const visits = {};
      for (const target of PATHS) {
        await page.goto(`${args.app}${target}`);
        const landed = new URL(await page.settle()).pathname;
        visits[target] = { landed, heading: await page.evaluate(HEADING) };
      }
      result[account.role] = { home, nav, visits };
      console.log(`${account.role}: home ${home}; nav [${nav.join(", ")}]`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  fs.writeFileSync(path.resolve(args.out), JSON.stringify(result, null, 1));

  if (args.compare) {
    const before = JSON.parse(fs.readFileSync(args.compare, "utf8"));
    const differences = [];
    for (const role of Object.keys(result)) {
      const a = before[role];
      const b = result[role];
      if (!a) {
        differences.push(`${role}: absent from the baseline`);
        continue;
      }
      if (a.home !== b.home)
        differences.push(`${role}: home ${a.home} -> ${b.home}`);
      if (JSON.stringify(a.nav) !== JSON.stringify(b.nav)) {
        differences.push(`${role}: nav [${a.nav}] -> [${b.nav}]`);
      }
      for (const target of PATHS) {
        if (a.visits[target]?.landed !== b.visits[target]?.landed) {
          differences.push(
            `${role}: ${target} landed ${a.visits[target]?.landed} -> ${b.visits[target]?.landed}`,
          );
        }
      }
    }
    console.log(`navigation differences: ${differences.length}`);
    for (const line of differences) console.log(`  ${line}`);
    process.exitCode = differences.length ? 1 : 0;
  }
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
