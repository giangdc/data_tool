// Thăm dò / tạo đơn GỘP nhiều dịch vụ trên 1 đơn SOP Desktop STG (createServiceQuote + withServices).
// Chạy qua ./combo.sh. Lệnh:
//   check  <chính> [kèm1,kèm2,...]   order/validate, KHÔNG sinh đơn
//   dry    <chính> [kèm1,...]        chỉ báo giá
//   create <chính> [kèm1,...]        tạo đơn + HĐ
// Tên nhóm = khóa trong config/service-templates.json (vd "Internet (API)" "FPT Camera,FSafe Go"). Nhóm chính phải dựng từ API (gen).
// create: kiểm tra trước, lỗi thì báo dịch vụ gây lỗi. Đã tạo thật 9 dịch vụ/1 đơn (08/12/2026); không gộp được: FPT Play (box S550 không có chính sách khi kèm Internet), Play SA, Smart Home.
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
    // Kiểm tra trước (order/validate, không sinh đơn); lỗi thì thử từng dịch vụ kèm để chỉ ra dịch vụ gây lỗi
    const pre = await createServiceQuote({ ...opts(), validateOnly: true }).catch((e) => ({ ok: false, reason: e.message }));
    if (!pre.ok) {
      const bad = [];
      for (const w of W) {
        const r1 = await createServiceQuote({ ...opts(), withServices: [w], validateOnly: true }).catch((e) => ({ ok: false, reason: e.message }));
        if (!r1.ok) { bad.push(w); console.log(`   ✖ ${w}: ${r1.reason}`); }
      }
      throw new Error(`${pre.reason}${bad.length ? ` · Dịch vụ gây lỗi: ${bad.join(', ')} (bỏ tick rồi tạo lại)` : ''}`);
    }
    const r = await createServiceQuote({ ...opts(), contract: true });
    console.log(`✅ Mã đơn: ${r.orderCode} · ${label} · ${vnd(r.totalVAT)}`);
    console.log('   ' + r.package.replace(/^[^:]*:\s*/, '').split(' · ').join('\n   '));
    if (r.quotationUrl) console.log(`   Link báo giá: ${r.quotationUrl}`);
    console.log(r.contractCode ? `✅ Số HĐ: ${r.contractCode}` : `❌ Chưa tạo được HĐ: ${r.contractError}`);
    console.log(`   Thời gian: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
} catch (e) { console.log(`❌ Lỗi: ${[main, ...W].join(' + ')}: ${e.message}`); process.exitCode = 1; }
