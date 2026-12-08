// Tạo nhanh đơn Camera trên SOP Desktop STG qua API (dùng createServiceQuote của src/app/order.js).
// Chạy qua ./cam.sh (đặt proxy + bù giờ). Lệnh:
//   scan [nhóm]                         quét gói × chu kỳ × thiết bị có chính sách (dryRun, không tạo đơn) → output/cam-scan.json
//   check [nhóm] [gói] [chu kỳ] [tb]    chạy order/validate đủ bước như tạo đơn nhưng KHÔNG sinh đơn
//   create [nhóm] [gói] [chu kỳ] [tb]   tạo đơn + HĐ (mặc định theo config/service-templates.json của nhóm)
// Nhóm: "FPT Camera Only" (mặc định) | "FPT Camera" | "FPT Camera B2B". Địa chỉ: theo khuôn của tool (HCM).
import fs from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const GROUPS = ['FPT Camera Only', 'FPT Camera', 'FPT Camera B2B'];
const [cmd = 'create', ...args] = process.argv.slice(2);
// Mặc định đã chạy order/validate OK ngày 07/12/2026 (mẫu trong service-templates.json của "FPT Camera" — IQ 4S — hết chính sách).
const DEF = {
  'FPT Camera Only': ['An Tâm 15', 'Gói 3T (3T+0)', 'FPT Camera Play 4'],
  'FPT Camera': ['IQ3+', 'Gói 3T (3T+0)', 'FCAM-Play 4'],
  'FPT Camera B2B': ['VMS Standard - Max 100', 'Gói 6T (6T+0)', '1 core 1G SW'],
};
const pick = (g = 'FPT Camera Only', pkg, prepaid, device) => [g, ...(pkg ? [pkg, prepaid, device] : DEF[g] || [])];
const order = () => import(new URL('src/app/order.js', ROOT));
const short = (s) => String(s || '').replace(/\s+/g, ' ').slice(0, 140);

async function scan(only) {
  const { session, servicePackages, serviceDevices, createServiceQuote } = await order();
  const ctx = await session();
  const out = [];
  for (const g of only ? [only] : GROUPS) {
    let pks;
    try { pks = await servicePackages(g, ctx); } catch (e) { console.log(`--  ${g}: ${short(e.message)}`); out.push({ group: g, error: e.message }); continue; }
    console.log(`\n== ${g}: ${pks.length} gói`);
    for (const pk of pks) {
      const pps = pk.prepaids.length ? pk.prepaids : [null];
      for (const pp of pps) {
        let devs = [];
        try { devs = await serviceDevices(g, pk.id, pp?.prepaid, ctx); } catch (e) { devs = []; }
        const names = [...new Set(devs.map((d) => d.SubServiceName))];
        const dev = names[0];
        const row = { group: g, pkg: pk.name, prepaid: pp?.label || '', devices: names };
        try {
          const r = await createServiceQuote({ service: g, package: pk.name, prepaid: pp?.label, device: dev, dryRun: true });
          Object.assign(row, { ok: true, device: dev, totalVAT: r.totalVAT, policy: r.policyName, items: r.items });
          console.log(`OK  ${pk.name} · ${pp?.label || '-'} · ${dev || '-'} · ${r.totalVAT?.toLocaleString('vi-VN')}đ · ${r.policyName}`);
        } catch (e) {
          Object.assign(row, { ok: false, device: dev, error: short(e.message) });
          console.log(`--  ${pk.name} · ${pp?.label || '-'} · ${dev || '-'} · ${short(e.message)}`);
        }
        out.push(row);
      }
    }
  }
  fs.mkdirSync(new URL('output/', ROOT), { recursive: true });
  fs.writeFileSync(new URL('output/cam-scan.json', ROOT), JSON.stringify({ at: new Date().toISOString(), out }, null, 1));
  console.log(`\n• Có chính sách: ${out.filter((x) => x.ok).length}/${out.length} — lưu output/cam-scan.json`);
}

async function create(g = 'FPT Camera Only', pkg, prepaid, device) {
  const { createServiceQuote } = await order();
  const t0 = Date.now();
  const r = await createServiceQuote({ service: g, package: pkg, prepaid, device, contract: true });
  console.log(`✅ Mã đơn: ${r.orderCode} · ${r.package} · ${r.totalVAT?.toLocaleString('vi-VN')}đ`);
  console.log(`   Link báo giá: ${r.quotationUrl}`);
  let why = r.contractError;
  if (!r.contractCode) try { // tool gốc chỉ in câu chung -> đọc Result.Reason của contract/validate
    const { session, orderDetail } = await order();
    const ctx = await session();
    const info = await orderDetail(ctx, r.orderId);
    const v = await ctx.api(`gateway/sale/${ctx.instanceVer}/api/contract/validate`, { OrderId: r.orderId, OrderTag: info.OrderTag });
    why = (v.data?.Data?.Result?.Reason || []).join(' ') || why;
  } catch {}
  console.log(r.contractCode ? `✅ Số HĐ: ${r.contractCode}` : `❌ Chưa tạo được HĐ: ${why} (tạo lại HĐ: ./run.sh contract ${r.orderCode})`);
  console.log(`   Thời gian: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

async function check(g = 'FPT Camera Only', pkg, prepaid, device) {
  const { createServiceQuote } = await order();
  const r = await createServiceQuote({ service: g, package: pkg, prepaid, device, validateOnly: true });
  console.log(r.ok ? `✅ order/validate OK · ${g} · ${r.items.join(' · ')} · ${r.totalVAT?.toLocaleString('vi-VN')}đ · PTTT ${r.paymentType}` : `❌ ${g}: ${r.reason}`);
}

try {
  if (cmd === 'check') await check(...pick(...args));
  else if (cmd === 'scan') await scan(args[0]);
  else if (cmd === 'create') await create(...pick(...args));
  else console.log('Lệnh: scan [nhóm] | check [nhóm] [gói] [chu kỳ] [tb] | create [nhóm] [gói] [chu kỳ] [thiết bị]');
} catch (e) {
  console.log('❌ Lỗi:', e.message);
  if (/sc_sdk_token/.test(e.message)) console.log('   (STG lúc được lúc không ở bước này — chạy lại)');
  process.exitCode = 1;
}
