// ================= TƯƠNG TÁC VỚI THUỐC KHÁNG HIV, VIÊM GAN B (bác sĩ yêu cầu 2026-12-16) =================
// Tiền sử HIV / viêm gan B mạn (ô bệnh nền, ô ghi tiền sử, chẩn đoán) hoặc thuốc dài hạn có thuốc kháng virus → lưu ý ở từng thuốc khi kê đơn. CHỈ lưu ý, không chặn.
// Nguồn: [BYT] Bảng 19, QĐ 5968/QĐ-BYT 2021 (HIV); [1740] QĐ 1740/QĐ-BYT 16/6/2026 (viêm gan B, thay QĐ 3310); [FDA] nhãn FDA mục 4, 7 của thuốc kháng virus hoặc của thuốc kê
// (tải 2026-12-16 từ open.fda.gov); [EMA] SmPC Tivicay, Plavix, Zanidip. Nguồn khác nhau → theo nguồn mới hơn, ghi cả hai.
// Thuốc trong phác đồ QĐ 5968 và QĐ 1740. LPV/r, DRV/r đều có ritonavir (ức chế mạnh CYP3A4).
const ARV = {
  DTG: {n: 'dolutegravir (DTG)', kw: /dolutegravir|\bdtg\b|tivicay|\btld\b|triumeq|dovato|acriptega/, hiv: 'chinh'},
  RAL: {n: 'raltegravir (RAL)', kw: /raltegravir|\bral\b|isentress/, hiv: 'chinh'},
  EFV: {n: 'efavirenz (EFV)', kw: /efavirenz|\befv\d*\b|\btle\d*\b|\btee\b|atripla|stocrin/, hiv: 'chinh'},
  NVP: {n: 'nevirapin (NVP)', kw: /nevirapin|\bnvp\b|viramune/, hiv: 'chinh'},
  LPVr: {n: 'lopinavir/ritonavir (LPV/r)', kw: /lopinavir|\blpv|kaletra|aluvia/, hiv: 'chinh'},
  DRVr: {n: 'darunavir/ritonavir (DRV/r)', kw: /darunavir|\bdrv|prezista/, hiv: 'chinh'},
  TDF: {n: 'tenofovir disoproxil (TDF)', kw: /\btdf\b|viread|truvada|\btld\b|\btle\d*\b|\btee\b|atripla|acriptega/, hiv: 1, hbv: 1},
  TAF: {n: 'tenofovir alafenamid (TAF)', kw: /alafenamid|\btaf\b|vemlidy|descovy/, hiv: 1, hbv: 1},
  '3TC': {n: 'lamivudin (3TC)', kw: /lamivudin|\b3tc\b|epivir|zeffix|\btld\b|\btle\d*\b|combivir|triumeq|dovato|acriptega/, hiv: 1},
  FTC: {n: 'emtricitabin (FTC)', kw: /emtricitabin|\bftc\b|truvada|descovy|\btee\b|atripla/, hiv: 1},
  ABC: {n: 'abacavir (ABC)', kw: /abacavir|\babc\b|ziagen|triumeq/, hiv: 1},
  AZT: {n: 'zidovudin (AZT)', kw: /zidovudin|\bazt\b|\bzdv\b|combivir|retrovir/, hiv: 1},
  ETV: {n: 'entecavir (ETV)', kw: /entecavir|\betv\b|baraclude/, hbv: 1},
  PegIFN: {n: 'peginterferon alfa', kw: /peg ?-?(interferon|ifn)|pegasys/, hbv: 1},
};
const PI = ['LPVr', 'DRVr'];
// hc: hoạt chất (bỏ dấu, khớp một phần); tag: theo nhóm tương tác; tru: bỏ qua hoạt chất. lv 3 = nguồn ghi chống chỉ định / nên tránh; 2 = chỉnh liều, cách giờ, theo dõi sát; 1 = lưu ý
const ARV_DDI = [
  // Ion đa hoá trị
  {arv: ['DTG'], hc: ['nhom hydroxyd', 'nhom phosphat', 'sucralfat', 'bismuth'], lv: 2, m: 'Giảm hấp thu dolutegravir: uống dolutegravir trước ≥ 2 giờ hoặc sau ≥ 6 giờ (BYT 5968; FDA).'},
  {arv: ['DTG'], hc: ['calci carbonat', 'sat sulfat'], lv: 2, m: 'Giảm hấp thu dolutegravir: uống dolutegravir trước ≥ 2 giờ hoặc sau ≥ 6 giờ (BYT 5968); thuốc bổ sung calci, sắt có thể uống cùng lúc nếu uống kèm bữa ăn (FDA).'},
  {arv: ['RAL'], hc: ['nhom hydroxyd', 'nhom phosphat'], lv: 3, m: 'Antacid chứa nhôm / magnesi làm giảm nồng độ raltegravir: không khuyến cáo, kể cả uống cách giờ (BYT 5968; FDA).'},
  {arv: ['RAL'], hc: ['calci carbonat'], lv: 2, m: 'Antacid chứa calci: không dùng với raltegravir 1 lần/ngày; raltegravir 2 lần/ngày không cần chỉnh liều. Chế phẩm bổ sung calci: dùng raltegravir 2 lần/ngày, uống cách ≥ 4 giờ (BYT 5968).'},
  {arv: ['RAL'], hc: ['sat sulfat'], lv: 2, m: 'Chế phẩm bổ sung sắt: dùng raltegravir 2 lần/ngày, uống cách ≥ 4 giờ; không dùng với raltegravir 1 lần/ngày (BYT 5968).'},
  {arv: ['DTG'], hc: ['metformin'], lv: 2, m: 'Dolutegravir làm tăng nồng độ metformin (AUC tăng khoảng 79%): tránh metformin liều cao, chỉnh liều khi bắt đầu và khi ngừng dolutegravir; chú ý khi suy thận (BYT 5968; EMA).'},
  // Chống động kinh, chỉnh khí sắc
  {arv: ['DTG'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 3, m: 'Carbamazepin làm giảm nồng độ dolutegravir: đổi sang thuốc khác như valproat hoặc gabapentin (BYT 5968). Nếu bắt buộc: dolutegravir 50 mg × 2 lần/ngày khi chưa kháng nhóm ức chế integrase (FDA).'},
  {arv: ['RAL'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 3, m: 'Đổi carbamazepin sang thuốc khác như valproat hoặc gabapentin (BYT 5968).'},
  {arv: ['EFV'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 3, m: 'Giảm nồng độ cả hai thuốc, chưa có liều khuyến cáo: đổi thuốc chống động kinh khác (FDA).'},
  {arv: ['NVP'], hc: ['carbamazepin', 'clonazepam'], not: ['oxcarbazepin'], lv: 2, m: 'Có thể giảm nồng độ cả nevirapin và thuốc chống động kinh: thận trọng, theo dõi tải lượng HIV và nồng độ thuốc (FDA).'},
  {arv: ['LPVr'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 2, m: 'Carbamazepin làm giảm nồng độ lopinavir → giảm hiệu quả kháng HIV; ritonavir làm tăng nồng độ carbamazepin. Thận trọng, không dùng LPV/r 1 lần/ngày, theo dõi nồng độ carbamazepin (FDA).'},
  {arv: ['DRVr'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 2, m: 'Tăng nồng độ carbamazepin: theo dõi nồng độ, chỉnh liều carbamazepin theo đáp ứng (FDA).'},
  {arv: ['TAF'], hc: ['carbamazepin'], not: ['oxcarbazepin'], lv: 2, m: 'Carbamazepin làm giảm nồng độ tenofovir alafenamid: cần tăng TAF lên 2 viên 25 mg/ngày (FDA Vemlidy), hoặc đổi thuốc chống động kinh.'},
  {arv: ['DTG'], hc: ['oxcarbazepin'], lv: 3, m: 'Oxcarbazepin làm giảm nồng độ dolutegravir: tránh phối hợp (FDA).'},
  {arv: ['TAF'], hc: ['oxcarbazepin'], lv: 3, m: 'Oxcarbazepin làm giảm nồng độ tenofovir alafenamid: không khuyến cáo phối hợp (FDA Vemlidy).'},
  {arv: PI, hc: ['lamotrigin', 'valproat'], lv: 2, m: 'Ritonavir làm giảm nồng độ thuốc này: có thể cần tăng liều, theo dõi đáp ứng và nồng độ thuốc (FDA).'},
  {arv: ['AZT'], hc: ['valproat'], lv: 1, m: 'Valproat làm giảm thải trừ zidovudin (khoảng 38%): có thể cần chỉnh liều zidovudin, theo dõi công thức máu (FDA).'},
  {arv: PI, hc: ['clonazepam', 'diazepam', 'buspiron'], lv: 2, m: 'Ritonavir làm tăng nồng độ → an thần quá mức: có thể cần giảm liều, theo dõi (FDA).'},
  {arv: PI, hc: ['alprazolam'], lv: 2, m: 'Ritonavir làm tăng nồng độ alprazolam: giảm ½ liều khi mới bắt đầu dùng cùng ritonavir, sau 10–14 ngày tăng lại liều đích; đã dùng ritonavir quá 10–14 ngày thì không cần giảm (FDA).'},
  {arv: PI, hc: ['zolpidem', 'eszopiclon', 'zopiclon'], lv: 2, m: 'Ritonavir (ức chế mạnh CYP3A4) làm tăng nồng độ thuốc ngủ: dùng liều thấp hơn, eszopiclon không quá 2 mg (FDA; zopiclon suy theo nhóm).'},
  {arv: ['DRVr'], hc: ['bromazepam', 'zaleplon'], lv: 1, m: 'Có thể tăng tác dụng an thần: dùng liều thấp, theo dõi (FDA, suy theo nhóm).'},
  {arv: PI, hc: ['flibanserin'], lv: 3, m: 'Chống chỉ định với thuốc ức chế mạnh CYP3A4 như ritonavir: tụt huyết áp nặng, ngất (FDA).'},
  // Chống loạn thần, chống trầm cảm
  {arv: PI, hc: ['quetiapin'], lv: 3, m: 'Tăng mạnh nồng độ quetiapin: nên chọn thuốc khác; nếu bắt buộc, dùng 1/6 liều bình thường và theo dõi tác dụng phụ (BYT 5968; FDA).'},
  {arv: ['EFV', 'NVP'], hc: ['quetiapin'], lv: 2, m: 'Có thể giảm nồng độ quetiapin: chỉnh liều quetiapin theo đáp ứng (BYT 5968).'},
  {arv: PI, hc: ['aripiprazol'], lv: 2, m: 'Thuốc ức chế mạnh CYP3A4 (ritonavir) làm tăng nồng độ aripiprazol: dùng ½ liều; ¼ liều nếu kèm fluoxetin, paroxetin (FDA).'},
  {arv: PI, hc: ['risperidon'], lv: 2, m: 'Có thể tăng nồng độ risperidon: cân nhắc giảm liều, theo dõi ngoại tháp, an thần (FDA).'},
  {arv: PI, hc: ['amitriptylin', 'imipramin', 'doxepin'], lv: 2, m: 'Tăng nồng độ thuốc chống trầm cảm 3 vòng: dùng liều thấp hơn, theo dõi chóng mặt, tụt huyết áp, ngất (FDA).'},
  {arv: PI, hc: ['trazodon'], lv: 2, m: 'Tăng nồng độ trazodon → buồn nôn, chóng mặt, tụt huyết áp, ngất: dùng liều thấp hơn (FDA).'},
  {arv: PI, hc: ['mirtazapin'], lv: 2, m: 'Ritonavir làm tăng nồng độ mirtazapin: có thể cần giảm liều (FDA).'},
  {arv: PI, hc: ['fluoxetin'], lv: 2, m: 'Ritonavir có thể làm tăng nồng độ fluoxetin: có thể cần giảm liều (FDA).'},
  {arv: ['LPVr'], hc: ['paroxetin'], lv: 2, m: 'Ritonavir có thể làm tăng nồng độ paroxetin: có thể cần giảm liều (FDA).'},
  {arv: ['DRVr'], hc: ['sertralin', 'paroxetin'], lv: 2, m: 'Giảm nồng độ sertralin, paroxetin: dò liều theo đáp ứng chống trầm cảm (FDA).'},
  {arv: ['EFV'], hc: ['sertralin'], lv: 1, m: 'Efavirenz làm giảm nồng độ sertralin: tăng liều theo đáp ứng nếu cần (FDA).'},
  {arv: ['EFV', ...PI], hc: ['bupropion'], lv: 1, m: 'Giảm nồng độ bupropion: theo dõi đáp ứng; nếu tăng liều, không vượt liều tối đa (FDA).'},
  // Tim mạch, chuyển hoá
  {arv: PI, hc: ['simvastatin'], lv: 3, m: 'Chống chỉ định: nguy cơ tiêu cơ vân. Dùng thuốc hạ lipid khác (BYT 5968; FDA).'},
  {arv: ['LPVr'], hc: ['atorvastatin'], lv: 2, m: 'Tăng nồng độ atorvastatin → nguy cơ tiêu cơ vân: liều thấp nhất có hiệu quả, không quá 20 mg/ngày (BYT 5968).'},
  {arv: ['DRVr'], hc: ['atorvastatin'], lv: 2, m: 'Tăng nồng độ atorvastatin: không quá 20 mg/ngày (nhãn FDA 12/2026; BYT 5968 năm 2021 ghi tối đa 40 mg/ngày).'},
  {arv: ['LPVr'], hc: ['rosuvastatin'], lv: 2, m: 'Tăng nồng độ rosuvastatin: khởi đầu 5 mg, không quá 10 mg/ngày (FDA).'},
  {arv: ['DRVr'], hc: ['rosuvastatin'], lv: 2, m: 'Tăng nồng độ rosuvastatin: dò liều cẩn thận, dùng liều thấp nhất có hiệu quả (FDA).'},
  {arv: ['EFV', 'NVP'], hc: ['simvastatin'], lv: 2, m: 'Giảm nồng độ statin: kiểm tra lại lipid máu, chỉnh liều (BYT 5968; FDA).'},
  {arv: ['EFV'], hc: ['atorvastatin'], lv: 2, m: 'Giảm nồng độ statin: kiểm tra lại lipid máu, chỉnh liều (BYT 5968; FDA).'},
  {arv: PI, hc: ['amlodipin'], lv: 2, m: 'Tăng nồng độ amlodipin: cân nhắc giảm 50% liều, theo dõi huyết áp, phù (BYT 5968).'},
  {arv: PI, hc: ['lercanidipin'], lv: 3, m: 'Chống chỉ định với thuốc ức chế mạnh CYP3A4, gồm ritonavir (SmPC Zanidip 4.3, 4.5).'},
  {arv: PI, hc: ['felodipin', 'nifedipin', 'diltiazem'], lv: 2, m: 'Tăng nồng độ chẹn kênh calci: theo dõi huyết áp, mạch, cân nhắc giảm liều (FDA).'},
  {arv: ['EFV', 'NVP'], hc: ['lercanidipin'], lv: 2, m: 'Có thể giảm nồng độ chẹn kênh calci: theo dõi huyết áp (FDA, suy theo nhóm).'},
  {arv: ['EFV', 'NVP'], hc: ['amlodipin'], lv: 2, m: 'Có thể giảm nồng độ amlodipin: theo dõi huyết áp, chỉnh liều (BYT 5968).'},
  {arv: ['EFV'], hc: ['felodipin', 'nifedipin', 'diltiazem'], lv: 2, m: 'Giảm nồng độ chẹn kênh calci: theo dõi huyết áp, chỉnh liều theo đáp ứng (FDA).'},
  {arv: ['NVP'], hc: ['nifedipin', 'diltiazem', 'felodipin'], lv: 2, m: 'Có thể giảm nồng độ chẹn kênh calci: theo dõi huyết áp (FDA).'},
  {arv: PI, hc: ['metoprolol', 'carvedilol'], lv: 2, m: 'Tăng nồng độ chẹn beta: theo dõi mạch, huyết áp, cân nhắc giảm liều (FDA).'},
  {arv: ['DRVr'], hc: ['bisoprolol', 'nebivolol', 'propranolol'], lv: 1, m: 'Có thể tăng nồng độ chẹn beta: theo dõi mạch, huyết áp (FDA, suy theo nhóm).'},
  {arv: PI, hc: ['amiodaron'], lv: 3, m: 'Chống chỉ định với ritonavir: nguy cơ loạn nhịp (nhãn FDA Norvir).'},
  {arv: ['NVP'], hc: ['amiodaron'], lv: 2, m: 'Có thể giảm nồng độ amiodaron, chưa có liều khuyến cáo (FDA).'},
  {arv: PI, hc: ['digoxin'], lv: 2, m: 'Tăng nồng độ digoxin: bắt đầu liều thấp nhất, theo dõi nồng độ digoxin (FDA).'},
  {arv: PI, hc: ['rivaroxaban'], lv: 3, m: 'Tăng nồng độ rivaroxaban → chảy máu: tránh phối hợp (FDA).'},
  {arv: PI, hc: ['apixaban'], lv: 3, m: 'Tăng nồng độ apixaban → chảy máu: đang dùng 5 mg hoặc 10 mg × 2 lần/ngày thì giảm 50% liều; đang dùng 2,5 mg × 2 lần/ngày thì tránh phối hợp (FDA).'},
  {arv: PI, hc: ['dabigatran'], lv: 2, m: 'Ritonavir ức chế P-gp, có thể tăng nồng độ dabigatran: theo dõi chảy máu, xem lại liều theo chức năng thận (FDA).'},
  {arv: [...PI, 'EFV', 'NVP'], tag: ['vka'], lv: 2, m: 'Có thể làm thay đổi INR: kiểm tra INR thường xuyên khi bắt đầu, đổi hoặc ngừng thuốc kháng HIV (FDA, dữ liệu của warfarin; acenocoumarol suy theo nhóm).'},
  {arv: PI, hc: ['clopidogrel'], lv: 3, m: 'Ritonavir làm giảm tác dụng chống kết tập tiểu cầu của clopidogrel, đã có báo cáo tái tắc mạch: không nên phối hợp (SmPC Plavix, EMA).'},
  {arv: PI, hc: ['gliclazid'], lv: 2, m: 'Theo dõi đường huyết, chỉnh liều thuốc đái tháo đường phù hợp (BYT 5968).'},
  // Khác
  {arv: PI, hc: ['nicergolin'], lv: 3, m: 'Nhãn FDA chống chỉ định ritonavir với dẫn chất ergot (co mạch, thiếu máu chi); nicergolin là dẫn chất ergolin, suy theo nhóm: tránh phối hợp.'},
  {arv: ['DRVr'], hc: ['omeprazol'], lv: 1, m: 'Darunavir/ritonavir làm giảm nồng độ omeprazol: nếu triệu chứng chưa giảm có thể tăng liều, không quá 40 mg/ngày (FDA).'},
  {arv: PI, hc: ['colchicin'], lv: 3, m: 'Nguy cơ ngộ độc colchicin, có thể tử vong: chống chỉ định khi suy thận hoặc suy gan. Thận, gan bình thường, cơn gút cấp: 0,6 mg một lần, sau 1 giờ thêm 0,3 mg, không lặp lại trước 3 ngày (FDA).'},
  {arv: PI, hc: ['sildenafil'], lv: 2, m: 'Ritonavir làm tăng nồng độ sildenafil khoảng 11 lần: tối đa 25 mg trong 48 giờ (FDA).'},
  {arv: PI, hc: ['tadalafil'], lv: 2, m: 'Tăng nồng độ tadalafil: tối đa 10 mg mỗi 72 giờ khi dùng theo nhu cầu; 2,5 mg/ngày khi dùng hằng ngày (FDA).'},
  {arv: PI, hc: ['domperidon'], lv: 3, m: 'Tránh phối hợp thuốc ức chế mạnh CYP3A4 (ritonavir): tăng nồng độ domperidon, kéo dài QT (theo quy tắc domperidon × ức chế mạnh CYP3A4 đã có trong app).'},
  {arv: PI, hc: ['tramadol'], lv: 2, m: 'Tăng nồng độ tramadol: có thể cần giảm liều, theo dõi an thần, ức chế hô hấp (FDA).'},
  {arv: PI, hc: ['methylprednisolon'], lv: 2, m: 'Tăng nồng độ corticoid → hội chứng Cushing, suy thượng thận: cân nhắc prednisolon, nhất là khi dùng dài ngày (FDA).'},
  {arv: PI, hc: ['clarithromycin'], lv: 2, m: 'Tăng nồng độ clarithromycin: CrCl 30–60 mL/phút giảm 50% liều, CrCl < 30 giảm 75% liều; thận bình thường không cần chỉnh. LPV/r và clarithromycin cùng có thể kéo dài QT (FDA).'},
  {arv: ['EFV'], hc: ['clarithromycin'], lv: 2, m: 'Giảm nồng độ clarithromycin, nguy cơ kéo dài QT: cân nhắc kháng sinh khác nhóm macrolid (FDA).'},
  {arv: ['NVP'], hc: ['clarithromycin'], lv: 2, m: 'Giảm nồng độ clarithromycin: cân nhắc thuốc khác như azithromycin (FDA).'},
  {arv: ['AZT'], hc: ['clarithromycin'], lv: 2, m: 'Giảm nồng độ zidovudin: uống cách nhau ≥ 2 giờ (FDA).'},
  {arv: ['NVP'], hc: ['fluconazol'], lv: 2, m: 'Tăng nồng độ nevirapin: thận trọng, theo dõi độc tính gan, phát ban (FDA).'},
  {arv: ['AZT'], hc: ['fluconazol'], lv: 1, m: 'Fluconazol làm tăng nồng độ zidovudin: theo dõi tác dụng phụ, công thức máu (FDA).'},
  {arv: ['LPVr'], tag: ['qt'], tru: ['azithromycin', 'fluconazol', 'domperidon', 'amiodaron', 'clarithromycin', 'quetiapin'], lv: 3, m: 'LPV/r có thể kéo dài QT: tránh dùng cùng thuốc kéo dài QT khác (FDA).'},
  {arv: ['EFV'], tag: ['qt'], tru: ['azithromycin', 'fluconazol', 'clarithromycin'], lv: 2, m: 'Efavirenz có thể kéo dài QT: cân nhắc thuốc khác thay efavirenz khi dùng cùng thuốc có nguy cơ xoắn đỉnh; theo dõi điện tim (FDA).'},
  {arv: ['LPVr'], hc: ['metronidazol'], lv: 1, m: 'Riêng dung dịch uống LPV/r có cồn: có thể gây phản ứng kiểu disulfiram với metronidazol (FDA).'},
  {arv: ['3TC'], hc: ['trimethoprim'], lv: 1, m: 'Trimethoprim cạnh tranh thải trừ qua thận với lamivudin: lưu ý khi suy thận (FDA).'},
  {arv: ['AZT'], hc: ['ribavirin'], lv: 3, m: 'Tránh phối hợp: ribavirin đối kháng tác dụng kháng HIV của zidovudin (in vitro) và tăng độc tính huyết học (FDA).'},
  {arv: ['3TC'], hc: ['ribavirin'], lv: 2, m: 'Ribavirin có thể làm giảm hoạt tính của lamivudin (in vitro): thận trọng, theo dõi tải lượng HIV và độc tính gan (FDA ribavirin).'},
  {arv: ['TDF', 'TAF'], tag: ['nsaid'], lv: 2, m: 'NSAID liều cao hoặc phối hợp nhiều NSAID làm tăng nồng độ tenofovir, nguy cơ tổn thương thận: ưu tiên paracetamol; nếu cần NSAID dùng liều thấp, ngắn ngày, theo dõi creatinin (FDA).'},
  {arv: ['TDF', 'TAF'], hc: ['aciclovir'], lv: 2, m: 'Cạnh tranh thải trừ qua ống thận: có thể tăng nồng độ cả hai thuốc, theo dõi creatinin (FDA).'},
  {arv: ['ETV'], tag: ['nsaid'], lv: 1, m: 'Entecavir thải trừ qua thận; thuốc ảnh hưởng chức năng thận có thể làm tăng nồng độ: theo dõi (FDA; NSAID suy theo nhóm).'},
  {arv: ['ETV'], hc: ['aciclovir'], lv: 1, m: 'Cùng thải trừ qua ống thận, có thể tăng nồng độ: theo dõi (FDA; aciclovir suy theo nhóm).'},
];
const HBV_STEROID = 'Nguy cơ viêm gan B tái hoạt: corticoid ≥ 4 tuần liều > 10 mg/ngày nguy cơ cao, ≥ 4 tuần liều < 10 mg/ngày nguy cơ trung bình (khi HBsAg dương tính) → điều trị dự phòng bằng TDF, TAF hoặc ETV trước 2 tuần, muộn nhất là cùng lúc, kéo dài ít nhất 6 tháng sau khi ngừng. Dùng ≤ 1 tuần: nguy cơ thấp, chỉ theo dõi (QĐ 1740/QĐ-BYT 2026, Phụ lục 3).';

function arvCodes(text){
  const t = norm(text), out = Object.keys(ARV).filter(k => ARV[k].kw.test(t));
  // "Tenofovir" không ghi dạng muối: 25 mg là TAF, còn lại coi là TDF
  if(/tenofovir/.test(t) && !out.includes('TAF') && !out.includes('TDF')) out.push(/\b25 ?mg/.test(t) ? 'TAF' : 'TDF');
  return out;
}
// Tiền sử: ô bệnh nền, ô ghi tiền sử, chẩn đoán. "Đã tiêm vắc xin viêm gan B", "viêm gan B cấp", "không HIV", "HIV âm tính" không tính
function viralHistory(p, v){
  const dx = (v && v.dx) || {}, codes = v ? dxCodes(v) : [], conds = p.conds || [];
  const txt = [p.condNote, dx.main, dx.secondary].filter(Boolean).join(' . ');
  const clean = norm(txt).replace(/(hiv|viem gan (vi ?rut |virus |sieu vi )?b|hbsag)[^.,;\n]{0,12}\b(am tinh|\(-\))/g, ' ')
    .replace(/\b(tiem|chung|chich|ngua|vac ?xin|vaccine?|phong|xet nghiem|test|sang loc)\b[^.,;\n]{0,40}?\b(hiv|viem gan (vi ?rut |virus |sieu vi )?b|vgb|hbv)\b/g, ' ');
  const say = k => saysNotNeg(clean, k);
  const b = ['viem gan b', 'viem gan virus b', 'viem gan vi rut b', 'viem gan virut b', 'viem gan sieu vi b', 'vgb', 'hbv'];
  return {
    hiv: conds.includes('hiv') || codes.some(c => /^(B2[0-4]|Z21|F02\.4)/.test(c)) || say('hiv'),
    hbv: conds.includes('hbv') || codes.some(c => /^B18\.[01]/.test(c)) || b.some(k => say(k) && !say(k + ' cap')),
  };
}
function arvMatch(r, d, tags){
  const hc = norm(((d && d.hc) || '')), has = k => hc.includes(k);
  if((r.not || []).some(has) || (r.tru || []).some(has)) return false;
  return (r.hc || []).some(has) || (r.tag || []).some(t => tags.has(t));
}
// ents: như checkAll (đơn + thuốc dài hạn). Trả về các lưu ý gắn vào dòng đơn
function arvChecks(p, v, ents){
  const h = viralHistory(p, v), out = [];
  const E = ents.map(e => ({...e, arv: arvCodes([e.name, e.drug && e.src === 'rx' ? e.drug.hc : '', e.drug && e.src === 'long' ? e.drug.hc : ''].join(' '))}));
  const known = [...new Set(E.flatMap(e => e.arv))];
  // Biết thuốc kháng virus đang dùng → cảnh báo từng cặp
  const seen = new Set();
  for(const a of E) for(const b of E) if(a !== b && a.arv.length && !(a.src === 'long' && b.src === 'long')) for(const r of ARV_DDI){
    const hit = r.arv.filter(k => a.arv.includes(k)); if(!hit.length || !arvMatch(r, b.drug, b.tags)) continue;
    const lines = [a, b].filter(x => x.src === 'rx').map(x => x.id), key = [b.id, r.m].join('|'); if(seen.has(key)) continue; seen.add(key);
    out.push({lv: r.lv, kind: 'Tương tác thuốc HIV / viêm gan B', title: `${b.name} + ${hit.map(k => ARV[k].n).join(', ')}`, m: r.m, lines});
  }
  // Có tiền sử mà chưa ghi đủ thuốc kháng virus → một lưu ý gộp, tối đa mức 2, nhắc hỏi phác đồ
  const thieu = [], lk = [];
  if(h.hiv && !known.some(k => ARV[k].hiv === 'chinh')){ lk.push('HIV'); thieu.push(...Object.keys(ARV).filter(k => ARV[k].hiv && !known.includes(k))); }
  if(h.hbv && !known.some(k => ARV[k].hbv)){ lk.push('viêm gan B'); thieu.push(...Object.keys(ARV).filter(k => ARV[k].hbv && !thieu.includes(k))); }
  for(const e of E) if(e.src === 'rx'){
    if(thieu.length && !e.arv.length){
      const rs = ARV_DDI.map(r => ({r, k: r.arv.filter(k => thieu.includes(k))})).filter(x => x.k.length && arvMatch(x.r, e.drug, e.tags)).sort((x, y) => y.r.lv - x.r.lv);
      if(rs.length) out.push({lv: Math.min(2, rs[0].r.lv), kind: 'Tương tác thuốc HIV / viêm gan B', title: `${e.name} — tiền sử ${lk.join(', ')}`,
        m: `Hồ sơ chưa ghi đủ thuốc kháng virus đang dùng: hỏi tên thuốc, ghi vào "Thuốc đang dùng dài hạn". ` + rs.map(x => `Nếu dùng ${x.k.map(k => ARV[k].n).join(', ')}: ${x.r.m}`).join(' '), lines: [e.id]});
    }
    if(h.hbv && e.tags.has('corticoid')) out.push({lv: 2, kind: 'Viêm gan B', title: `${e.name} — viêm gan B mạn`, m: HBV_STEROID, lines: [e.id]});
  }
  return out;
}
