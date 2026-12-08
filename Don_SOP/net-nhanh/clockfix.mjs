// Nạp trước script (node --import): bù lệch giờ máy so với server Sale Platform.
// Máy lệch > ~30s thì chữ ký request bị từ chối: "Dữ liệu không toàn vẹn… thời gian" (ExMessage error_digest).
try {
  const r = await fetch('https://sapi.fpt.vn/', { method: 'HEAD' });
  const off = Date.parse(r.headers.get('date')) - Date.now();
  if (Number.isFinite(off)) {
    const real = Date.now.bind(Date);
    Date.now = () => real() + off;
    console.log(`• Lệch giờ máy so với server: ${(off / 1000).toFixed(0)}s (đã bù)`);
  }
} catch (e) {
  console.log('• Không đọc được giờ server (' + e.message + ') — kiểm tra proxy');
}
