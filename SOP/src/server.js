#!/usr/bin/env node
// Giao diện web chạy trên máy: npm run ui -> http://localhost:3007
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { config, credentials, saveEnvValue, ROOT_DIR, OUTPUT_DIR } from './core/env.js';
import { log } from './core/logger.js';
import { saveRun, recentRuns, savePackages, loadPackages, saveCustomers, loadCustomers, saveServiceOptions, loadServiceOptions } from './core/store.js';
import { getContext, closeBrowser, isBrowserOpen, browserHeadless, openPortal } from './core/browser.js';
import { createOrder, fetchPackages, fetchCustomers, fetchServiceOptions } from './sop/order.js';
import { CUSTOMER_TYPES, DEFAULT_CUSTOMER_TYPE } from './sop/customer.js';
import { SERVICES } from './sop/services.js';
import { FAST_SERVICES, FAST_BLOCKED, fastAvailable, runFast, fastOrders, comboPlan, FAST_DIR } from './fast/fast.js';

const PORT = config.uiPort;
const HOST = '127.0.0.1';
const PAGE = path.join(ROOT_DIR, 'public', 'index.html');

// Chỉ 1 lượt chạy tại một thời điểm (cùng 1 cửa sổ trình duyệt). kind: order | packages | customers | service-options
let job = null;
let jobSeq = 0;

// Lượt "Tạo nhanh (API)": độc lập với lượt bấm portal (không dùng trình duyệt)
let fastJob = null;
let fastSeq = 0;

const busy = () => Object.assign(new Error('Đang có lượt chạy khác, chờ xong rồi chạy tiếp'), { status: 409 });

function startJob(kind, input, work) {
  if (job?.running) throw busy();
  const current = { id: ++jobSeq, kind, input, running: true, logs: [], result: null, error: null, authError: false, startedAt: Date.now() };
  job = current;
  const onLog = (msg) => {
    current.logs.push({ at: Date.now(), msg });
    log.step(msg);
  };
  work(onLog)
    .then((result) => { current.result = result; })
    .catch((err) => {
      log.error(err.message);
      current.error = err.message;
      current.authError = err.status === 401;
      if (err.record) current.result = err.record;
    })
    .finally(() => {
      current.running = false;
      current.finishedAt = Date.now();
    });
  return { id: current.id };
}

