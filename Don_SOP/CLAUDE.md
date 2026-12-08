# CLAUDE.md — Đơn SOP Order Tool

Ghi chú bàn giao cho các phiên sau. Chi tiết khảo sát API: `khao-sat/KHAO_SAT.md`.

## 1. "Tạo đơn net" — lệnh chạy ngay (chốt với user 07/12/2026)

User bảo "tạo đơn net" = tạo **đơn + hợp đồng Internet** trên SOP Desktop STG, gói nào cũng được, nhanh nhất có thể (gọi API, không bấm UI). Mỗi đơn ~17s.

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./run.sh create                          # Giga · Gói 6T (6T+0) · 123 Trương Định, Phường Bến Thành, HCM
./run.sh create "Sky F1" "Gói 6T (6T+0)" # gói khác (tên gói + nhãn chu kỳ đúng như API)
./run.sh contract <mã đơn>               # tạo HĐ cho đơn đã có, bị chặn thì in lý do thật
./run.sh scan                            # quét gói có chính sách tại địa chỉ (không tạo đơn) → output/net-scan.json
./run.sh keys --force                    # trích lại khóa ký khi portal đổi bản build
```
Đổi địa chỉ: `NET_WARD="Phường …" NET_STREET=… NET_NO=… ./run.sh create`. Đổi proxy: `NET_PROXY=…`.
Kết quả lưu `output/orders.{jsonl,csv}` như tool gốc.

| File | Vai trò |
|---|---|
| `net-nhanh/run.sh` | Đặt proxy công ty + `NODE_USE_ENV_PROXY=1`, nạp `clockfix.mjs`, chạy `net.mjs` |
| `net-nhanh/clockfix.mjs` | Bù lệch giờ máy theo header `date` của sapi.fpt.vn |
| `net-nhanh/net.mjs` | Lệnh `keys / scan / create / contract`, dùng `src/app/order.js` (`createQuote`, `createContract`, `checkPrice`, `listPackages`) |
| `net-nhanh/cam.sh` + `cam.mjs` | Camera: `scan / check / create` (dùng `createServiceQuote`), mặc định từng nhóm ở `DEF` — xem §4 |
| `net-nhanh/tv.sh` + `tv.mjs` | Tivi (Sản phẩm khác): `list / scan / check / create`, 1 hoặc nhiều tivi/đơn — xem §5 |

## 2. Bẫy đã gặp (07/12/2026)

- **Mạng:** biến `NO_PROXY` của máy chứa `.fpt.vn` → Node/curl gọi thẳng STG bị timeout (trình duyệt vẫn vào được vì đi proxy). Phải ép qua `proxy.hcm.fpt.vn:80` (run.sh đã làm). Node 24 chỉ dùng proxy khi có `NODE_USE_ENV_PROXY=1`.
- **Giờ máy nhanh ~35s** → `authentication/token` trả Code -122 "Dữ liệu không toàn vẹn… thời gian" (`error_digest`). clockfix.mjs bù lại; không cần đổi giờ máy.
- **Khóa ký** `.cache/sp-keys.json` (không commit, không in giá trị): trong `main.dart.js` (`/ban-hang/main.dart.js`) có class với `ga3l(){return"sdk-desktopapp"}`; mỗi getter chọn chuỗi theo môi trường (`development`/`staging`). basicPass = getter `gavP` (23 ký tự), khóa HMAC = getter `gayo` (36 ký tự) — **không phải** `gahM` (cũng 36 ký tự, dùng nhầm là lỗi `error_digest`). Tên getter đổi theo build → `keys --force` in danh sách getter (tên + độ dài) để dò lại.
- `refresh-access-key-desktop` lúc có lúc không trả `sc_sdk_token` (HTTP 200) → chạy lại.
- `resolveAddress`: phường phải ghi đủ "Phường Bến Thành" (ghi "Bến Thành" không khớp).
- Mẫu mặc định (`config/order-template.json`, gọi `createQuote({})`) dùng PTTT 8 = **VNPay-QR**, địa chỉ cũ ở Phường Phú Thuận. User muốn Napas nhưng **chưa tìm ra mã Napas**: `sale-policy/get-payment-type` báo không có quyền, `order/validate-price` dựng lại body chưa đúng ("Chính sách giá hiện tại đã không còn phù hợp").
- **HĐ bị chặn khi tài khoản sale tồn phiếu**: `contract/validate` trả `IsValid:false` + `Result.Reason` ("Hiện tại bạn có N phiếu chưa xác nhận OTP và M phiếu chưa duyệt…"), còn `Message` chỉ là câu chung "Đã xảy ra lỗi trong quá trình tạo hợp đồng". `createContract` của tool gốc chỉ in câu chung → `net.mjs contract` đọc Reason. Cách gỡ: xác nhận OTP / duyệt bớt phiếu tồn, hoặc dùng tài khoản sale khác trong `.env`.
- `.env` (APP_USERNAME/APP_PASSWORD) chép từ tài khoản Portal SOP của `../SOP/.env` ngày 07/12.

## 3. Gói có chính sách tại 123 Trương Định, Phường Bến Thành (quét API 07/12/2026)

Chỉ thử chu kỳ 1T trả sau / 6T (6T+0) / 13T (12T+1). Chạy lại `./run.sh scan` để cập nhật.

| Có chính sách | Tổng (đ) | Chính sách |
|---|---|---|
| Giga · 6T | 1.200.000 | FTQ test cọc tối thiểu |
| Giga · 13T (12T+1) | 1.430.000 | FTQ HươngTT37 |
| Meta · 6T | 1.150.000 | QC_CS Net Only - 03/11 |
| Sky · 6T | 1.150.000 | QC_CS Net Only - 25/09 |
| Sky F1 / F2 / F3 · 6T | 1.560.000 / 1.620.000 / 1.680.000 | Ngoclt20 test FCP Net Only - 03/12 giá thấp |
| FPT SpeedX2 / SpeedX2 Pro · 6T | 1.799.000 / 2.399.000 | Test gói Wi-Fi 7 - 14/08 |
| FPT SpeedX10 / SpeedX10 Pro · 6T | 2.400.000 / 3.000.000 | Test gói Wi-Fi 7 - 14/08 |

Không có chính sách: mọi gói **1T trả sau**, Giga F1, Meta F1/F2/F3, LUX 500/800, F-Game, F-Game F3, FPT An Tâm (dù `Tool/SOP` bấm UI ngày 02/12 vẫn tạo được Giga F1 1T trả sau — UI có thể đi chính sách combo khác).
Giá đơn thật có thể thấp hơn bảng do tool tự gắn phiếu mua hàng (`config/vouchers.json`), vd Giga 6T ra 1.140.000đ.

Đơn đã tạo 07/12 (chưa có HĐ vì tồn phiếu): HCMXJ0026Z07 (mẫu cũ), HCMXJ0026Z08 (Giga 6T, 123 Trương Định), HCMXJ0026Z0A (Camera Only, §4).

## 4. "Tạo đơn camera" — khảo sát 07/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./cam.sh create                                   # FPT Camera Only · An Tâm 15 · Gói 3T (3T+0) · FPT Camera Play 4 (480.000đ)
./cam.sh create "FPT Camera"                      # Camera (bundle) · IQ3+ · Gói 3T (3T+0) · FCAM-Play 4 (530.000đ)
./cam.sh create "FPT Camera Only" "An Tâm 7" "Gói 6T (6T+0)" "FPT Camera Play 4"
./cam.sh check [nhóm] [gói] [chu kỳ] [thiết bị]   # chạy order/validate như tạo đơn nhưng KHÔNG sinh đơn
./cam.sh scan [nhóm]                              # quét gói × chu kỳ có chính sách (thiết bị đầu danh sách) → output/cam-scan.json
```
- Dùng `createServiceQuote` của tool (khuôn `config/service-templates.json`), địa chỉ theo khuôn (HCM, Phường Phú Thuận), PTTT 8 (VNPay-QR). Mặc định từng nhóm nằm ở `DEF` trong `cam.mjs` (đã `check` OK). HĐ: vẫn bị chặn như Internet nếu tài khoản tồn phiếu → `./run.sh contract <mã đơn>` để xem lý do.
- 07/12: `./cam.sh create` tạo được **HCMXJ0026Z0A** (Camera Only · An Tâm 15 3T · Play 4 · 480.000đ, ~7,6s); HĐ bị chặn vì tồn phiếu (giống Internet). `create` giờ tự in lý do thật khi HĐ bị chặn.

