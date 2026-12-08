#!/usr/bin/env python3
"""Ghi đơn đã tạo vào Excel thống kê theo ngày: mỗi ngày 1 sheet (tên "8-12": Excel không cho dấu "/" trong tên sheet),
3 cột Dịch vụ | Mã đơn | Số hợp đồng. Gọi từ src/core/store.js: python3 excel_log.py <file.xlsx> '<json>'
json = {"day": "8-12", "service": "...", "orderCode": "...", "contractCode": "..."}.
Mã đơn đã có (ở bất kỳ sheet nào) -> chỉ cập nhật Dịch vụ / Số HĐ còn trống, không thêm dòng mới."""
import json, os, sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill

HEAD = ['Dịch vụ', 'Mã đơn', 'Số hợp đồng']
path, rec = sys.argv[1], json.loads(sys.argv[2])
wb = load_workbook(path) if os.path.exists(path) else Workbook()
if not os.path.exists(path):
    wb.remove(wb.active)

def ensure(name):
    if name in wb.sheetnames:
        return wb[name]
    ws = wb.create_sheet(name, 0)  # ngày mới nhất lên đầu
    ws.append(HEAD)
    for c in ws[1]:
        c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='1F4E78')
    for col, w in zip('ABC', (34, 18, 16)):
        ws.column_dimensions[col].width = w
    ws.freeze_panes = 'A2'
    return ws

code = rec.get('orderCode')
hit = None
for ws in wb.worksheets:
    for row in ws.iter_rows(min_row=2):
        if row[1].value == code:
            hit = row; break
    if hit: break
if hit:
    if rec.get('contractCode'): hit[2].value = rec['contractCode']
    if rec.get('service') and not hit[0].value: hit[0].value = rec['service']
elif code:
    ensure(rec['day']).append([rec.get('service') or '', code, rec.get('contractCode') or ''])
wb.save(path)
