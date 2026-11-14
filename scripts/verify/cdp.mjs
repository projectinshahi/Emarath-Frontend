// A minimal Chrome DevTools Protocol client for the verification scripts: no dependencies
// (Node 22's global WebSocket), headless Edge or Chrome, one isolated browser context per user.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Starts a headless browser with a fresh profile and returns a connected client. */
export async function launch({ browser } = {}) {
  const exe = browser ?? DEFAULT_BROWSERS.find((file) => fs.existsSync(file));
  if (!exe) throw new Error("no Edge/Chrome found; pass --browser <path>");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "emarath-verify-"));
  const child = spawn(
    exe,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i += 1) await sleep(100);
  if (!fs.existsSync(portFile)) throw new Error("browser did not start");
  const [port, wsPath] = fs.readFileSync(portFile, "utf8").trim().split("\n");
  const client = await connect(`ws://127.0.0.1:${port}${wsPath}`);
  client.close = async () => {
    try {
      await client.send("Browser.close", {}, undefined, 5000);
    } catch {
      // already gone
    }
    try {
      child.kill();
    } catch {
      // already gone
    }
    client.socket.close();
    // Edge holds the profile briefly after exit; leave it for the OS temp cleaner.
  };
  return client;
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  const listeners = [];
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject, timer } = pending.get(message.id);
      pending.delete(message.id);
      clearTimeout(timer);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
    } else if (message.method) {
      for (const listener of listeners) listener(message);
    }
  };
  return {
    socket,
    /** Every call has a timeout: a hang must fail loudly, never look like success. */
    send(method, params = {}, sessionId, timeoutMs = 30000) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} timed out`));
        }, timeoutMs);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params, sessionId }));
      });
    },
    on(listener) {
      listeners.push(listener);
    },
  };
}

/** A page in its own browser context (separate cookies), ready to drive. */
export async function openPage(client) {
  const { browserContextId } = await client.send("Target.createBrowserContext");
  const { targetId } = await client.send("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  const { sessionId } = await client.send("Target.attachToTarget", {
    targetId,
    flatten: true,
  });
  for (const domain of ["Page", "Runtime", "Network"]) {
    await client.send(`${domain}.enable`, {}, sessionId);
  }
  const page = {
    sessionId,
    send: (method, params, timeoutMs) =>
      client.send(method, params, sessionId, timeoutMs),
    async evaluate(expression) {
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.text);
      return result.value;
    },
    async goto(url) {
      await page.send("Page.navigate", { url });
    },
    /** Waits until the URL has stopped changing for `quietMs` (client-side redirects included). */
    async settle({ quietMs = 1500, maxMs = 25000 } = {}) {
      const started = Date.now();
      let last = "";
      let since = Date.now();
      while (Date.now() - started < maxMs) {
        let href = "";
        try {
          href = await page.evaluate(
            "document.readyState === 'complete' ? location.href : ''",
          );
        } catch {
          href = "";
        }
        if (href && href === last) {
          if (Date.now() - since >= quietMs) return href;
        } else {
          last = href;
          since = Date.now();
        }
        await sleep(250);
      }
      return last;
    },
    async close() {
      await client.send("Target.closeTarget", { targetId });
      await client.send("Target.disposeBrowserContext", { browserContextId });
    },
  };
  return page;
}