| Nhóm (ServiceId) | Kết quả 07/12 |
|---|---|
| **FPT Camera Only** (3, `camera-ott/*`) | order/validate OK. Có chính sách (Play 4): An Tâm 15 3T 480k / 6T 460k · An Tâm 30 6T 470k · An Tâm 7 3T 470k / 6T 450k · IQ3+ 3T 450k · IQ7+ 3T 460k. Thiết bị: FPT Camera Play 4, FCAM-Play 3, FPT Camera IQ 4S |
| **FPT Camera** (bundle, `camera-bundle/*`) | order/validate OK với **FCAM-Play 4** (Mới + Không). Mẫu cũ IQ3+ + **FPT Camera IQ 4S hết chính sách**. Có chính sách (Play 4): IQ3+ 1T trả sau 500k / 3T 530k / 6T 740k · IQ7+ 1T trả sau 500k / 3T 530k · An Tâm 7 1T/3T/6T/12T · An Tâm 15 1T trả sau/3T/6T/12T(0đ)/13T · An Tâm 30 3T/12T · An Tâm 15/30 - Max 3T… · Cloud Default 1T |
| **FPT Camera B2B** (19) | Báo giá có chính sách mọi gói VMS (1,4–78 triệu) nhưng order/validate: **"Bạn không được phép bán dịch vụ FPT Camera B2B trên đơn hàng này"** → tài khoản sale hiện tại không có quyền bán B2B |

