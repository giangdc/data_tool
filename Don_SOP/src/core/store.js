// Lưu kết quả đơn ra output/orders.jsonl + orders.csv
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const DIR = new URL('../../output/', import.meta.url);
const JSONL = new URL('orders.jsonl', DIR);
const CSV = new URL('orders.csv', DIR);
const COLS = ['createdAt', 'orderCode', 'orderId', 'name', 'phone', 'totalVAT', 'status', 'contractCode', 'quotationUrl'];
const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// Excel thống kê theo ngày (output/don-da-tao.xlsx; DON_EXCEL=... để đổi chỗ): sheet "8-12" = đơn tạo ngày 8/12,
// cột Dịch vụ | Mã đơn | Số hợp đồng. Ghi lỗi (vd file đang mở khóa) chỉ cảnh báo, không làm hỏng lệnh tạo đơn.
export const EXCEL = process.env.DON_EXCEL || new URL('don-da-tao.xlsx', DIR).pathname;
const SVC_LABEL = { 'Ultra Fast': 'Internet + Ultra Fast', 'Internet (API)': 'Internet', 'VioEdu Stand Alone': 'VioEdu (+ Internet Sky)', 'VIP 247': 'VIP 247 (+ FPT Camera)', 'Sản phẩm khác': 'Sản phẩm khác (Tivi)', 'FPT Camera': 'FPT Camera (Combo)' };
// Đơn gộp nhiều dịch vụ (net-nhanh/combo.sh): "Gộp: Internet + FPT Camera + ..."
const COMBO_LABEL = { 'Ultra Fast': 'Internet + Ultra Fast', 'Internet (API)': 'Internet', 'VioEdu Stand Alone': 'VioEdu', 'FPT Camera': 'FPT Camera (Combo)' };
export const svcName = (r) => {
  if (r.with?.length) return 'Gộp: ' + [r.service, ...r.with].map((x) => COMBO_LABEL[x] || x).join(' + ');
  const s = r.service || (String(r.package || '').includes(':') ? r.package.split(':')[0] : r.source === 'desktop' ? '' : 'Internet'); return (SVC_LABEL[s] || s) + (/^FPT Play/.test(s) ? (/Box|FPT TV/i.test(r.package || '') ? ' (kèm box)' : ' (không box)') : ''); };
export const dayOf = (iso) => { const d = iso ? new Date(iso) : new Date(); return `${d.getDate()}-${d.getMonth() + 1}`; };
export function excelLog(r) {
  if (!r?.orderCode) return;
  try {
    fs.mkdirSync(DIR, { recursive: true });
    execFileSync('python3', [new URL('excel_log.py', import.meta.url).pathname, EXCEL, JSON.stringify({ day: dayOf(r.createdAt), service: svcName(r), orderCode: r.orderCode, contractCode: r.contractCode || '' })], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) { console.log(`⚠ Chưa ghi được Excel ${EXCEL}: ${String(e.stderr || e.message).trim().split('\n').pop()}`); }
}

export function save(rec) {
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(JSONL, JSON.stringify(rec) + '\n');
  if (!fs.existsSync(CSV)) fs.writeFileSync(CSV, COLS.join(',') + '\n');
  fs.appendFileSync(CSV, COLS.map((c) => esc(rec[c])).join(',') + '\n');
  excelLog(rec);
  return rec;
}
// Ghi mã hợp đồng vào đơn đã lưu (viết lại cả 2 file)
export function updateContract(orderId, contractCode) {
  const all = history(1e9).reverse();
  const row = all.find((r) => r.orderId === orderId);
  if (row) { row.contractCode = contractCode; excelLog(row); }
  fs.writeFileSync(JSONL, all.map((r) => JSON.stringify(r)).join('\n') + (all.length ? '\n' : ''));
  fs.writeFileSync(CSV, COLS.join(',') + '\n' + all.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + (all.length ? '\n' : ''));
  return row;
}
// Ghi mã HĐ theo MÃ ĐƠN (đơn tạo từ app Mobile không có orderId)
export function updateContractByCode(orderCode, contractCode) {
  const all = history(1e9).reverse();
  const row = all.find((r) => r.orderCode === orderCode);
  if (row) { row.contractCode = contractCode; delete row.contractError; excelLog(row); }
  fs.writeFileSync(JSONL, all.map((r) => JSON.stringify(r)).join('\n') + (all.length ? '\n' : ''));
  fs.writeFileSync(CSV, COLS.join(',') + '\n' + all.map((r) => COLS.map((c) => esc(r[c])).join(',')).join('\n') + (all.length ? '\n' : ''));
  return row;
}
export function history(limit = 100) {
  try {
    return fs.readFileSync(JSONL, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).reverse().slice(0, limit);
  } catch { return []; }
}
