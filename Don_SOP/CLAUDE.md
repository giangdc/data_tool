# CLAUDE.md — Đơn SOP Order Tool

Ghi chú bàn giao cho các phiên sau. Chi tiết khảo sát API: `khao-sat/KHAO_SAT.md`.

## 0. SĐT trên đơn test (user chốt 08/12/2026)

- **SĐT liên hệ KH luôn là `SMS_PHONE` trong `.env`** (số của user, hệ thống gửi SMS báo giá / thanh toán tới số này). play.mjs, tv.mjs đọc biến này; không ghi cứng số vào code.
- **Bẫy chặn lặp:** order/validate lặp **cùng SĐT liên hệ + cùng nội dung đơn** → "Đơn hàng xử lý không thành công. Vui lòng thử lại." (khóa kéo dài, tính cả lần chỉ `check`). Vì SĐT liên hệ cố định, nhóm không có SĐT dịch vụ ngẫu nhiên (Oncall, tivi) tự đặt tên KH `QC Test xxxx` mỗi lần (`CUS_NAME=...` để cố định) — đổi tên là qua.
- SĐT sử dụng dịch vụ (vd SĐT đăng ký FPT Play) = số bất kỳ (tool sinh `0868650xxx`), truyền qua `svcPhone` của `createServiceQuote` (cần `extKey` của nhóm trong `config/service-templates.json`).

## 0b. Excel thống kê đơn theo ngày (user yêu cầu 08/12/2026)

Mọi lệnh tạo đơn (`run.sh`, `cam/play/fsafe/oncall/smarthome/tv/vioedu/vip247/ultrafast.sh`, UI/CLI gốc) tự ghi vào **`output/don-da-tao.xlsx`** (`DON_EXCEL=...` để đổi chỗ): mỗi ngày 1 sheet tên `8-12` (Excel cấm dấu `/` trong tên sheet), ngày mới lên đầu, 3 cột **Dịch vụ | Mã đơn | Số hợp đồng**. HĐ tạo sau (`./run.sh contract <mã đơn>`) tự điền vào đúng dòng của đơn. Ghi ở `src/core/store.js` (`save` / `updateContract*` → `excelLog`) gọi `src/core/excel_log.py` (openpyxl); file đang mở bị khóa thì chỉ cảnh báo `⚠`, đơn vẫn tạo. Đơn trước 08/12 chiều không có trong file.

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
| `net-nhanh/play.sh` + `play.mjs` | FPT Play: `list / check / create [nobox|box[=tên box]] [gói] [chu kỳ]` — xem §6 |
| `net-nhanh/fsafe.sh` + `fsafe.mjs` | FSafe Go: `list / check / create [gói|1|3|5] [chu kỳ|1T|3T|6T]` — xem §7 |
| `net-nhanh/oncall.sh` + `oncall.mjs` | Tổng đài Oncall: `list / check / create [gói|1|2] [chu kỳ|1T|6T|14T|21T]` — xem §8 |
| `net-nhanh/smarthome.sh` + `smarthome.mjs` | FPT Smart Home: `list / scan / check / create [mẫu[xSL]] ...` (chép từ tv.mjs) — xem §9 |
| `net-nhanh/vioedu.sh` + `vioedu.mjs` | VioEdu Stand Alone (kèm Internet Sky): `list / pricing / check / create [gói] [chu kỳ]`, PTTT mặc định Napas — xem §11 |
| `net-nhanh/vip247.sh` + `vip247.mjs` | VIP 247 (kèm FPT Camera): `list / pricing / check / create` — xem §12 |
| `net-nhanh/sim.sh` + `sim.mjs` | SIM data: chưa tạo được (STG thiếu chính sách thiết bị SIM) — xem §13 |
| `net-nhanh/ultrafast.sh` + `ultrafast.mjs` | Internet + Ultra Fast (dịch vụ thêm của net): `list / pricing / check / create [gói net] [chu kỳ]` — xem §10 |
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
- **Bẫy:** validate lặp **cùng SĐT + cùng nội dung đơn** → "Đơn hàng xử lý không thành công. Vui lòng thử lại." (đổi SĐT là qua). Đã xử lý bằng tên KH ngẫu nhiên (§0).
- Đơn đã tạo 07/12: **HCMXJ0026Z0D** (Casper 32" ×1 · 3.378.531đ), **HCMXJ0026Z0F** (Samsung 32" UA32H5000 ×2 + Casper 32" ×1 + Casper 50" ×1 · 18.576.270đ). HĐ bị chặn vì tài khoản sale tồn phiếu (như Internet/Camera) → `./run.sh contract <mã đơn>` sau khi gỡ.

