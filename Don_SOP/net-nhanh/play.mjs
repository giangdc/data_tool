// Tạo nhanh đơn FPT Play (ServiceId 7) trên SOP Desktop STG qua API (createServiceQuote của src/app/order.js).
// Chạy qua ./play.sh (đặt proxy + bù giờ). Lệnh:
//   list                                   gói + chu kỳ + box có tại địa chỉ khuôn
//   check  [nobox|box[=tên box]] [gói] [chu kỳ]   order/validate, KHÔNG sinh đơn
//   create [nobox|box[=tên box]] [gói] [chu kỳ]   tạo đơn + HĐ
// Mặc định: nobox · V.VIP · Gói 6T (6T+0). "box" = FPT Play Box S550 (Mới + TIN/PNC), 1 box.
// SĐT liên hệ KH (nhận SMS) = SMS_PHONE trong Don_SOP/.env (hoặc biến môi trường SMS_PHONE).
// SĐT sử dụng FPT Play = số bất kỳ: 0868650xxx ngẫu nhiên (PLAY_PHONE=... để cố định).
// Nhóm "FPT Play Stand Alone" (ServiceId 5): thêm SA=1 trước lệnh (SĐT KH = số bất kỳ, SMS_PHONE ở ô người liên hệ), gói mặc định "Gói V.VIP 1" · "Gói 1T (1T+0)", box "FPT Play Box 650".
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const SA = process.env.SA === '1';
const G = SA ? 'FPT Play Stand Alone' : 'FPT Play';
const DEF = SA ? { pkg: 'Gói V.VIP 1', prepaid: 'Gói 1T (1T+0)', box: 'FPT Play Box 650' } : { pkg: 'V.VIP', prepaid: 'Gói 6T (6T+0)', box: 'FPT Play Box S550' };
const envFile = (() => { try { return fs.readFileSync(new URL('.env', ROOT), 'utf8'); } catch { return ''; } })();
const SMS = process.env.SMS_PHONE || (envFile.match(/^SMS_PHONE=(.+)$/m) || [])[1]?.trim();
const SVC = process.env.PLAY_PHONE || '0868650' + String(Math.floor(Math.random() * 1000)).padStart(3, '0');
const [cmd = 'create', mode = 'nobox', pkg = DEF.pkg, prepaid = DEF.prepaid] = process.argv.slice(2);
const order = () => import(new URL('src/app/order.js', ROOT));
const vnd = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';

function opts() {
  if (!SMS) throw new Error('Thiếu SMS_PHONE (SĐT liên hệ nhận SMS) trong Don_SOP/.env');
  const box = /^box/i.test(mode) ? (mode.split('=')[1] || DEF.box) : null;
  if (!box && !/^nobox$/i.test(mode)) throw new Error(`Tham số 1 phải là nobox | box | box=<tên box> (đang là "${mode}")`);
  const name = process.env.CUS_NAME || 'QC Test ' + String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  // Play SA: tài khoản FPT Play = SĐT KH (PhoneSMS), mỗi số chỉ 1 HĐ Play SA, Portal không có ô SĐT dịch vụ riêng
  // -> SĐT KH = số bất kỳ, SMS_PHONE vào ô người liên hệ (Contact1/Phone1).
  const who = SA ? { phone: SVC, contact: { phone: SMS } } : { phone: SMS, svcPhone: SVC };
  return { service: G, package: pkg, prepaid, ...(box ? { device: box } : { noDevice: true }), ...who, name };
}

async function list() {
  const { session, servicePackages, serviceDevices } = await order();
  const ctx = await session();
  const pks = await servicePackages(G, ctx);
  for (const p of pks) console.log(`${p.name} | ${p.prepaids.map((x) => x.label).join(', ')}`);
  const p0 = pks.find((p) => p.name === DEF.pkg) || pks[0], pp = p0.prepaids.find((x) => x.label === DEF.prepaid) || p0.prepaids[0];
  const d = await serviceDevices(G, p0.id, pp?.prepaid, ctx);
  console.log(`\nBox (${p0.name} · ${pp?.label}): ${[...new Set(d.map((x) => x.label))].join(' ; ')}`);
}

async function check() {
  const { createServiceQuote } = await order();
  const r = await createServiceQuote({ ...opts(), validateOnly: true });
  console.log(r.ok ? `✅ order/validate OK · ${G} · ${r.items.join(' · ')} · ${vnd(r.totalVAT)} · PTTT ${r.paymentType}` : `❌ ${G}: ${r.reason}`);
}

async function create() {
  const { session, createServiceQuote, orderDetail } = await order();
  const t0 = Date.now();
  const o = opts();
  const r = await createServiceQuote({ ...o, contract: true });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${r.package} · ${vnd(r.totalVAT)}`);
  console.log(SA ? `   SĐT KH = tài khoản FPT Play: ${SVC} · người liên hệ: SMS_PHONE` : `   SĐT dùng FPT Play: ${SVC} · SĐT liên hệ: SMS_PHONE`);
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
  else console.log('Lệnh: list | check|create [nobox|box[=tên box]] [gói] [chu kỳ]   (vd: ./play.sh create box)');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
