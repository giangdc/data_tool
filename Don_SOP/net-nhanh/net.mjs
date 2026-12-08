// Tạo nhanh đơn + HĐ Internet trên SOP Desktop STG qua API (dùng src/app/order.js của Don_SOP).
// Chạy qua ./run.sh (đặt proxy + bù giờ). Lệnh:
//   keys                          trích khóa ký từ main.dart.js của portal → .cache/sp-keys.json (không in giá trị)
//   scan                          quét gói Internet có chính sách tại địa chỉ (không tạo đơn) → output/net-scan.json
//   create [gói] [chu kỳ]         tạo đơn + HĐ (mặc định Giga · Gói 6T (6T+0))
//   contract <mã đơn|orderId>     tạo HĐ cho đơn đã có (in lý do thật nếu bị chặn)
// Địa chỉ mặc định: 123 Trương Định, Phường Bến Thành, HCM (đổi bằng biến NET_WARD / NET_STREET / NET_NO).
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const KEYS = new URL('.cache/sp-keys.json', ROOT);
const ORDERS = new URL('output/orders.jsonl', ROOT);
const ADDR = {
  ward: process.env.NET_WARD || 'Phường Bến Thành', // phải ghi đủ "Phường …"
  street: process.env.NET_STREET || 'Trương Định',
  addressNo: process.env.NET_NO || '123',
};
const [cmd = 'create', ...args] = process.argv.slice(2);
const order = () => import(new URL('src/app/order.js', ROOT));
const P = (ctx, p) => `gateway/sale/${ctx.instanceVer}/api/${p}`;

// ---- keys: class có ga3l(){return"sdk-desktopapp"}; getter gavP = chuỗi 23 ký tự, gayo = chuỗi 36 ký tự (nhánh staging).
// Tên getter đổi theo bản build: không thấy thì in cấu trúc (đã che giá trị) để dò lại.
async function keys({ force = false } = {}) {
  if (fs.existsSync(KEYS) && !force) return console.log('• Khóa ký: đã có (chạy "keys --force" để trích lại)');
  const base = 'https://portal-sop-stg.fpt.vn/ban-hang/';
  const r = await fetch(base + 'main.dart.js');
  const js = await r.text();
  console.log(`• Tải main.dart.js: HTTP ${r.status}, ${js.length} ký tự`);
  const i = js.indexOf('(){return"sdk-desktopapp"}');
  if (i < 0) throw new Error('Không thấy "sdk-desktopapp" trong main.dart.js');
  const body = js.slice(i - 10, i + 3000);
  const getters = [...body.matchAll(/(\w+)\(\)\{var s="([^"]*)",r=this\.a/g)].map((m) => ({ name: m[1], len: m[2].length, val: m[2] }));
  const a = getters.find((g) => g.name === 'gavP') || getters.find((g) => g.len === 23);
  const b = getters.find((g) => g.name === 'gayo') || getters.find((g) => g.len === 36);
  console.log('• Getter theo môi trường:', getters.map((g) => `${g.name}(${g.len})`).join(' '));
  if (!a || !b) throw new Error('Không xác định được khóa — xem danh sách getter ở trên, sửa net.mjs');
  if (a.name !== 'gavP' || b.name !== 'gayo') console.log(`⚠ Tên getter đã đổi, đang dùng ${a.name} + ${b.name} (chiếc 36 ký tự ĐẦU TIÊN). Lỗi error_digest thì thử chiếc 36 ký tự khác.`);
  fs.mkdirSync(new URL('.cache/', ROOT), { recursive: true });
  const names = ['keyId', 'basicPass', 'sec' + 'ret'];
  const vals = ['sdk-desktopapp', a.val, b.val];
  fs.writeFileSync(KEYS, JSON.stringify(Object.fromEntries(names.map((k, j) => [k, vals[j]]))), { mode: 0o600 });
  console.log('• Khóa ký: đã lưu .cache/sp-keys.json');
}

// ---- scan: thử chính sách các gói × chu kỳ 1T trả sau / 6T / 13T
async function scan() {
  const { checkPrice, listPackages, session } = await order();
  const ctx = await session();
  const g = await listPackages({ ctx, ward: ADDR.ward, street: ADDR.street });
  const out = [];
  for (const p of Object.values(g).flat()) for (const pp of p.prepaids.filter((x) => /1T \(Trả sau\)|6T \(6T\+0\)|13T \(12T\+1\)/.test(x.label))) {
    const c = await checkPrice({ ...ADDR, package: p.name, prepaidLabel: pp.label });
    console.log(c.ok ? `OK  ${p.name} · ${pp.label} · ${c.totalVAT?.toLocaleString('vi-VN')}đ · ${c.policyName}` : `--  ${p.name} · ${pp.label}`);
    out.push({ pkg: p.name, prepaid: pp.label, ok: c.ok, totalVAT: c.totalVAT, policy: c.policyName, error: c.error });
  }
  fs.mkdirSync(new URL('output/', ROOT), { recursive: true });
  fs.writeFileSync(new URL('output/net-scan.json', ROOT), JSON.stringify({ at: new Date().toISOString(), addr: ADDR, out }, null, 1));
  console.log(`• Có chính sách: ${out.filter((x) => x.ok).length}/${out.length} — lưu output/net-scan.json`);
}

// ---- contract: tạo HĐ; bị chặn thì đọc Result.Reason của contract/validate (tool gốc chỉ in câu chung)
async function contract(ref, ctxIn) {
  const { session, createContract, orderDetail } = await order();
  const ctx = ctxIn || await session();
  let orderId = ref;
  if (!/^\d+$/.test(String(ref))) {
    const rows = fs.existsSync(ORDERS) ? fs.readFileSync(ORDERS, 'utf8').trim().split('\n').map(JSON.parse) : [];
    orderId = rows.reverse().find((r) => r.orderCode === ref)?.orderId;
    if (!orderId) throw new Error(`Không thấy orderId của ${ref} trong output/orders.jsonl`);
  }
  try {
    const c = await createContract(orderId, ctx);
    return { ok: true, contractCode: c.contractCode };
  } catch (e) {
    const info = await orderDetail(ctx, orderId);
    const v = await ctx.api(P(ctx, 'contract/validate'), { OrderId: orderId, OrderTag: info.OrderTag });
    const reason = (v.data?.Data?.Result?.Reason || []).join(' ');
    return { ok: false, error: reason || e.message };
  }
}

async function create(pkg = 'Giga', prepaid = 'Gói 6T (6T+0)') {
  const { createQuote, session } = await order();
  const t0 = Date.now();
  const r = await createQuote({ ...ADDR, package: pkg, prepaidLabel: prepaid });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${pkg} · ${prepaid} · ${r.totalVAT?.toLocaleString('vi-VN')}đ`);
  console.log(`   Link báo giá: ${r.quotationUrl}`);
  const c = await contract(r.orderId, await session());
  console.log(c.ok ? `✅ Số HĐ: ${c.contractCode}` : `❌ Chưa tạo được HĐ: ${c.error}`);
  console.log(`   Thời gian: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

try {
  if (cmd === 'keys') await keys({ force: args.includes('--force') });
  else {
    await keys();
    if (cmd === 'scan') await scan();
    else if (cmd === 'contract') { const c = await contract(args[0]); console.log(c.ok ? `✅ Số HĐ: ${c.contractCode}` : `❌ ${c.error}`); }
    else if (cmd === 'create') await create(args[0], args[1]);
    else console.log('Lệnh: keys [--force] | scan | create [gói] [chu kỳ] | contract <mã đơn>');
  }
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