const routes = {
  'GET /api/config': async () => {
    const { user, password } = credentials();
    return {
      env: config.name,
      portalUrl: config.sopUrl,
      // Chỉ báo có/không + tên tài khoản, không trả mật khẩu
      account: user,
      credentialsConfigured: Boolean(user && password),
      browserOpen: isBrowserOpen(),
      browserHeadless: browserHeadless(),
      headless: config.headless,
      defaults: config.defaults,
      customerTypes: CUSTOMER_TYPES,
      defaultCustomerType: DEFAULT_CUSTOMER_TYPE,
    };
  },

  // Lưu tài khoản vào .env của máy này. Mật khẩu để trống = giữ mật khẩu đang lưu
  'POST /api/settings': async ({ body }) => {
    const user = String(body.user ?? '').trim();
    const password = String(body.password ?? '');
    if (!/^\S{2,100}$/.test(user)) throw Object.assign(new Error('Tài khoản không hợp lệ'), { status: 400 });
    if (password.length > 100 || /[\r\n]/.test(password)) throw Object.assign(new Error('Mật khẩu không hợp lệ'), { status: 400 });
    if (!password && !credentials().password) throw Object.assign(new Error('Nhập mật khẩu'), { status: 400 });
    saveEnvValue('SOP_USER', user);
    if (password) saveEnvValue('SOP_PASSWORD', password);
    // Tài khoản đổi -> bỏ phiên cũ trong cửa sổ trình duyệt bằng cách đăng xuất ở lượt chạy sau
    return { account: user, credentialsConfigured: true };
  },

  // Đăng nhập thử (mở portal, tự đăng nhập nếu cần)
  'POST /api/login': async ({ body }) => {
    if (job?.running) throw busy();
    const ctx = await getContext({ headless: body.headless });
    const page = ctx.pages()[0] || (await ctx.newPage());
    await openPortal(page, `${config.sopUrl}/quan-ly-khach-hang/khach-hang/danh-sach`);
    return { ok: true, account: credentials().user };
  },

  // Đăng nhập lại: xoá cookie phiên của portal rồi đăng nhập bằng tài khoản đang lưu
  'POST /api/relogin': async ({ body }) => {
    if (job?.running) throw busy();
    const ctx = await getContext({ headless: body.headless });
    await ctx.clearCookies();
    await ctx.pages()[0]?.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch {} }).catch(() => {});
    const page = ctx.pages()[0] || (await ctx.newPage());
    await openPortal(page, `${config.sopUrl}/quan-ly-khach-hang/khach-hang/danh-sach`);
    return { ok: true, account: credentials().user };
  },

  // 1 đơn (body) hoặc nhiều đơn chạy lần lượt (body.batch = [đơn, …]; đơn lỗi thì ghi lại rồi chạy tiếp đơn sau)
  'POST /api/run': async ({ body }) => {
    if (!Array.isArray(body.batch)) {
      return startJob('order', body, async (onLog) => {
        try {
          const record = await createOrder(body, onLog, savePackages);
          saveRun(record);
          return record;
        } catch (err) {
          if (err.record) saveRun(err.record);
          throw err;
        }
      });
    }
    const { batch, ...common } = body;
    if (!batch.length || batch.length > 10) throw Object.assign(new Error('Danh sách đơn cần 1–10 đơn'), { status: 400 });
    const orders = batch.map((o) => ({ ...common, ...o }));
    return startJob('order', body, async (onLog) => {
      const results = [];
      job.results = results;
      for (const [i, o] of orders.entries()) {
        const tag = `[Đơn ${i + 1}/${orders.length}]`;
        onLog(`${tag} ${o.label || ''}`.trim());
        const log = (m) => onLog(`${tag} ${m}`);
        let record;
        try {
          record = await createOrder(o, log, savePackages);
        } catch (err) {
          record = err.record || { ...o, error: err.message, finishedAt: new Date().toISOString() };
          record.error ||= err.message;
          log(`✖ ${err.message}`);
          if (err.status === 401) throw err; // hết phiên đăng nhập: các đơn sau cũng lỗi
        }
        saveRun(record);
        results.push(record);
      }
      const ok = results.filter((r) => !r.error).length;
      onLog(`Xong ${ok}/${results.length} đơn: ${results.map((r) => r.orderCode || '✖').join(', ')}`);
      if (!ok) throw Object.assign(new Error(`Cả ${results.length} đơn đều lỗi – xem nhật ký`), { record: results.at(-1) });
      return { ...results.at(-1), batch: results };
    });
  },

  // Danh sách gói theo địa chỉ: đã lưu (hoặc danh sách khảo sát sẵn) / tải lại từ portal (~1 phút)
  'GET /api/packages': async ({ query }) => loadPackages(query.get('address') || config.defaults.address),
  'POST /api/packages': async ({ body }) => startJob('packages', body, async (onLog) => {
    const r = await fetchPackages(body, onLog);
    savePackages(r.address, r.packages);
    return r;
  }),

  // SĐT KH trong "Khách hàng của tôi" của tài khoản đang lưu: đã lưu / đọc lại từ portal
  'GET /api/customers': async () => loadCustomers(credentials().user),
  'POST /api/customers': async ({ body }) => startJob('customers', body, async (onLog) => {
    const customers = await fetchCustomers(body, onLog);
    saveCustomers(credentials().user, customers);
    return { customers };
  }),

  // Dịch vụ trên menu + gói từng dịch vụ (đã lưu / khảo sát sẵn); tải lại từ portal theo địa chỉ (~1 phút)
  'GET /api/services': async () => ({ services: SERVICES, options: loadServiceOptions() }),
  'POST /api/service-options': async ({ body }) => startJob('service-options', body, async (onLog) => {
    const r = await fetchServiceOptions(body, onLog);
    saveServiceOptions(r.id, r.options, r.form);
    return r;
  }),

  // ---- Tạo nhanh (API, script của Don_SOP) ----
  'GET /api/fast/services': async () => ({ available: fastAvailable(), dir: FAST_DIR, services: FAST_SERVICES.map(({ id, label, note, group, combo, comboNote, comboWhy }) => ({ id, label, note, group, combo: !!combo, comboNote, comboWhy })), blocked: FAST_BLOCKED }),
  'POST /api/fast/run': async ({ body }) => {
    if (fastJob?.running) throw Object.assign(new Error('Đang tạo nhanh lượt khác, chờ xong rồi chạy tiếp'), { status: 409 });
    const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 30) : [];
    const known = ids.filter((id) => FAST_SERVICES.some((x) => x.id === id));
    if (!known.length) throw Object.assign(new Error('Chưa chọn dịch vụ nào'), { status: 400 });
    const combo = !!body.combo && known.length > 1;
    if (combo) comboPlan(known.map((id) => FAST_SERVICES.find((x) => x.id === id))); // báo lỗi ngay nếu có dịch vụ không gộp được
    const cur = { id: ++fastSeq, ids: known, combo, running: true, logs: [], results: [], error: null, startedAt: Date.now() };
    fastJob = cur;
    const onLog = (msg) => { cur.logs.push({ at: Date.now(), msg }); if (cur.logs.length > 2000) cur.logs.shift(); };
    runFast(known, onLog, (i, r) => { cur.results[i] = r; }, { combo })
      .catch((err) => { cur.error = err.message; log.error(err.message); })
      .finally(() => { cur.running = false; cur.finishedAt = Date.now(); });
    return { id: cur.id };
  },
  'GET /api/fast/job': async () => fastJob && { ...fastJob, elapsedMs: (fastJob.finishedAt || Date.now()) - fastJob.startedAt },
  'GET /api/fast/orders': async ({ query }) => fastOrders(query.get('day') || ''),

  'GET /api/job': async () => job && { ...job, elapsedMs: (job.finishedAt || Date.now()) - job.startedAt },

  'GET /api/runs': async () => recentRuns(30),

  'POST /api/browser/close': async () => {
    if (job?.running) throw busy();
    await closeBrowser();
    return { browserOpen: false };
  },
};