## 6. "Tạo đơn FPT Play" — ServiceId 7, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./play.sh create              # không box: V.VIP · Gói 6T (6T+0) → 180.000đ (gói + dòng "PLĐ FPL" 1T trả sau)
./play.sh create box          # kèm 1 box: + FPT Play Box S550 (Mới + TIN/PNC) → 1.860.000đ
./play.sh create box="FPT Play Box 650" VIP "Gói 3T (3T+0)"   # box / gói / chu kỳ khác
./play.sh check [nobox|box]   # order/validate, KHÔNG sinh đơn
./play.sh list                # 14 gói (Hotel 3/4, iZi, Max, ProMax, TVGold, V.VIP, V.VIP Plus, VIP, ZPlay) + box
```
- Tool: `createServiceQuote` thêm `opts.noDevice` (bỏ box mặc định của khuôn); khuôn "FPT Play" thêm `extKey: "FPTPlay"` để SĐT dùng FPT Play (`ExtendedProperties.FPTPlay.PhoneNumber`) tách khỏi SĐT liên hệ.
- Box chọn được: Box 4K, FPT TV 4K FX6 (Vat tu IPTV), FPT Play Box S550 / T550 / S500 / T590 / 650 (Mới hoặc Cũ) / S400.
- **FPT Play Stand Alone** (ServiceId 5): `SA=1 ./play.sh create [nobox|box]` (mặc định Gói V.VIP 1 · Gói 1T (1T+0); box = FPT Play Box 650). Khác nhóm 7:
  - Tài khoản FPT Play SA **= SĐT KH** (`CustomerInfo.PhoneSMS`); Portal không có ô SĐT dịch vụ (`ExtendedProperties.FPTPlaySA` chỉ có `ActivationCodeMethod`: 0 Không nạp code / 1 Gửi SMS / 2 Auto Active). **Mỗi SĐT KH chỉ 1 HĐ Play SA** — `SMS_PHONE` đã gắn HĐ SGABP5088 → order/validate "Số … đã được gắn với hợp đồng SGABP5088".
  - Cách đang dùng: SĐT KH = số bất kỳ `0868650xxx`, `SMS_PHONE` vào ô **người liên hệ** (`Contact1`/`Phone1`, `createServiceQuote` thêm `opts.contact`). SMS nạp code có thể vẫn gửi về SĐT KH (số bất kỳ) — chưa kiểm chứng số nào nhận SMS.
  - Có chính sách (08/12): Cine 1T 100k / 3T 300k / 6T 600k / 12T 389k · Premium 1T 130k / 3T 390k / 5T 650k / 12T 720k · V.VIP 1 1T 120k / 3T 390k / 6T 780k / 12T 1.560k · V.VIP 2 1T 150k / 3T 480k / 6T 960k / 12T 1.920k. Box 650 +220.000đ.
  - Đơn đã tạo 08/12: **HCMXK0026Z0W** (V.VIP 1 · 1T, không box, 120.000đ), **HCMXK0026Z0X** (+ Box 650, 340.000đ); có link báo giá.
- Đơn đã tạo 08/12: **HCMXK0026Z0O** (không box, 180.000đ), **HCMXK0026Z0P** (+ Box S550, 1.860.000đ); có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 7. "Tạo đơn FSafe Go" — ServiceId 12, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./fsafe.sh create          # F-Safe Go - 1 device · Gói 1T (1T+0) · 50.000đ
./fsafe.sh create 3 6T     # gói 3 device, chu kỳ 6T (gói: 1 | 3 | 5 device; chu kỳ: 1T | 3T | 6T)
./fsafe.sh check [gói] [chu kỳ]   # order/validate, KHÔNG sinh đơn
./fsafe.sh list            # báo giá thử 9 tổ hợp gói × chu kỳ
```
- Dịch vụ không thiết bị, bán riêng được (không cần Internet). Khuôn `gen` trong `config/service-templates.json` (`fsafe-go/packages`, validate `validate-fsafe-go-service-info`, `extKey: FSafeGo`).
- 9/9 tổ hợp có chính sách, **cùng 50.000đ** (chính sách test "fsafe go - 05/11") — giá không đổi theo số thiết bị / chu kỳ.
- SĐT tài khoản FSafe (`ExtendedProperties.FSafeGo.PhoneNumber`) = số ngẫu nhiên `0868650xxx` (`FSAFE_PHONE=...` để cố định); SĐT liên hệ = `SMS_PHONE` (§0). Dùng lại số vừa lên đơn (chưa có HĐ) vẫn qua order/validate — chưa thử khi đã có HĐ (cross-sell.js ghi "mỗi số chỉ đăng ký 1 lần").
- Đơn đã tạo 08/12: **HCMXK0026Z0Q** (1 device · 1T · 50.000đ). Không có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 8. "Tạo đơn Tổng đài Oncall" — ServiceId 8, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./oncall.sh create          # Oncall 1 · Gói 14T (12T+2) · 1.200.000đ
./oncall.sh create 2 6T     # Oncall 2 · Gói 6T (6T+0) · 800.000đ
./oncall.sh check [gói] [chu kỳ]   # order/validate, KHÔNG sinh đơn
./oncall.sh list            # báo giá thử mọi gói × chu kỳ
```
- Không thiết bị, bán riêng được. Khuôn `gen` (`oncall/oncall-packages`, validate `validate-oncall-service-info`); **bắt buộc email KH** (khuôn: `qctest@example.com`, `ExtendedProperties.Oncall.Email`).
- Đơn luôn tự kèm dòng **"PHM Call" (Gói 1T trả sau, 0đ)**. Chính sách "AUTO Oncall -1 - 23/10".
- Có chính sách: Oncall 1 · 14T (12T+2) 1.200.000đ / 21T (20T+1) 5.500.000đ · Oncall 2 · 1T trả sau 0đ / 6T 800.000đ / 14T (12T+2) 2.000.000đ.
- Đơn đã tạo 08/12: **HCMXK0026Z0T** (Oncall 2 · 6T · 800.000đ), **HCMXK0026Z0U** (Oncall 1 · 14T · 1.200.000đ). Không có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 9. "Tạo đơn FPT Smart Home" — ServiceId 9, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./smarthome.sh create                      # 1 công tắc CTCU 1 chu nhat trang BLE SNBR011 · 2.500.000đ
./smarthome.sh create SNBR011x2 LDBR012    # nhiều thiết bị / SL trên 1 đơn (cú pháp như tv.sh)
./smarthome.sh check SNBR011x2 LDBR012x3   # order/validate, KHÔNG sinh đơn
./smarthome.sh list | scan
```
- Thiết bị lẻ dựng từ API (`smarthome/device` = danh sách, `smarthome/property` = biến thể Mới + Không / Mới + TIN/PNC; tool chọn TIN/PNC). Không gói, không chu kỳ, bán riêng được.
- Tại địa chỉ khuôn chỉ có **2 thiết bị**, đều có chính sách "giang test smarthome - 01/12": **CTCU 1 chu nhat trang BLE SNBR011** 2.500.000đ · **Den LED downlight 90/7W BLE LDBR012** 2.000.000đ.
- Sửa `createServiceQuote`: nhóm gen dạng thiết bị lẻ (Smart Home) lấy thiết bị thêm (`extraItems`) từ danh sách thiết bị (trước tìm nhầm trong biến thể của thiết bị đầu); `genProdLine` mang `Qty`, `opts.qty` áp cho thiết bị đầu. Báo giá nhân đúng SL.
- Đơn đã tạo 08/12: **HCMXK0026Z10** (SNBR011 ×1 · 2.500.000đ), **HCMXK0026Z11** (SNBR011 ×2 + LDBR012 ×1 · 7.000.000đ). Không có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 10. "Tạo đơn Ultra Fast" — khảo sát 08/12/2026

