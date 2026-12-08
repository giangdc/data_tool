// Tạo nhanh đơn Tivi (nhóm "Sản phẩm khác", ServiceId 6) trên SOP Desktop STG qua API (createServiceQuote của src/app/order.js).
// Chạy qua ./tv.sh (đặt proxy + bù giờ). Lệnh:
//   list                       liệt kê mẫu tivi tại địa chỉ khuôn (nhóm Tivi / Tivi Casper / Tivi SamSung)
//   scan                       báo giá thử từng mẫu (không tạo đơn) → output/tv-scan.json
//   check  [mẫu[xSL]] ...      chạy order/validate như tạo đơn nhưng KHÔNG sinh đơn
//   create [mẫu[xSL]] ...      tạo đơn + HĐ
// SĐT KH: SMS_PHONE trong Don_SOP/.env (TV_PHONE=... để dùng số khác).
// mẫu = 1 đoạn tên tivi (không phân biệt hoa thường), vd E32HAC110, UA32H5000, "Casper 50". xSL = số lượng (mặc định 1).
// Cùng mẫu → 1 dòng Số lượng SL (2 dòng cùng mẫu thì báo giá gộp → order/validate lỗi). Nhiều mẫu → nhiều dòng trên 1 đơn.
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const S = 'Sản phẩm khác';
const DEF = ['E32HAC110']; // Casper 32" · 3.378.531đ · chính sách "SOP Bán TV lẻ - 03/09" (check OK 07/12/2026)
const [cmd = 'create', ...args] = process.argv.slice(2);
const order = () => import(new URL('src/app/order.js', ROOT));
const short = (s) => String(s || '').replace(/\s+/g, ' ').slice(0, 160);
const low = (s) => String(s).toLowerCase();
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

async function tvs(ctx) {
  const { servicePackages } = await order();
  return (await servicePackages(S, ctx)).filter((p) => /^Tivi/i.test(p.name));
}
// "E32HAC110x2" -> [{pkg, qty}] ; gộp các mẫu trùng
async function resolve(specs, ctx) {
  const all = await tvs(ctx);
  const items = [];
  for (const s of specs.length ? specs : DEF) {
    const m = String(s).match(/^(.*?)(?:\s*[x×*]\s*(\d+))?$/i);
    const key = low(m[1].trim()), qty = Number(m[2] || 1);
    const hit = all.filter((p) => key.split(/\s+/).every((w) => low(p.name).includes(w)));
    if (!hit.length) throw new Error(`Không có tivi khớp "${m[1]}" (./tv.sh list để xem mẫu)`);
    if (hit.length > 1 && !hit.some((p) => low(p.name.split(' › ')[1]) === key)) throw new Error(`"${m[1]}" khớp ${hit.length} mẫu: ${hit.map((p) => p.name.split(' › ')[1]).join(' ; ')}`);
    const pkg = (hit.find((p) => low(p.name.split(' › ')[1]) === key) || hit[0]).name;
    const ex = items.find((x) => x.pkg === pkg);
    if (ex) ex.qty += qty; else items.push({ pkg, qty });
  }
  return items;
}
const dev = (pkg) => pkg.split(' › ')[1];
// SĐT liên hệ KH (nhận SMS) = SMS_PHONE trong Don_SOP/.env. STG chặn validate lặp cùng SĐT + cùng nội dung đơn
// ("Đơn hàng xử lý không thành công. Vui lòng thử lại.") -> gặp thì đổi mẫu/SL, hoặc TV_PHONE=... để dùng số khác.
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const PHONE = process.env.TV_PHONE || process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
// STG chặn order/validate lặp CÙNG SĐT liên hệ + CÙNG nội dung đơn ("Đơn hàng xử lý không thành công. Vui lòng thử lại."),
// kể cả lần trước chỉ là check -> mỗi lần chạy đặt tên KH khác (QC Test + 4 số ngẫu nhiên; CUS_NAME=... để cố định).
const NAME = process.env.CUS_NAME || 'QC Test ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
const opts = (items) => ({
  service: S, phone: PHONE, name: NAME, package: items[0].pkg, device: dev(items[0].pkg), qty: items[0].qty,
  extraItems: items.slice(1).map((x) => ({ package: x.pkg, device: dev(x.pkg), qty: x.qty })),
});
const desc = (items) => items.map((x) => `${dev(x.pkg)} ×${x.qty}`).join(' + ');

