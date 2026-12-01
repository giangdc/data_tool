#!/usr/bin/env node
// Giao diện web chạy trên máy: npm run ui -> http://localhost:3004
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { config, ROOT_DIR, saveAccounts, accountSummary } from './core/env.js';
import { log } from './core/logger.js';
import { saveRun, recentRuns } from './core/store.js';
import { getContext, closeBrowser, isBrowserOpen, requestStop, clearStop } from './core/browser.js';
import { runFlow, STOP_POINTS } from './flow.js';
import { pushStatus, GHTK_STATUSES } from './systems/ghtk.js';
import { loginAll, logoutAll, sessions } from './session.js';

const PORT = Number(process.env.UI_PORT) || 3004;
const HOST = '127.0.0.1';
const PAGE = path.join(ROOT_DIR, 'public', 'index.html');

// Chỉ 1 việc chạy tại một thời điểm (cùng 1 cửa sổ trình duyệt)
let job = null;
let jobSeq = 0;

function startJob(kind, input, work) {
  if (job?.running) throw Object.assign(new Error('Đang có lượt chạy khác, chờ xong rồi chạy tiếp'), { status: 409 });
  const current = { id: ++jobSeq, kind, input, running: true, logs: [], result: null, error: null, startedAt: Date.now() };
  job = current;
  clearStop();
  const onLog = (msg) => {
    current.logs.push({ at: Date.now(), msg });
    log.step(msg);
  };
  const onState = (state) => { current.result = state; };
  work(onLog, onState)
    .then((result) => { current.result = result; })
    .catch((err) => {
      // Dừng giữa chừng: lỗi thật là "trình duyệt bị đóng" -> báo rõ là do người dùng dừng
      const message = current.stopping ? 'Đã dừng theo yêu cầu' : err.message;
      log.error(message);
      current.error = message;
      if (err.record) current.result = { ...err.record, ...(current.stopping && { error: message }) };
    })
    .finally(() => {
      clearStop();
      current.running = false;
      current.finishedAt = Date.now();
    });
  return { id: current.id };
}

const routes = {
  'GET /api/config': async () => ({
    env: config.name,
    browserOpen: isBrowserOpen(),
    defaults: {
      stock: config.erpStock, phone: config.stockPhone, carrier: config.carrier, ghtkStatus: config.ghtkStatus, until: 'done',
    },
    stopPoints: STOP_POINTS,
    ghtkStatuses: GHTK_STATUSES,
    links: { erp: `${config.erpUrl}/app/supply-chain`, scm: config.scmUrl, ghtk: config.ghtkUrl + config.ghtkApiConfigPath },
    accounts: accountSummary(),
    sessions,
  }),

  // Lưu tài khoản nhập trên giao diện vào .env của máy (mật khẩu không trả ngược về trình duyệt)
  'POST /api/accounts': async ({ body }) => ({ accounts: saveAccounts(body.accounts) }),

  // Đăng nhập cả 3 hệ thống (kèm tài khoản vừa nhập thì lưu trước)
  'POST /api/login': async ({ body }) => {
    if (job?.running) throw Object.assign(new Error('Đang có lượt chạy khác, chờ xong rồi đăng nhập'), { status: 409 });
    if (body.accounts) saveAccounts(body.accounts);
    return startJob('login', {}, (onLog) => loginAll(onLog));
  },

  'POST /api/logout': async () => startJob('logout', {}, (onLog) => logoutAll(onLog)),

  'POST /api/run': async ({ body }) => {
    if (!String(body.contract ?? '').trim()) throw Object.assign(new Error('Chưa nhập số hợp đồng'), { status: 400 });
    return startJob('flow', body, async (onLog, onState) => {
      try {
        const record = await runFlow(body, onLog, onState);
        saveRun(record);
        return record;
      } catch (err) {
        if (err.record) saveRun(err.record);
        throw err;
      }
    });
  },

  'POST /api/ghtk': async ({ body }) => {
    const codes = String(body.codes ?? '').split(/[\s,]+/).filter(Boolean).join(',');
    if (!codes) throw Object.assign(new Error('Chưa nhập mã vận đơn'), { status: 400 });
    return startJob('ghtk', body, async (onLog) => ({ trackingCode: codes, ghtkStatus: await pushStatus(codes, String(body.status), onLog) }));
  },

  // Dừng lượt đang chạy: bật cờ dừng + đóng trình duyệt để cắt thao tác đang dở
  'POST /api/stop': async () => {
    if (!job?.running) return { stopped: false };
    if (!job.stopping) {
      job.stopping = true;
      job.logs.push({ at: Date.now(), msg: '⏹ Đang dừng theo yêu cầu…' });
      requestStop();
      await closeBrowser();
    }
    return { stopped: true };
  },

  'GET /api/job': async () => job && { ...job, elapsedMs: (job.finishedAt || Date.now()) - job.startedAt },

  'GET /api/runs': async () => recentRuns(30),

  // Mở cửa sổ trình duyệt của tool để đăng nhập sẵn các hệ thống
  'POST /api/browser/open': async ({ body }) => {
    const ctx = await getContext();
    const url = { erp: `${config.erpUrl}/app/supply-chain`, scm: config.scmUrl, ghtk: config.ghtkUrl + config.ghtkApiConfigPath }[body.system];
    if (url) {
      const page = await ctx.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await page.bringToFront();
    }
    return { browserOpen: true };
  },

  'POST /api/browser/close': async () => {
    if (job?.running) throw Object.assign(new Error('Đang chạy, không đóng trình duyệt được'), { status: 409 });
    await closeBrowser();
    return { browserOpen: false };
  },
};

async function readBody(req) {
  if (req.method !== 'POST') return {};
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw Object.assign(new Error('Dữ liệu gửi lên không hợp lệ'), { status: 400 });
  }
}

function send(res, status, data, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type.startsWith('application/json') ? JSON.stringify(data) : data);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return send(res, 200, await readFile(PAGE, 'utf8'), 'text/html; charset=utf-8');
    }
    const handler = routes[`${req.method} ${url.pathname}`];
    if (!handler) return send(res, 404, { error: 'Không tìm thấy' });
    send(res, 200, await handler({ query: url.searchParams, body: await readBody(req) }));
  } catch (err) {
    log.error(err.message);
    send(res, err.status && err.status >= 400 && err.status < 500 ? err.status : 500, { error: err.message });
  }
});

function openBrowser(target) {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', target]]
    : process.platform === 'darwin' ? ['open', [target]]
    : ['xdg-open', [target]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

server.listen(PORT, HOST, () => {
  const target = `http://localhost:${PORT}`;
  log.ok(`GH quầy Tool (${config.name}) đang chạy: ${target}  — Ctrl+C để dừng`);
  if (!process.argv.includes('--no-open')) openBrowser(target);
});

// Tắt server thì đóng luôn cửa sổ trình duyệt của tool
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => closeBrowser().finally(() => process.exit(0)));
}
