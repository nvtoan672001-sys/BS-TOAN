# Quy trình ca giả lập mỗi ngày (bác sĩ đặt 2026-12-07; từ 2026-12-13: 10 ca / ngày = 2 ngày kế hoạch, mỗi ngày một phiếu)

Nguyên tắc tiết kiệm token mà vẫn chính xác: Antigravity soạn ca + đáp án từ tài liệu (không xem mã app) → máy chấm → Claude CHỈ xem điểm lệch. Hai bên độc lập mà khớp = đạt.

`GV` = `C:\Users\admin\Desktop\Giao-viec-Antigravity`. Python: `%LOCALAPPDATA%\Programs\Python\Python312\python.exe -X utf8`, đặt `PYTHONUTF8=1`.

1. **Chọn ngày:** đọc bảng "Tiến độ" của TUẦN ĐANG LÀM (bảng cuối cùng chưa đủ 7 dòng), lấy ngày chưa làm tiếp theo. Tuần 1: `GV\tai-lieu-dau-vao\ca-gia-lap\`; tuần 2: `GV\tai-lieu-dau-vao\ca-gia-lap-tuan-2\`; tuần 3: `GV\tai-lieu-dau-vao\ca-gia-lap-tuan-3\` (`ke-hoach-35-ca.md` của từng tuần).
2. **Phiếu:** chép `GV\phieu\_MAU-CA-TUAN-<tuần>.md` (tuần 2, tuần 3) thành số PGV kế tiếp (tuần 1 dùng `PGV-005-ca-khi-sac-ngay-1.md`); đổi `PGV-XXX`, `Ngày N` / `NGÀY N`, tên file kết quả, `id` ca (`T<tuần>N<ngày>-<ca>`). Tạo lại `khoa-app.json` của tuần nếu danh mục app đã đổi (`chay_ca.py --tra-cuu`), rồi lược như lần trước nhưng KHÔNG bỏ nhóm bảng kiểm nào ca có thể chạm tới.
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
| 7 | PGV-128 (ca), PGV-129 (sửa app) | 2026-12-16 | Lần đầu 4/5 ca đạt, 2 điểm lệch (cùng ca 7-2) → app: zopiclon, eszopiclon × ngưng thở khi ngủ nặng (AHI > 30 hoặc ghi "nặng") → chặn; có / nghi mà chưa rõ mức → cảnh báo mức 2, nhắc đo đa ký giấc ngủ (SmPC Zimovane 02/2026, Lunivia, mục 4.3); đáp án sửa 2 chỗ (G47.3 chưa có AHI → `chan_doan_nghi`; zopiclon hạ "chặn" → cảnh báo vì SmPC chỉ cấm mức nặng, và Dược thư 2022 không có chuyên luận zopiclon như đáp án trích) → 5/5 đạt; **35/35 ca tuần 2 đạt**, 70/70 ca cả 2 tuần đạt |

### Tổng kết tuần 2 (2026-12-13 → 2026-12-16)
| Ngày | Đạt ngay lần đầu | Điểm lệch | App đổi | Sau xử lý |
|---|---|---|---|---|
| 1 | 1/5 | 13 | phủ định liệt kê; nhắc cận lâm sàng lo âu, mất ngủ | 5/5 |
| 2 | 1/5 | 13 | đau ngực; benzodiazepin × ngưng thở khi ngủ | 5/5 |
| 3 | 0/5 | 17 | cận lâm sàng F42, giấc ngủ; chân không yên | 5/5 |
| 4 | 0/5 | 18 | tuyến giáp; nhóm Z × miên hành; F06.4; ngủ rũ | 5/5 |
| 5 | 2/5 | 3 | không | 5/5 |
| 6 | 1/5 | 10 | cai rượu F10.3; QTc dài nhắc kali, magie, calci | 5/5 |
| 7 | 4/5 | 2 | zopiclon, eszopiclon × ngưng thở khi ngủ | 5/5 |
| **Cộng** | **9/35** | **76** | | **35/35** |

## Tiến độ tuần 3 — sa sút trí tuệ và rối loạn nhận thức (35 ca; bác sĩ chọn chủ đề 2026-12-17)
| Ngày | Phiếu | Ngày làm | Kết quả |
|---|---|---|---|
| 1 | PGV-131 (ca) | 2026-12-17 | Lần đầu 0/5 ca đạt, 23 điểm lệch (5/5 ca đúng chẩn đoán; 20 điểm là cận lâm sàng) → app: nhắc cận lâm sàng còn thiếu cho F00–F05, F06.7 (BYT 2020 Bài 1–5); đáp án sửa 3 chỗ (loãng xương ở nam ≥ 70 tuổi không phải bẫy — USPSTF 2025 "I"; donepezil + diphenhydramin hạ "chặn" → cảnh báo, Dược thư 2022 tr. 628 "nên tránh") → 5/5 đạt |
| 2 | PGV-132 (ca) | 2026-12-17 | Lần đầu 1/5 ca đạt, 22 điểm lệch (5/5 ca đúng chẩn đoán) → app: đọc đúng tiền sử liệt kê "không tiền sử A, B, C hay D" (từng chặn nhầm citicolin); sửa luôn lỗi ngược lại "Không hút thuốc, động kinh từ nhỏ" bị đọc là không động kinh; đáp án sửa 1 chỗ (simvastatin 20 mg + amlodipin đúng mức tối đa) → 5/5 đạt; 80/80 ca đạt |
| 3 | PGV-134 (ca) | 2026-12-18 | Lần đầu 2/5 ca đạt, 4 điểm lệch → app: ức chế cholinesterase × nhịp chậm (mạch < 60 / điện tim) cảnh báo mức 2 (Dược thư 2022 tr. 628 "chống chỉ định tương đối"); thuốc ức chế bơm proton × levothyroxin cảnh báo mức 2 (nhãn FDA levothyroxin 7.1); nhãn ô loại trừ F02 ghi rõ cả thể Lewy; đáp án sửa 3 chỗ (thể Lewy chưa có xét nghiệm loại trừ → "nghĩ tới"; donepezil × mạch 58 hạ "chặn" → cảnh báo; bỏ lorazepam ở người 48 tuổi vì Beers chỉ áp ≥ 65) → 5/5 đạt |
| 4 | PGV-135 (ca) | 2026-12-18 | Lần đầu 4/5 ca đạt, 1 điểm lệch → app không đổi; đáp án sửa 1 chỗ (omeprazol 7 ngày + metformin: nguy cơ thiếu B12 chỉ khi dùng kéo dài, app đã lưu ý mức 1) → 5/5 đạt; 90/90 ca đạt |
| 5 | PGV-136 (ca) | 2026-12-19 | Phiếu giao 2026-12-18, chấm xong 2026-12-19. Lần đầu 2/5 ca đạt, 4 điểm lệch → app: antacid × rosuvastatin cảnh báo mức 2 (nhãn FDA Crestor mục 7; tag `rosuvastatin`, đợt `rosuvastatin-antacid-2026-12-19`); đáp án sửa 3 chỗ (giang mai là "xét nghiệm chuyên biệt" BYT 2020 Bài 1–3, không bắt buộc; bỏ sàng lọc mỡ máu ở người đã điều trị rối loạn lipid; não úng thuỷ áp lực bình thường chuyển tuyến → chờ bác sĩ, câu 27) → 5/5 đạt |
| 6 | PGV-137 (ca) | 2026-12-19 | Lần chạy 2026-12-18 hết lượt Antigravity, giao lại 2026-12-19. Lần đầu 1/5 ca đạt, 9 điểm lệch → app: rivastigmin × cân nặng < 50 kg cảnh báo mức 2 (EMA SmPC Exelon 4.4, nhãn FDA); lời nhắc cai rượu thêm glucose, ure, creatinin (BYT 2020 Bài 7); đáp án sửa (T3N6-5 bổ sung ô sảng A–D, mã F10.40; T3N6-4 I10 không phải gợi ý psyDx → `chan_doan_khong`, bỏ cận lâm sàng sa sút trí tuệ ở người MoCA 28; Huntington chuyển tuyến → chờ bác sĩ, câu 27) → 5/5 đạt; 100/100 ca đạt |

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
19. ĐÃ XONG 2026-12-16: eszopiclon ở người > 65 tuổi hoặc suy gan → câu liều riêng "khởi đầu 1 mg, tối đa 2 mg" (nhãn Lunesta, FDA 7/2023); zopiclon giữ "giảm ½ liều, khởi đầu 3,75 mg".
20. ĐÃ XONG 2026-12-16: zolpidem × ngưng thở khi ngủ → chặn cả khi bệnh sử ghi hoặc tích ô ngáy / buồn ngủ ngày, giống benzodiazepin (`osaKnownOrSuspected`; Dược thư QG 2022 tr. 1725).
21. ĐÃ XONG 2026-12-17: zaleplon × ngưng thở khi ngủ (đã rõ hoặc nghi) → cảnh báo mức 2, không chặn (SmPC Sonata mục 4.3 chống chỉ định; nhãn Mỹ chỉ ghi thận trọng).
22. ĐÃ XONG 2026-12-16: bệnh sử có tự hại / tự sát (app tự tích nhập viện) → không tự kê thuốc tâm thần nào, giống quy tắc đau ngực (bác sĩ chọn "Ngừng hết": cả olanzapin, sulpirid, valproat, quetiapin); chỉ "kích động" thì vẫn tự kê như cũ.
23. ĐÃ XONG 2026-12-17: kê thuốc chống trầm cảm (mọi nhóm) cho người < 25 tuổi → lưu ý mức 2 nguy cơ tự sát, không chặn (SmPC Lustral 01/2026 mục 4.4 "less than 25 years old"; nhãn Zoloft, FDA 8/2023).
24. ĐÃ XONG 2026-12-16: bệnh sử ghi "muốn chết", "không (còn) muốn sống", hoặc tích ô `dep_suicide` → cũng tự tích Nhập viện và không tự kê thuốc tâm thần. "Không muốn sống chung / riêng / với chồng, mẹ…" không tính. "Cắt tay" chưa nhận (dễ nhầm tai nạn).
25. ĐÃ XONG 2026-12-17: thêm vào danh mục chỉ định CT sọ não, MRI sọ não (tách hai dòng), vitamin B12, folat huyết thanh, giang mai, HIV; lời nhắc sa sút trí tuệ nhắc thêm B12, folat, CT hoặc MRI. Kết quả HIV không in ra phiếu.
26. ĐÃ XONG 2026-12-17: đủ tiêu chuẩn sảng (F05.x, F10.4x) theo bảng kiểm, hoặc chọn mã F05.x / F10.4x (chính, phụ) → tự tích Nhập viện. Mới nghi, chưa đủ tiêu chuẩn → chỉ cảnh báo "Nghi sảng" như cũ.
27. ĐÃ XONG 2026-12-19: sa sút trí tuệ trong bệnh Huntington (ô `dem_hd`, F02.2, G10, chữ "Huntington") và não úng thuỷ áp lực bình thường (chữ "não úng thuỷ" / NPH, G91.2, hoặc sa sút trí tuệ + rối loạn dáng đi + tiểu không tự chủ) → tự tích "Chuyển tuyến" (`dementiaReferReasons`). Hai ca T3N5-3, T3N6-2 chấm lại hướng xử trí, đạt.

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
- Bệnh cần xét nghiệm mới đủ tiêu chuẩn (vd. G47.3 cần AHI) mà ca chưa có kết quả: ghi `mong_doi.chan_doan_nghi: ["G47.3"]` (app phải nêu mã nhưng ghi "chưa đủ"), không ghi `chan_doan`.
- Antigravity có thể trích nguồn không tồn tại (PGV-128 trích Dược thư cho zopiclon, sách không có chuyên luận này): điểm "phải chặn" bị lệch thì mở đúng nguồn trước khi sửa app.
- Quy tắc nhận thuốc bằng `includes('zopiclon')` bắt cả eszopiclon; thêm quy tắc theo tên hoạt chất thì kiểm các hoạt chất có tên chứa nhau.
- Trước khi sửa app và trước khi ghi sổ, xem `git log -1` và `git status`: phiên khác có thể đang sửa hoặc đã commit (2026-12-16 phiên khác đẩy GitHub kèm phần PGV-129).
- Phủ định và dấu phẩy ở ô tiền sử: thử cả hai chiều — "không tiền sử A, B, C hay D" (mọi mục là KHÔNG) và "Không hút thuốc, động kinh từ nhỏ" (động kinh là CÓ).
- Chữ bỏ dấu dễ trùng: "từ hai tuần nay" = "tự hại", "khởi phát từ từ" = "tự tử" (sửa 2026-12-16, `maskTu`); 70 ca không có câu nào như vậy nên không lộ. Tuần sau cho vài ca ghi bệnh sử kiểu "từ hai tuần nay", "khởi phát từ từ" làm bẫy.
- Lược `khoa-app.json`: giữ đủ mọi nhóm bảng kiểm ca có thể chạm tới (`sex`, `adj`, `slp`…) — 2026-12-12 lược mất `sex`, `adj` làm ca 6-2, 7-3 thiếu ô khám.
