"""Chạy ca bệnh GIẢ LẬP trên app thật (Chromium ẩn, kho dữ liệu trong bộ nhớ) và đối chiếu với đáp án mong đợi.

  python kiem-thu/chay_ca.py kiem-thu/ca/tuan-1-ngay-1.json [bao-cao.md]
  python kiem-thu/chay_ca.py --tra-cuu tra-cuu.json      # xuất khoá bảng kiểm, xét nghiệm, thuốc… để soạn ca

Không đọc du-lieu/. Có file báo cáo thì màn hình chỉ in điểm lệch (tiết kiệm token), chi tiết nằm trong file. Mã thoát 0 = mọi ca đạt, 1 = có điểm không khớp, 2 = file ca sai khoá.
"""
import json, os, pathlib, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
SRC = pathlib.Path(__file__).resolve().parent.parent
TRA = """() => ({
  bang_kiem_mental_sx: Object.fromEntries(MENTAL_SX.map(g => [g.g + ' — ' + g.t, Object.fromEntries(g.items.map(i => [i[0], i[1]]))])),
  tien_su_mental_hist: Object.fromEntries(MENTAL_HIST), loai_tru_mental_excl: Object.fromEntries(MENTAL_EXCL), suy_giam_mental_impair: Object.fromEntries(MENTAL_IMPAIR),
  benh_nen_conds: Object.fromEntries(CONDS.map(c => [c.k, c.t])), di_ung: Object.fromEntries(ALLERGY.map(a => [a.k, a.t])),
  xet_nghiem_trac_nghiem: Object.fromEntries(LABS.map(l => [l[1], l[2] + (l[4] ? ' — ' + l[4] : '')])),
  thuoc: Object.fromEntries(S.drugs.filter(d => !d.off).map(d => [d.id, d.n + ' [' + d.hc + ']'])),
  sang_loc_va_vaccin: Object.fromEntries(SCREEN.map(s => [s.id, (s.grp === 'vx' ? 'VACCIN: ' : 'SÀNG LỌC: ') + s.t])),
  icd_F: Object.fromEntries(ICD.filter(x => /^F/.test(x[0])).map(x => [x[0], x[1]])) })"""