// Chỉ nhận JSON: trang web lạ không gửi được application/json sang localhost (bị CORS chặn)
async function readBody(req) {
  if (req.method !== 'POST') return {};
  if (!String(req.headers['content-type']).startsWith('application/json')) {
    throw Object.assign(new Error('Chỉ nhận dữ liệu JSON'), { status: 415 });
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw Object.assign(new Error('Request quá lớn'), { status: 413 });
  }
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
    // Ảnh chụp từng bước: chữ trong hộp cảnh báo của app chỉ xem được trên ảnh
    if (req.method === 'GET' && url.pathname.startsWith('/debug/')) {
      const file = path.basename(decodeURIComponent(url.pathname));
      if (!file.endsWith('.png')) return send(res, 404, { error: 'Không tìm thấy' });
      const img = await readFile(path.join(OUTPUT_DIR, 'debug', file)).catch(() => null);
      if (!img) return send(res, 404, { error: 'Không tìm thấy' });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      return res.end(img);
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
  log.ok(`SOP Order Tool (${config.name}) đang chạy: ${target}  — Ctrl+C để dừng`);
  if (!credentials().user) log.warn('Chưa có tài khoản Portal SOP — nhập trên giao diện lần đầu');
  if (!process.argv.includes('--no-open')) openBrowser(target);
});

// Tắt server thì đóng luôn cửa sổ trình duyệt của tool
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => closeBrowser().finally(() => process.exit(0)));
}
