// Chế độ "Tạo nhanh (API)": gọi các script đã kiểm chứng của tool Don_SOP (../Don_SOP/net-nhanh/*.sh) thay vì bấm portal.
// Mỗi script tự đặt proxy công ty + bù giờ, tạo đơn + HĐ qua API (~8–25s/đơn) và tự ghi Excel output/don-da-tao.xlsx của Don_SOP.
// Chạy LẦN LƯỢT (cùng 1 tài khoản sale). Danh sách đơn theo ngày đọc từ Don_SOP/output/orders.jsonl.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT_DIR } from '../core/env.js';

export const FAST_DIR = path.resolve(process.env.FAST_TOOL_DIR || path.join(ROOT_DIR, '..', 'Don_SOP'));
const BIN = path.join(FAST_DIR, 'net-nhanh');
const ORDERS = path.join(FAST_DIR, 'output', 'orders.jsonl');

// id · nhãn · nhóm · script + tham số (mặc định đã chạy OK trên stag 08/12/2026) · env thêm
// combo: khóa nhóm khi GỘP vào 1 đơn (net-nhanh/combo.sh, gói mặc định của khuôn) · comboWhy: lý do không gộp được
export const FAST_SERVICES = [
  { id: 'net', label: 'Internet', note: 'Giga · 6T', group: 'Internet', script: 'run.sh', args: ['create'], combo: 'Internet (API)', comboNote: 'trong đơn gộp: Sky 6T' },
  { id: 'ultrafast', label: 'Internet + Ultra Fast', note: 'Sky 6T + UltraFast 6T', group: 'Internet', script: 'ultrafast.sh', args: ['create'], combo: 'Ultra Fast' },
  { id: 'vioedu', label: 'VioEdu', note: 'Combo 3 môn 6T + Internet Sky 6T', group: 'Internet', script: 'vioedu.sh', args: ['create'], combo: 'VioEdu Stand Alone' },
  { id: 'play', label: 'FPT Play (không box)', note: 'V.VIP · 6T', group: 'Truyền hình', script: 'play.sh', args: ['create', 'nobox'], comboWhy: 'Box S550 không có chính sách khi kèm Internet' },
  { id: 'playbox', label: 'FPT Play (kèm box)', note: 'V.VIP 6T + Box S550', group: 'Truyền hình', script: 'play.sh', args: ['create', 'box'], comboWhy: 'Box S550 không có chính sách khi kèm Internet' },
  { id: 'playsa', label: 'FPT Play Stand Alone', note: 'V.VIP 1 · 1T, không box', group: 'Truyền hình', script: 'play.sh', args: ['create', 'nobox'], env: { SA: '1' }, comboWhy: 'Tài khoản Play = SĐT KH, cần đơn riêng' },
  { id: 'playsabox', label: 'FPT Play Stand Alone (kèm box)', note: 'V.VIP 1 · 1T + Box 650', group: 'Truyền hình', script: 'play.sh', args: ['create', 'box'], env: { SA: '1' }, comboWhy: 'Tài khoản Play = SĐT KH, cần đơn riêng' },
  { id: 'camonly', label: 'FPT Camera Only', note: 'An Tâm 15 3T · Camera Play 4', group: 'Camera', script: 'cam.sh', args: ['create'], combo: 'FPT Camera Only' },
  { id: 'camcombo', label: 'FPT Camera (Combo)', note: 'IQ3+ 3T · FCAM-Play 4', group: 'Camera', script: 'cam.sh', args: ['create', 'FPT Camera'], combo: 'FPT Camera', comboNote: 'trong đơn gộp: IQ3+ 3T · Camera IQ 4S' },
  { id: 'vip247', label: 'VIP 247', note: 'VIP 247S 6T + Camera IQ3+', group: 'Camera', script: 'vip247.sh', args: ['create'], combo: 'VIP 247', comboNote: 'trong đơn gộp: không tự kèm Camera' },
  { id: 'fsafe', label: 'FSafe Go', note: '1 device · 1T', group: 'Dịch vụ khác', script: 'fsafe.sh', args: ['create'], combo: 'FSafe Go' },
  { id: 'oncall', label: 'Tổng đài Oncall', note: 'Oncall 1 · 14T', group: 'Dịch vụ khác', script: 'oncall.sh', args: ['create'], combo: 'Tổng đài Oncall' },
  { id: 'smarthome', label: 'FPT Smart Home', note: 'Công tắc SNBR011 ×1', group: 'Thiết bị', script: 'smarthome.sh', args: ['create'], comboWhy: 'Tool chưa gộp được nhóm thiết bị lẻ này' },
  { id: 'tv', label: 'Sản phẩm khác (Tivi)', note: 'Casper 32" ×1', group: 'Thiết bị', script: 'tv.sh', args: ['create'], combo: 'Sản phẩm khác', comboLabel: 'Sản phẩm khác (Access Point)', comboNote: 'trong đơn gộp: Access Point AX1800AZ' },
];
// Chưa tạo được trên stag (hiện để QC biết, không tick được)
export const FAST_BLOCKED = [
  { label: 'SIM data', why: 'Stag chưa có chính sách thiết bị SIM' },
  { label: 'HyperFast', why: 'Stag chưa có gói HyperFast' },
  { label: 'FPT Camera B2B', why: 'Tài khoản sale không có quyền bán' },
];

