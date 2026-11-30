/**
 * Runs the QA checks from docs/QA_TEST_CASES.csv against the running dashboard.
 *
 * Usage: node scripts/qa-check.mjs [baseUrl]
 * Requires the Vite dev server and the mock API on http://localhost:8768.
 */
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE_URL = process.argv[2] || 'http://localhost:5173/';
const API_URL = process.env.API_BASE_URL || 'http://localhost:8768';
const DEBUG_PORT = 9334;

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
const results = [];
const consoleErrors = [];

function record(id, area, passed, detail) {
  results.push({ id, area, status: passed ? 'Pass' : 'Fail', detail });
  console.log(`${id.padEnd(6)} ${area.padEnd(26)} ${passed ? 'PASS' : 'FAIL'}  ${detail}`);
}

const chrome = spawn(
  chromePath,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${join(tmpdir(), `jyoti-qa-${Date.now()}`)}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let socket;
let messageId = 0;
const pending = new Map();
let pauseApiRequests = false;
let failApiRequests = false;
const pausedRequests = [];

function send(method, params = {}) {
  messageId += 1;
  const id = messageId;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((done, fail) => pending.set(id, { done, fail }));
}

async function evaluate(expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) {
    throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  }
  return result.value;
}

async function waitFor(expression, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await evaluate(expression);
    if (value) {
      return value;
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for: ${expression}`);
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
      // not ready
    }
    await sleep(250);
  }
  throw new Error('Chrome debugger did not become available.');
}

async function loadPage() {
  await evaluate('1');
  await send('Page.navigate', { url: BASE_URL });
  await waitFor("document.querySelectorAll('tbody tr').length > 0", 10000);
  await sleep(150);
}

async function setSelect(selector, value) {
  await evaluate(`(() => {
    const field = document.querySelector('${selector}');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, '${value}');
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(220);
}

async function setDate(selector, value) {
  await evaluate(`(() => {
    const field = document.querySelector('${selector}');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '${value}');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await sleep(220);
}

const rowSnapshot = `(() => {
  const rows = [...document.querySelectorAll('tbody tr')];
  return rows.map((row) => {
    const cells = row.querySelectorAll('td');
    return {
      id: cells[0]?.textContent.trim(),
      date: cells[3]?.querySelector('time')?.dateTime,
      status: cells[4]?.textContent.trim(),
      amount: cells[5]?.textContent.trim(),
    };
  });
})()`;

async function runChecks() {
  const wsUrl = await waitForDebugger();
  socket = new WebSocket(wsUrl);

  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);

    if (message.method === 'Fetch.requestPaused') {
      const requestId = message.params.requestId;
      // A reload can cancel a paused request before we answer it, so ignore those races.
      if (failApiRequests) {
        send('Fetch.failRequest', { requestId, errorReason: 'ConnectionRefused' }).catch(() => {});
      } else if (pauseApiRequests) {
        pausedRequests.push(requestId);
      } else {
        send('Fetch.continueRequest', { requestId }).catch(() => {});
      }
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
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 920,
    deviceScaleFactor: 1,
    mobile: false,
  });

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(message.params.exceptionDetails.text || 'Uncaught exception');
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      consoleErrors.push(message.params.args.map((arg) => arg.value || arg.description).join(' '));
    }
  });

  await loadPage();

  // QA-01 / QA-02 / QA-03: API health and data integrity
  const healthResponse = await fetch(`${API_URL}/health`);
  record('QA-01', 'Check API health', healthResponse.status === 200, `GET /health → ${healthResponse.status}`);

  const summary = await (await fetch(`${API_URL}/api/summary`)).json();
  const transactions = await (await fetch(`${API_URL}/api/transactions`)).json();
  const completed = transactions.filter((row) => row.status === 'Completed');
  const completedTotal = completed.reduce((total, row) => total + row.amount_inr, 0);
  const pendingCount = transactions.filter((row) => row.status === 'Pending').length;
  record(
    'QA-02',
    'Check summary endpoint',
    completedTotal === summary.total_sales_inr &&
      completed.length === summary.completed_transactions &&
      pendingCount === summary.pending_transactions,
    `completed sum ${completedTotal} = total_sales_inr ${summary.total_sales_inr}; completed ${completed.length}; pending ${pendingCount}`,
  );

  const uniqueApiIds = new Set(transactions.map((row) => row.transaction_id)).size;
  record(
    'QA-03',
    'Check transactions endpoint',
    transactions.length === 48 && uniqueApiIds === 48,
    `${transactions.length} rows, ${uniqueApiIds} unique transaction IDs`,
  );

  // QA-05 / QA-06 / QA-07: rendering
  const header = await evaluate(`(() => ({
    h1: document.querySelector('h1')?.textContent.trim(),
    subtitle: document.querySelector('h1 + p')?.textContent.trim(),
    period: document.querySelector('header p[aria-label]')?.textContent.trim(),
    controls: document.querySelectorAll('select, input[type="date"]').length,
  }))()`);
  record(
    'QA-05',
    'Header',
    header.h1 === 'Sales overview' && header.period === 'November 2026' && header.controls === 4,
    `h1 "${header.h1}", period "${header.period}", ${header.controls} controls`,
  );

  const cards = await evaluate(`[...document.querySelectorAll('article')].map((card) => card.textContent.replace(/\\s+/g, ' ').trim())`);
  const cardsOk =
    cards.length === 3 &&
    cards[0].includes('INR 54,888') &&
    cards[1].includes('12') &&
    cards[2].includes('12');
  record('QA-06', 'Summary cards', cardsOk, cards.join(' | '));

  let rows = await evaluate(rowSnapshot);
  record(
    'QA-07',
    'Table rendering',
    rows.length === 48 && new Set(rows.map((row) => row.id)).size === 48,
    `${rows.length} rows rendered, ${new Set(rows.map((row) => row.id)).size} unique IDs`,
  );

  // QA-04: sidebar navigation active state
  await evaluate("document.querySelector('nav a[href=\"#transactions\"]').click()");
  await sleep(300);
  const navState = await evaluate(`(() => ({
    current: document.querySelector('nav [aria-current="page"]')?.textContent.replace(/\\s+/g, ' ').trim(),
    hash: location.hash,
  }))()`);
  await evaluate("document.querySelector('nav a[href=\"#overview\"]').click()");
  await sleep(200);
  record(
    'QA-04',
    'Sidebar links',
    navState.current === '02Transactions' && navState.hash === '#transactions',
    `active item "${navState.current}", hash ${navState.hash}`,
  );

  // QA-08..QA-11: status filters
  for (const [id, status] of [
    ['QA-08', 'Completed'],
    ['QA-09', 'Pending'],
    ['QA-10', 'Refunded'],
    ['QA-11', 'Failed'],
  ]) {
    await setSelect('#status-filter', status);
    rows = await evaluate(rowSnapshot);
    record(
      id,
      `${status} filter`,
      rows.length === 12 && rows.every((row) => row.status === status),
      `${rows.length} rows, all statuses ${[...new Set(rows.map((row) => row.status))].join('/')}`,
    );
  }

  // QA-12: reset restores full list
  await evaluate("document.querySelector('[role=\"group\"] button').click()");
  await sleep(250);
  rows = await evaluate(rowSnapshot);
  const resetState = await evaluate(`(() => ({
    status: document.querySelector('#status-filter').value,
    sort: document.querySelector('#sort-order').value,
    resetDisabled: document.querySelector('[role="group"] button').disabled,
  }))()`);
  record(
    'QA-12',
    'Filter reset',
    rows.length === 48 && resetState.status === 'All' && resetState.sort === 'newest' && resetState.resetDisabled,
    `${rows.length} rows, status ${resetState.status}, sort ${resetState.sort}`,
  );

  // QA-13 / QA-14: date ordering
  await setSelect('#sort-order', 'newest');
  const newest = (await evaluate(rowSnapshot)).map((row) => row.date);
  record(
    'QA-13',
    'Sort latest',
    newest.every((date, index) => index === 0 || newest[index - 1] >= date),
    `first ${newest[0]} … last ${newest[newest.length - 1]}`,
  );

  await setSelect('#sort-order', 'oldest');
  const oldest = (await evaluate(rowSnapshot)).map((row) => row.date);
  record(
    'QA-14',
    'Sort earliest',
    oldest.every((date, index) => index === 0 || oldest[index - 1] <= date),
    `first ${oldest[0]} … last ${oldest[oldest.length - 1]}`,
  );

  // QA-15: empty state
  await setSelect('#sort-order', 'newest');
  await setDate('#from-date', '2026-11-26');
  const empty = await evaluate(`(() => ({
    rows: document.querySelectorAll('tbody tr').length,
    message: document.querySelector('section[id="transactions"] h3')?.textContent.trim(),
    summary: document.querySelector('section[id="transactions"] p[role="status"]')?.textContent.trim(),
  }))()`);
  record(
    'QA-15',
    'Empty state',
    empty.rows === 0 && empty.message === 'No transactions match these filters',
    `"${empty.message}" / "${empty.summary}"`,
  );
  await evaluate("document.querySelector('[role=\"group\"] button').click()");
  await sleep(250);

  // QA-23: semantic elements
  const semantics = await evaluate(`(() => ({
    header: Boolean(document.querySelector('header')),
    nav: Boolean(document.querySelector('nav[aria-label]')),
    main: Boolean(document.querySelector('main')),
    table: Boolean(document.querySelector('table')),
    columnHeaders: [...document.querySelectorAll('thead th')].filter((th) => th.scope === 'col').length,
    caption: Boolean(document.querySelector('table caption')),
  }))()`);
  record(
    'QA-23',
    'Semantic elements',
    semantics.header && semantics.nav && semantics.main && semantics.table && semantics.columnHeaders === 6 && semantics.caption,
    `${semantics.columnHeaders} scope=col headers, caption ${semantics.caption ? 'present' : 'missing'}`,
  );

  // QA-22: keyboard operability (reload so focus starts at the top of the document)
  await send('Page.reload');
  await waitFor("document.querySelectorAll('tbody tr').length > 0", 10000);
  await sleep(300);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await sleep(150);
  const firstFocus = await evaluate('document.activeElement?.textContent.trim()');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await sleep(150);
  const secondFocus = await evaluate(`(() => ({
    tag: document.activeElement?.tagName,
    text: document.activeElement?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 24),
  }))()`);
  record(
    'QA-22',
    'Keyboard',
    firstFocus === 'Skip to dashboard content' && secondFocus.tag === 'A',
    `first Tab → "${firstFocus}", second Tab → ${secondFocus.tag} "${secondFocus.text}"`,
  );

  // QA-24: palette and typography tokens
  const visual = await evaluate(`(() => {
    const sidebar = getComputedStyle(document.querySelector('nav'));
    const body = getComputedStyle(document.body);
    const title = getComputedStyle(document.querySelector('h1'));
    const card = getComputedStyle(document.querySelector('article'));
    return {
      sidebarBg: sidebar.backgroundColor,
      bodyBg: body.backgroundColor,
      fontSize: body.fontSize,
      titleSize: title.fontSize,
      cardRadius: card.borderRadius,
      cardPadding: card.padding,
    };
  })()`);
  record(
    'QA-24',
    'Visual consistency',
    visual.sidebarBg === 'rgb(23, 47, 67)' &&
      visual.bodyBg === 'rgb(245, 248, 247)' &&
      visual.titleSize === '30px' &&
      visual.cardRadius === '18px' &&
      visual.cardPadding === '22px 26px 24px',
    `navy sidebar, #F5F8F7 page, h1 ${visual.titleSize}, radius ${visual.cardRadius}, padding ${visual.cardPadding}`,
  );

  // QA-26: console clean during interaction (checked before the failure scenarios)
  record(
    'QA-26',
    'Console',
    consoleErrors.length === 0,
    consoleErrors.length === 0 ? 'no console errors or uncaught exceptions' : consoleErrors.join(' | '),
  );

  // QA-16: API unavailable
  await send('Fetch.enable', { patterns: [{ urlPattern: '*api/*', requestStage: 'Request' }] });
  failApiRequests = true;
  await send('Page.reload');
  // Wait for the reloaded document to settle: either the snapshot table or the error panel.
  await waitFor(`(() => {
    if (document.readyState !== 'complete') return false;
    if (document.querySelector('[aria-busy="true"]')) return false;
    if (!document.querySelector('#dashboard-content')) return false;
    return document.querySelectorAll('tbody tr').length > 0 || Boolean(document.querySelector('[role="alert"]'));
  })()`, 12000);
  const fallback = await evaluate(`(() => {
    const notice = [...document.querySelectorAll('[role="status"]')]
      .map((element) => element.textContent)
      .join(' ')
      .replace(/\\s+/g, ' ')
      .trim();
    return {
      rows: document.querySelectorAll('tbody tr').length,
      total: document.querySelector('section[aria-label="Sales summary"]')?.textContent || '',
      notice,
      alert: Boolean(document.querySelector('[role="alert"]')),
    };
  })()`);
  record(
    'QA-16',
    'API unavailable falls back to snapshot',
    fallback.rows === 48 &&
      /bundled data snapshot/i.test(fallback.notice) &&
      /54,888/.test(fallback.total) &&
      !fallback.alert,
    `rows=${fallback.rows} notice=${fallback.notice.slice(0, 80)} alert=${fallback.alert}`,
  );
  failApiRequests = false;

  // QA-17: loading state
  pauseApiRequests = true;
  pausedRequests.length = 0;
  await send('Page.reload');
  const loadingText = await waitFor("document.querySelector('[aria-busy=\"true\"]')?.textContent.trim().replace(/\\s+/g, ' ')", 8000);
  record(
    'QA-17',
    'Loading state',
    /Loading dashboard data/.test(loadingText),
    loadingText.slice(0, 80),
  );
  pauseApiRequests = false;
  for (const requestId of pausedRequests) {
    try {
      await send('Fetch.continueRequest', { requestId });
    } catch {
      // request cancelled by reload
    }
  }
  await send('Fetch.disable');
  await loadPage();

  // QA-18 / QA-19 / QA-20 / QA-21: responsive layout
  for (const [id, area, width, height] of [
    ['QA-18', 'Desktop', 1440, 920],
    ['QA-19', 'Small desktop', 1024, 900],
    ['QA-20', 'Tablet', 768, 1000],
    ['QA-21', 'Mobile', 390, 800],
  ]) {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 600,
    });
    await sleep(350);
    const layout = await evaluate(`(() => {
      const doc = document.documentElement;
      const cards = document.querySelector('section[aria-label]');
      const columns = getComputedStyle(cards).gridTemplateColumns.split(' ').length;
      const tableRegion = document.querySelector('section[id="transactions"] > div:last-child') || document.querySelector('table');
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
        columns,
        sidebarVisible: getComputedStyle(document.querySelector('nav')).visibility,
        overflowX: getComputedStyle(document.querySelector('table').parentElement).overflowX,
      };
    })()`);
    const noPageOverflow = layout.scrollWidth <= layout.clientWidth + 1;
    const stacked = width < 900 ? layout.columns === 1 : layout.columns === 3;
    record(
      id,
      `${area} ${width}px`,
      noPageOverflow && stacked,
      `scrollWidth ${layout.scrollWidth}/${layout.clientWidth}, ${layout.columns} card column(s), sidebar ${layout.sidebarVisible}, table overflow ${layout.overflowX}`,
    );
  }

  // QA-21b: mobile navigation toggle
  await evaluate("document.querySelector('header button').click()");
  await sleep(300);
  const navOpen = await evaluate(`(() => ({
    expanded: document.querySelector('header button').getAttribute('aria-expanded'),
    sidebarVisible: getComputedStyle(document.querySelector('nav')).visibility,
  }))()`);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(300);
  const navClosed = await evaluate(`(() => ({
    expanded: document.querySelector('header button').getAttribute('aria-expanded'),
    sidebarVisible: getComputedStyle(document.querySelector('nav')).visibility,
  }))()`);
  record(
    'QA-21b',
    'Mobile navigation',
    navOpen.expanded === 'true' &&
      navOpen.sidebarVisible === 'visible' &&
      navClosed.expanded === 'false' &&
      navClosed.sidebarVisible === 'hidden',
    `open: aria-expanded=${navOpen.expanded}/${navOpen.sidebarVisible}, Escape → ${navClosed.expanded}/${navClosed.sidebarVisible}`,
  );

  socket.close();
  chrome.kill();

  const failed = results.filter((result) => result.status === 'Fail');
  const lines = [
    `QA run — ${new Date().toISOString()}`,
    `App: ${BASE_URL}   API: ${API_URL}`,
    `Browser: Google Chrome (headless, Chrome DevTools emulation)`,
    '',
    ...results.map((result) => `${result.id},${result.area},${result.status},${result.detail}`),
    '',
    `Summary: ${results.length - failed.length}/${results.length} passed`,
  ];
  writeFileSync(join('docs', 'QA_RUN.txt'), `${lines.join('\n')}\n`);
  console.log(`\n${results.length - failed.length}/${results.length} passed → docs/QA_RUN.txt`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

runChecks().catch((error) => {
  console.error(error);
  chrome.kill();
  process.exit(1);
});
