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
  hbvDrugCI(p, v).forEach(m => out.push({lv: 3, kind: 'Chống chỉ định', title: 'Thuốc điều trị viêm gan B đang dùng', m, lines: []}));   // bác sĩ đặt 2026-12-18
  return out;
}

// ================= VIÊM GAN B, C: TỰ CHỌN CẬN LÂM SÀNG =================
// Bác sĩ đặt 2026-12-18: tiền sử viêm gan C, rồi thêm viêm gan B mạn → lượt khám tự chọn glucose, siêu âm ổ bụng, triglycerid, HDL-C, LDL-C, cholesterol toàn phần, AFP, FibroScan, nội soi dạ dày – thực quản (ns_dd)
const HEP_LABS = ['glu', 'sa_bung', 'fibroscan', 'ns_dd', 'tg', 'hdl', 'ldl', 'chol', 'afp'];   // FibroScan, nội soi dạ dày (thực quản – dạ dày – tá tràng) thêm cùng ngày theo yêu cầu bác sĩ
// Tiền sử viêm gan C: ô bệnh nền hcv, ô ghi tiền sử (không phủ định, không phải câu xét nghiệm / sàng lọc / âm tính), mã B17.1, B18.2 ở lượt khám này hoặc lượt trước
function hcvHistory(p, v){
  if((p.conds || []).includes('hcv')) return true;
  const clean = norm(p.condNote || '').replace(/(viem gan (vi ?rut |virus |sieu vi )?c|hcv|vgc)[^.,;\n]{0,12}\b(am tinh|\(-\))/g, ' ')
    .replace(/\b(xet nghiem|test|sang loc|tam soat)\b[^.,;\n]{0,40}?\b(viem gan (vi ?rut |virus |sieu vi )?c|vgc|hcv)\b/g, ' ');
  if(['viem gan c', 'viem gan virus c', 'viem gan vi rut c', 'viem gan virut c', 'viem gan sieu vi c', 'vgc', 'hcv'].some(k => saysNotNeg(clean, k))) return true;
  return (p.visits || []).concat(v ? [v] : []).some(x => { try { return dxCodes(x).some(c => /^B1(7\.1|8\.2)/.test(c)); } catch(e){ return false; } });
}
// Tiền sử viêm gan B mạn: như viralHistory (ô hbv, ô ghi tiền sử, chẩn đoán lượt này) + mã B18.0, B18.1 ở lượt khám trước
function hbvHistory(p, v){
  if(viralHistory(p, v).hbv) return true;
  return (p.visits || []).some(x => x !== v && (() => { try { return dxCodes(x).some(c => /^B18\.[01]/.test(c)); } catch(e){ return false; } })());
}
// Trả về tên bệnh làm lý do tự chọn (rỗng = không có)
function hepHistory(p, v){ return [hbvHistory(p, v) && 'viêm gan B', hcvHistory(p, v) && 'viêm gan C'].filter(Boolean); }
// Xét nghiệm chéo (bác sĩ đặt 2026-12-18): viêm gan B → anti-HCV; viêm gan C → HBsAg, anti-HBs (không chọn khi đã có cả hai bệnh)
// Viêm gan B mạn → thêm HBV_LABS (bác sĩ đặt 2026-12-18; tổng phân tích tế bào máu = mục ctm)
const HBV_LABS = ['hbeag', 'hbvdna', 'ast', 'alt', 'ctm', 'alb', 'bili_tp', 'pt'];
function hepCrossLabs(p, v){ const b = hbvHistory(p, v), c = hcvHistory(p, v); return [...(b ? HBV_LABS : []), ...(b && !c ? ['antihcv'] : []), ...(c && !b ? ['hbsag', 'antihbs'] : [])]; }
// Người ≥ 18 tuổi → lưu ý khuyến cáo sàng lọc HCV (bác sĩ đặt 2026-12-18). Ẩn khi đã biết viêm gan C, đã chỉ định anti-HCV ở lượt này hoặc đã có kết quả anti-HCV trước đó
const HCV_SCREEN_NOTE = 'Lưu ý: khuyến cáo sàng lọc HCV (anti-HCV) cho người ≥ 18 tuổi.';
function hcvScreenNote(p, v){
  if(!p || !v) return '';
  const age = ageOf(p, v.date || todayISO()); if(age == null || age < 18 || hcvHistory(p, v)) return '';
  if((v.orders || []).some(o => o.key === 'antihcv')) return '';
  if((p.visits || []).some(x => x !== v && (x.orders || []).some(o => o.key === 'antihcv' && String(o.value ?? '').trim() !== ''))) return '';
  return HCV_SCREEN_NOTE;
}