async function list() {
  const { session } = await order();
  for (const p of await tvs(await session())) console.log(p.name);
}

async function scan() {
  const { session, createServiceQuote } = await order();
  const ctx = await session();
  const out = [];
  for (const p of await tvs(ctx)) {
    const row = { pkg: p.name };
    try {
      const r = await createServiceQuote({ service: S, package: p.name, device: dev(p.name), dryRun: true });
      Object.assign(row, { ok: true, totalVAT: r.totalVAT, policy: r.policyName, policies: r.pricing?.[0]?.options?.map((o) => o.policy) });
      console.log(`OK  ${p.name} · ${vnd(r.totalVAT)} · ${r.policyName}`);
    } catch (e) { Object.assign(row, { ok: false, error: short(e.message) }); console.log(`--  ${p.name} · ${short(e.message)}`); }
    out.push(row);
  }
  fs.mkdirSync(new URL('output/', ROOT), { recursive: true });
  fs.writeFileSync(new URL('output/tv-scan.json', ROOT), JSON.stringify({ at: new Date().toISOString(), out }, null, 1));
  console.log(`\n• Có chính sách: ${out.filter((x) => x.ok).length}/${out.length} — lưu output/tv-scan.json`);
}

async function check(specs) {
  const { session, createServiceQuote } = await order();
  const items = await resolve(specs, await session());
  let r;
  for (let i = 0; i < 3; i++) { // STG đôi khi trả "Vui lòng thử lại" -> thử lại như create
    r = await createServiceQuote({ ...opts(items), validateOnly: true });
    if (r.ok || !/thử lại/i.test(r.reason)) break;
    await new Promise((s) => setTimeout(s, 3000));
  }
  console.log(r.ok ? `✅ order/validate OK · ${desc(items)} · ${vnd(r.totalVAT)} · PTTT ${r.paymentType}` : `❌ ${desc(items)}: ${r.reason}`);
}

async function create(specs) {
  const { session, createServiceQuote, orderDetail } = await order();
  const t0 = Date.now();
  const items = await resolve(specs, await session());
  const r = await createServiceQuote({ ...opts(items), contract: true });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${desc(items)} · ${vnd(r.totalVAT)}`);
  if (r.quotationUrl) console.log(`   Link báo giá: ${r.quotationUrl}`);
  let why = r.contractError;
  if (!r.contractCode) try { // tool gốc chỉ in câu chung -> đọc Result.Reason của contract/validate
    const ctx = await session();
    const info = await orderDetail(ctx, r.orderId);
    const v = await ctx.api(`gateway/sale/${ctx.instanceVer}/api/contract/validate`, { OrderId: r.orderId, OrderTag: info.OrderTag });
    why = (v.data?.Data?.Result?.Reason || []).join(' ') || why;
  } catch {}
  console.log(r.contractCode ? `✅ Số HĐ: ${r.contractCode}` : `❌ Chưa tạo được HĐ: ${why} (tạo lại HĐ: ./run.sh contract ${r.orderCode})`);
  console.log(`   Thời gian: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

try {
  if (cmd === 'list') await list();
  else if (cmd === 'scan') await scan();
  else if (cmd === 'check') await check(args);
  else if (cmd === 'create') await create(args);
  else console.log('Lệnh: list | scan | check [mẫu[xSL]] ... | create [mẫu[xSL]] ...   (vd: ./tv.sh create E32HAC110x2 UA32H5000)');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