## 5. "Tạo đơn tivi" — Sản phẩm khác (ServiceId 6), khảo sát 07/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./tv.sh create                                 # 1 tivi: Casper 32" E32HAC110 (3.378.531đ)
./tv.sh create UA32H5000x2 E32HAC110 "Casper 50"   # nhiều tivi/1 đơn: mẫu[xSL], mẫu = đoạn tên (tìm theo từng từ)
./tv.sh check  E32HAC110x2 UA32H5000x3         # order/validate, KHÔNG sinh đơn
./tv.sh list | scan                            # danh sách mẫu / báo giá thử từng mẫu → output/tv-scan.json
```
- Tivi là "thiết bị lẻ" của nhóm **Sản phẩm khác** (`retailequipment/list-type`), 3 nhóm cha: **Tivi** (18 mẫu Samsung cũ, 4.500.000đ, chính sách "Ti vi Sam Sung", có biến thể TIN/PNC và NCC - SamSung), **Tivi Casper** (2), **Tivi SamSung** (8 mẫu 2025–2026) — 2 nhóm sau chính sách "SOP Bán TV lẻ - 03/09" (còn "DKOL Bán lẻ TV - 03/12"), triển khai NCC (Casper / SamSung). 28/28 mẫu có chính sách tại địa chỉ khuôn.
- **Nhiều tivi:** khác mẫu = nhiều dòng (`extraItems`); **cùng mẫu = 1 dòng có `Qty`** (2 dòng cùng mẫu thì báo giá gộp thành 1 → order/validate lỗi). Đã thêm `opts.qty` + `extraItems[].qty` vào `createServiceQuote` (src/app/order.js); báo giá nhân đúng theo SL (chính sách SL1-999).
- **Bẫy:** validate lặp **cùng SĐT + cùng nội dung đơn** → "Đơn hàng xử lý không thành công. Vui lòng thử lại." (đổi SĐT là qua). tv.mjs dùng SĐT ngẫu nhiên `0868650xxx` mỗi lần (`TV_PHONE=...` để cố định).
- Đơn đã tạo 07/12: **HCMXJ0026Z0D** (Casper 32" ×1 · 3.378.531đ), **HCMXJ0026Z0F** (Samsung 32" UA32H5000 ×2 + Casper 32" ×1 + Casper 50" ×1 · 18.576.270đ). HĐ bị chặn vì tài khoản sale tồn phiếu (như Internet/Camera) → `./run.sh contract <mã đơn>` sau khi gỡ.