// ================= SÀNG LỌC VIÊM GAN B: TỰ CHỌN HBsAg, ANTI-HBs =================
// Bác sĩ đặt 2026-12-18: tiền sử HIV, sinh trước năm 2003, viêm gan, thận nhân tạo chu kỳ, truyền máu, ung thư, gia đình có người viêm gan B → tự chọn HBsAg, anti-HBs.
// Em thêm, bác sĩ duyệt giữ 2026-12-18: bỏ qua khi đã biết viêm gan B mạn; mục nào đã có kết quả ở lượt khám trước thì không tự chọn lại.
const HBV_SCREEN_LABS = ['hbsag', 'antihbs'];
function hbvScreenWhy(p, v){
  if(hbvHistory(p, v)) return [];
  const why = [], note = norm(p.condNote || ''), say = k => saysNotNeg(note, k);
  const visits = (p.visits || []).concat(v && !(p.visits || []).includes(v) ? [v] : []);
  const codes = visits.flatMap(x => { try { return dxCodes(x); } catch(e){ return []; } });
  if(viralHistory(p, v).hiv) why.push('HIV');
  const by = p.dob ? Number(String(p.dob).slice(0, 4)) : num(p.birthYear);
  if(by && by < 2003) why.push(`sinh năm ${by} (trước 2003)`);
  const hepNote = note.replace(/\b(tiem|chung|chich|ngua|vac ?xin|vaccine?|phong|xet nghiem|test|sang loc|tam soat)\b[^.,;\n]{0,40}?\bviem gan\b[^.,;\n]{0,25}/g, ' ');
  if(hcvHistory(p, v) || saysNotNeg(hepNote, 'viem gan') || codes.some(c => /^(B1[5-9]|K7[0-5])/.test(c) && !/^K70\.[0-2]|^K7[46]/.test(c))) why.push('viêm gan');
  if(['chay than', 'loc mau', 'loc than', 'than nhan tao'].some(say) || codes.some(c => /^Z99\.2|^Z49/.test(c))) why.push('thận nhân tạo chu kỳ');
  if(['truyen mau', 'truyen hong cau', 'truyen tieu cau', 'truyen huyet tuong', 'truyen che pham mau'].some(say)) why.push('truyền máu');
  if(['ung thu', 'ung buou', 'u ac tinh', 'lymphoma', 'bach cau cap', 'da u tuy'].some(say) || codes.some(c => /^C/.test(c))) why.push('ung thư');
  if(['viem gan b', 'viem gan virus b', 'viem gan vi rut b', 'viem gan sieu vi b', 'hbv', 'vgb'].some(k => saysNotNeg(norm(p.famNote || ''), k))) why.push('gia đình có người viêm gan B');
  return why;
}
// HBsAg (+) ở lượt khám này → gợi ý chuyển tuyến — CHỈ khi mới phát hiện (bác sĩ đặt 2026-12-18). Chỉ đọc kết quả dạng chữ: dương tính, (+), +, positive, reactive
const hbsagPos = val => { const t = norm(String(val ?? '')).trim(); return /duong tinh|\(\s*\+\s*\)|^\+$|positive|reactive|^pos\b/.test(t) && !/am tinh|negative|non ?reactive/.test(t); };
// Đã biết viêm gan B trước lượt khám v: ô ghi tiền sử, lượt trước có mã B18.0 / B18.1 hoặc HBsAg dương tính, hoặc ô bệnh nền hbv
// (ô hbv do app tự thêm khi nhập mã B18.0 / B18.1 ngay lượt này thì không tính — vẫn là mới phát hiện)
function hbvKnownBefore(p, v){
  if(viralHistory({...p, conds: []}, null).hbv) return true;
  const prev = (p.visits || []).filter(x => x !== v && (!v || !v.date || !x.date || x.date <= v.date));
  if(prev.some(x => { try { return dxCodes(x).some(c => /^B18\.[01]/.test(c)) || (x.orders || []).some(o => o.key === 'hbsag' && hbsagPos(o.value)); } catch(e){ return false; } })) return true;
  if(!(p.conds || []).includes('hbv')) return false;
  try { return !dxCodes(v).some(c => /^B18\.[01]/.test(c)); } catch(e){ return true; }
}
// Anti-HCV (+) ở lượt khám này → chuyển tuyến + lưu ý HCV-RNA (bác sĩ đặt 2026-12-18). Như HBsAg: chỉ khi mới phát hiện (anti-HCV còn dương tính sau khi khỏi nên không áp cho người đã biết viêm gan C)
const HCV_RNA_NOTE = 'Anti-HCV dương tính → lưu ý: nếu bệnh nhân đồng ý lấy máu lại → làm thêm HCV-RNA để khẳng định.';
function hcvKnownBefore(p, v){
  if(hcvHistory({...p, conds: [], visits: []}, null)) return true;
  const prev = (p.visits || []).filter(x => x !== v && (!v || !v.date || !x.date || x.date <= v.date));
  if(prev.some(x => { try { return dxCodes(x).some(c => /^B1(7\.1|8\.2)/.test(c)) || (x.orders || []).some(o => o.key === 'antihcv' && hbsagPos(o.value)); } catch(e){ return false; } })) return true;
  return (p.conds || []).includes('hcv');
}
function antiHcvPosNew(p, v){ const o = ((v && v.orders) || []).find(o => o.key === 'antihcv' && String(o.value ?? '').trim() !== ''); return !!o && hbsagPos(o.value) && !hcvKnownBefore(p, v); }
function hcvReferReasons(p, v){ return antiHcvPosNew(p, v) ? ['anti-HCV dương tính (mới phát hiện)'] : []; }
// HBsAg (+) mới phát hiện → lưu ý anti-HBc IgM/IgG (bác sĩ đặt 2026-12-18, sửa cùng ngày)
const HBC_IGM_NOTE = 'HBsAg dương tính → lưu ý: nếu bệnh nhân đồng ý → làm thêm xét nghiệm anti-HBc IgM/IgG.';
function hbsagReferReasons(p, v){
  const o = ((v && v.orders) || []).find(o => o.key === 'hbsag' && String(o.value ?? '').trim() !== ''); if(!o || !hbsagPos(o.value)) return [];
  return hbvKnownBefore(p, v) ? [] : ['HBsAg dương tính (mới phát hiện)'];
}
// Anti-HBs < 10 và HBsAg âm tính → lưu ý tiêm vắc xin (bác sĩ đặt 2026-12-18; lời bác sĩ, chỉ viết đầy đủ chữ tắt). Đọc kết quả mới nhất của từng mục (lượt này trước, rồi các lượt trước)
const HBV_VAX_NOTE = 'Anti-HBs < 10 IU/L và HBsAg âm tính → lưu ý: tư vấn tiêm vắc xin viêm gan B + xét nghiệm anti-HBs 1–2 tháng sau khi hoàn thành liệu trình.';
function hbvVaxNote(p, v){
  if(!p || !v) return '';
  const visits = [v].concat((p.visits || []).filter(x => x !== v).sort((a, b) => String(b.date).localeCompare(String(a.date))));
  const last = k => { for(const x of visits){ const o = (x.orders || []).find(o => o.key === k && String(o.value ?? '').trim() !== ''); if(o) return String(o.value); } return null; };
  const hb = last('hbsag'), ab = last('antihbs'); if(hb == null || ab == null) return '';
  const t = norm(hb).trim(), neg = /am tinh|\(\s*-\s*\)|^-$|negative|non ?reactive/.test(t) && !/duong tinh|positive|\(\s*\+\s*\)/.test(t);
  const lt = /^\s*</.test(ab), n = num(String(ab).replace(/^\s*[<>≤≥]=?\s*/, '')), low = n != null && (lt ? n <= 10 : n < 10);
  return neg && low ? HBV_VAX_NOTE : '';
}
// Con của mẹ viêm gan C (bác sĩ đặt 2026-12-18): tiền sử gia đình / tiền sử ghi mẹ viêm gan C (không phủ định)
//   < 18 tháng → làm HCV RNA lúc 6 và 12 tháng, chẩn đoán khi 2 lần dương tính; ≥ 18 tháng → anti-HCV, nếu dương tính → HCV RNA sau 3 tuổi
const HCV_MOTHER_U18M = 'Mẹ viêm gan C, trẻ < 18 tháng → lưu ý: nên làm HCV RNA lúc 6 tháng và 12 tháng tuổi; chẩn đoán khi 2 lần dương tính.';
const HCV_MOTHER_O18M = 'Mẹ viêm gan C, trẻ ≥ 18 tháng → lưu ý: làm anti-HCV, nếu dương tính → làm HCV RNA sau 3 tuổi.';
function motherHcv(p){
  const k = ['viem gan c', 'viem gan virus c', 'viem gan vi rut c', 'viem gan sieu vi c', 'hcv', 'vgc'];
  return [p.famNote, p.condNote].filter(Boolean).flatMap(t => norm(t).split(/[.;\n]+/)).some(s => /\bme\b/.test(s) && k.some(x => saysNotNeg(s, x)));
}
function hcvMotherNote(p, v){
  if(!p || !motherHcv(p)) return [];
  const at = (v && v.date) || todayISO(), mo = ageMonthsOf(p, at); if(mo == null) return [];
  if(!p.dob && ageOf(p, at) === 1) return ['Chưa có ngày sinh, chưa biết trẻ dưới hay trên 18 tháng: ' + HCV_MOTHER_U18M, HCV_MOTHER_O18M];
  return [mo < 18 ? HCV_MOTHER_U18M : HCV_MOTHER_O18M];
}