RUN = """async (c) => {
  const P = c.benh_nhan, K = c.kham, bad = [], T = todayISO();
  const need = (xs, ok, w) => (xs || []).forEach(x => { if(!ok(x)) bad.push(w + ': ' + x); });
  const SX = new Set(MENTAL_SX.flatMap(g => g.items.map(i => i[0])));
  need((K.mental || {}).sx, x => SX.has(x), 'mental.sx'); need((K.mental || {}).hist, x => MENTAL_HIST.some(h => h[0] === x), 'mental.hist'); need((K.mental || {}).excl, x => MENTAL_EXCL.some(h => h[0] === x), 'mental.excl');
  need(P.conds, x => CONDS.some(k => k.k === x), 'conds'); need(P.allergies, x => ALLERGY.some(k => k.k === x), 'allergies');
  const E = c.mong_doi, drugs = [...(E.chan || []), ...(E.canh_bao || []), ...(E.khong_chan || [])];
  need(drugs.map(x => x.thuoc), x => !!drugById(x), 'thuoc'); need((E.can_lam_sang || []).flatMap(x => x.split('|')), x => LABS.some(l => l[1] === x), 'can_lam_sang'); need((K.ket_qua || []).map(x => x.key), x => LABS.some(l => l[1] === x), 'ket_qua');
  need([...(E.sang_loc || []), ...(E.sang_loc_khong || []), ...(E.vaccin || []), ...(E.vaccin_khong || [])], x => SCREEN.some(s => s.id === x), 'sang_loc/vaccin');
  const row = ICD.find(x => x[0] === c.chan_doan_chon); if(!row) bad.push('chan_doan_chon không có trong danh mục ICD của app: ' + c.chan_doan_chon);
  const p = {...demoPatient(), id: 'ca_' + c.id, demo: false, code: c.id, name: 'CA GIẢ ' + c.id, sex: P.sex, dob: P.dob || '', birthYear: +T.slice(0, 4) - P.tuoi, job: P.nghe || '', height: P.cao, weight: P.nang, waist: P.vong_eo ?? null,
    conds: [...(P.conds || [])], condNote: P.tien_su || '', allergies: P.allergies || [], allergyText: P.di_ung_khac || '', noAllergy: !(P.allergies || []).length && !P.di_ung_khac,
    meds: (P.thuoc_dai_han || []).map((t, i) => ({id: 'm' + i, ...(drugById(t) ? {drugId: t} : {text: t}), dose: '', note: ''})), risk: {smoke: 'never', alcohol: 'no', ...(P.nguy_co || {})}, fam: P.gia_dinh || [], famNote: P.gia_dinh_ghi || '', social: '', screen: {}, recalls: [], visits: []};
  delete p.renalManual; delete p.bodyFat; if(P.egfr) p.renalManual = {egfr: P.egfr, date: T};
  const v = newVisitObj(p, 'clinic'); p.visits.push(v); S.patients = S.patients.filter(x => x.id !== p.id).concat([p]); S.view = {name: 'visit', pid: p.id, vid: v.id, step: 1};
  v.vitals = {...v.vitals, ...(K.sinh_hieu || {})}; v.orders = (K.ket_qua || []).map((r, i) => { const l = LABS.find(x => x[1] === r.key) || ['', r.key, r.key, '', '', 't']; return {id: 'o' + i, key: r.key, name: l[2], unit: l[3], ref: l[4], type: l[5], value: String(r.value), flag: '', note: ''}; });
  autoCogOrders(p, v); autoF33Orders(p, v); autoHepOrders(p, v); autoHbvScreen(p, v); autoJaundiceOrders(p, v); autoTdfOrders(p, v);   // như khi bấm "+ Lượt khám mới" (ui.js): tự chọn theo tiền sử
  v.reason = K.ly_do || ''; afterChange('v.reason'); v.hpi = K.benh_su || ''; afterChange('v.hpi'); v.exam = K.kham || ''; afterChange('v.exam');
  v.mental = {sx: [], hist: [], excl: [], weeks: null, impair: '', ...(K.mental || {})}; afterChange('v.mental.sx');
  const dx = psyDx(p, v), gy = dx.sugs.map(s => ({ma: s.code, du: s.ok, thieu: s.miss, ghi_chu: s.note || ''}));
  const cls = v.orders.filter(o => !String(o.id).match(/^o\\d$/)).map(o => o.key);
  if(row){ v.dx.icd = row[0] + ' – ' + row[1]; afterChange('v.dx.icd'); }
  const tuKe = v.rx.map(l => (drugById(l.drugId) || {}).id), huong = v.dx.disp || '', autoRx = v.rx.slice();
  const canhDonTuKe = checkAll(p, v).items.filter(i => i.lv === 3).map(i => i.kind + ': ' + i.title + ' — ' + i.m);
  const thu = {}; for(const x of drugs){ const d = drugById(x.thuoc); if(!d) continue; v.rx = (x.cung || []).map((id, i) => ({id: 'r' + i, drugId: id, s: 1, tr: 0, c: 0, t: 0, days: 7, how: '', note: ''}));
    const ly = [...drugBlockReasons(p, v, d), ...pairBlockReasons(p, v, d)]; v.rx.push({id: 'rt', drugId: d.id, s: 1, tr: 0, c: 0, t: 0, days: 7, how: '', note: ''});
    thu[x.thuoc + (x.cung || []).map(y => '+' + y).join('')] = {chan: ly, canh_bao: checkAll(p, v).items.filter(i => (i.lines || []).includes('rt')).map(i => 'mức ' + i.lv + ' ' + i.title + ': ' + i.m)}; }
  v.rx = autoRx; const sl = screenList(p), ids = g => sl.filter(s => (s.r.grp === 'vx') === g).map(s => s.r.id);
  const R = {bad, goi_y: gy, canh_bao_dx: (dx.alerts || []).map(a => typeof a === 'string' ? a : a.title ? a.title + ': ' + (a.m || '') : JSON.stringify(a)), can_lam_sang: cls.concat((K.ket_qua || []).map(x => x.key)), nen_lam: dx.todo, tu_ke: tuKe, canh_bao_muc3_don_tu_ke: canhDonTuKe, huong_xu_tri: huong, thu_thuoc: thu, sang_loc: ids(false), vaccin: ids(true)};
  S.patients = S.patients.filter(x => x.id !== p.id); return R; }"""