**SOP Desktop: tạo được dạng Internet + dịch vụ thêm "Extra Net - UltraFast"** (cập nhật 08/12 chiều):
```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./ultrafast.sh create                 # Sky 6T + UltraFast 6T · PTTT Napas
./ultrafast.sh create Giga 6T         # gói net bất kỳ: Sky, Giga, Meta, F-Game, LUX…; chu kỳ 1T trả sau | 3T | 6T
./ultrafast.sh check [gói] [chu kỳ]   # order/validate, KHÔNG sinh đơn
```
- UltraFast = dòng dịch vụ của **Internet** (SubServiceTypeId 28 "Extra Net - UltraFast", SubServiceId 281), danh sách lấy từ `net/extra` (`ApplySubServiceId` = gói net, `ApplyPrePaid`). Cùng danh sách: IP tĩnh (IP Front, 4/8/16/32 IP Route), FSafe, F-Safe cơ bản, Đặt cọc thuê bao.
- UltraFast chỉ có chu kỳ **1T trả sau / 3T / 6T**; hệ thống bắt cùng số tháng với gói net → gói net 12T/13T không gắn được (tool báo rõ).
- Khuôn `Ultra Fast` (gen, `id: 1`, validate `validate-net-service-info`): `pkgs[1].applyMain` = lấy dịch vụ thêm theo gói chính; `gen.netDevice` = thêm thiết bị Internet.
- **Thiết bị Internet (cả VioEdu kèm Sky):** như Portal, báo giá KHÔNG gửi thiết bị; `buildValidate` thêm thiết bị = `ExtendedProducts` Default=1 của chính sách gói net (vd Sky/Meta: Vigor 2910, Giga: Access Point AC1200H). Trước gửi ONT 1 port 1G → Giga/Meta "Không tìm thấy chính sách giá cho ONT 1 port 1G". Đổi cách này làm chính sách mặc định (và tổng tiền) có thể khác lần trước.
- Có chính sách (08/12): UltraFast 6T 60.000đ ("QC_CS Net Utra - 30/10"). Kiểm tra OK: Sky 6T 1.210.000 · Meta 6T 1.210.000 · Giga 6T 1.260.000 · Giga 3T 369.000 · Giga 1T trả sau 299.000đ.
- Đơn đã tạo 08/12: **HCMXK0026Z1Q** (Sky 6T + UltraFast, 1.359.000đ, trước khi đổi cách lấy thiết bị), **HCMXK0026Z1S** (Giga 6T + UltraFast, 1.260.000đ); đều có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