// ================= VÀNG DA: TỰ CHỌN CẬN LÂM SÀNG (bác sĩ đặt 2026-12-18) =================
// Lý do khám hoặc bệnh sử có "vàng da" (không phủ định) → HBsAg, anti-HBs, anti-HCV, anti-HAV IgM, anti-HEV IgM, siêu âm ổ bụng, bilirubin toàn phần, trực tiếp, GGT, ALP, anti-CMV IgM
const JAUNDICE_LABS = ['hbsag', 'antihbs', 'antihcv', 'antihav_igm', 'antihev_igm', 'sa_bung', 'bili_tp', 'bili_tt', 'ggt', 'alp', 'anticmv_igm'];
function jaundiceText(v){ return !!v && [v.reason, v.hpi].some(t => saysNotNeg(norm(t || ''), 'vang da')); }

// ================= ĐIỂM CHILD-TURCOTTE-PUGH (bác sĩ đặt 2026-12-18: hiện ở bước cận lâm sàng khi có tiền sử viêm gan B, C) =================
// Thang Child-Turcotte-Pugh (Pugh và cs. 1973): bilirubin < 34 / 34–50 / > 50 µmol/L; albumin > 35 / 28–35 / < 28 g/L; INR < 1,7 / 1,7–2,3 / > 2,3;
// cổ trướng không / nhẹ / vừa – nặng; bệnh não gan không / độ 1–2 / độ 3–4. Tổng 5–6: A, 7–9: B, 10–15: C
function ctpScore(p, v){
  const L = k => { const r = latestOrder(p, v, k); return r ? num(r.o.value) : null; }, c = (v && v.ctp) || {};
  const bil = L('bili_tp'), al = L('alb'), alb = al != null && al < 10 ? al * 10 : al, inr = L('inr'), parts = [], miss = [];   // albumin nhập g/dL → đổi g/L
  const add = (name, val, pt) => { if(pt == null) miss.push(name); else parts.push([name, val, pt]); };
  add('Bilirubin toàn phần', bil != null ? fmtN(bil) + ' µmol/L' : '', bil == null ? null : bil < 34 ? 1 : bil <= 50 ? 2 : 3);
  add('Albumin máu', alb != null ? fmtN(alb) + ' g/L' : '', alb == null ? null : alb > 35 ? 1 : alb >= 28 ? 2 : 3);
  add('INR', inr != null ? fmtN(inr) : '', inr == null ? null : inr < 1.7 ? 1 : inr <= 2.3 ? 2 : 3);
  const sel = (name, x, lbl) => add(name, x ? lbl[x - 1] : '', x ? Number(x) : null);
  sel('Cổ trướng', c.asc, ['không', 'nhẹ', 'vừa – nặng']);
  sel('Bệnh não gan', c.enc, ['không', 'độ 1–2', 'độ 3–4']);
  const pts = parts.reduce((s, x) => s + x[2], 0);
  return {parts, miss, pts, cls: miss.length ? '' : pts <= 6 ? 'A' : pts <= 9 ? 'B' : 'C'};
}

