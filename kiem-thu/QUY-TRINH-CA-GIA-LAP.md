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

## Câu hỏi đang chờ bác sĩ (không tự sửa, không hỏi lại mỗi ngày)
1. ĐÃ XONG 2026-12-07: bác sĩ chọn ngừng tự kê olanzapin ở trầm cảm nhẹ không loạn thần (F32.0, F33.0).
2. ĐÃ XONG 2026-12-07: bác sĩ chọn ngừng tự kê bupropion ở trầm cảm có loạn thần.
3. ĐÃ XONG 2026-12-07: thêm trầm cảm, đang / từng hút thuốc vào nhóm nhắc tiêm COVID-19.
4. ĐÃ XONG 2026-12-07: nhắc tiêm COVID-19 cho mọi người ≥ 18 tuổi (CDC 2026–2027).

## Bài học chấm ca
- Thuốc app không được tự kê: ghi `mong_doi.tu_ke_khong: ["id"]` (Claude thêm sau khi bác sĩ quyết định).
- Gợi ý ở mục "Nên làm thêm" cũng tính là app có gợi ý. Thang điểm tương đương viết `bdi|phq9|hamd`.
- Sau khi chấm, xem thêm dòng "App tự kê" trong báo cáo (grep) để phát hiện thuốc tự kê chưa hợp lý mà đáp án không hỏi tới.
