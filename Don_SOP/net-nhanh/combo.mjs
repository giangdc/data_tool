// Thăm dò / tạo đơn GỘP nhiều dịch vụ trên 1 đơn SOP Desktop STG (createServiceQuote + withServices).
// Chạy qua ./combo.sh. Lệnh:
//   check  <chính> [kèm1,kèm2,...]   order/validate, KHÔNG sinh đơn
//   dry    <chính> [kèm1,...]        chỉ báo giá
//   create <chính> [kèm1,...]        tạo đơn + HĐ
// Tên nhóm = khóa trong config/service-templates.json (vd "Ultra Fast" "FPT Play,FSafe Go").
import fs from 'node:fs';
const ROOT = new URL('../', import.meta.url);
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const SMS = process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
const [cmd = 'check', main = 'Ultra Fast', withs = ''] = process.argv.slice(2);
const W = withs.split(',').map((s) => s.trim()).filter(Boolean);
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const rnd = () => '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const opts = () => ({ service: main, withServices: W, phone: SMS, svcPhone: rnd(), probePay: true, paymentType: Number(process.env.PAY || 10),
  name: process.env.CUS_NAME || 'QC Test ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0') });
const { createServiceQuote } = await import(new URL('src/app/order.js', ROOT));
try {
  if (!SMS) throw new Error('Thiếu SMS_PHONE trong Don_SOP/.env');
  const label = [main, ...W].join(' + ');
  if (cmd === 'dry') { const r = await createServiceQuote({ ...opts(), dryRun: true }); console.log(`OK báo giá · ${label} · ${vnd(r.totalVAT)}\n   ${r.items.join('\n   ')}`); }
  else if (cmd === 'check') {
    const r = await createServiceQuote({ ...opts(), validateOnly: true });
    console.log(r.ok ? `✅ validate OK · ${label} · ${vnd(r.totalVAT)}` : `❌ ${label}: ${r.reason}`);
    console.log('   ' + r.items.join('\n   '));
  } else if (cmd === 'create') {
    const t0 = Date.now();
    const r = await createServiceQuote({ ...opts(), contract: true });
    console.log(`✅ Mã đơn: ${r.orderCode} · ${label} · ${vnd(r.totalVAT)}`);
    if (r.quotationUrl) console.log(`   Link báo giá: ${r.quotationUrl}`);
    console.log(r.contractCode ? `✅ Số HĐ: ${r.contractCode}` : `❌ Chưa tạo được HĐ: ${r.contractError}`);
    console.log(`   Thời gian: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
} catch (e) { console.log(`❌ Lỗi: ${[main, ...W].join(' + ')}: ${e.message}`); process.exitCode = 1; }