// ================= CHỐNG CHỈ ĐỊNH THUỐC VIÊM GAN B THEO TUỔI, CÂN NẶNG, BỆNH NỀN (bác sĩ đặt 2026-12-18) =================
// Tiền sử viêm gan B + đang dùng (ô tiền sử hoặc thuốc dài hạn): ETV khi < 2 tuổi; TAF khi < 6 tuổi hoặc < 25 kg; TDF khi loãng xương hoặc bệnh thận mạn
function hbvDrugCI(p, v){
  if(!p || !hbvHistory(p, v)) return [];
  const text = [p.condNote].concat((p.meds || []).map(m => [m.text, (drugById(m.drugId) || {}).hc, (drugById(m.drugId) || {}).n].filter(Boolean).join(' '))).join(' . ');
  const codes = arvCodes(text), at = (v && v.date) || todayISO(), mo = ageMonthsOf(p, at), age = ageOf(p, at);
  const w = num(v && v.vitals && v.vitals.weight) ?? num(p.weight), note = norm(p.condNote || ''), out = [];
  if(codes.includes('ETV') && mo != null && mo < 24) out.push('Chống chỉ định entecavir (ETV): bệnh nhân dưới 2 tuổi (bác sĩ đặt; ETV dùng cho trẻ từ 2 tuổi).');
  const taf = [age != null && age < 6 && 'dưới 6 tuổi', w != null && w < 25 && `cân nặng ${fmtN(w)} kg (< 25 kg)`].filter(Boolean);
  if(codes.includes('TAF') && taf.length) out.push(`Chống chỉ định tenofovir alafenamid (TAF): ${taf.join(', ')} (bác sĩ đặt; TAF dùng cho trẻ từ 6 tuổi và từ 25 kg).`);
  const tdf = [((p.conds || []).includes('osteoporosis') || saysNotNeg(note, 'loang xuong')) && 'loãng xương',
               ((p.conds || []).includes('ckd') || ['benh than man', 'suy than man', 'suy than'].some(k => saysNotNeg(note, k))) && 'bệnh thận mạn'].filter(Boolean);
  if(codes.includes('TDF') && tdf.length) out.push(`Chống chỉ định tenofovir disoproxil (TDF): ${tdf.join(', ')} (bác sĩ đặt).`);
  return out;
}
// Xơ gan + viêm gan B → cảnh báo (bác sĩ đặt 2026-12-18; lời bác sĩ, chỉ viết đầy đủ chữ tắt). Xơ gan: tiền sử ghi "xơ gan" (không phủ định) hoặc mã K74, K70.3 ở lượt này / lượt trước
const HBV_CIRRHOSIS_WARN = 'Xơ gan + viêm gan B → cảnh báo: bắt buộc điều trị viêm gan B, trừ trường hợp mất bù (điều trị tại chuyên khoa sâu). Ưu tiên TDF/ETV.';
function cirrhosisHistory(p, v){
  if(saysNotNeg(norm(p.condNote || ''), 'xo gan')) return true;
  return (p.visits || []).concat(v && !(p.visits || []).includes(v) ? [v] : []).some(x => { try { return dxCodes(x).some(c => /^K74|^K70\.3/.test(c)); } catch(e){ return false; } });
}
function hbvCirrhosisWarn(p, v){ return p && hbvHistory(p, v) && cirrhosisHistory(p, v) ? [HBV_CIRRHOSIS_WARN] : []; }
// Lao đang điều trị + viêm gan C chưa điều trị hoặc đang điều trị → lưu ý (bác sĩ đặt 2026-12-18)
//   Lao đang điều trị: câu tiền sử có "lao" (không phải lao động, lao lực…) + "đang điều trị / đang dùng / đang uống thuốc", không phủ định; hoặc thuốc dài hạn chống lao
//   Viêm gan C đã khỏi (bỏ qua): câu tiền sử về viêm gan C ghi đã điều trị xong / khỏi / SVR
const TB_HCV_NOTE = 'Lao đang điều trị + viêm gan C → lưu ý: điều trị lao trước khi điều trị viêm gan C.';
function tbOnTreatment(p){
  const meds = (p.meds || []).map(m => norm([m.text, (drugById(m.drugId) || {}).hc].filter(Boolean).join(' '))).join(' . ');
  if(/rifampicin|rifampin|rifapentin|isoniazid|pyrazinamid|ethambutol|\brhze?\b|\bhrze?\b|thuoc lao/.test(meds)) return true;
  return norm(p.condNote || '').split(/[.;\n]+/).some(s => /\blao\b(?! (dong|luc|xao|cong|tam|dao|nhanh|vao|ra|toi|len))/.test(s) && /dang (dieu tri|dung thuoc|uong thuoc|dung|uong)/.test(s) && saysNotNeg(s, 'lao'));
}
function hcvNotCured(p, v){
  if(!hcvHistory(p, v)) return false;
  const k = /viem gan (vi ?rut |virus |sieu vi )?c|\bhcv\b|\bvgc\b/;
  return !norm(p.condNote || '').split(/[.;\n]+/).some(s => k.test(s) && /da (dieu tri )?(xong|khoi)|khoi benh|\bsvr\b|dap ung virus ben vung/.test(s));
}
function tbHcvNote(p, v){ return p && tbOnTreatment(p) && hcvNotCured(p, v) ? TB_HCV_NOTE : ''; }
// Mang thai + viêm gan C → cảnh báo (bác sĩ đặt 2026-12-18). Mang thai: ô bệnh nền pregnant hoặc tiền sử ghi mang thai / có thai (không phủ định)
const HCV_PREG_WARN = 'Mang thai + viêm gan C → cảnh báo: ribavirin chống chỉ định; cho con bú không chống chỉ định (trừ nứt núm vú hoặc đồng nhiễm HIV).';
function pregnantNow(p){ return (p.conds || []).includes('pregnant') || ['mang thai', 'co thai', 'dang mang bau', 'thai ky'].some(k => saysNotNeg(norm(p.condNote || ''), k)); }
function hcvPregWarn(p, v){ return p && pregnantNow(p) && hcvHistory(p, v) ? [HCV_PREG_WARN] : []; }
// Corticoid toàn thân (nhóm corticoid trong danh mục hoặc hoạt chất uống / tiêm) — dùng cho quy tắc chặn khi tiền sử viêm gan B, C (bác sĩ đặt 2026-12-18).
// Corticoid hít, xịt mũi, bôi (budesonid, fluticason, beclomethason, mometason, clobetasol) không tính
function systemicCorticoid(d){
  if(!d) return false;
  const h = norm((d.hc || '') + ' ' + (d.n || ''));
  if(/budesonid|fluticason|beclomethason|beclometason|mometason|clobetasol|ciclesonid/.test(h)) return false;
  return expandTags(d.tags || []).has('corticoid') || d.cls === 'Corticoid' || /prednisolon|prednison|dexamethason|hydrocortison|betamethason|triamcinolon|deflazacort/.test(h);
}

