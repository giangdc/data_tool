// Tạo nhanh đơn Tổng đài Oncall (ServiceId 8, không thiết bị) trên SOP Desktop STG qua API (createServiceQuote của src/app/order.js).
// Chạy qua ./oncall.sh (đặt proxy + bù giờ). Lệnh:
//   list                     báo giá thử mọi gói × chu kỳ (không tạo đơn)
//   check  [gói] [chu kỳ]    order/validate, KHÔNG sinh đơn
//   create [gói] [chu kỳ]    tạo đơn + HĐ
// Gói: "Oncall 1" (mặc định) | "Oncall 2" (gõ tắt 1 | 2). Chu kỳ ghi đúng nhãn API, gõ tắt được: 14T = "Gói 14T (12T+2)", 21T, 6T, 1T = trả sau.
// Mặc định Oncall 1 · Gói 14T (12T+2). Đơn tự kèm dòng "PHM Call" (1T trả sau). Bắt buộc email KH: khuôn dùng qctest@example.com.
// SĐT liên hệ KH (nhận SMS) = SMS_PHONE trong Don_SOP/.env.
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const G = 'Tổng đài Oncall';
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const SMS = process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
// STG chặn order/validate lặp CÙNG SĐT liên hệ + CÙNG nội dung đơn ("Đơn hàng xử lý không thành công. Vui lòng thử lại."),
// kể cả lần trước chỉ là check -> mỗi lần chạy đặt tên KH khác (QC Test + 4 số ngẫu nhiên; CUS_NAME=... để cố định).
const NAME = process.env.CUS_NAME || 'QC Test ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
const SHORT = { '1T': 'Gói 1T (Trả sau)', '6T': 'Gói 6T (6T+0)', '14T': 'Gói 14T (12T+2)', '21T': 'Gói 21T (20T+1)' };
const [cmd = 'create', a1 = '1', a2 = '14T'] = process.argv.slice(2);
const pkg = /^\d+$/.test(a1) ? `Oncall ${a1}` : a1;
const prepaid = SHORT[String(a2).toUpperCase()] || a2;
const order = () => import(new URL('src/app/order.js', ROOT));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const opts = () => { if (!SMS) throw new Error('Thiếu SMS_PHONE trong Don_SOP/.env'); return { service: G, package: pkg, prepaid, phone: SMS, name: NAME }; };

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
  else console.log('Lệnh: list | check|create [gói|1|2] [chu kỳ|1T|6T|14T|21T]   (vd: ./oncall.sh create 2 6T)');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
