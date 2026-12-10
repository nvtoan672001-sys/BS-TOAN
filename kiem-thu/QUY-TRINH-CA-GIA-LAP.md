# Quy trình 5 ca giả lập mỗi ngày (bác sĩ đặt 2026-12-07)

Nguyên tắc tiết kiệm token mà vẫn chính xác: Antigravity soạn ca + đáp án từ tài liệu (không xem mã app) → máy chấm → Claude CHỈ xem điểm lệch. Hai bên độc lập mà khớp = đạt.

`GV` = `C:\Users\admin\Desktop\Giao-viec-Antigravity`. Python: `%LOCALAPPDATA%\Programs\Python\Python312\python.exe -X utf8`, đặt `PYTHONUTF8=1`.

1. **Chọn ngày:** đọc bảng "Tiến độ" cuối file này, lấy ngày chưa làm tiếp theo. Danh sách ca: `GV\tai-lieu-dau-vao\ca-gia-lap\ke-hoach-35-ca.md`.
2. **Phiếu:** chép phiếu `GV\phieu\PGV-005-ca-khi-sac-ngay-1.md` thành số PGV kế tiếp; chỉ đổi số phiếu, số ngày, tên file kết quả, `id` ca (`T1N<ngày>-<ca>`). Tạo lại `khoa-app.json` nếu danh mục app đã đổi (`chay_ca.py --tra-cuu`).
3. **Chạy:** `python cau-hinh/giao_viec.py <phiếu>.md --phut 30` (chạy nền, ghi log vào `GV\danh-gia\`).
4. **Chấm:** chép JSON vào `kiem-thu/ca/tuan-1-ngay-N.json`, chạy `python kiem-thu/chay_ca.py <ca>.json <GV>\danh-gia\<PGV>-ket-qua.md`. Màn hình chỉ in điểm lệch; không đọc cả file JSON hay cả báo cáo.
5. **Mỗi điểm lệch, mở đúng trang nguồn rồi xếp loại:**
   - **Đáp án sai** (sai khoá, hiểu sai sách, trái quy tắc bác sĩ đã đặt): sửa trong file ca, ghi lý do. Không sửa đáp án chỉ để cho khớp app.
   - **App sai, rõ nguồn:** giao Antigravity viết bản sửa (bước 6).
   - **Sách khác quy tắc bác sĩ đã đặt, hoặc là lựa chọn lâm sàng:** KHÔNG sửa app, ghi câu hỏi cho bác sĩ.
6. **Sửa app:** Antigravity không được mở BS-TOAN. Chép ĐOẠN mã liên quan (không có dữ liệu bệnh nhân) vào `GV\tai-lieu-dau-vao\sua-app\`, viết phiếu nêu lỗi + nguồn + kết quả cần có, nhận bản sửa ở `ket-qua\`. Claude đọc lại, tự áp vào mã, thêm kiểm thử, rồi chạy build, kiểm cú pháp, `smoke_test.py`, chấm lại ca MỚI và mọi ca cũ trong `kiem-thu/ca/`. Chưa đạt thì lặp lại.
7. **Ghi:** cập nhật bảng dưới, trạng thái phiếu, NHAT-KY.md (chỉ khi app đổi thì sửa AGENTS.md).
8. **Báo bác sĩ** bằng tiếng Việt, ngắn: mấy ca đạt, app đã sửa gì (nguồn), câu hỏi cần quyết định.

Không bao giờ: đọc / gửi `du-lieu/`, dùng `--dangerously-skip-permissions`, nới quyền trong `giao_viec.py`, đẩy GitHub khi bác sĩ chưa bảo.

## Tiến độ tuần 1 — rối loạn khí sắc (35 ca, 10 ca loạn thần / tự sát)
| Ngày | Phiếu | Ngày làm | Kết quả |
|---|---|---|---|
| 1 | PGV-005 (ca), PGV-006 (sửa app) | 2026-12-07 | Lần đầu 32 điểm lệch → app sửa 2 chỗ (nhắc cận lâm sàng / thang điểm theo BYT 2020; chẹn kênh calci × clarithromycin, carbamazepin), đáp án sửa phần còn lại (lý do ở `claude_sua_dap_an` trong file ca) → 5/5 đạt |
| 2 | PGV-009 (ca), PGV-010 (sửa app) | 2026-12-08 | Lần đầu 2/5 ca đạt, 4 điểm lệch → app thêm 2 lời nhắc (β-hCG ở nữ 15–49 tuổi hưng cảm / lưỡng cực; HLA-B*1502 khi mới kê carbamazepin), nhắc RSV khi có rung nhĩ (bác sĩ đặt), đáp án sửa 1 chỗ (lý do ở `claude_sua_dap_an`) → 5/5 đạt |
| 3 | PGV-011 (ca), PGV-012 (sửa app) | 2026-12-09 | Lần đầu 2/5 ca đạt, 13 điểm lệch → app sửa 2 chỗ (phủ định "không buồn nôn hay tiêu chảy" bị hiểu là có tiêu chảy → chặn nhầm SSRI/SNRI, valproat; nhắc YMRS ở lưỡng cực — BYT 2020 Bài 19; smoke test lộ thêm lỗi cũ "Không muốn sống, ý tưởng tự sát" không tự tích nhập viện → sửa), đáp án sửa phần còn lại (lý do ở `claude_sua_dap_an`) → 5/5 đạt; 15/15 ca 3 ngày đạt |
| 4 | PGV-013 (ca), PGV-014 (sửa app) | 2026-12-10 | Lần đầu 1/5 ca đạt, 15 điểm lệch → bộ chấm gọi thêm `autoF33Orders` (quy tắc tái khám theo tiền sử chưa từng được chấm); app nhắc xét nghiệm theo dõi điều trị khi thuyên giảm đang dùng thuốc tâm thần (BYT 2020 Bài 19–21), F41.2 nhắc TSH / CTM / điện tim (Bài 23), sàng lọc trầm cảm từ 12 tuổi (USPSTF 2022); đáp án sửa 1 chỗ → 5/5 đạt; 20/20 ca 4 ngày đạt |

## Câu hỏi đang chờ bác sĩ (không tự sửa, không hỏi lại mỗi ngày)
1. ĐÃ XONG 2026-12-07: bác sĩ chọn ngừng tự kê olanzapin ở trầm cảm nhẹ không loạn thần (F32.0, F33.0).
2. ĐÃ XONG 2026-12-07: bác sĩ chọn ngừng tự kê bupropion ở trầm cảm có loạn thần.
3. ĐÃ XONG 2026-12-07: thêm trầm cảm, đang / từng hút thuốc vào nhóm nhắc tiêm COVID-19.
4. ĐÃ XONG 2026-12-07: nhắc tiêm COVID-19 cho mọi người ≥ 18 tuổi (CDC 2026–2027).
5. ĐÃ XONG 2026-12-08: nhắc tiêm RSV cho người 50–74 tuổi có rung nhĩ / rối loạn nhịp.
6. ĐÃ XONG 2026-12-09: đơn tự chọn có duloxetin → bỏ venlafaxin tự chọn (bác sĩ chọn); vẫn không tự thêm olanzapin như cặp venlafaxin + mirtazapin.
7. ĐÃ XONG 2026-12-09: người > 65 tuổi có trầm cảm (bệnh sử hoặc khám tâm thần) → tự thêm GDS-15.
8. ĐÃ XONG 2026-12-09: methylprednisolon ở người loãng xương nâng lên mức 2 "Thận trọng".
9. ĐÃ XONG 2026-12-10: bác sĩ giữ như hiện tại — Prozac 10 mg vẫn chặn < 18 tuổi, app vẫn tự kê sertralin ở trầm cảm < 18 tuổi.
10. ĐÃ XONG 2026-12-10: hoạt chất đã có trong thuốc dài hạn → app không tự thêm vào đơn.

## Bài học chấm ca
- Thuốc app không được tự kê: ghi `mong_doi.tu_ke_khong: ["id"]` (Claude thêm sau khi bác sĩ quyết định).
- Gợi ý ở mục "Nên làm thêm" cũng tính là app có gợi ý. Thang điểm tương đương viết `bdi|phq9|hamd`.
- Sau khi chấm, xem thêm dòng "App tự kê" trong báo cáo (grep) để phát hiện thuốc tự kê chưa hợp lý mà đáp án không hỏi tới.
- `khoa-app.json` xuất ra ~115 KB: lược `bang_kiem_mental_sx` còn nhóm dep, man, mix, psy, anx và `icd_F` còn F3x, F41 (tuần khí sắc) trước khi giao, còn ~36 KB.
- Thêm lời nhắc mới ở "Nên làm thêm" thì thêm khoá vào bảng `NHAC` trong `chay_ca.py`.
- Ca có mãn kinh: ghi `nguy_co.menopause: true` (ô "Đã mãn kinh"); app không đọc chữ "mãn kinh" ở tiền sử. Thêm vào phiếu ngày sau.
- Bản sửa phủ định của Antigravity cần soát an toàn: không để phủ định lan qua dấu phẩy với từ khoá tự sát / nhập viện.
- Bộ chấm phải gọi đủ các hàm tự chọn chạy lúc tạo lượt khám (`autoCogOrders`, `autoF33Orders`) — thêm hàm tự động mới ở ui.js thì thêm vào `chay_ca.py`.