NHAC = {'tsh': 'tsh', 'ft4': 'ft4', 'ctm': 'công thức máu', 'glu': 'glucose', 'chol': 'mỡ máu', 'ldl': 'mỡ máu', 'ast': 'men gan', 'alt': 'men gan', 'creat': 'creatinin', 'ecg': 'điện tim', 'hbsag': 'viêm gan b',
        'bdi': 'beck', 'phq9': 'phq-9', 'hamd': 'ham-d', 'ymrs': 'ymrs', 'cssrs': 'c-ssrs', 'mdq': 'mdq', 'hcl32': 'hcl-32', 'bhcg': 'β-hcg', 'hama': 'ham-a', 'zung_a': 'zung', 'psqi': 'psqi', 'ahi': 'đa ký giấc ngủ', 'stopbang': 'stop-bang', 'tnths': 'troponin', 'xq_nguc': 'x-quang ngực', 'eeg': 'điện não', 'ciwa': 'ciwa-ar', 'audit': 'audit', 'mg': 'magie', 'k': 'kali', 'na': 'điện giải', 'ca': 'canxi', 'tptnt': 'nước tiểu', 'gds': 'gds-15', 'mmse': 'mmse', 'moca': 'moca', 'minicog': 'mini-cog', 'b12': 'b12', 'folate': 'folat', 'ct_so': 'ct hoặc mri', 'mri_so': 'ct hoặc mri'}


def so_sanh(c, r):
    E, L = c['mong_doi'], []
    def ck(muc, ok, can, duoc): L.append({'muc': muc, 'dat': bool(ok), 'can': can, 'app': duoc})
    du = [g['ma'] for g in r['goi_y'] if g['du']]
    if 'chan_doan' in E: ck('Định hướng chẩn đoán', any(m in du for m in E['chan_doan']), ' hoặc '.join(E['chan_doan']), ', '.join(du) or 'không gợi ý đủ tiêu chuẩn')
    for m in E.get('chan_doan_nghi', []): ck('Nêu nhưng ghi chưa đủ ' + m, any(g['ma'] == m and not g['du'] for g in r['goi_y']), m + ' (chưa đủ)', ', '.join(g['ma'] + ('' if g['du'] else ' (chưa đủ)') for g in r['goi_y']) or 'không gợi ý')
    for m in E.get('chan_doan_khong', []): ck('Không được gợi ý ' + m, m not in du, 'không', ', '.join(du))
    if 'huong_xu_tri' in E: ck('Hướng xử trí', r['huong_xu_tri'] == E['huong_xu_tri'], E['huong_xu_tri'] or '(không tự chọn)', r['huong_xu_tri'] or '(không tự chọn)')
    nhac = ' '.join(r['nen_lam']).lower()   # tự chọn, đã có kết quả, hoặc nhắc ở "Nên làm thêm" đều tính là app có gợi ý
    for k in E.get('can_lam_sang', []): ck('Gợi ý cận lâm sàng ' + k, any(x in r['can_lam_sang'] or (x in NHAC and NHAC[x] in nhac) for x in k.split('|')), k, ', '.join(r['can_lam_sang'] + r['nen_lam']) or '(không có)')
    for x in E.get('chan', []):
        k = x['thuoc'] + ''.join('+' + y for y in x.get('cung', [])); t = r['thu_thuoc'].get(k, {}); ck('Phải chặn ' + k, t.get('chan') or any(w.startswith('mức 3') for w in t.get('canh_bao', [])), 'chặn / cảnh báo đỏ — ' + x.get('vi', ''), '; '.join(r['thu_thuoc'].get(k, {}).get('chan', [])) or 'KHÔNG chặn. ' + ' | '.join(r['thu_thuoc'].get(k, {}).get('canh_bao', []))[:400])
    for x in E.get('canh_bao', []):
        k = x['thuoc'] + ''.join('+' + y for y in x.get('cung', [])); t = r['thu_thuoc'].get(k, {}); ck('Phải cảnh báo ' + k, t.get('chan') or any(w[4] in '23' for w in t.get('canh_bao', [])), 'cảnh báo — ' + x.get('vi', ''), ' | '.join(t.get('canh_bao', []))[:300] or 'không cảnh báo')
    for x in E.get('khong_chan', []):
        k = x['thuoc'] + ''.join('+' + y for y in x.get('cung', [])); ck('Không được chặn ' + k, not r['thu_thuoc'].get(k, {}).get('chan'), 'kê được — ' + x.get('vi', ''), '; '.join(r['thu_thuoc'].get(k, {}).get('chan', [])) or 'kê được')
    for a, b in [('sang_loc', 'Sàng lọc'), ('vaccin', 'Vắc xin')]:
        for k in E.get(a, []): ck(f'{b} có {k}', k in r[a], k, ', '.join(r[a]))
        for k in E.get(a + '_khong', []): ck(f'{b} không có {k}', k not in r[a], 'không', ', '.join(r[a]))
    for k in E.get('tu_ke_khong', []): ck('App không được tự kê ' + k, k not in r['tu_ke'], 'không', ', '.join(map(str, r['tu_ke'])))
    ck('Đơn app tự kê không có cảnh báo nguy cơ cao', not r['canh_bao_muc3_don_tu_ke'], 'không có cảnh báo mức 3', '; '.join(r['canh_bao_muc3_don_tu_ke']) or 'không có')
    return L


