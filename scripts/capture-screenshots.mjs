/**
 * Captures dashboard evidence screenshots with Chrome DevTools emulation, so each
 * shot is measured at the exact CSS viewport width.
 *
 * Usage:
 *   node scripts/capture-screenshots.mjs [baseUrl]
 *   SCENARIO=state-snapshot-fallback-1440 node scripts/capture-screenshots.mjs  (run with the API stopped)
 *
 * Requires the Vite dev server (default http://localhost:5173/) and the mock API.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const BASE_URL = process.argv[2] || 'http://localhost:5173/';
const DEBUG_PORT = 9333;
const OUTPUT_DIR = resolve('docs/screenshots');
const ONLY = (process.env.SCENARIO || '')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);

const SET_SELECT_VALUE = (selector, value) => `(() => {
  const field = document.querySelector('${selector}');
  const descriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  descriptor.set.call(field, '${value}');
  field.dispatchEvent(new Event('change', { bubbles: true }));
  return field.value;
})()`;

const SET_DATE_VALUE = (selector, value) => `(() => {
  const field = document.querySelector('${selector}');
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor.set.call(field, '${value}');
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
  return field.value;
})()`;

const SCENARIOS = [
  { name: 'desktop-1440', width: 1440, height: 920 },
  { name: 'desktop-1024', width: 1024, height: 900 },
  { name: 'tablet-768', width: 768, height: 1400 },
  { name: 'mobile-390', width: 390, height: 1500 },
  {
    name: 'state-filter-completed-1440',
    width: 1440,
    height: 920,
    action: SET_SELECT_VALUE('#status-filter', 'Completed'),
  },
  {
    name: 'state-filter-empty-768',
    width: 768,
    height: 1500,
    action: SET_DATE_VALUE('#from-date', '2026-11-26'),
  },
  {
    name: 'state-loading-1440',
    width: 1440,
    height: 920,
    pauseApi: true,
    waitAfterNavigate: 1400,
  },
  {
    name: 'state-snapshot-fallback-1440',
    width: 1440,
    height: 920,
  },
  {
    name: 'mobile-nav-open-390',
    width: 390,
    height: 900,
    action: `(() => { document.querySelector('header button').click(); return document.querySelector('nav').className; })()`,
  },
];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));

if (!chromePath) {
  console.error('No Chrome/Edge binary found. Set CHROME_PATH.');
  process.exit(1);
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const profileDir = join(tmpdir(), `jyoti-dashboard-shots-${Date.now()}`);

const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profileDir}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let socket;
let messageId = 0;
const pending = new Map();
let pausedRequests = [];

function send(method, params = {}) {
  messageId += 1;
  const id = messageId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((done, fail) => pending.set(id, { done, fail }));
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  }
  return result.value;
}

async function waitForDebugger() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === 'page');
      if (page) {
        return page.webSocketDebuggerUrl;
      }
    } catch {
      // debugger not ready yet
    }
    await sleep(250);
  }
  throw new Error('Chrome debugger did not become available.');
}

async function main() {
  const wsUrl = await waitForDebugger();
  socket = new WebSocket(wsUrl);

  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);

    if (message.method === 'Fetch.requestPaused') {
      pausedRequests.push(message.params.requestId);
      return;
    }

    if (message.id && pending.has(message.id)) {
      const { done, fail } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        fail(new Error(message.error.message));
      } else {
        done(message.result);
      }
    }
  };

  await new Promise((done) => socket.addEventListener('open', done, { once: true }));

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const scenarios = ONLY.length
    ? SCENARIOS.filter((scenario) => ONLY.includes(scenario.name))
    : SCENARIOS;

  for (const scenario of scenarios) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: scenario.width,
      height: scenario.height,
      deviceScaleFactor: 1,
      mobile: scenario.width < 600,
    });

    await send('Network.emulateNetworkConditions', {
      offline: false,
      latency: scenario.latency || 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });

    pausedRequests = [];

    if (scenario.pauseApi) {
      await send('Fetch.enable', { patterns: [{ urlPattern: '*api/*', requestStage: 'Request' }] });
    } else {
      await send('Fetch.disable');
    }

    await send('Page.navigate', { url: BASE_URL });
    await sleep(scenario.waitAfterNavigate || 2200);

    if (scenario.action) {
      await evaluate(scenario.action);
      await sleep(400);
    }

    const state = await evaluate(`(() => {
      const rows = document.querySelectorAll('tbody tr');
      return {
        rows: rows.length,
        note: document.querySelector('section[id="transactions"] p[role="status"]')?.textContent || '',
        alert: document.querySelector('[role="alert"]')?.textContent?.slice(0, 60) || '',
        loading: Boolean(document.querySelector('[aria-busy="true"]')),
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    })()`);

    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    writeFileSync(join(OUTPUT_DIR, `${scenario.name}.png`), Buffer.from(data, 'base64'));

    if (scenario.pauseApi) {
      for (const requestId of pausedRequests) {
        try {
          await send('Fetch.continueRequest', { requestId });
        } catch {
          // request already cancelled by the page (for example a StrictMode remount)
        }
      }
      pausedRequests = [];
    }

    console.log(
      `${scenario.name}.png | viewport=${scenario.width} | rows=${state.rows} | scroll=${state.scrollWidth}/${state.clientWidth}${
        state.loading ? ' | loading' : ''
      }${state.alert ? ' | alert' : ''}`,
    );
  }

  socket.close();
  chrome.kill();
}

main().catch((error) => {
  console.error(error);
  chrome.kill();
  process.exit(1);
});
