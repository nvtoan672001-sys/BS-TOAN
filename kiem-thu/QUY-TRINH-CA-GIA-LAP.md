# Quy trình ca giả lập mỗi ngày (bác sĩ đặt 2026-12-07; từ 2026-12-13: 10 ca / ngày = 2 ngày kế hoạch, mỗi ngày một phiếu)

Nguyên tắc tiết kiệm token mà vẫn chính xác: Antigravity soạn ca + đáp án từ tài liệu (không xem mã app) → máy chấm → Claude CHỈ xem điểm lệch. Hai bên độc lập mà khớp = đạt.

`GV` = `C:\Users\admin\Desktop\Giao-viec-Antigravity`. Python: `%LOCALAPPDATA%\Programs\Python\Python312\python.exe -X utf8`, đặt `PYTHONUTF8=1`.

1. **Chọn ngày:** đọc bảng "Tiến độ" của TUẦN ĐANG LÀM (bảng cuối cùng chưa đủ 7 dòng), lấy ngày chưa làm tiếp theo. Tuần 1: `GV\tai-lieu-dau-vao\ca-gia-lap\`; tuần 2: `GV\tai-lieu-dau-vao\ca-gia-lap-tuan-2\` (`ke-hoach-35-ca.md` của từng tuần).
2. **Phiếu:** tuần 2 chép `GV\phieu\_MAU-CA-TUAN-2.md` thành số PGV kế tiếp (tuần 1 dùng `PGV-005-ca-khi-sac-ngay-1.md`); đổi `PGV-XXX`, `Ngày N` / `NGÀY N`, tên file kết quả, `id` ca (`T<tuần>N<ngày>-<ca>`). Tạo lại `khoa-app.json` của tuần nếu danh mục app đã đổi (`chay_ca.py --tra-cuu`), rồi lược như lần trước nhưng KHÔNG bỏ nhóm bảng kiểm nào ca có thể chạm tới.
3. **Chạy:** `python cau-hinh/giao_viec.py <phiếu>.md --phut 30` (chạy nền, ghi log vào `GV\danh-gia\`).
4. **Chấm:** chép JSON vào `kiem-thu/ca/tuan-<tuần>-ngay-N.json`, chạy `python kiem-thu/chay_ca.py <ca>.json <GV>\danh-gia\<PGV>-ket-qua.md`. Màn hình chỉ in điểm lệch; không đọc cả file JSON hay cả báo cáo.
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
| 5 | PGV-016 (ca), PGV-017 (sửa app) | 2026-12-11 | Lần đầu 3/5 ca đạt, 3 điểm lệch → app không nhắc vắc xin Qdenga khi mang thai / cho con bú (EMA SmPC 4.3, 4.6), đáp án sửa 2 chỗ (MADRS tương đương theo quy tắc bác sĩ 2026-11-15; Qdenga ở người 63 tuổi không phải chống chỉ định) → 5/5 đạt; 25/25 ca 5 ngày đạt |
| 6 | PGV-026 (ca) | 2026-12-12 | Lần đầu 3/5 ca đạt, 4 điểm lệch → app không đổi; đáp án theo quy tắc bác sĩ (sertralin × QTc dài), ca 6-2 bổ sung ô `sex_libido` (Claude lược nhầm nhóm bảng kiểm) → 5/5 đạt |
| 7 | PGV-027 (ca) | 2026-12-12 | Lần đầu 1/5 ca đạt, 6 điểm lệch → app không đổi; đáp án theo quy tắc bác sĩ (sertralin × glôcôm), ca 7-3 bổ sung ô nhóm `adj`, ca 7-4 chờ bác sĩ (gợi ý F06.3) → 5/5 đạt; **35/35 ca tuần 1 đạt** |

## Tiến độ tuần 2 — rối loạn lo âu và rối loạn giấc ngủ (35 ca; bác sĩ chọn chủ đề 2026-12-12)
| Ngày | Phiếu | Ngày làm | Kết quả |
|---|---|---|---|
| 1 | PGV-032 (ca) | 2026-12-13 | Lần đầu 1/5 ca đạt, 13 điểm lệch → app sửa 3 chỗ: phủ định liệt kê "không hoang tưởng, ảo giác hay ý nghĩ tự sát" (trước đây tự tích nhập viện / chuyển tuyến, tự chọn C-SSRS); `referReasons` dùng chung `saysNotNeg`; nhắc xét nghiệm máu, điện tim, TSH, thang lo âu / trầm cảm / PSQI cho lo âu, mất ngủ (BYT 2020 Bài 22–23, 27); đáp án sửa 2 chỗ → 5/5 đạt; 40/40 ca cũ + mới đạt |
| 2 | PGV-033 (ca), PGV-034 (nguồn) | 2026-12-13 | Lần đầu 1/5 ca đạt, 13 điểm lệch → app: đau ngực → cảnh báo đỏ, nhắc điện tim / troponin hs / X-quang ngực, tự tích chuyển tuyến khi có đặc điểm cấp hoặc yếu tố nguy cơ, NSAID thận trọng (ESC 2023 ACS, ESC 2022); chặn benzodiazepin khi ngưng thở khi ngủ (SmPC mục 4.3); nhắc đa ký giấc ngủ / STOP-BANG (LEC2); đáp án sửa 6 chỗ (quy tắc bác sĩ: melatonin > 65 tuổi; LEC2 / BYT không có TSH, ECG; RSV khi mang thai) → 5/5 đạt; 45/45 ca đạt |
| 3 | PGV-117 (ca), PGV-120 (nguồn) | 2026-12-14 | Lần đầu 0/5 ca đạt, 17 điểm lệch → app: nhắc cận lâm sàng mở sang F42 + PSQI (Bài 22), xét nghiệm rối loạn giấc ngủ theo LEC2 slide 35 (tuyến giáp, gan, thận, đường máu; ferritin cho chân không yên — AASM 2024), cảnh báo kháng histamin / serotonergic / đối kháng dopamin × chân không yên (AASM 2024); đáp án hạ "chặn" → cảnh báo ở khuyến cáo "nên tránh" (NICE, VA/DoD, lái xe — chờ bác sĩ) → 5/5 đạt |
| 4 | PGV-118 (ca), PGV-120 (nguồn) | 2026-12-14 | Lần đầu 0/5 ca đạt, 18 điểm lệch → app: chặn levothyroxin / methylphenidat × cường giáp, amiodaron × rối loạn chức năng tuyến giáp (SmPC 4.3); thuốc ngủ nhóm Z × miên hành mức 3 (FDA 2019); gợi ý F06.4 (ICD-10 bản VN tr. 61); nhắc đa ký giấc ngủ / MSLT / điện não đồ ở miên hành, ngủ rũ (LEC2); bỏ dòng nhắc trùng → 5/5 đạt; 55/55 ca đạt. Trả lại TSH cho 2 ca mất ngủ ngày 1–2 (LEC2 slide 35) |
| 5 | PGV-125 (ca) | 2026-12-15 | Lần đầu 2/5 ca đạt, 3 điểm lệch → app không đổi; đáp án sửa 3 chỗ theo quy tắc bác sĩ (etifoxin × tramadol chặn — 2026-11-15; melatonin × bệnh thận mạn chặn — 2026-11-15; alprazolam ở stress cấp hạ "chặn" → cảnh báo mức 2 — 2026-12-14); bổ sung 2 quy tắc còn thiếu vào `quy-tac-phong-kham.md` → 5/5 đạt |
| 6 | PGV-126 (ca), PGV-127 (sửa app) | 2026-12-15 | Lần đầu 1/5 ca đạt, 10 điểm lệch → app sửa 3 chỗ: mã F10–F19 không còn bị ô loại trừ "liên quan chất" đánh thiếu (ICD-10 F1x G1) → gợi ý F10.30; cai rượu nhắc CIWA-Ar, AUDIT, CTM, men gan, điện giải, magie, phospho (ASAM 2020); QTc dài nhắc kali, magie, calci (AHA/ACCF 2010, ESC 2022); đáp án sửa 3 chỗ (sertralin × QTc dài — quy tắc bác sĩ 2026-11-12; bỏ cảnh báo clonazepam ở ác mộng không sang chấn — AASM 2018 chỉ nói ác mộng do PTSD; nhận cả F51.2 cho làm ca đêm — ICD-10 bản VN tr. 135) → 5/5 đạt; 65/65 ca đạt |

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
11. ĐÃ XONG 2026-12-11: bác sĩ giữ như hiện tại — nhắc Qdenga cho mọi người ≥ 4 tuổi, không giới hạn tuổi trên (trừ mang thai / cho con bú).
12. ĐÃ XONG 2026-12-12: thêm gợi ý F06.30–F06.33 khi tích loại trừ "do bệnh cơ thể" + đủ triệu chứng khí sắc (ICD-10 bản VN tr. 58–61); thêm ICD E02, E03.0–E03.9 (WHO 2019).
13. ĐÃ XONG 2026-12-12: bác sĩ giữ như hiện tại — vẫn tự kê olanzapin dù không còn thuốc chống trầm cảm nào được tự chọn.
14. ĐÃ XONG 2026-12-13: đơn tự chọn có escitalopram → bỏ sertralin tự chọn (không dùng hai SSRI).
15. ĐÃ XONG 2026-12-13: đau ngực đủ điều kiện tự tích chuyển tuyến → không tự kê thuốc tâm thần (bỏ dòng tự chọn chưa điền).
16. ĐÃ XONG 2026-12-14: người lái xe → không kê thuốc ngủ nhóm Z, benzodiazepin (thêm vào mirtazapin, sertralin).
17. ĐÃ XONG 2026-12-14: benzodiazepin trong ám ảnh nghi thức / hoảng sợ / PTSD → cảnh báo mức 2 (không chặn).
18. ĐÃ XONG 2026-12-14: có ý tưởng / hành vi tự sát, tự hại → chặn thuốc chống trầm cảm 3 vòng.

## Bài học chấm ca
- Thuốc app không được tự kê: ghi `mong_doi.tu_ke_khong: ["id"]` (Claude thêm sau khi bác sĩ quyết định).
- Gợi ý ở mục "Nên làm thêm" cũng tính là app có gợi ý. Thang điểm tương đương viết `bdi|phq9|hamd`.
- Sau khi chấm, xem thêm dòng "App tự kê" trong báo cáo (grep) để phát hiện thuốc tự kê chưa hợp lý mà đáp án không hỏi tới.
- `khoa-app.json` xuất ra ~115 KB: lược `bang_kiem_mental_sx` còn nhóm dep, man, mix, psy, anx và `icd_F` còn F3x, F41 (tuần khí sắc) trước khi giao, còn ~36 KB.
- Thêm lời nhắc mới ở "Nên làm thêm" thì thêm khoá vào bảng `NHAC` trong `chay_ca.py`.
- `khoa-app.json` tuần 2 tạo lại 2026-12-15 (thêm nhóm `sex`, `sexdx`, `del`, mã F10.x, F06.3–F06.4). Quy tắc bác sĩ chỉ ghi ở NHAT-KY / AGENTS (tramadol, melatonin, sertralin × QTc) đã chép vào `quy-tac-phong-kham.md` — gặp lệch kiểu "khong_chan nhưng app chặn" thì tra NHAT-KY trước.
- Ca có mãn kinh: ghi `nguy_co.menopause: true` (ô "Đã mãn kinh"); app không đọc chữ "mãn kinh" ở tiền sử. Thêm vào phiếu ngày sau.
- Bản sửa phủ định của Antigravity cần soát an toàn: không để phủ định lan qua dấu phẩy với từ khoá tự sát / nhập viện.
- Bộ chấm phải gọi đủ các hàm tự chọn chạy lúc tạo lượt khám (`autoCogOrders`, `autoF33Orders`) — thêm hàm tự động mới ở ui.js thì thêm vào `chay_ca.py`.
- Lược `khoa-app.json`: giữ đủ mọi nhóm bảng kiểm ca có thể chạm tới (`sex`, `adj`, `slp`…) — 2026-12-12 lược mất `sex`, `adj` làm ca 6-2, 7-3 thiếu ô khám.