Khảo sát sáng 08/12 (nhóm riêng Ultra Fast Stand Alone — vẫn đúng):

**SOP Desktop: KHÔNG bán được bằng tài khoản sale hiện tại.**
- Chỉ có nhóm **Ultra Fast Stand Alone** (ServiceId 10, SubServiceType 34 "Basic Ultra Fast Stand Alone", khuôn `gen` group-code). Nhóm "Ultra Fast" thường: không có trong danh sách quyền bán, `Tool/SOP` cũng ghi "stag thiếu chính sách".
- Báo giá có chính sách (đều tên "ULtra Fast - DKOL - update 19/10 - …"): 1T 39.900 · 3T 100.000 · 6T 239.400 · 12T 480.000 · 13T (12T+1) 500.000 · 13T (13T+0) 518.700đ; 1T trả sau không có chính sách.
- order/validate: **"Bạn không được phép bán dịch vụ Ultra Fast Stand Alone trên đơn hàng này."** — cả khi gộp Internet (Sky 6T) cùng đơn. `order-info/get-permission-services` của tài khoản không có ServiceId 10 (giống Camera B2B). `.env` chỉ có 1 tài khoản sale → cần tài khoản có quyền thì mới thử tiếp (gộp Internet: Giga/Meta tại địa chỉ khuôn gen kẹt "Không tìm thấy chính sách giá cho ONT 1 port 1G").

**Kênh FPT.vn (DKOL) — bán được** bằng tool `../Tao_don_fptvn` (Ultra Fast SA = dịch vụ bổ sung SKU **1907** của gói Internet, 39.900đ):
```bash
cd /home/giangdc2/AI_2/Tool/Tao_don_fptvn
node src/cli.js methods https://staging.fpt.vn/internet/goi-giga            # xem --offer / --extras (1907 Ultra Fast SA, 4204 TV 32")
node src/cli.js create  https://staging.fpt.vn/internet/goi-giga --extras 1907 --pm COD   # SĐT mặc định của tool = SĐT nhận SMS
```
- Đơn đã tạo 08/12: **0000OWTWE5EO** (FPT.vn id 4383) · Giga trả sau 1 tháng + Gói Ultra Fast SA · COD · 338.900đ · "Đã tạo đơn · Thanh toán tại nhà".