export function fastAvailable() {
  return fs.existsSync(path.join(BIN, 'run.sh'));
}

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
// Đọc kết quả từ dòng in của script
function parse(out) {
  const r = {};
  const m = (re) => out.match(re)?.[1]?.trim();
  r.orderCode = m(/Mã đơn:\s*(\S+)/);
  r.detail = m(/Mã đơn:\s*\S+\s*·\s*(.+)/);
  r.contractCode = m(/Số HĐ:\s*(\S+)/);
  r.quotationUrl = m(/Link báo giá:\s*(\S+)/);
  r.contractError = m(/Chưa tạo được HĐ:\s*(.+?)(?:\s*\(tạo lại HĐ:.*)?$/m);
  r.error = m(/❌ Lỗi:\s*(.+)/);
  r.seconds = Number(m(/Thời gian:\s*([\d.]+)s/)) || undefined;
  return r;
}

function runOne(svc, onLog, timeoutMs = 240_000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = spawn('bash', [path.join(BIN, svc.script), ...svc.args], { cwd: BIN, env: { ...process.env, ...(svc.env || {}) } });
    let out = '';
    const take = (buf) => {
      const text = strip(String(buf));
      out += text;
      for (const line of text.split('\n')) if (line.trim()) onLog(line.trim());
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const timer = setTimeout(() => { child.kill('SIGTERM'); out += '\n❌ Lỗi: Quá thời gian chờ (4 phút)'; }, timeoutMs);
    child.on('close', () => {
      clearTimeout(timer);
      const r = parse(out);
      if (!r.orderCode && !r.error) r.error = out.trim().split('\n').pop() || 'Script không trả mã đơn';
      resolve({ id: svc.id, service: svc.label, ...r, seconds: r.seconds ?? Math.round((Date.now() - t0) / 100) / 10 });
    });
  });
}

// Đơn gộp: chọn dịch vụ nền (phải là nhóm dựng từ API) + các dịch vụ kèm.
// Ưu tiên nền: Internet + Ultra Fast > Internet > VioEdu (đã kèm Internet) > dịch vụ API đầu tiên. Có Ultra Fast thì bỏ Internet (trùng).
const BASE_ORDER = ['ultrafast', 'net', 'vioedu', 'camonly', 'vip247', 'fsafe', 'oncall'];
export function comboPlan(list) {
  const bad = list.filter((s) => !s.combo);
  if (bad.length) throw Object.assign(new Error(`Không gộp được: ${bad.map((s) => `${s.label} (${s.comboWhy})`).join('; ')}`), { status: 400 });
  let items = list;
  if (items.some((s) => s.id === 'ultrafast')) items = items.filter((s) => s.id !== 'net');
  const base = BASE_ORDER.map((id) => items.find((s) => s.id === id)).find(Boolean);
  if (!base) throw Object.assign(new Error('Đơn gộp cần ít nhất 1 dịch vụ nền: Internet, VioEdu, Camera Only, VIP 247, FSafe Go hoặc Oncall'), { status: 400 });
  const withs = items.filter((s) => s !== base);
  return { base, withs, label: 'Gộp: ' + [base, ...withs].map((s) => s.comboLabel || s.label).join(' + '),
    svc: { id: 'combo', label: 'Đơn gộp', script: 'combo.sh', args: ['create', base.combo, withs.map((s) => s.combo).join(',')] } };
}

// Chạy lần lượt các dịch vụ đã chọn (combo: gộp tất cả vào 1 đơn). onResult(i, kết quả) sau mỗi đơn.
export async function runFast(ids, onLog, onResult, { combo = false } = {}) {
  if (!fastAvailable()) throw Object.assign(new Error(`Không thấy tool tạo nhanh ở ${FAST_DIR}`), { status: 500 });
  const list = ids.map((id) => FAST_SERVICES.find((s) => s.id === id)).filter(Boolean);
  if (!list.length) throw Object.assign(new Error('Chưa chọn dịch vụ nào'), { status: 400 });
  if (combo && list.length > 1) {
    const p = comboPlan(list);
    onLog(`[Đơn gộp] ${p.label}`);
    const r = await runOne(p.svc, (m) => onLog(`   ${m}`));
    const res = { ...r, service: p.label };
    onResult?.(0, res);
    return [res];
  }
  const results = [];
  for (const [i, svc] of list.entries()) {
    onLog(`[${i + 1}/${list.length}] ${svc.label} (${svc.note})`);
    const r = await runOne(svc, (m) => onLog(`   ${m}`));
    results.push(r);
    onResult?.(i, r);
  }
  return results;
}

// Đơn đã tạo theo ngày (giờ máy), cùng nguồn với Excel của Don_SOP
let storeMod;
async function storeFns() {
  storeMod ||= await import(pathToFileURL(path.join(FAST_DIR, 'src', 'core', 'store.js')).href).catch(() => ({}));
  return storeMod;
}
export async function fastOrders(day) {
  const { svcName, dayOf, EXCEL } = await storeFns();
  const day2 = (iso) => (dayOf ? dayOf(iso) : (() => { const d = new Date(iso); return `${d.getDate()}-${d.getMonth() + 1}`; })());
  let rows = [];
  try { rows = fs.readFileSync(ORDERS, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch {}
  const days = [...new Set(rows.filter((r) => r.createdAt).map((r) => day2(r.createdAt)))].reverse();
  const pick = day || days[0] || day2();
  const orders = rows.filter((r) => r.createdAt && day2(r.createdAt) === pick && r.orderCode).reverse().map((r) => ({
    time: new Date(r.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
    service: (svcName ? svcName(r) : r.service) || '', orderCode: r.orderCode, contractCode: r.contractCode || '',
    totalVAT: r.totalVAT, quotationUrl: r.quotationUrl || '',
  }));
  return { day: pick, days, orders, excel: EXCEL || path.join(FAST_DIR, 'output', 'don-da-tao.xlsx') };
}
