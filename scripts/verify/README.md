# Browser verification (PH-0)

The frontend has no test runner, so UI behaviour is proven in a real browser. These scripts drive headless Edge or Chrome over the DevTools protocol, with no dependencies (Node 22's global `WebSocket`).

| Script | Does |
|---|---|
| `cdp.mjs` | A minimal DevTools client: launch a headless browser with a fresh profile; one isolated browser context per user; every call has a timeout |
| `nav-matrix.mjs` | Per account: the landing page after sign-in, the sidebar items, and where each typed page URL ends up. `--compare <old.json>` diffs two runs. |

## Safety

- **Only a disposable backend.** Use the backend's `test/harness` (a throwaway local database, random fixture passwords), never a shared one. Both URLs must be on this machine.
- **No secrets.** Sessions are made by signing in through the API from the script and handing the cookies to the browser. Passwords come from the harness's accounts file and are never printed.
- **A production build.** Run against `next build && next start` with `NEXT_PUBLIC_API_BASE_URL` set before the build: it is inlined at build time. Don't use a `next dev` another project or person is running.

## Run

```bash
# backend: see emarath-backend/test/harness/README.md (serve with --cors http://localhost:3091)
NEXT_PUBLIC_API_BASE_URL=http://localhost:5091/api npx next build
npx next start -p 3091 &
node scripts/verify/nav-matrix.mjs --app http://localhost:3091 --api http://localhost:5091/api \
  --accounts <harness run>/accounts.json --out <run>/nav-before.json
# … after a change, rebuild, restart, then:
node scripts/verify/nav-matrix.mjs --app http://localhost:3091 --api http://localhost:5091/api \
  --accounts <harness run>/accounts.json --out <run>/nav-after.json --compare <run>/nav-before.json
```

`--browser <path>` overrides the browser. `--roles MIS,QC` limits the accounts.
