// SIM data (ServiceId 16; CHƯA tạo được: STG thiếu chính sách thiết bị SIM, xem CLAUDE.md §13; chép từ vioedu.mjs) trên SOP Desktop STG qua API (createServiceQuote).
// Chạy qua ./vioedu.sh (đặt proxy + bù giờ). Lệnh:
//   list                     báo giá thử mọi gói × chu kỳ (không tạo đơn)
//   check  [gói] [chu kỳ]    order/validate, KHÔNG sinh đơn
//   create [gói] [chu kỳ]    tạo đơn + HĐ
// Gói: Gói VioEdu Combo 3 môn (duy nhất tại địa chỉ khuôn); chu kỳ 6T (mặc định) | 12T.
// VioEdu bắt buộc mua kèm Internet Sky 6T (khuôn `with`) -> đơn gồm Sky + PLĐ Net + VioEdu + thiết bị Internet theo chính sách.
// PTTT mặc định 10 = Napas (PAY=12|16|13 để đổi; danh sách hợp lệ in ở lệnh check). pricing = xem các chính sách giá từng dòng.
// SĐT liên hệ KH (nhận SMS) = SMS_PHONE trong Don_SOP/.env; tên KH QC Test xxxx ngẫu nhiên (chặn validate lặp).
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const G = 'SIM data';
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const SMS = process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
const [cmd = 'create', a1 = 'Gói data F69', a2 = '1T'] = process.argv.slice(2);
const pkg = a1;
const prepaid = /^\d+T?$/i.test(a2) ? `Gói ${parseInt(a2)}T (${parseInt(a2)}T+0)` : a2;
const order = () => import(new URL('src/app/order.js', ROOT));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const opts = () => { if (!SMS) throw new Error('Thiếu SMS_PHONE trong Don_SOP/.env'); return { service: G, package: pkg, prepaid, phone: SMS, probePay: true, ...(process.env.POLICY ? { policyIds: process.env.POLICY.split(',').map(Number) } : {}), paymentType: Number(process.env.PAY || 10), name: process.env.CUS_NAME || 'QC Test ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0') }; };

async function list() {
  const { session, servicePackages, createServiceQuote } = await order();
  for (const p of await servicePackages(G, await session())) for (const pp of p.prepaids) {
    try { const r = await createServiceQuote({ ...opts(), package: p.name, prepaid: pp.label, dryRun: true }); console.log(`OK  ${p.name} · ${pp.label} · ${vnd(r.totalVAT)} · ${r.policyName}`); }
    catch (e) { console.log(`--  ${p.name} · ${pp.label} · ${e.message.slice(0, 160)}`); }
  }
}
async function check() {
  const { createServiceQuote } = await order();
  const r = await createServiceQuote({ ...opts(), validateOnly: true });
  console.log(r.ok ? `✅ order/validate OK · ${r.items.join(' · ')} · ${vnd(r.totalVAT)} · PTTT ${r.paymentType}` : `❌ ${G}: ${r.reason} (PTTT ${r.paymentType})`);
  if (r.payTypes?.length) console.log('   PTTT hợp lệ (validate-price): ' + r.payTypes.map((x) => `${x.id} ${x.name}`).join(' · '));
}
async function create() {
  const { session, createServiceQuote, orderDetail } = await order();
  const t0 = Date.now();
  const r = await createServiceQuote({ ...opts(), contract: true });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${r.package} · ${vnd(r.totalVAT)}`);
  if (r.quotationUrl) console.log(`   Link báo giá: ${r.quotationUrl}`);
  let why = r.contractError;
  if (!r.contractCode) try {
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
  else if (cmd === 'pricing') { const { createServiceQuote } = await order(); const r = await createServiceQuote({ ...opts(), dryRun: true }); console.log(JSON.stringify(r.pricing, null, 1)); }
  else if (cmd === 'check') await check();
  else if (cmd === 'create') await create();
  else console.log('Lệnh: list | pricing | check|create [gói] [chu kỳ|6T|12T]   (PAY=<mã PTTT>, mặc định 10 Napas)');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