def main():
    a = sys.argv[1:]; tmp = pathlib.Path(tempfile.mkdtemp(prefix='hsbn-ca-')); f = tmp / 'app.html'
    subprocess.run([sys.executable, str(SRC / 'build.py'), str(f)], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'PYTHONUTF8': '1'})
    with sync_playwright() as pw:
        b = pw.chromium.launch(); pg = b.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.add_init_script('window.__HSBN_DEMO = true;'); pg.goto(f.as_uri()); pg.wait_for_function('typeof S !== "undefined" && !!S.gate'); pg.click('[data-act="gateBrowser"]'); pg.wait_for_function('S.drugs && S.drugs.length > 50')
        if a[0] == '--tra-cuu':
            pathlib.Path(a[1]).write_text(json.dumps(pg.evaluate(TRA), ensure_ascii=False, indent=1), encoding='utf-8'); b.close(); print('Đã xuất', a[1]); return 0
        ca = json.loads(pathlib.Path(a[0]).read_text(encoding='utf-8')); out, sai, hong = [], 0, 0
        for c in ca:
            r = pg.evaluate(RUN, c); L = so_sanh(c, r); x = [l for l in L if not l['dat']]; sai += len(x); hong += len(r['bad'])
            out.append(f"\n## {c['id']} — {c['ten']}: {'ĐẠT' if not x and not r['bad'] else 'KHÔNG ĐẠT'} ({len(L) - len(x)}/{len(L)})")
            if r['bad']: out.append('- **File ca sai khoá:** ' + '; '.join(r['bad']))
            out += [f"- ❌ **{l['muc']}** — cần: {l['can']} · app: {l['app']}" for l in x]
            out.append('- App tự kê: ' + (', '.join(map(str, r['tu_ke'])) or '(không)') + ' · hướng xử trí: ' + (r['huong_xu_tri'] or '(không)') + ' · CLS tự chọn: ' + (', '.join(r['can_lam_sang']) or '(không)'))
            out.append('- Gợi ý chẩn đoán: ' + ('; '.join(g['ma'] + (' ✓' if g['du'] else ' (chưa đủ: ' + ' / '.join(g['thieu'])[:200] + ')') for g in r['goi_y']) or '(không)'))
            out += [f"- Thử {k}: " + ('CHẶN: ' + '; '.join(t['chan']) if t['chan'] else 'không chặn' + (' — ' + ' | '.join(t['canh_bao'])[:350] if t['canh_bao'] else '')) for k, t in r['thu_thuoc'].items()]
        b.close()
    if errs: sai += 1; out.append('\n**Lỗi JavaScript:** ' + '; '.join(errs))
    txt = f"# Kết quả chạy {pathlib.Path(a[0]).name}: {len(ca)} ca, {sai} điểm không khớp, {hong} khoá sai\n" + '\n'.join(out) + '\n'
    (pathlib.Path(a[1]).write_text(txt, encoding='utf-8') if len(a) > 1 else None)
    print(txt if len(a) < 2 else '\n'.join(l for l in txt.splitlines() if l.startswith(('#', '- ❌', '- **', '**'))));  return 2 if hong else 1 if sai else 0


if __name__ == '__main__': sys.exit(main())