## 11. "Tạo đơn VioEdu" — ServiceId 13, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./vioedu.sh create              # Gói VioEdu Combo 3 môn · 6T + Internet Sky 6T · 2.498.000đ · PTTT Napas
./vioedu.sh create "Gói VioEdu Combo 3 môn" 12T   # 2.918.000đ
PAY=12 ./vioedu.sh create       # đổi PTTT: 12 Thanh toán khi triển khai · 16 Chuyển khoản · 10 Napas · 13 Momo-QR
./vioedu.sh check [gói] [chu kỳ]   # order/validate, KHÔNG sinh đơn; in danh sách PTTT hợp lệ
./vioedu.sh list | pricing
```
- VioEdu Stand Alone (SubServiceType 40) **bắt buộc mua kèm Internet gói Sky** (khuôn `gen.with` Sky 6T) → đơn = Sky 6T 1.200.000 + PLĐ Net 99.000 + VioEdu + Internet hub AX1800GZ (0đ). Tại địa chỉ khuôn chỉ có **Gói VioEdu Combo 3 môn**: 6T 1.199.000 / 12T 1.619.000đ (chính sách "[ISC TEST] VIOEDU có đk - 27/10").
- **Lỗi cũ "Phương thức thanh toán đã chọn không hợp lệ" (mọi PTTT) — đã gỡ.** Gốc: dòng thiết bị Internet chép từ khuôn đơn Internet (ONT 1 port 1G, PolicyId 0) không khớp chính sách Sky → `order/total` báo "Chính sách giá … không còn phù hợp" và validate chặn PTTT. Sửa `buildValidate`: thiết bị Internet = `ExtendedProducts` Default=1 của chính sách gói Internet đã chọn (như `setPricedLines` của đơn Internet); không có thì giữ dòng request như cũ.
- **Lấy được PTTT hợp lệ (có Napas = 10)**: `createServiceQuote({ probePay: true })` giờ gửi `order/validate-price` với các dòng **đã gắn giá** (trước gửi dòng báo giá thô → "không còn phù hợp"), rồi `order/total` + `get-method-pay-charges` như Portal. FSafe Go thử cùng đường ra 13 PTTT (8 VNPay-QR, 10 Napas, 1 Tiền mặt…). `DEBUG_PAY=1` in phản hồi validate-price / order/total / ONT theo chính sách. Các nhóm khác (FSafe, Oncall, Camera Only, Smart Home) check lại vẫn OK.
- `createServiceQuote` thêm `opts.policyIds` (chọn chính sách theo PolicyId thay chính sách mặc định); `vioedu.sh` nhận `POLICY=<id,..>`.
- FPT.vn (gói Sky / Giga) không có VioEdu trong dịch vụ bổ sung.
- Đơn đã tạo 08/12: **HCMXK0026Z1H** (VioEdu Combo 3 môn 6T + Sky 6T · 2.498.000đ · Napas). Không có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 12. "Tạo đơn VIP 247" — ServiceId 15, khảo sát 08/12/2026

```bash
cd /home/giangdc2/AI_2/Tool/Don_SOP/net-nhanh
./vip247.sh create        # VIP 247S · 6T + FPT Camera IQ3+ 3T + FPT Camera IQ 4S · 490.000đ · PTTT Napas
./vip247.sh check | list | pricing      # PAY=<mã> để đổi PTTT (VIP 247 nhận 17 PTTT, gồm 8 VNPay-QR, 10 Napas)
```
- Chép từ vioedu.mjs. VIP 247 bắt buộc mua kèm Camera (khuôn `with: FPT Camera`). Tại địa chỉ khuôn chỉ có **VIP 247S · Gói 6T** (chính sách "TEST VIP247", 20.000đ); dòng giá: IQ3+ 3T 420.000 + VIP 247S 20.000 + IQ 4S 50.000 (chính sách "FTQ test sản phẩm mua kèm - 03/11").
- Đơn đã tạo 08/12: **HCMXK0026Z1J** (490.000đ, Napas, ~24s). Không có link báo giá. HĐ bị chặn vì tài khoản sale tồn phiếu (như §2).

## 13. "Tạo đơn SIM data" — ServiceId 16, khảo sát 08/12/2026: CHƯA tạo được

- Khuôn mới `SIM data` (gen) trong `config/service-templates.json`: `sim/get-data-package` (Gói data F69 / F79 / F89 · 1T/3T/6T/12T), `sim/get-number` (Số thường · 1T), thiết bị `sim/get-kit-package` (The SIM trang / Bo SIM KIT); validate `order-info/validate-sim-data-service-info`.
- Báo giá chặn: **"Vui lòng chọn thiết bị SIM."** Thiết bị SIM lấy từ `sim/get-device`, API này trả **-302 "Hiện tại không có thông tin chính sách dịch vụ"** ở mọi phường đã thử (HCM: An Đông, An Hội Đông, An Hội Tây; HN: Ba Đình, Bạch Mai, Bồ Đề), kể cả khi gửi kèm gói data → **STG chưa cấu hình chính sách thiết bị SIM** (khớp ghi chú `Tool/SOP`: "stag thiếu chính sách"). `sim/get-list-phone-number` (chọn số) báo "Thông tin không hợp lệ" với mọi thân thử — chưa rõ thân đúng (trong main.dart.js chỉ thấy tên API, không thấy tên trường).
- FPT.vn không có gói SIM trong danh sách. Khi STG có chính sách: `./sim.sh check` (mặc định Gói data F69 · 1T · Bo SIM KIT); có thể phải thêm `sim/get-device` vào `devs` của khuôn.

## 14. "Tạo đơn HyperFast" — ServiceId 21, khảo sát 08/12/2026: CHƯA tạo được

- Tài khoản sale **có** HyperFast trong `get-permission-services` (không phụ thuộc / loại trừ dịch vụ nào), nhưng:
  - `group-code/get-sub-service-type` (ServiceId 21) → "Không có thông tin dịch vụ" (`error_service_id`); `order-info/get-sub-service-type` → không có quyền.
  - Portal (`main.dart.js`) không có API riêng cho HyperFast (không có đường `hyper…`); HyperFast không nằm trong `net/extra` của gói net nào, không có trong `package-view/list` (chỉ có combo FPT Play).
  - `Tool/SOP` (bấm UI): bấm ô HyperFast không mở form.
- Kết luận: STG chưa cấu hình gói HyperFast. Cần bên cấu hình thêm loại dịch vụ con / gói cho ServiceId 21 rồi mới dựng khuôn (có thể theo kiểu `group-code` như Ultra Fast Stand Alone).

## 15. Đơn gộp nhiều dịch vụ — khảo sát 08/12/2026
- `net-nhanh/combo.sh check|dry|create "<nhóm nền>" "kèm1,kèm2,..."` (tên nhóm = khóa `config/service-templates.json`). Dùng `createServiceQuote({ withServices })`: mỗi nhóm kèm lấy gói + thiết bị **mặc định** của khuôn.
- Nhóm nền phải dựng từ API (`gen`): `Internet (API)` (Internet thuần, mới thêm), `Ultra Fast`, `VioEdu Stand Alone`, `FPT Camera Only`, `VIP 247`, `FSafe Go`, `Tổng đài Oncall`. Nhóm kèm dựng từ API thì bỏ khối `with` của nó (VioEdu kèm không thêm Internet, VIP 247 kèm không thêm Camera).
- `create` chạy `order/validate` trước; lỗi thì thử từng nhóm kèm và in "Dịch vụ gây lỗi".
- Đã tạo thật: HCMXK0026Z30 (Ultra Fast + 8 nhóm, có FPro, 10.7s) và HCMXK0026Z34 (qua tool SOP, 8 dịch vụ tick). Bản ghi có `with: [...]`; Excel ghi `Gộp: ...`.
- Không gộp được: FPT Play kèm box ("Không tìm thấy chính sách giá cho FPT Play Box S550" khi kèm Internet), FPT Play Stand Alone (tài khoản Play = SĐT KH, số SMS đã gắn HĐ khác), FPT Smart Home (nhóm thiết bị lẻ `gen` không `pkgs`, `withServices` chưa hỗ trợ).
- HĐ đơn gộp: `contract/validate` "Đã xảy ra lỗi trong quá trình tạo hợp đồng…" (khác lỗi tồn phiếu); kiểm tra lại khi tài khoản hết bị chặn HĐ.
