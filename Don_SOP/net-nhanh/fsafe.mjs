// Tạo nhanh đơn FSafe Go (ServiceId 12, không thiết bị) trên SOP Desktop STG qua API (createServiceQuote của src/app/order.js).
// Chạy qua ./fsafe.sh (đặt proxy + bù giờ). Lệnh:
//   list                     báo giá thử mọi gói × chu kỳ (không tạo đơn)
//   check  [gói] [chu kỳ]    order/validate, KHÔNG sinh đơn
//   create [gói] [chu kỳ]    tạo đơn + HĐ
// Gói: "F-Safe Go - 1 device" (mặc định) | "… - 3 device" | "… - 5 device"; chu kỳ: Gói 1T (1T+0) (mặc định) | 3T | 6T. Gõ tắt: 3, 5 / 3T, 6T.
// SĐT liên hệ KH (nhận SMS) = SMS_PHONE trong Don_SOP/.env. SĐT tài khoản FSafe (mỗi số chỉ đăng ký 1 lần) = 0868650xxx ngẫu nhiên (FSAFE_PHONE=... để cố định).
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const G = 'FSafe Go';
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const SMS = process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
const SVC = process.env.FSAFE_PHONE || '0868650' + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
const [cmd = 'create', a1 = '1', a2 = '1T'] = process.argv.slice(2);
const pkg = /^\d+$/.test(a1) ? `F-Safe Go - ${a1} device` : a1;
const prepaid = /^\d+T?$/i.test(a2) ? `Gói ${parseInt(a2)}T (${parseInt(a2)}T+0)` : a2;
const order = () => import(new URL('src/app/order.js', ROOT));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const opts = () => { if (!SMS) throw new Error('Thiếu SMS_PHONE trong Don_SOP/.env'); return { service: G, package: pkg, prepaid, phone: SMS, svcPhone: SVC }; };

async function list() {
  const { session, servicePackages, createServiceQuote } = await order();
  for (const p of await servicePackages(G, await session())) for (const pp of p.prepaids) {
    try { const r = await createServiceQuote({ ...opts(), package: p.name, prepaid: pp.label, dryRun: true }); console.log(`OK  ${p.name} · ${pp.label} · ${vnd(r.totalVAT)} · ${r.policyName}`); }
    catch (e) { console.log(`--  ${p.name} · ${pp.label} · ${e.message.slice(0, 120)}`); }
  }
}
async function check() {
  const { createServiceQuote } = await order();
  const r = await createServiceQuote({ ...opts(), validateOnly: true });
  console.log(r.ok ? `✅ order/validate OK · ${r.items.join(' · ')} · ${vnd(r.totalVAT)} · PTTT ${r.paymentType}` : `❌ ${G}: ${r.reason}`);
}
async function create() {
  const { session, createServiceQuote, orderDetail } = await order();
  const t0 = Date.now();
  const r = await createServiceQuote({ ...opts(), contract: true });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${r.package} · ${vnd(r.totalVAT)}`);
  console.log(`   SĐT tài khoản FSafe: ${SVC} · SĐT liên hệ: SMS_PHONE`);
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
  else if (cmd === 'check') await check();
  else if (cmd === 'create') await create();
  else console.log('Lệnh: list | check|create [gói|1|3|5] [chu kỳ|1T|3T|6T]   (vd: ./fsafe.sh create 3 6T)');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