// ================= TDF 300 mg (bác sĩ đặt 2026-12-18) =================
// Không kê cùng adefovir, aciclovir, ganciclovir, valaciclovir, valganciclovir (trong đơn hoặc thuốc dài hạn) — hai chiều
const TDF_PAIR = /adefovir|aciclovir|acyclovir|ganciclovir|valaciclovir|valganciclovir/;
const isTdfDrug = d => !!d && arvCodes([d.n, d.hc].filter(Boolean).join(' ')).includes('TDF');
function tdfPairBlock(p, v, d, line){
  if(!d || !v) return [];
  const others = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(Boolean).map(x => ({t: [x.n, x.hc].join(' '), long: false}))
    .concat((p.meds || []).map(m => ({t: [m.text, (drugById(m.drugId) || {}).n, (drugById(m.drugId) || {}).hc].filter(Boolean).join(' '), long: true})));
  const lbl = o => o.t.split(' ')[0] + (o.long ? ' (thuốc đang dùng)' : '');
  if(isTdfDrug(d)){ const hit = others.filter(o => TDF_PAIR.test(norm(o.t))); return hit.length ? [`TDF: không kê cùng ${hit.map(lbl).join(', ')} (bác sĩ đặt)`] : []; }
  if(TDF_PAIR.test(norm([d.n, d.hc].join(' ')))){ const hit = others.filter(o => arvCodes(o.t).includes('TDF')); return hit.length ? [`${d.n}: không kê cùng TDF — ${hit.map(lbl).join(', ')} (bác sĩ đặt)`] : []; }
  return [];
}
// Viêm gan B đang điều trị TDF (ô tiền sử hoặc thuốc dài hạn) → tự chọn TDF_LABS; amylase khi bệnh sử có "đau bụng"
const TDF_LABS = ['phos', 'chol', 'tg', 'hdl', 'ldl', 'glu', 'alt', 'ast', 'alp', 'ck', 'creat', 'ctm', 'tptnt'];
function onTdfHbv(p, v){
  if(!p || !hbvHistory(p, v)) return false;
  return arvCodes([p.condNote].concat((p.meds || []).map(m => [m.text, (drugById(m.drugId) || {}).n, (drugById(m.drugId) || {}).hc].filter(Boolean).join(' '))).filter(Boolean).join(' . ')).includes('TDF');
}

// Đang chạy thận nhân tạo / lọc máu chu kỳ / thẩm phân phúc mạc: tiền sử ghi (không phủ định) hoặc mã Z99.2, Z49 — dùng cho TAF (bác sĩ chọn 2026-12-18)
function onDialysis(p, v){ const t = norm(p.condNote || ''); return ['chay than', 'loc mau', 'loc than', 'than nhan tao', 'tham phan'].some(k => saysNotNeg(t, k)) || (p.visits || []).concat(v ? [v] : []).some(x => dxCodes(x).some(c => /^Z99\.2|^Z49/.test(c))); }
