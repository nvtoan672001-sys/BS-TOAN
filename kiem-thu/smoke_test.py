"""Kiểm thử nhanh toàn bộ luồng chính bằng trình duyệt thật (Chromium headless).

Cài một lần:   pip install playwright  &&  python -m playwright install chromium
Chạy:          python kiem-thu/smoke_test.py          (từ thư mục ma-nguon)

Script tự build app ra thư mục tạm, chạy web server cục bộ, và thay cửa sổ "chọn thư mục"
(showDirectoryPicker) bằng thư mục ảo OPFS của trình duyệt — nên KHÔNG đụng tới dữ liệu thật.
Mọi lỗi JavaScript trên trang hoặc kết quả sai đều làm script dừng với AssertionError.
"""
import json, pathlib, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent
TMP = pathlib.Path(tempfile.mkdtemp(prefix='hsbn-test-'))
PORT = 8799
URL = f'http://localhost:{PORT}/app.html'

# showDirectoryPicker giả: trả về thư mục "BS-TOAN" trong OPFS (Origin Private File System)
FAKE_PICKER = """window.showDirectoryPicker = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle('BS-TOAN', {create: true});"""
LIST = """async () => { const out = []; async function walk(d, pre){ for await (const [n, h] of d.entries()){
  if(h.kind === 'directory') await walk(h, pre + n + '/'); else out.push(pre + n); } }
  await walk(await navigator.storage.getDirectory(), ''); return out.sort(); }"""
READ = """async (path) => { let d = await navigator.storage.getDirectory(); const parts = path.split('/');
  for(const p of parts.slice(0, -1)) d = await d.getDirectoryHandle(p);
  return await (await (await d.getFileHandle(parts.at(-1))).getFile()).text(); }"""


def main():
    subprocess.run([sys.executable, str(SRC / 'build.py'), str(TMP / 'app.html')], check=True)
    (TMP / 'ket-qua.pdf').write_bytes(b'%PDF-1.4 smoke test')
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(TMP)],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    errs = []
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx = b.new_context(viewport={'width': 1280, 'height': 850})
            ctx.add_init_script(FAKE_PICKER)
            ctx.add_init_script('window.__HSBN_DEMO = true;')   # ca mẫu chỉ bật trong kiểm thử (bác sĩ bỏ ca mẫu 2026-11-14)
            # giả lập trình duyệt chưa cấp quyền khi mở lại (bật bằng sessionStorage.fakePrompt)
            ctx.add_init_script("""{ const P = FileSystemHandle.prototype; window.__qp = P.queryPermission; window.__rp = P.requestPermission;
              if(sessionStorage.getItem('fakePrompt')){ P.queryPermission = async () => 'prompt'; P.requestPermission = async () => 'granted'; } }""")
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('dialog', lambda d: d.accept())          # tự bấm OK mọi confirm()

            # 1. Lần đầu mở: màn hình chọn nơi lưu
            pg.goto(URL); pg.wait_for_function('typeof S !== "undefined" && !!S.gate', timeout=10000)
            assert pg.evaluate('S.gate && S.gate.kind') == 'setup', 'phải hiện màn hình chọn thư mục'

            # 1b. Trình duyệt chặn cửa sổ chọn thư mục (Opera, Cốc Cốc) -> phải báo, không im lặng
            msgs = []
            pg.on('dialog', lambda d: msgs.append(d.message))
            pg.evaluate("""() => { window.__sdp = window.showDirectoryPicker;
                window.showDirectoryPicker = () => Promise.reject(new DOMException('blocked', 'AbortError')); }""")
            pg.click('[data-act="gatePick"]'); pg.wait_for_timeout(300)
            assert any('Chrome hoặc Edge' in m for m in msgs), msgs
            pg.evaluate('() => { window.showDirectoryPicker = window.__sdp; }')
            assert pg.evaluate('S.gate && S.gate.kind') == 'setup'

            # 2. Tạm dùng trình duyệt, thêm 1 bệnh nhân, rồi chuyển sang thư mục -> dữ liệu được chép sang
            pg.click('[data-act="gateBrowser"]'); pg.wait_for_timeout(500)
            assert pg.evaluate('Store.mode') == 'idb'
            pg.evaluate("""async () => { const p = {...demoPatient(), id: 'p_test1', demo: false, code: 'BN0002', name: 'Trần Thị Bình'};
                           S.patients.push(p); await Store.put('patients', p); render(); }""")
            pg.click('.banner [data-act="dirPick"]'); pg.wait_for_timeout(1500)
            assert pg.evaluate('Store.mode') == 'dir'
            files = pg.evaluate(LIST)
            for need in ['BS-TOAN/du-lieu/cai-dat.json', 'BS-TOAN/du-lieu/danh-muc-thuoc.json',
                         'BS-TOAN/du-lieu/mau-tu-van.json', 'BS-TOAN/du-lieu/DOC-TRUOC.txt']:
                assert need in files, f'thiếu {need}'
            assert any(f.startswith('BS-TOAN/du-lieu/benh-nhan/tran-thi-binh_') for f in files)
            assert any(f.startswith('BS-TOAN/du-lieu/sao-luu/sao-luu-') for f in files)

            # 3. Sửa hồ sơ -> file đổi tên theo tên mới và nội dung cập nhật
            pg.evaluate("go({name: 'patient', pid: 'p_test1'})")
            pg.evaluate("() => { const p = curP(); p.phone = '0988 000 111'; p.name = 'Trần Thị Bình An'; savePatient(p); }")
            pg.wait_for_timeout(1200)
            pf = [f for f in pg.evaluate(LIST) if '/benh-nhan/tran-thi-binh' in f]
            assert len(pf) == 1 and 'tran-thi-binh-an_' in pf[0], pf
            assert json.loads(pg.evaluate(READ, pf[0]))['phone'] == '0988 000 111'
            # 3a. Ô "Tuổi" ở hồ sơ nền: nhập 45 -> birthYear = năm nay − 45
            pg.evaluate("go({name: 'patient', pid: 'p_test1', tab: 'profile'})"); pg.wait_for_timeout(300)
            dob0 = pg.evaluate("() => curP().dob || ''"); pg.evaluate("() => { curP().dob = ''; renderMain(true); }"); pg.wait_for_timeout(200)
            pg.fill('input[data-b="p.birthYear"][data-t="age"]', '45'); pg.wait_for_timeout(200)
            assert pg.evaluate("() => curP().birthYear") == pg.evaluate("() => Number(todayISO().slice(0, 4)) - 45"), 'ô Tuổi phải lưu thành năm sinh'
            pg.evaluate("(d) => { curP().dob = d; }", dob0)
            # 3a2. Ô "Tiền sử gia đình" nằm ngay dưới ô tiền sử bệnh (cùng thẻ Bệnh nền, tiền sử) và lưu vào p.famNote
            assert pg.evaluate("() => { const a = document.querySelector('[data-b=\"p.condNote\"]'), b = document.querySelector('[data-b=\"p.famNote\"]'); return !!a && !!b && a.closest('.card') === b.closest('.card') && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }"), 'ô tiền sử gia đình phải ngay dưới ô tiền sử bệnh'
            pg.fill('textarea[data-b="p.famNote"]', 'Mẹ trầm cảm'); pg.wait_for_timeout(200)
            assert pg.evaluate("() => curP().famNote") == 'Mẹ trầm cảm'
            # 3b. Nhân trắc: ô InBody (body fat %, lean mass kg) lưu vào hồ sơ
            pg.evaluate("go({name: 'patient', pid: 'p_test1', tab: 'profile'})"); pg.wait_for_timeout(300)
            pg.fill('input[data-b="p.bodyFat"]', '28.5'); pg.fill('input[data-b="p.leanMass"]', '52'); pg.wait_for_timeout(200)
            assert pg.evaluate("[curP().bodyFat, curP().leanMass]") == [28.5, 52], 'ô InBody phải lưu số vào hồ sơ'

            # 4. Đính kèm file -> nằm trong tep-dinh-kem và đọc lại được
            pg.evaluate("go({name: 'visit', pid: 'p_test1', vid: 'v_demo_now', step: 2})"); pg.wait_for_timeout(300)
            pg.set_input_files('#fileUp', str(TMP / 'ket-qua.pdf')); pg.wait_for_timeout(1200)
            assert any('/tep-dinh-kem/' in f and f.endswith('__ket-qua.pdf') for f in pg.evaluate(LIST))
            got = pg.evaluate("async () => (await Store.get('files', curV().files[0].id)).data.slice(0, 20)")
            assert got.startswith('data:'), got

            # 5. Tải lại trang -> tự mở lại thư mục, dữ liệu còn nguyên
            pg.reload(); pg.wait_for_timeout(1500)
            assert pg.evaluate('Store.mode') == 'dir' and not pg.evaluate('S.gate')
            assert 'Trần Thị Bình An' in pg.evaluate('S.patients.map(p => p.name)')

            # 5b. Mở lại khi trình duyệt chưa cấp quyền thư mục -> vào giao diện ngay bằng bản sao,
            #     thay đổi giữ tạm, lần bấm đầu tiên xin quyền và ghi vào thư mục
            pg.evaluate("sessionStorage.setItem('fakePrompt', '1')")
            pg.reload(); pg.wait_for_function('typeof S !== "undefined" && (S.gate || S.pendingDir || Store.mode === "dir")', timeout=10000)
            pg.wait_for_timeout(500)
            assert pg.evaluate('!!S.pendingDir && !S.gate && Store.mode !== "dir"'), pg.evaluate('[!!S.pendingDir, S.gate && S.gate.kind, Store.mode]')
            assert 'Trần Thị Bình An' in pg.evaluate('S.patients.map(p => p.name)'), 'bản sao phải có dữ liệu'
            assert 'kết nối' in pg.inner_text('#savest')
            pg.evaluate("() => { const p = S.patients.find(x => x.id === 'p_test1'); p.phone = '0909 111 222'; savePatient(p); }")
            pg.wait_for_timeout(700)
            pf = [f for f in pg.evaluate(LIST) if '/benh-nhan/tran-thi-binh-an_' in f][0]
            assert json.loads(pg.evaluate(READ, pf))['phone'] == '0988 000 111', 'chưa kết nối thì chưa được ghi vào thư mục'
            assert pg.evaluate('Store.pend.size') >= 1
            pg.mouse.click(640, 600); pg.wait_for_timeout(1500)   # lần bấm đầu tiên -> xin quyền -> đồng bộ
            assert pg.evaluate('Store.mode === "dir" && !S.pendingDir'), 'phải kết nối thư mục sau lần bấm đầu tiên'
            assert json.loads(pg.evaluate(READ, pf))['phone'] == '0909 111 222', 'thay đổi lúc chưa kết nối phải được ghi vào thư mục'
            pg.evaluate("() => { sessionStorage.removeItem('fakePrompt'); const P = FileSystemHandle.prototype; P.queryPermission = window.__qp; P.requestPermission = window.__rp; }")

            # 6. Kê đơn: thêm ibuprofen cho BN đang dùng Sintrom -> phải có cảnh báo mức 3
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(300)
            ibu = pg.evaluate("S.drugs.find(d => /ibuprofen/i.test(d.n)).id")
            pg.evaluate(f"addRx('{ibu}')"); pg.wait_for_timeout(300)
            assert pg.evaluate("checkAll(curP(), curV()).items.some(w => w.lv === 3 && /xuất huyết/i.test(w.m))")
            pg.evaluate("() => { const v = curV(); v.rx = v.rx.filter(l => l.drugId !== '%s'); savePatient(curP()); }" % ibu)

            # 6a. Trình duyệt trả về khác 'granted' dù đã bấm Cho phép (Cốc Cốc, file://) -> vẫn mở được nếu ghi thử được
            assert pg.evaluate("""async () => { const P = FileSystemHandle.prototype, q = P.queryPermission, r = P.requestPermission;
                P.queryPermission = async () => 'prompt'; P.requestPermission = async () => 'prompt';
                try { return await dirPerm(Store.dir.root, true); } finally { P.queryPermission = q; P.requestPermission = r; } }""")
            assert '.kiem-tra-quyen' not in ' '.join(pg.evaluate(LIST)), 'file ghi thử phải được xoá'

            # 6b. Thuốc mẫu bổ sung (Gaviscon): có trong danh mục, chỉ thêm một lần, không thêm lại khi BS đã xoá
            CNT = "S.drugs.filter(d => d.id === 'gavis10').length"
            DISK = "async () => JSON.parse(await (%s)('BS-TOAN/du-lieu/danh-muc-thuoc.json')).filter(d => d.id === 'gavis10').length" % READ
            assert pg.evaluate(CNT) == 1 and pg.evaluate(DISK) == 1, 'Gaviscon phải có đúng 1 lần sau khi khởi tạo'
            assert pg.evaluate("S.drugs.find(d => d.id === 'gavis10').g") == 'acid'
            pg.evaluate("""async () => { await Store.del('drugs', 'gavis10'); delete S.settings.seedAdded; await saveSettings(); await loadAll(); await loadAll(); }""")
            pg.wait_for_timeout(800)
            assert pg.evaluate(CNT) == 1 and pg.evaluate(DISK) == 1, 'Gaviscon phải được thêm đúng 1 lần cho dữ liệu cũ'
            assert pg.evaluate("S.settings.seedAdded.filter(x => x === 'gavis10').length") == 1
            pg.evaluate("""async () => { const d = S.drugs.find(d => d.id === 'gavis10'); d.p = 7777; await Store.put('drugs', d); await loadAll(); }""")
            assert pg.evaluate("S.drugs.find(d => d.id === 'gavis10').p") == 7777
            pg.evaluate("async () => { await Store.del('drugs', 'gavis10'); await loadAll(); }"); pg.wait_for_timeout(800)
            assert pg.evaluate(CNT) == 0 and pg.evaluate(DISK) == 0, 'Gaviscon đã xoá không được tự thêm lại'

            # 6d. Thuốc tâm thần BYT 2020: có trong danh mục, tương tác và bệnh nền được cảnh báo
            assert pg.evaluate("['olan10n','valp500n','lamo50n','carba200n','fluox20n','arip10n','done5n'].every(id => S.drugs.some(d => d.id === id))")
            CHK = """(ids) => { const p = curP(), v = curV(); const lines = ids.map((id, i) => ({line: {id: 'x' + i}, drug: drugById(id)}));
                       return checkAll(p, v, lines).items.filter(w => w.lines.length >= 1).map(w => w.lv + '|' + w.m); }"""
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(200)
            assert any(x.startswith('2|') and 'lamotrigin' in x for x in pg.evaluate(CHK, ['valp500n', 'lamo50n'])), 'valproat + lamotrigin: DTQG ghi hiệu chỉnh liều — mức 2'
            assert any('CYP2D6' in x for x in pg.evaluate(CHK, ['fluox20n', 'arip10n'])), 'fluoxetin + aripiprazol phải cảnh báo CYP2D6'
            assert any(x.startswith('2|') and 'carbamazepin' in x for x in pg.evaluate(CHK, ['carba200n', 'clari500'])), 'carbamazepin + clarithromycin: DTQG ghi chỉnh liều — mức 2'
            assert any('an thần' in x for x in pg.evaluate(CHK, ['alpra05n', 'zopi7n'])), 'hai thuốc an thần phải cảnh báo'
            assert any('cholinergic' in x for x in pg.evaluate(CHK, ['done5n', 'parox20n'])), 'donepezil + paroxetin phải cảnh báo đối kháng'
            assert any(x.startswith('3|') and 'serotonin' in x for x in pg.evaluate(CHK, ['seleg5', 'sert50'])), 'selegilin + sertralin phải cảnh báo mức 3'
            assert any('chảy máu' in x for x in pg.evaluate(CHK, ['omega1000', 'aceno4'])), 'omega-3 + kháng đông phải cảnh báo'
            r = pg.evaluate("""() => { const p = curP(), c = p.conds; p.conds = c.concat(['dementia']);
                       const out = checkAll(p, curV(), [{line: {id: 'y'}, drug: drugById('olan10n')}]).items.some(w => w.lv === 3 && /đột quỵ/.test(w.m)); p.conds = c; return out; }""")
            assert r, 'olanzapin ở bệnh nhân sa sút trí tuệ phải cảnh báo mức 3'

            # 6e. Đơn thuốc: chọn nhóm -> ô tên thuốc chỉ hiện thuốc của nhóm đó
            pg.select_option('#cmpG', 'neuro'); pg.wait_for_timeout(300)
            ids = pg.eval_on_selector_all('#dres .it', 'els => els.map(e => e.dataset.id)')
            assert len(ids) >= 40 and pg.evaluate("(ids) => ids.every(id => drugById(id).g === 'neuro')", ids), ids
            pg.fill('#dq', 'omep'); pg.wait_for_timeout(200)
            assert pg.eval_on_selector_all('#dres .it', 'els => els.length') == 0, 'thuốc tiêu hoá không được hiện khi đang chọn nhóm tâm thần'
            pg.select_option('#cmpG', 'acid'); pg.wait_for_timeout(300)
            pg.fill('#dq', ''); pg.click('#dq'); pg.wait_for_timeout(200)
            ids = pg.eval_on_selector_all('#dres .it', 'els => els.map(e => e.dataset.id)')
            assert 'omep20n' in ids and pg.evaluate("(ids) => ids.every(id => drugById(id).g === 'acid')", ids), ids
            pg.select_option('#cmpG', ''); pg.wait_for_timeout(200)
            pg.fill('#dq', 'sert'); pg.wait_for_timeout(200)
            assert 'sert50' in pg.eval_on_selector_all('#dres .it', 'els => els.map(e => e.dataset.id)')
            pg.fill('#dq', '')

            # 6f. Cập nhật nội dung lâm sàng thuốc mẫu (đợt Stahl) một lần, giữ giá bác sĩ đã sửa
            r = pg.evaluate("""async () => { const d = S.drugs.find(x => x.id === 'tiane12'); d.p = 9999; delete d.preg; d.warn = 'cũ';
                await Store.put('drugs', d); S.settings.seedUpdated = []; await saveSettings(); await loadAll();
                const e = S.drugs.find(x => x.id === 'tiane12'); return {p: e.p, preg: e.preg && e.preg.lv, warn: e.warn, ver: S.settings.seedUpdated}; }""")
            assert r['p'] == 9999 and r['preg'] == 3 and r['warn'] != 'cũ' and r['ver'] == ['stahl-2026-10', 'moi-2026-10', 'tha-abcd-2026-10-30', 'zolpidem-2026-11-02', 'trazodon-2026-11-02', 'mirtazapin-2026-11-02', 'tca-2026-11-02', 'diazepam-2026-11-02', 'piracetam-2026-11-05', 'donepezil-2026-11-07', 'piracetam400-2026-11-07', 'amitriptylin-2026-11-09', 'alprazolam-bo-05-2026-11-09', 'fluoxetin-bo-20-2026-11-12', 'sertralin-2026-11-12', 'fluvoxamin-2026-11-12', 'venlafaxin-2026-11-12', 'mirtazapin-2026-11-12', 'amitriptylin-luu-y-2026-11-12', 'valproat-2026-11-12', 'olanzapin-2026-11-12', 'quetiapin-2026-11-12', 'risperidon-luu-y-2026-11-12', 'sulpirid-2026-11-12', 'sulpirid-than-2026-11-12', 'escitalopram-2026-11-14', 'paroxetin-2026-11-14', 'duloxetin-2026-11-14', 'propranolol-2026-11-14', 'diazepam-bo-2026-11-15', 'pregabalin-2026-11-15', 'hydroxyzin-2026-11-15', 'etifoxin-bo-2026-11-15', 'zopiclon-2026-11-15', 'melatonin-2026-11-15', 'zolpidem-2026-11-15', 'zaleplon-2026-11-15', 'sildenafil-2026-11-15', 'trazodon-2026-11-16', 'lamotrigin-2026-11-16', 'oseltamivir-2026-11-29', 'molnupiravir-2026-11-30', 'molnupiravir-2026-11-30b', 'aciclovir-2026-11-30', 'vitamin-a-2026-12-06', 'aciclovir-2026-12-06', 'tuong-tac-tam-than-2026-11-09', 'lercanidipin-cyp3a4-2026-12-07', 'rosuvastatin-antacid-2026-12-19', 'methylpred-loang-xuong-2026-12-09'], r
            assert pg.evaluate("S.drugs.find(x => x.id === 'quet100n').lact.lv") == 1, 'quetiapin cho con bú phải theo LactMed (mức lưu ý)'
            # Methylphenidat (bác sĩ đặt 2026-11-05): chặn theo tiền sử; cách dùng chọn sẵn; lưu ý chỉnh liều
            MB = "([id, o]) => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); Object.assign(p, o); v.hpi = ''; v.dx = {icd: '', text: ''}; p.meds = []; return drugBlockReasons(p, v, drugById(id)).join(' | '); }"
            for mid in ['mph5', 'mph18er', 'mph20la']:
                assert pg.evaluate(MB, [mid, {'conds': [], 'condNote': ''}]) == '', (mid, pg.evaluate(MB, [mid, {'conds': [], 'condNote': ''}]))
            for cd, word in [('htn', 'tăng huyết áp'), ('af', 'rối loạn nhịp'), ('epilepsy', 'động kinh'), ('pad', 'bệnh mạch ngoại biên'), ('glaucoma', 'glôcôm')]:
                assert word in pg.evaluate(MB, ['mph5', {'conds': [cd], 'condNote': ''}]), cd
            assert 'tic' in pg.evaluate(MB, ['mph18er', {'conds': [], 'condNote': 'Tic vận động từ 8 tuổi'}])
            assert 'chóng mặt' in pg.evaluate(MB, ['mph20la', {'conds': [], 'condNote': 'Hay chóng mặt'}])
            assert pg.evaluate(MB, ['mph20la', {'conds': [], 'condNote': 'Không chóng mặt, thể tích bình thường'}]) == ''
            assert pg.evaluate("() => ['mph5', 'mph18er', 'mph20la'].map(id => drugById(id).howOpts[0]).join('|')") == 'Dùng mỗi lần 1 viên, ngày 2 lần sau ăn sáng, trưa|Dùng mỗi lần 1 viên, nuốt nguyên viên, không nhai, ngày 1 lần sau ăn sáng, không dùng tối do mất ngủ|Dùng mỗi lần 1 viên, ngày 1 lần sau ăn sáng'
            r = pg.evaluate("() => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); p.conds = []; p.condNote = ''; p.meds = []; v.dx = {icd: '', text: ''}; v.rx = [{id: 'r_mph', drugId: 'mph18er', name: 'Concerta', dose: [1, 0, 0, 0], days: 30, how: ''}]; return checkAll(p, v).items.map(i => i.kind + ': ' + i.m); }")
            assert any(x.startswith('Liều (quy tắc phòng khám): Tăng 18 mg mỗi tuần') for x in r), r
            assert pg.evaluate("() => drugById('mph18er').dnote.includes('18–72 mg/ngày') && drugById('mph5').dnote === 'Tăng 5–10 mg mỗi tuần, tối đa 60 mg/ngày.'")
            # Tự tích nhập viện (bác sĩ đặt 2026-11-09)
            AD = "(h) => admitReasons({hpi: h}).join(' | ')"
            for h, w in [('Có ý tưởng tự hại', 'tự hại'), ('Tự gây thương tích ở tay', 'tự gây thương tích'), ('Ý định tự sát', 'tự sát'), ('Muốn tự tử', 'tự sát'), ('Kích động về đêm', 'kích động')]:
                assert w in pg.evaluate(AD, h), h
            assert pg.evaluate(AD, 'Không có ý định tự sát') == '' and pg.evaluate(AD, 'Không kích động') == '' and pg.evaluate(AD, 'Đau đầu') == ''
            st = pg.evaluate("""() => { const v = curV(), p = curP(), h0 = v.hpi; const dx0 = JSON.stringify(v.dx || {}), m0 = v.mental; v.mental = {sx: []}; v.dx = Object.assign(v.dx || {}, {disp: 'outpatient', dispManual: false, dispAuto: false});
              v.hpi = 'Có ý tưởng tự sát'; autoRefer(v, p); const a = v.dx.disp; v.mental = {sx: ['psy_delus']}; autoRefer(v, p); const b = v.dx.disp; v.hpi = ''; autoRefer(v, p); const c = v.dx.disp; v.mental = {sx: []}; autoRefer(v, p); const d = v.dx.disp;
              v.dx.dispManual = true; v.dx.disp = 'refer'; v.hpi = 'Kích động'; autoRefer(v, p); const e = v.dx.disp; v.hpi = h0; v.dx = JSON.parse(dx0); v.mental = m0; return [a, b, c, d, e]; }""")
            assert st == ['admit', 'admit', 'refer', 'outpatient', 'refer'], st
            # Chán ăn tâm thần -> nhập viện (bác sĩ đặt 2026-11-09)
            AN = "(o) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], condNote: '', bodyFat: null, weight: 50, height: 160}, o.p || {}), v = {id: 'x', date: '2026-11-09', hpi: o.hpi || '', exam: '', vitals: o.v || {}, orders: o.ord || [], dx: {icd: o.icd === undefined ? 'F50.0 – Chán ăn tâm thần' : o.icd, main: ''}, mental: {sx: []}}; return admitReasons(v, p).join(' | '); }"
            assert pg.evaluate(AN, {}) == '', pg.evaluate(AN, {})
            for o, w in [({'v': {'pulse': 45}}, 'mạch'), ({'v': {'sbp': 85}}, 'HA tâm thu'), ({'v': {'temp': 35.2}}, 'nhiệt độ'), ({'p': {'weight': 30}}, 'BMI'), ({'p': {'bodyFat': 8}}, 'body fat'), ({'hpi': 'Từ chối ăn 3 ngày'}, 'từ chối ăn'), ({'p': {'conds': ['af']}}, 'rối loạn nhịp'), ({'ord': [{'key': 'ecg', 'value': 'Rung nhĩ đáp ứng thất nhanh'}]}, 'rối loạn nhịp')]:
                assert w in pg.evaluate(AN, o), o
            assert pg.evaluate(AN, {'v': {'pulse': 50, 'sbp': 90, 'temp': 35.6}, 'p': {'bodyFat': 10}}) == '', 'đúng ngưỡng chưa tính'
            assert pg.evaluate(AN, {'hpi': 'Không từ chối ăn'}) == ''
            assert pg.evaluate(AN, {'icd': 'F32.1 – x', 'v': {'pulse': 45}}) == '', 'chỉ áp cho chán ăn tâm thần'
            # Ăn vô độ tâm thần -> nhập viện (bác sĩ đặt 2026-11-09)
            BN = lambda o: pg.evaluate(AN, dict({'icd': 'F50.2 – Ăn vô độ tâm thần'}, **o))
            assert BN({}) == '', BN({})
            for o, w in [({'ord': [{'key': 'k', 'value': '3,1'}]}, 'kali'), ({'ord': [{'key': 'cl', 'value': 85}]}, 'clo'), ({'p': {'conds': ['af']}}, 'rối loạn nhịp'), ({'v': {'temp': 35.2}}, 'nhiệt độ'), ({'hpi': 'Có cơn ngất'}, 'ngất'), ({'hpi': 'Nôn liên tục 2 ngày'}, 'nôn liên tục'), ({'hpi': 'Nôn ra máu'}, 'nôn máu'), ({'hpi': 'Nôn máu'}, 'nôn máu'), ({'hpi': 'Có ý định tự sát'}, 'tự sát')]:
                assert w in BN(o), o
            assert BN({'ord': [{'key': 'k', 'value': 3.2}, {'key': 'cl', 'value': 88}], 'v': {'temp': 35.6}}) == '', 'đúng ngưỡng chưa tính'
            assert BN({'hpi': 'Không ngất, không nôn máu'}) == '' and BN({'hpi': 'Khó thở, ngạt mũi'}) == ''
            assert pg.evaluate(AN, {'icd': 'F32.1 – x', 'ord': [{'key': 'k', 'value': 3}]}) == '', 'chỉ áp cho ăn vô độ'
            # Tự tích chuyển tuyến (bác sĩ đặt 2026-11-07)
            RR = "(o) => { const v = JSON.parse(JSON.stringify(curV())); v.mental = {sx: o.sx || []}; v.hpi = o.hpi || ''; v.exam = o.exam || ''; return referReasons(curP(), v).join(' | '); }"
            assert pg.evaluate(RR, {'sx': [], 'hpi': 'Có ý định tự sát'}) == '', 'chưa khám tâm thần thì không gợi ý'
            assert pg.evaluate(RR, {'sx': ['dep_mood']}) == ''
            for h, w in [('Có ý định tự sát', 'tự sát'), ('Hay tự hại', 'tự hại'), ('Có hành vi bạo lực', 'bạo lực'), ('Đe doạ gây hại người khác', 'gây hại người khác'), ('Kích động nặng về đêm', 'kích động nặng'), ('3 ngày nay không ăn uống', 'không ăn uống')]:
                assert w in pg.evaluate(RR, {'sx': ['dep_mood'], 'hpi': h}), h
            _r = pg.evaluate(RR, {'sx': ['dep_mood'], 'hpi': 'Không có ý định tự sát'}); assert _r == '', _r
            for ex, w in [('Thể trạng suy kiệt', 'suy kiệt'), ('Dấu hiệu mất nước (+)', 'mất nước'), ('Rối loạn định hướng thời gian', 'định hướng')]:
                assert w in pg.evaluate(RR, {'sx': ['dep_mood'], 'exam': ex}), ex
            assert pg.evaluate(RR, {'sx': ['dep_mood'], 'exam': 'Dấu hiệu mất nước (-)'}) == ''
            assert pg.evaluate(RR, {'sx': ['dep_mood'], 'exam': 'Không có dấu hiệu mất nước'}) == ''
            assert 'hoang tưởng' in pg.evaluate(RR, {'sx': ['psy_delus']})
            st = pg.evaluate("""() => { const v = curV(), p = curP(); v.mental = {sx: ['psy_halluc']}; v.dx = Object.assign(v.dx || {}, {disp: 'outpatient', dispManual: false, dispAuto: false});
              autoRefer(v, p); const a = v.dx.disp; v.mental.sx = []; autoRefer(v, p); const b = v.dx.disp;
              v.dx.dispManual = true; v.dx.disp = 'admit'; v.mental.sx = ['psy_halluc']; autoRefer(v, p); const c = v.dx.disp;
              v.dx = Object.assign(v.dx, {disp: '', dispManual: false, dispAuto: false}); v.mental = {sx: []}; return [a, b, c]; }""")
            assert st == ['refer', 'outpatient', 'admit'], st
            # Sàng lọc rối loạn nhận thức (bác sĩ đặt 2026-11-06), chu kỳ 6 tháng
            CG = "(o) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], condNote: '', visits: [], dob: ''}, o); const r = screenList(p).find(x => x.r.id === 'cog'); return r ? r.every : 0; }"
            def yob(a): return str(int(pg.evaluate("() => todayISO().slice(0,4)")) - a) + '-01-01'
            assert pg.evaluate(CG, {'dob': yob(70)}) == 0
            assert pg.evaluate(CG, {'dob': yob(70), 'condNote': 'Hay quên, giảm trí nhớ 1 năm'}) == 6
            assert pg.evaluate(CG, {'dob': yob(55), 'condNote': 'Hay quên'}) == 0
            assert pg.evaluate(CG, {'dob': yob(55), 'condNote': 'Đột quỵ nhồi máu não 2024'}) == 6
            assert pg.evaluate(CG, {'dob': yob(50), 'conds': ['parkinson']}) == 6
            assert pg.evaluate(CG, {'dob': yob(50), 'conds': ['diabetes']}) == 6
            assert pg.evaluate(CG, {'dob': yob(62), 'conds': ['depression']}) == 6
            assert pg.evaluate(CG, {'dob': yob(40), 'conds': ['depression']}) == 0
            assert pg.evaluate(CG, {'dob': yob(70), 'conds': ['dementia', 'diabetes']}) == 0
            # Ức chế cholinesterase (bác sĩ đặt 2026-11-07)
            assert pg.evaluate("() => { const d = drugById('mema5'); return d && d.how === '' && d.howOpts[0] === 'Ngày uống 1 viên cùng bữa ăn sáng' && d.dnote.includes('10 mg × 2 lần (liều đích)') && d.dose.join() === '1,0,0,0'; }")
            RB2 = "([id, o]) => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); Object.assign(p, o); v.vitals = {}; v.hpi = ''; v.dx = {icd: '', text: ''}; p.meds = []; return drugBlockReasons(p, v, drugById(id)).join(' | '); }"
            assert pg.evaluate("() => ['cbcl', 'cbcl_tot', 'cbcl_int', 'cbcl_ext'].every(k => LABS.some(x => x[1] === k)) && scaleResult('cbcl_tot', 58).lv === 0 && scaleResult('cbcl_tot', 62).lv === 1 && scaleResult('cbcl_ext', 70).lv === 3")
            # Cận lâm sàng tự chọn khi tiền sử rối loạn nhận thức (bác sĩ đặt 2026-11-07)
            assert pg.evaluate("() => ['adl', 'iadl', 'gds', 'psqi'].every(k => LABS.some(x => x[1] === k)) && scaleResult('adl', 2).lv === 3 && scaleResult('adl', 6).lv === 0")
            CO = """(o) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], condNote: ''}, o.p || {}); p.visits = o.visits || [];
              const v = {id: 'vnew', date: '2026-11-07', orders: [], dx: {}}; p.visits.push(v); const n = autoCogOrders(p, v); return v.orders.map(x => x.key).join(','); }"""
            assert pg.evaluate(CO, {}) == ''
            full = 'ctm,glu,na,k,cl,ast,alt,ure,creat,ldl,hdl,chol,tg,ecg,adl,iadl,gds,psqi'
            assert pg.evaluate(CO, {'p': {'conds': ['dementia']}}) == full
            assert pg.evaluate(CO, {'p': {'condNote': 'Alzheimer 2 năm'}}) == full
            assert pg.evaluate(CO, {'visits': [{'id': 'v1', 'date': '2026-05-01', 'dx': {'icd': 'F06.70 – x'}, 'orders': []}]}) == full
            recent = [{'id': 'v1', 'date': '2026-10-01', 'dx': {'icd': 'F03 – x'}, 'orders': [{'key': 'ldl', 'value': '2,5'}, {'key': 'ecg', 'value': 'Nhịp xoang'}]}]
            assert pg.evaluate(CO, {'visits': recent}) == 'ctm,glu,na,k,cl,ast,alt,ure,creat,hdl,chol,tg,adl,iadl,gds,psqi', pg.evaluate(CO, {'visits': recent})
            # Lời dặn rối loạn hành vi (bác sĩ soạn 2026-11-07)
            assert pg.evaluate("() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_behav'); return t && t.text.startsWith('Tái khám sau 2 tuần') && t.text.split(String.fromCharCode(10)).length === 5 && t.text.includes('Không đánh. Làm điều khác') && ['F91.3', 'F91.2', 'F92.0', 'F63.8'].every(c => ICD.find(r => r[0] === c)[2].includes('behav_dis')) && TPL_ADDED.includes('adv_behav'); }")
            # Lời dặn rối loạn nhận thức (bác sĩ soạn 2026-11-07)
            assert pg.evaluate("() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_cog'); return t && t.text.split(String.fromCharCode(10)).length === 5 && t.text.includes('MIND') && t.text.includes('dán nhãn đồ vật') && t.text.endsWith('người xung quanh.') && ['F00.1', 'F01.9', 'F03', 'F04', 'F05.1', 'F06.70'].every(c => ICD.find(r => r[0] === c)[2].includes('cog_dis')) && TPL_ADDED.includes('adv_cog'); }")
            # Alprazolam: bỏ 0,5 mg, thay 0,25 mg (bác sĩ đặt 2026-11-09)
            assert pg.evaluate("() => ['alpra025n', 'alpra025f'].every(id => { const d = drugById(id); return d && !d.off && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 2 lần sau ăn sáng, tối' && d.dnote.includes('0,25 mg/ngày') && d.p === 0 && d.dose.join() === '1,0,0,1'; })")
            assert pg.evaluate("() => { const n = drugSearch('alprazolam', false).map(d => d.id); return !n.includes('alpra05n') && !n.includes('alpra05f') && n.includes('alpra025n') && !!drugById('alpra05n') && drugById('alpra05n').off === true; }"), 'bản 0,5 mg phải ẩn nhưng đơn cũ vẫn tra được'
            AL = AM_TPL = "(o) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], condNote: '', visits: [], job: '', dob: '', birthYear: Number(todayISO().slice(0, 4)) - 40, risk: {smoke: 'never', alcohol: 'no'}}, o), v = JSON.parse(JSON.stringify(curV())); v.hpi = ''; v.reason = ''; v.vitals = {}; v.dx = {icd: '', text: ''}; v.orders = []; p.meds = []; return drugBlockReasons(p, v, drugById('alpra025n')).join(' | '); }"
            assert pg.evaluate(AL, {}) == '', pg.evaluate(AL, {})
            for cd, w in [('liver', 'xơ gan'), ('glaucoma', 'glôcôm'), ('asthma', 'hen'), ('sexual_dysf', 'tình dục')]:
                assert w in pg.evaluate(AL, {'conds': [cd]}), cd
            assert 'lái xe' in pg.evaluate(AL, {'job': 'Tài xế taxi'})
            # Benzodiazepin chỉ kê < 9 ngày (bác sĩ đặt 2026-11-09)
            r = pg.evaluate("""() => { const v = curV(), p = curP(), f0 = v.plan.followDays, rx0 = v.rx; v.plan.followDays = 30; const a = rxLine(drugById('alpra025n'), v).days, b = rxLine(drugById('sert50'), v).days;
              const l = {id: 'bz1', drugId: 'diaz5', s: 1, tr: 0, c: 0, t: 0, days: 14, how: '', note: ''}; v.rx = [l];
              afterChange('v.rx.#bz1.days'); const c = l.days; l.days = 20; const w = checkAll(p, v).items.some(i => i.lv === 3 && /không kê quá 9 ngày/.test(i.m));
              l.days = 9; afterChange('v.rx.#bz1.days'); const d = l.days; const w2 = checkAll(p, v).items.some(i => /không kê quá 9 ngày/.test(i.m)); const z = isBzd(drugById('zopi7n'));
              v.rx = rx0; v.plan.followDays = f0; return [a, b, c, w, d, w2, z]; }""")
            assert r == [9, 30, 9, True, 9, False, False], r
            # Chặn kê cùng lúc thuốc tâm thần — tương tác mức 3 (bác sĩ đặt 2026-11-09)
            PB2 = "([rx, id, o]) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], meds: []}, o || {}), v = JSON.parse(JSON.stringify(curV())); v.rx = rx.map(x => ({drugId: x})); return pairBlockReasons(p, v, drugById(id)).join(' | '); }"
            assert 'serotonin' in pg.evaluate(PB2, [['seleg5'], 'sert50', {}]), 'selegilin + SSRI phải chặn'
            assert 'liệt ruột' in pg.evaluate(PB2, [['amitri25'], 'olan10n', {}]), 'TCA + kháng cholinergic phải chặn'
            assert 'olanzapin' in pg.evaluate(PB2, [['olan10n'], 'alpra025n', {}]), 'alprazolam + olanzapin phải chặn'
            assert 'zolpidem' in pg.evaluate(PB2, [['zolpi10'], 'fluvo100', {}]), 'zolpidem + fluvoxamin phải chặn'
            assert 'cholinesterase' in pg.evaluate(PB2, [['done5n'], 'riva3', {}])
            assert 'QT' in pg.evaluate(PB2, [['amitri25'], pg.evaluate("() => DRUGS_SEED.find(d => d.hc === 'hydroxyzin').id"), {}])
            assert pg.evaluate(PB2, [['sert50'], 'alpra025n', {}]) == '', 'mức 2 không chặn'
            assert pg.evaluate(PB2, [['valp500n'], 'lamo50n', {}]) == '', 'valproat + lamotrigin không chặn'
            assert pg.evaluate(PB2, [['aceno4'], 'aceno4', {}]) == ''
            assert 'suy tim' in pg.evaluate(PB2, [['fluox20n'], pg.evaluate("() => DRUGS_SEED.find(d => d.hc === 'metoprolol').id"), {'conds': ['heart_failure']}])
            assert pg.evaluate(PB2, [['fluox20n'], pg.evaluate("() => DRUGS_SEED.find(d => d.hc === 'metoprolol').id"), {}]) == '', 'chỉ chặn khi suy tim'
            assert 'serotonin' in pg.evaluate(PB2, [[], 'sert50', {'meds': [{'id': 'm1', 'drugId': 'seleg5'}]}]), 'thuốc dài hạn cũng chặn'
            assert pg.evaluate("() => drugById('amitri25').tags.includes('tca') && TAGS.tca && !!RULES.find(r => r.a === 'tca' && r.b === 'anticholinergic' && r.lv === 3)")
            # Amitriptylin (bác sĩ đặt 2026-11-09)
            AM = "(o) => { const p = Object.assign(JSON.parse(JSON.stringify(curP())), {conds: [], condNote: '', visits: [], job: '', dob: '', birthYear: Number(todayISO().slice(0, 4)) - 40, risk: {smoke: 'never', alcohol: 'no'}}, o), v = JSON.parse(JSON.stringify(curV())); v.hpi = ''; v.reason = ''; v.vitals = {}; v.dx = {icd: '', text: ''}; v.orders = []; p.meds = []; return drugBlockReasons(p, v, drugById('amitri25')).join(' | '); }"
            assert pg.evaluate(AM, {}) == '', pg.evaluate(AM, {})
            for cd, w in [('sexual_dysf', 'tình dục'), ('heart_failure', 'suy tim'), ('liver', 'xơ gan'), ('bipolar', 'lưỡng cực'), ('epilepsy', 'động kinh'), ('af', 'rối loạn nhịp'), ('cvd', 'mạch vành'), ('bph', 'phì đại')]:
                assert w in pg.evaluate(AM, {'conds': [cd]}), cd
            assert 'mang thai' in pg.evaluate(AM, {'conds': ['pregnant'], 'sex': 'Nữ'}) and 'cho con bú' in pg.evaluate(AM, {'conds': ['breastfeeding'], 'sex': 'Nữ'})
            assert 'lái xe' in pg.evaluate(AM, {'job': 'Lái xe tải'})
            assert pg.evaluate(AM, {'birthYear': int(pg.evaluate("() => todayISO().slice(0,4)")) - 10}) != '', '< 12 tuổi phải chặn'
            # 13 thuốc theo Long Châu (2026-11-07)
            NEW13 = ['vinpo5', 'nicer10', 'aminol200', 'sily140', 'boganicf', 'vite400', 'seleg5', 'coq10_30', 'omega1000', 'vitb1_250', 'b12_500', 'folic5', 'vit3b']
            assert pg.evaluate("(ids) => ids.every(id => { const d = drugById(id); return d && d.how === '' && (d.howOpts || []).length === 1 && d.dnote; })", NEW13)
            assert pg.evaluate("() => RULES.some(r => r.a === 'maob' && r.b === 'serotonergic' && r.lv === 3) && TAGS.maob && TAGS.bleed_supp")
            # Cholin alfoscerat 400 mg (bác sĩ đặt 2026-11-07)
            CA = lambda o: pg.evaluate(RB2, ['cholalf400', dict({'conds': [], 'condNote': '', 'visits': []}, **o)])
            assert pg.evaluate("() => { const d = drugById('cholalf400'); return d && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 2 viên sau ăn sáng, tối' && d.dnote.startsWith('Loại 800 mg'); }")
            assert CA({}) == '', CA({})
            for cd in ['asthma', 'af', 'peptic']:
                assert 'cholin alfoscerat' in CA({'conds': [cd]}), cd
            assert 'mang thai' in CA({'conds': ['pregnant'], 'sex': 'Nữ'}) and 'cho con bú' in CA({'conds': ['breastfeeding'], 'sex': 'Nữ'})
            # Risperdal 1 mg (bác sĩ đặt 2026-11-07)
            RS = lambda o: pg.evaluate(RB2, ['risperdal1', dict({'conds': [], 'condNote': '', 'visits': [], 'risk': {'smoke': 'never', 'alcohol': 'no'}}, **o)])
            assert pg.evaluate("() => { const d = drugById('risperdal1'); return d && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 2 lần sau ăn sáng, tối' && d.dnote.startsWith('Khởi đầu 2 mg/ngày'); }")
            assert RS({}) == '', RS({})
            yb = int(pg.evaluate("() => todayISO().slice(0,4)"))
            assert '< 50 kg' in RS({'dob': '', 'birthYear': yb - 15, 'weight': 45})
            assert RS({'dob': '', 'birthYear': yb - 15, 'weight': 55}) == ''
            for note, w in [('Đang điều trị paroxetin 20 mg', 'paroxetin'), ('Dùng furosemid', 'furosemid'), ('Uống tamsulosin vì phì đại tiền liệt tuyến', 'chẹn alpha'), ('Levodopa 250 mg', 'levodopa'), ('Parkinson 3 năm', 'Parkinson'), ('Sa sút trí tuệ thể Lewy', 'Lewy'), ('Bệnh mạch ngoại biên', 'mạch ngoại biên')]:
                assert w in RS({'condNote': note}), note
            for cd, w in [('epilepsy', 'động kinh'), ('sexual_dysf', 'tình dục')]:
                assert w in RS({'conds': [cd]}), cd
            assert 'rượu' in RS({'risk': {'smoke': 'never', 'alcohol': 'some'}})
            assert 'mang thai' in RS({'conds': ['pregnant'], 'sex': 'Nữ'})
            w = pg.evaluate("() => { const p = curP(), o = p.conds; p.conds = ['liver']; const r = checkAll(p, curV(), [{line: {id: 'x'}, drug: drugById('risperdal1')}]).items.some(i => i.title.includes('giảm liều') && i.m.includes('xơ gan')); p.conds = o; return r; }")
            assert w, 'xơ gan phải cảnh báo giảm liều risperidon'
            # Citicolin 200 mg (bác sĩ đặt 2026-11-07)
            CI = lambda o: pg.evaluate(RB2, ['citi200', dict({'conds': [], 'condNote': '', 'visits': []}, **o)])
            assert pg.evaluate("() => { const d = drugById('citi200'); return d && d.how === '' && d.howOpts[0] === 'Mỗi lần uống 1 viên, ngày uống 3 lần sau ăn sáng, trưa, tối' && d.dnote.startsWith('Thời gian điều trị: 9 – 12 tháng'); }")
            assert CI({}) == '', CI({})
            for cd, w in [('ckd', 'thận'), ('liver', 'xơ gan'), ('epilepsy', 'động kinh'), ('depression', 'trầm cảm')]:
                assert w in CI({'conds': [cd]}), cd
            assert 'xơ gan' in CI({'condNote': 'Xơ gan do rượu'}) and 'trầm cảm' in CI({'condNote': 'Trầm cảm 2022'})
            assert CI({'condNote': 'Không động kinh'}) == ''
            # Ginkgo biloba 40 mg (bác sĩ đặt 2026-11-07)
            G = lambda o: pg.evaluate(RB2, ['ginkgo40', dict({'conds': [], 'condNote': '', 'visits': []}, **o)])
            assert pg.evaluate("() => { const d = drugById('ginkgo40'); return d && d.how === '' && d.howOpts[0] === 'Ngày uống 2 viên trong hoặc sau bữa ăn'; }")
            assert G({}) == '', G({})
            assert 'chống đông' in G({'condNote': 'Đang dùng aspirin 81 mg'})
            assert 'chống đông' in G({'condNote': 'Đang uống thuốc chống đông'})
            assert G({'condNote': 'Đã ngừng aspirin'}) == ''
            assert 'tai biến' in G({'condNote': 'Tai biến nhồi máu não cách 2 tuần'})
            assert 'nhồi máu cơ tim' in G({'condNote': 'Nhồi máu cơ tim 20 ngày trước'})
            assert G({'condNote': 'Nhồi máu cơ tim cách 3 tháng'}) == ''
            assert 'tâm thần phân liệt' in G({'condNote': 'Tâm thần phân liệt 5 năm'})
            for cd in ['epilepsy', 'peptic', 'asthma', 'erectile_dysf']:
                assert 'tích' in G({'conds': [cd]}), cd
            assert pg.evaluate("() => CONDS.some(c => c.k === 'erectile_dysf')")
            assert pg.evaluate("() => { const d = drugById('cere10'); return d && d.how === '' && d.howOpts.length === 2 && d.howOpts[1] === 'Tiêm tĩnh mạch chậm 1 ống' && d.u === 'ống' && d.dnote.startsWith('1 liệu trình 10–20 ngày'); }")
            assert pg.evaluate(RB2, ['cere10', {'conds': [], 'condNote': '', 'visits': [], 'renalManual': {'egfr': 90, 'date': '2026-11-01'}}]) == ''
            assert 'động kinh' in pg.evaluate(RB2, ['cere10', {'conds': ['epilepsy'], 'condNote': '', 'visits': [], 'renalManual': {'egfr': 90, 'date': '2026-11-01'}}])
            assert 'động kinh' not in pg.evaluate(RB2, ['cere10', {'conds': [], 'condNote': 'Động kinh', 'visits': [], 'renalManual': {'egfr': 90, 'date': '2026-11-01'}}]), 'chỉ ô tích'
            assert 'MLCT' in pg.evaluate(RB2, ['cere10', {'conds': [], 'condNote': '', 'visits': [], 'renalManual': {'egfr': 50, 'date': '2026-11-01'}}])
            assert 'MLCT' in pg.evaluate(RB2, ['mema5', {'conds': [], 'condNote': '', 'visits': [], 'renalManual': {'egfr': 45, 'date': '2026-11-01'}}])
            assert 'MLCT' not in pg.evaluate(RB2, ['mema5', {'conds': [], 'condNote': '', 'visits': [], 'renalManual': {'egfr': 75, 'date': '2026-11-01'}}])
            assert pg.evaluate("() => { const d = drugById('gala4'); return d && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 2 viên buổi sáng, tối cùng bữa ăn' && d.dnote.endsWith('Dừng thuốc không cần giảm dần.') && d.dose.join() === '1,0,1,0' && d.tags.includes('ache_inh'); }")
            assert 'cholinesterase' in pg.evaluate(MB, ['gala4', {'conds': ['epilepsy'], 'condNote': ''}])
            assert pg.evaluate("() => { const d = drugById('riva15'); return d && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 2 viên buổi sáng, tối sau ăn' && d.dnote.includes('12 mg/ngày') && d.dose.join() === '1,0,1,0'; }")
            RB = "([id, o]) => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); Object.assign(p, o); v.vitals = {}; v.hpi = ''; v.dx = {icd: '', text: ''}; p.meds = []; return drugBlockReasons(p, v, drugById(id)).join(' | '); }"
            assert 'BMI' in pg.evaluate(RB, ['riva15', {'conds': [], 'condNote': '', 'weight': 45, 'height': 160}])
            assert 'BMI' not in pg.evaluate(RB, ['riva3', {'conds': [], 'condNote': '', 'weight': 45, 'height': 160}])
            assert 'BMI' not in pg.evaluate(RB, ['riva15', {'conds': [], 'condNote': '', 'weight': 60, 'height': 160}])
            assert pg.evaluate("() => ['done5n', 'done5f'].every(id => { const d = drugById(id); return d.how === '' && d.howOpts[0].startsWith('Ngày uống 1 viên buổi tối sau ăn') && d.dnote.includes('23 mg') && d.dnote.endsWith('hội chứng cai.'); })")
            for mid in ['done5n', 'riva3', 'gala8']:
                _r = pg.evaluate(MB, [mid, {'conds': [], 'condNote': ''}]); assert 'cholinesterase' not in _r, (mid, _r)
            for cd in ['depression', 'asthma', 'vestibular', 'af', 'peptic', 'epilepsy']:
                assert 'cholinesterase' in pg.evaluate(MB, ['done5n', {'conds': [cd], 'condNote': ''}]), cd
            assert 'cholinesterase' not in pg.evaluate(MB, ['riva3', {'conds': [], 'condNote': 'Trầm cảm 2020'}]), 'chỉ xét ô tích'
            # Atomoxetin (bác sĩ đặt 2026-11-05)
            assert pg.evaluate("() => CONDS.some(c => c.k === 'malnutrition')"), 'thiếu ô suy dinh dưỡng'
            assert pg.evaluate(MB, ['atomox', {'conds': [], 'condNote': ''}]) == ''
            for cd, word in [('glaucoma', 'glôcôm'), ('htn', 'tăng huyết áp'), ('af', 'rối loạn nhịp'), ('malnutrition', 'suy dinh dưỡng'), ('bph', 'phì đại tiền liệt tuyến'), ('vestibular', 'rối loạn tiền đình')]:
                assert word in pg.evaluate(MB, ['atomox', {'conds': [cd], 'condNote': ''}]), cd
            assert 'u tuỷ thượng thận' in pg.evaluate(MB, ['atomox', {'conds': [], 'condNote': 'U tủy thượng thận đã mổ'}])
            assert 'suy dinh dưỡng' in pg.evaluate(MB, ['atomox', {'conds': [], 'condNote': 'Suy dinh dưỡng thể thấp còi'}])
            assert 'mang thai' in pg.evaluate(MB, ['atomox', {'conds': ['pregnant'], 'condNote': '', 'sex': 'Nữ'}])
            assert 'cho con bú' in pg.evaluate(MB, ['atomox', {'conds': ['breastfeeding'], 'condNote': '', 'sex': 'Nữ'}])
            assert pg.evaluate("() => drugById('atomox').how === '' && drugById('atomox').dnote.endsWith('Xơ gan vừa giảm còn 25% liều.')")
            # Clonidin (bác sĩ đặt 2026-11-05)
            assert pg.evaluate(MB, ['clon025', {'conds': [], 'condNote': ''}]) == '', pg.evaluate(MB, ['clon025', {'conds': [], 'condNote': ''}])
            for cd, word in [('glaucoma', 'glôcôm'), ('htn', 'tăng huyết áp'), ('af', 'rối loạn nhịp'), ('vestibular', 'rối loạn tiền đình')]:
                assert word in pg.evaluate(MB, ['clon025', {'conds': [cd], 'condNote': ''}]), cd
            assert 'u tuỷ thượng thận' in pg.evaluate(MB, ['clon025', {'conds': [], 'condNote': 'Pheochromocytoma'}])
            assert 'xơ gan' in pg.evaluate(MB, ['clon025', {'conds': [], 'condNote': 'Xơ gan do rượu'}])
            assert 'mang thai' in pg.evaluate(MB, ['clon025', {'conds': ['pregnant'], 'condNote': '', 'sex': 'Nữ'}])
            assert 'cho con bú' in pg.evaluate(MB, ['clon025', {'conds': ['breastfeeding'], 'condNote': '', 'sex': 'Nữ'}])
            assert pg.evaluate("() => { const d = drugById('clon025'); return d.how === '' && d.howOpts[0] === 'Dùng mỗi lần 1 viên, ngày 2 lần sau ăn sáng, tối' && d.dnote === 'Trung bình 0,1–0,25 mg/ngày, tăng 0,025–0,05 mg mỗi 3–7 ngày.'; }")
            # Piracetam (bác sĩ đặt 2026-11-05): chặn CrCl < 20, tiền sử xơ gan / đột quỵ, rối loạn tiền đình; lưu ý liều theo Clcr; ô bệnh nền mới
            assert pg.evaluate("() => ['vestibular', 'pad'].every(k => CONDS.some(c => c.k === k))"), 'thiếu ô tiền sử rối loạn tiền đình / bệnh mạch ngoại biên'
            PB = "(o) => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); Object.assign(p, o); v.hpi = ''; return drugBlockReasons(p, v, drugById('pirac400')).join(' | '); }"
            assert pg.evaluate(PB, {'conds': [], 'condNote': ''}) == '', pg.evaluate(PB, {'conds': [], 'condNote': ''})
            assert 'rối loạn tiền đình' in pg.evaluate(PB, {'conds': ['vestibular'], 'condNote': ''})
            assert 'xơ gan' in pg.evaluate(PB, {'conds': [], 'condNote': 'Xơ gan Child B'})
            assert 'đột quỵ' in pg.evaluate(PB, {'conds': [], 'condNote': 'Nhồi máu não 2024'})
            assert 'đột quỵ' not in pg.evaluate(PB, {'conds': [], 'condNote': 'Không có đột quỵ'})
            assert 'mang thai' in pg.evaluate(PB, {'conds': ['pregnant'], 'condNote': '', 'sex': 'Nữ'})
            assert pg.evaluate("() => { const d = drugById('pirac400'); return d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày 3 lần sau ăn sáng, trưa, tối' && d.dose.join() === '1,1,0,1' && d.dnote.startsWith('30–160 mg/kg/ngày') && d.dnote.includes('24 g/ngày') && d.renal.map(r => r.lt).join() === '80,50,30,20' && d.renal[3].lv === 3; }")
            assert 'xuất huyết não' in pg.evaluate(PB, {'conds': [], 'condNote': 'Xuất huyết não 2023'})
            assert 'MLCT' in pg.evaluate(PB, {'conds': [], 'condNote': '', 'weight': None, 'visits': [], 'renalManual': {'egfr': 15, 'date': '2026-11-01'}})

            # 6g. Có chẩn đoán mà chưa có thuốc -> không sang được bước 4, trừ khi chọn lý do "Không kê đơn"
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(200)
            saved = pg.evaluate("() => { const v = curV(); const s = JSON.stringify({rx: v.rx, noRx: v.noRx || null}); v.rx = []; v.noRx = {}; return s; }")
            pg.evaluate("renderMain(true)"); pg.wait_for_timeout(200)
            assert pg.evaluate("!!curV().dx.main"), 'ca mẫu phải có chẩn đoán'
            pg.click('[data-act="step"][data-step="4"]'); pg.wait_for_timeout(300)
            assert pg.evaluate('S.view.step') == 3, 'chưa có thuốc thì không được sang bước 4'
            assert 'Chưa thể sang bước 4' in pg.inner_text('[data-live="rxgate"]')
            pg.check('input[name="v.noRx.reason"][value="other"]'); pg.wait_for_timeout(200)
            pg.click('[data-act="step"][data-step="4"]'); pg.wait_for_timeout(300)
            assert pg.evaluate('S.view.step') == 3, '"Lý do khác" phải có ghi chú'
            pg.fill('input[data-b="v.noRx.note"]', 'Đang dùng đơn BV tỉnh'); pg.wait_for_timeout(200)
            pg.click('[data-act="step"][data-step="4"]'); pg.wait_for_timeout(300)
            assert pg.evaluate('S.view.step') == 4, 'có lý do không kê đơn thì được sang bước 4'
            assert 'không kê đơn thuốc' in pg.evaluate("sheetHTML(curP(), curV())")
            pg.evaluate("(s) => { const v = curV(), o = JSON.parse(s); v.rx = o.rx; v.noRx = o.noRx || {}; savePatient(curP()); }", saved)

            # 6h. Quy tắc phòng khám: chặn SSRI/SNRI; cảnh báo khi có tiền sử lưỡng cực
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(200)
            st = pg.evaluate("() => { const p = curP(), v = curV(); return JSON.stringify({meds: p.meds, conds: p.conds, hpi: v.hpi, reason: v.reason, mental: v.mental || null, rx: v.rx}); }")
            R = "() => ssriBlockReasons(curP(), curV())"
            # ca mẫu đang dùng Sintrom dài hạn -> bị chặn vì kháng đông
            assert any('kháng đông' in r for r in pg.evaluate(R)), pg.evaluate(R)
            pg.evaluate("() => { const p = curP(), v = curV(); p.meds = []; v.hpi = 'Đau thượng vị, không buồn nôn, không tiêu chảy'; v.reason = ''; v.mental = {sx: [], hist: [], excl: []}; v.rx = []; }")
            assert pg.evaluate(R) == [], 'phủ định "không buồn nôn" không được tính là có triệu chứng'
            pg.evaluate("() => { curV().hpi = 'Buồn nôn và tiêu chảy 3 ngày'; }")
            assert any('buồn nôn' in r and 'tiêu chảy' in r for r in pg.evaluate(R))
            pg.evaluate("() => { const v = curV(); v.hpi = ''; v.mental.sx = ['sex_ed']; }")
            assert any('cương dương' in r for r in pg.evaluate(R))
            pg.evaluate("() => { const v = curV(); v.mental.sx = []; curP().meds = [{id: 'm_t1', drugId: 'ibu400', dose: ''}]; }")
            assert any('NSAID' in r for r in pg.evaluate(R))
            pg.evaluate("() => { curP().meds = [{id: 'm_t2', text: 'Pseudoephedrin 60 mg', dose: ''}]; }")
            assert any('cường giao cảm' in r for r in pg.evaluate(R))
            pg.evaluate("() => { curP().meds = [{id: 'm_t3', text: 'Salbutamol xịt', dose: ''}]; }")
            assert any('cường giao cảm' in r for r in pg.evaluate(R)), 'salbutamol phải bị tính là cường giao cảm'
            pg.evaluate("() => { curP().meds = [{id: 'm_t4', drugId: 'asp81', dose: ''}]; }")
            assert any('kết tập' in r for r in pg.evaluate(R)), 'aspirin phải bị chặn'
            pg.evaluate("() => { curP().meds = [{id: 'm_t5', drugId: 'clopi75', dose: ''}]; }")
            assert any('kết tập' in r for r in pg.evaluate(R)), 'clopidogrel phải bị chặn'
            # bấm thêm SSRI khi bị chặn -> không vào đơn; thuốc khác vẫn thêm được
            pg.evaluate("addRx('sert50')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'SSRI bị chặn không được vào đơn'
            pg.evaluate("addRx('tiane12')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.map(l => l.drugId)") == ['tiane12'], 'thuốc ngoài SSRI/SNRI vẫn kê được'
            # hết lý do chặn -> kê được; tiền sử hưng cảm nhẹ -> cảnh báo lưỡng cực
            pg.evaluate("() => { const p = curP(), v = curV(); p.meds = []; v.rx = []; v.mental.hist = ['hypomania']; }")
            pg.evaluate("addRx('escit10')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 1
            assert pg.evaluate("checkAll(curP(), curV()).items.some(w => /lưỡng cực/.test(w.title) && w.lv === 2)"), 'phải cảnh báo lưỡng cực'
            # QTc dài trên điện tim -> không kê citalopram/escitalopram; sertralin vẫn kê được
            Q = "(t) => qtcLongText(t)"
            assert pg.evaluate(Q, 'Nhịp xoang 72 l/ph, QTc dài 490 ms') and pg.evaluate(Q, 'Kéo dài khoảng QT') and pg.evaluate(Q, 'QT kéo dài')
            assert not pg.evaluate(Q, 'QTc không dài, nhịp xoang') and not pg.evaluate(Q, 'Không kéo dài QTc') and not pg.evaluate(Q, 'Nhịp xoang, trục trung gian')
            pg.evaluate("() => { const v = curV(); v.rx = []; v.mental.hist = []; v.orders = (v.orders || []).filter(o => o.key !== 'ecg').concat([{id: 'o_ecg_t', key: 'ecg', name: 'Điện tim (ECG)', type: 't', value: 'Nhịp xoang, QTc dài 500 ms', note: ''}]); }")
            pg.evaluate("addRx('escit10')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'escitalopram phải bị chặn khi QTc dài'
            assert any('QTc dài' in r for r in pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('escit10n'))"))
            pg.evaluate("addRx('sert50')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'sertralin bị chặn khi QTc dài (bác sĩ đặt 2026-11-12)'
            assert pg.evaluate("checkAll(curP(), curV()).ctx.conds.has('qt_long')"), 'QTc dài phải được tính là bệnh kèm QT kéo dài'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.meds = o.meds; p.conds = o.conds; v.hpi = o.hpi; v.reason = o.reason; v.mental = o.mental || {sx: [], hist: [], excl: []}; v.rx = o.rx; v.orders = v.orders.filter(x => x.id !== 'o_ecg_t'); savePatient(p); }", st)

            # 6i. Dòng eGFR (CKD-EPI 2021) ngay dưới creatinin; agomelatin bị chặn khi AST/ALT > 3 lần hoặc có ciprofloxacin
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 2})"); pg.wait_for_timeout(300)
            assert pg.evaluate("curV().orders.some(o => o.key === 'creat')"), 'ca mẫu phải có creatinin'
            t = pg.inner_text('tr.egfr-row')
            assert 'CKD-EPI 2021' in t and 'mL/phút/1,73m²' in t, t
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(200)
            st2 = pg.evaluate("() => JSON.stringify({rx: curV().rx, orders: curV().orders, meds: curP().meds})")
            pg.evaluate("() => { const v = curV(); v.rx = []; curP().meds = []; v.orders = v.orders.filter(o => o.key !== 'ast' && o.key !== 'alt').concat([{id: 'o_ast_t', key: 'ast', name: 'AST', unit: 'U/L', ref: '< 40', type: 'n', value: 150, flag: 'Cao', note: ''}]); }")
            assert any('men gan' in r for r in pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('agome25'))"))
            pg.evaluate("addRx('agome25')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'agomelatin phải bị chặn khi AST > 3 lần'
            pg.evaluate("() => { const v = curV(); v.orders.find(o => o.id === 'o_ast_t').value = 100; }")   # 2,5 lần -> không chặn
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('agome25'))") == []
            pg.evaluate("addRx('cipro500')"); pg.wait_for_timeout(200)
            pg.evaluate("addRx('agome25')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.map(l => l.drugId)") == ['cipro500'], 'agomelatin phải bị chặn khi đơn có ciprofloxacin'
            # duloxetin: chặn khi AST/ALT > 3 lần hoặc CrCl < 30
            DB = "() => drugBlockReasons(curP(), curV(), drugById('dulox30n')).join(' | ')"
            pg.evaluate("() => { const v = curV(); v.rx = []; v.orders.find(o => o.id === 'o_ast_t').value = 150; }")
            assert 'men gan' in pg.evaluate(DB)
            pg.evaluate("() => { curV().orders.find(o => o.id === 'o_ast_t').value = 30; }")
            assert pg.evaluate(DB) == 'tiền sử uống rượu (duloxetin tăng nguy cơ tổn thương gan)', 'ca mẫu CrCl ≈ 48, men gan bình thường: chỉ còn lý do uống rượu (ca mẫu Rượu bia: thỉnh thoảng)'
            pg.evaluate("() => { curV().orders.find(o => o.key === 'creat').value = 300; }")   # CrCl ~ 23
            assert 'CrCl' in pg.evaluate(DB), pg.evaluate(DB)
            pg.evaluate("addRx('dulox30n')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'duloxetin phải bị chặn khi CrCl < 30'
            # valproat: nữ chưa có β-hCG hoặc β-hCG > 5 -> chặn; nam không bị chặn
            VB = "() => drugBlockReasons(curP(), curV(), drugById('valp500n')).join(' | ')"
            sex0 = pg.evaluate("curP().sex")
            pg.evaluate("() => { const v = curV(); v.rx = []; v.orders = v.orders.filter(o => o.key !== 'bhcg'); }")
            assert pg.evaluate(VB) == '', 'nam không bị chặn valproat'
            pg.evaluate("() => { curP().sex = 'Nữ'; }")
            assert 'chưa có kết quả β-hCG' in pg.evaluate(VB)
            pg.evaluate("addRx('valp500n')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'valproat phải bị chặn khi nữ chưa có β-hCG'
            for val, blocked in [(12, True), (3, False), ('< 5', False), ('Âm tính', False), ('Dương tính', True)]:
                pg.evaluate("(x) => { const v = curV(); v.orders = v.orders.filter(o => o.key !== 'bhcg').concat([{id: 'o_hcg', key: 'bhcg', name: 'β-hCG', unit: 'mIU/mL', ref: '< 5', type: 'n', value: x, flag: '', note: ''}]); }", val)
                assert (pg.evaluate(VB) != '') == blocked, (val, pg.evaluate(VB))
            pg.evaluate("(s) => { curP().sex = s; }", sex0)
            # fluoxetin: tiền sử đang cho con bú -> chặn (ô bệnh nền hoặc ghi chữ); từ 2026-10-27 sertralin cũng bị chặn (mọi thuốc thần kinh – tâm thần)
            FB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /cho con bú/.test(r)).length"
            nb = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote})")
            pg.evaluate("() => { const p = curP(); p.sex = 'Nữ'; p.conds = (p.conds || []).filter(k => k !== 'breastfeeding'); p.condNote = 'Sinh con 3 tháng, không cho con bú'; }")
            assert pg.evaluate(FB, 'fluox20n') == 0, 'câu phủ định không được tính'
            pg.evaluate("() => { curP().condNote = 'Sinh con 3 tháng, đang cho con bú'; }")
            assert pg.evaluate(FB, 'fluox20n') == 1 and pg.evaluate(FB, 'sert50') == 0 and pg.evaluate(FB, 'parox20n') == 0 and pg.evaluate(FB, 'mirta30n') == 1, 'sertralin, paroxetin được kê khi cho con bú (2026-11-12)'
            pg.evaluate("() => { const p = curP(); p.condNote = ''; p.conds = p.conds.concat(['breastfeeding']); }")
            assert pg.evaluate(FB, 'fluox20f') == 1, 'ô "Đang cho con bú" phải chặn fluoxetin'
            pg.evaluate("([s, sx]) => { const p = curP(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = sx; }", [nb, sex0])
            # mang thai (β-hCG > 5 hoặc tiền sử ghi mang thai) -> chặn valproat, carbamazepin, paroxetin; từ 2026-10-27 mọi thuốc thần kinh – tâm thần cũng bị chặn
            PB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /mang thai/.test(r)).length"
            pg.evaluate("() => { const p = curP(), v = curV(); p.sex = 'Nữ'; p.conds = (p.conds || []).filter(k => k !== 'pregnant'); p.condNote = 'Không mang thai'; v.hpi = ''; v.reason = ''; v.orders = v.orders.filter(o => o.key !== 'bhcg'); }")
            assert [pg.evaluate(PB, i) for i in ['valp500n', 'carba200n', 'parox20n']] == [0, 0, 0], 'phủ định "không mang thai" không được chặn'
            pg.evaluate("() => { curP().condNote = 'PARA 2002, đã mang thai 2 lần, sinh thường'; }")
            assert pg.evaluate(PB, 'parox20n') == 0, 'tiền sử "đã mang thai" không phải đang mang thai'
            pg.evaluate("() => { curP().condNote = 'Đang mang thai 10 tuần'; }")
            assert [pg.evaluate(PB, i) for i in ['valp500n', 'carba200n', 'parox20n', 'sert50']] == [1, 1, 1, 1]
            pg.evaluate("() => { const v = curV(); curP().condNote = ''; v.orders = v.orders.concat([{id: 'o_hcg2', key: 'bhcg', name: 'β-hCG', unit: 'mIU/mL', ref: '< 5', type: 'n', value: 1200, flag: '', note: ''}]); }")
            assert [pg.evaluate(PB, i) for i in ['valp500f', 'carba200f', 'parox20f']] == [1, 1, 1], 'β-hCG > 5 phải chặn'
            pg.evaluate("addRx('carba200n')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.filter(l => l.drugId === 'carba200n').length") == 0
            pg.evaluate("([s, sx]) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = sx; v.orders = v.orders.filter(x => x.id !== 'o_hcg2'); }", [nb, sex0])
            # tuổi > 65 -> chặn TCA (amitriptylin) và paroxetin; 65 tuổi chưa chặn; sertralin không bị chặn vì tuổi
            AB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /> 65/.test(r)).length"
            dob0 = pg.evaluate("() => JSON.stringify({dob: curP().dob || null, by: curP().birthYear || null})")
            pg.evaluate("() => { const p = curP(); p.dob = ''; p.birthYear = Number(curV().date.slice(0, 4)) - 70; }")
            assert [pg.evaluate(AB, i) for i in ['amitri25', 'parox20n', 'parox20f', 'sert50']] == [1, 1, 1, 0]
            pg.evaluate("() => { const p = curP(); p.birthYear = null; const d = curV().date; p.dob = (Number(d.slice(0, 4)) - 65) + d.slice(4); }")
            assert pg.evaluate(AB, 'amitri25') == 0, 'đúng 65 tuổi chưa chặn (quy tắc > 65)'
            CB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /< 18/.test(r)).length"
            pg.evaluate("() => { const p = curP(); p.dob = ''; p.birthYear = Number(curV().date.slice(0, 4)) - 15; }")
            assert [pg.evaluate(CB, i) for i in ['amitri25', 'parox20n', 'sert50']] == [1, 1, 0], 'trẻ < 18: chặn TCA, paroxetin'
            pg.evaluate("() => { const p = curP(); p.birthYear = Number(curV().date.slice(0, 4)) - 30; }")
            assert pg.evaluate(CB, 'amitri25') == 0 and pg.evaluate(AB, 'amitri25') == 0
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.dob = o.dob || ''; p.birthYear = o.by; }", dob0)
            # bệnh gan mạn / xơ gan -> chặn agomelatin, duloxetin, valproat; động kinh -> clomipramin, bupropion, TCA > 150 mg/ngày
            LB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /gan mạn/.test(r)).length"
            pg.evaluate("() => { curP().conds = curP().conds.filter(k => k !== 'liver' && k !== 'epilepsy'); }")
            assert [pg.evaluate(LB, i) for i in ['agome25', 'dulox30n', 'valp500n', 'sert50']] == [0, 0, 0, 0]
            pg.evaluate("() => { curP().conds.push('liver'); }")
            assert [pg.evaluate(LB, i) for i in ['agome25', 'dulox30n', 'valp500n', 'valp500f', 'sert50']] == [1, 1, 1, 1, 0]
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), {id: 'x', n: 'Nefazodon 100 mg', hc: 'nefazodon', tags: []}).length") == 1
            pg.evaluate("() => { curP().conds = curP().conds.filter(k => k !== 'liver').concat(['epilepsy']); }")
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), {id: 'y', n: 'Clomipramin 25 mg', hc: 'clomipramin', cls: 'Chống trầm cảm 3 vòng', tags: []}).filter(r => /động kinh/.test(r)).length") >= 1
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), {id: 'z', n: 'Bupropion 150 mg', hc: 'bupropion', tags: []}).filter(r => /động kinh/.test(r)).length") >= 1   # từ 2026-11-16 bupropion còn chặn rượu…
            ami = "(n) => checkAll(curP(), curV(), [{line: {id: 'L', s: 0, tr: 0, c: 0, t: n}, drug: drugById('amitri25')}]).items.some(w => w.kind === 'Quy tắc phòng khám' && /liều cao/.test(w.m))"
            assert not pg.evaluate(ami, 2) and pg.evaluate(ami, 8), 'amitriptylin 50 mg/ngày được; 200 mg/ngày phải bị chặn ở động kinh'
            pg.evaluate("() => { curP().conds = curP().conds.filter(k => k !== 'epilepsy'); }")
            # hút thuốc lá hoặc béo phì (BMI ≥ 25) -> chặn mirtazapin, paroxetin, olanzapin
            SB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /tăng cân/.test(r)).length"
            so0 = pg.evaluate("() => JSON.stringify({risk: curP().risk || {}, note: curP().condNote, w: curP().weight, h: curP().height, vt: curV().vitals, dx: curV().dx})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.risk = {...(p.risk || {}), smoke: 'former'}; p.condNote = 'Đã bỏ thuốc lá 5 năm'; p.weight = 60; p.height = 170; v.vitals = {...v.vitals, weight: 60, height: 170}; v.dx = {...v.dx, main: 'Viêm dạ dày', secondary: '', icd: ''}; }")
            assert [pg.evaluate(SB, i) for i in ['mirta30n', 'parox20n', 'olan10n']] == [0, 0, 0], 'đã bỏ thuốc, BMI 20,8 -> không chặn'
            pg.evaluate("() => { curP().risk.smoke = 'current'; }")
            assert [pg.evaluate(SB, i) for i in ['mirta30n', 'parox20n', 'olan10n', 'sert50']] == [1, 1, 1, 0], 'đang hút thuốc -> chặn'
            pg.evaluate("() => { const p = curP(), v = curV(); p.risk.smoke = 'never'; p.weight = 80; v.vitals.weight = 80; }")   # BMI 27,7
            assert [pg.evaluate(SB, i) for i in ['mirta30f', 'olan10f']] == [1, 1], 'BMI ≥ 25 -> chặn'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.risk = o.risk; p.condNote = o.note; p.weight = o.w; p.height = o.h; v.vitals = o.vt; v.dx = o.dx; }", so0)
            # tích ô động kinh -> chặn SSRI (không chặn SNRI); chẩn đoán G40.9 không có ô tích -> không chặn
            EB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /tích ô động kinh/.test(r)).length"
            ep0 = pg.evaluate("() => JSON.stringify(curP().conds)")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'epilepsy'); }")
            assert pg.evaluate(EB, 'sert50') == 0
            pg.evaluate("() => { curP().conds.push('epilepsy'); }")
            assert pg.evaluate(EB, 'sert50') == 1 and pg.evaluate(EB, 'escit10') == 1, 'tích ô động kinh phải chặn SSRI'
            assert pg.evaluate(EB, 'venla75n') == 0 and pg.evaluate(EB, 'tiane12') == 0
            pg.evaluate("(s) => { curP().conds = JSON.parse(s); }", ep0)
            # chán ăn tâm thần (ICD F50.0) -> chặn TCA, IMAO, bupropion; F50.2 không chặn; SSRI không bị quy tắc này chặn
            AB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /^chán ăn tâm thần/.test(r)).length"
            an0 = pg.evaluate("() => JSON.stringify(curV().dx)")
            pg.evaluate("() => { curV().dx = {...curV().dx, main: 'Ăn vô độ tâm thần', secondary: '', icd: 'F50.2 – Ăn vô độ tâm thần (bulimia)'}; }")
            assert pg.evaluate(AB, 'amitri25') == 0
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), {hc: 'bupropion', n: 'Bupropion 150 mg'}).filter(r => /^ăn vô độ tâm thần/.test(r)).length") == 1, 'F50.2 phải chặn bupropion'
            pg.evaluate("() => { curV().dx = {...curV().dx, main: 'Chán ăn tâm thần', icd: 'F50.0 – Chán ăn tâm thần'}; }")
            assert pg.evaluate(AB, 'amitri25') == 1, 'ICD F50.0 phải chặn TCA'
            assert pg.evaluate(AB, 'sert50') == 0
            assert pg.evaluate("() => [{hc: 'bupropion', n: 'Bupropion 150 mg'}, {hc: 'moclobemid', n: 'Moclobemid 150 mg'}].map(d => drugBlockReasons(curP(), curV(), d).filter(r => /^chán ăn tâm thần/.test(r)).length)") == [1, 1], 'phải chặn bupropion và IMAO'
            pg.evaluate("(s) => { curV().dx = JSON.parse(s); }", an0)
            # danh mục: ICD và cận lâm sàng rối loạn ăn uống
            assert pg.evaluate("() => ['F50.3','F50.5','F50.8','F50.9','F98.2','F98.3'].every(c => ICD.some(x => x[0] === c))")
            assert pg.evaluate("() => ['F40.8','F40.9','F41.3','F41.8','F06.4','F93.1','F93.2'].every(c => ICD.some(x => x[0] === c))"), 'thiếu mã ICD rối loạn lo âu'
            assert pg.evaluate("() => ['F43.8','F43.9','F43.22','F44.5','F45.3','F48.0','F62.0'].every(c => ICD.some(x => x[0] === c))"), 'thiếu mã ICD rối loạn liên quan stress'
            assert pg.evaluate("() => ['cortisol','acth'].every(k => LABS.some(x => x[0] === 'Máu' && x[1] === k))"), 'thiếu cortisol / ACTH'
            assert pg.evaluate("() => ['progest','fsh','lh','prl','sa_tc'].every(k => LABS.some(x => x[1] === k)) && LABS.find(x => x[1] === 'testo')[3] === 'ng/dL'"), 'thiếu hormon sinh dục / siêu âm tử cung'
            assert pg.evaluate("() => ['bssc_m','bssc_f','scs_m','scs_f','asex','sdq_sex'].every(k => LABS.some(x => x[1] === k))"), 'thiếu test tình dục BSSC / SCS / ASEX / SDQ'
            assert pg.evaluate("() => ['zolpi10','melato3','doxep10','trazo50','hydro25'].every(id => { const d = drugById(id); return d && d.g === 'neuro' && /\\d/.test(d.how + (d.dnote || '')); })"), 'thiếu thuốc rối loạn giấc ngủ / liều'
            assert pg.evaluate("() => isTca(drugById('doxep10'))"), 'doxepin phải được nhận là thuốc 3 vòng'
            zr = pg.evaluate("""() => { const z = drugById('zolpi10'), p0 = {sex:'Nam', condNote:''}, v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[]};
              const B = (p, v) => drugBlockReasons(p, v, z, ctxOf(p, v)).length > 0;
              return [B(p0, v0), B(p0, {...v0, hpi:'chóng mặt khi đứng'}), B(p0, {...v0, hpi:'không chóng mặt'}), B({...p0, condNote:'suy gan'}, v0),
                B({...p0, condNote:'nhược cơ'}, v0), B({...p0, condNote:'ngưng thở khi ngủ'}, v0), B(p0, {...v0, dx:{icd:'G47.3'}}),
                zolpidemLowStart({...p0, birthYear:1950}, v0, z).length > 0, zolpidemLowStart({...p0, weight:45, height:160}, v0, z).length > 0,
                zolpidemLowStart({...p0, weight:60, height:160}, v0, z).length > 0]; }""")
            assert zr == [False, True, False, True, True, True, True, True, True, False], 'quy tắc zolpidem sai: ' + str(zr)
            zc = pg.evaluate("""() => { const z = drugById('zopi7n'), p0 = {sex:'Nam', condNote:''}, v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[]};
              const B = (p, v) => drugBlockReasons(p, v, z, ctxOf(p, v)).length > 0;
              return [B(p0, v0), B({...p0, condNote:'hay chóng mặt'}, v0), B(p0, {...v0, hpi:'chóng mặt'}), B(p0, {...v0, hpi:'không chóng mặt'}),
                zopicloneHalf(p0, v0, z).length, zopicloneHalf({...p0, birthYear:1950}, v0, z).length, zopicloneHalf({...p0, condNote:'suy gan', birthYear:1950}, v0, z).length]; }""")
            assert zc == [False, True, True, False, 0, 1, 2], 'quy tắc zopiclon sai: ' + str(zc)
            zp = pg.evaluate("""() => { const z = drugById('zale10'), v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[]}, B = p => drugBlockReasons(p, v0, z, ctxOf(p, v0)).length > 0;
              return [!!z && z.g === 'neuro', B({sex:'Nam', condNote:''}), B({sex:'Nam', condNote:'suy gan do rượu'}), B({sex:'Nam', condNote:'không suy gan'})]; }""")
            assert zp == [True, False, True, False], 'quy tắc zaleplon sai: ' + str(zp)
            tz = pg.evaluate("""() => { const z = drugById('trazo50'), v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[]}, B = p => drugBlockReasons({sex:'Nam', condNote:'', birthYear:1980, ...p}, v0, z, ctxOf({sex:'Nam', condNote:'', birthYear:1980, ...p}, v0)).length > 0;
              return [B({}), B({condNote:'bệnh mạch vành đặt stent'}), B({condNote:'rung nhĩ'}), B({condNote:'suy gan'}), B({birthYear:2012}), B({birthYear:1955}), B({conds:['cvd']}),
                TEMPLATES_SEED.some(t => t.id === 'adv_trazo' && t.tags.includes('tag:trazodone') && /rối loạn cương dương/.test(t.text))]; }""")
            assert tz == [False, True, True, True, True, True, True, True], 'quy tắc trazodon sai: ' + str(tz)
            mz = pg.evaluate("""() => { const z = drugById('mirta30f'), v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[], vitals:{}}, B = p => { const q = {sex:'Nam', condNote:'', job:'', ...p}; return drugBlockReasons(q, v0, z, ctxOf(q, v0)).length > 0; };
              return [B({}), B({job:'Tài xế taxi'}), B({job:'Giáo viên'}), B({weight:70, height:165}), /7,5 mg/.test(z.dnote)]; }""")
            assert mz == [False, True, False, True, True], 'quy tắc mirtazapin sai: ' + str(mz)
            sa = pg.evaluate("""() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_sleep'); if(!t) return null;
              const M = icd => tplMatches(t, ctxOf({sex:'Nam', condNote:''}, {date:'2026-11-02', dx:{icd}, rx:[]}));
              return [M('F51.0'), M('G47.3'), M('F51.5'), M('F32.1'), /20 phút/.test(t.text)]; }""")
            assert sa == [True, True, True, False, True], 'lời dặn rối loạn giấc ngủ sai: ' + str(sa)
            cp = pg.evaluate("""() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_child_psy'); if(!t) return null;
              const M = icd => tplMatches(t, ctxOf({sex:'Nam', condNote:''}, {date:'2026-11-05', dx:{icd}, rx:[]}));
              return [M('F90.0'), M('F84.0'), M('F70'), M('F98.0'), M('F32.1'), M('F99'), /Gia đình cần phối hợp/.test(t.text) && t.text.includes('(MBI)')]; }""")
            assert cp == [True, True, True, True, False, False, True], 'lời dặn rối loạn tâm thần trẻ em sai: ' + str(cp)
            # bản đã cài trước 2026-11-05 (chưa có đoạn theo dõi) được bổ sung một lần qua TPL_UPDATES
            assert pg.evaluate("""async () => { const t = S.tpls.find(x => x.id === 'adv_child_psy'); t.text = t.text.split(String.fromCharCode(10) + 'Theo dõi phát triển')[0];
              S.settings.tplUpdated = (S.settings.tplUpdated || []).filter(v => v !== 'tre-em-theo-doi-2026-11-05'); await updateSeedTpls();
              const x = S.tpls.find(y => y.id === 'adv_child_psy').text; return x.endsWith('Tái khám sau 2 tuần.') && x.split('Theo dõi phát triển').length === 2; }"""), 'chưa bổ sung đoạn theo dõi vào mẫu trẻ em'
            ap = pg.evaluate("""() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_asd'); if(!t) return null;
              const M = icd => tplMatches(t, ctxOf({sex:'Nam', condNote:''}, {date:'2026-11-05', dx:{icd}, rx:[]}));
              return [M('F84.0'), M('F84.1'), M('F84.5'), M('F90.0'), /trung tâm cho trẻ khuyết tật/.test(t.text)]; }""")
            assert ap == [True, True, True, False, True], 'lời dặn tự kỷ sai: ' + str(ap)
            st = pg.evaluate("""() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_stutter'); if(!t) return null;
              const M = icd => tplMatches(t, ctxOf({sex:'Nam', condNote:''}, {date:'2026-11-05', dx:{icd}, rx:[]}));
              return [M('F98.5'), M('F98.6'), M('F84.0'), /ngón tay/.test(t.text)]; }""")
            assert st == [True, False, False, True], 'lời dặn nói lắp sai: ' + str(st)
            assert pg.evaluate("() => ['amitri25','amitri25f'].every(id => { const d = drugById(id); return d && isTca(d) && d.how === '' && d.howOpts[0] === 'Uống mỗi lần 1 viên, ngày uống 3 lần sau ăn sáng, trưa, tối' && d.dnote.startsWith('Có thể dùng liều 1 ngày vào buổi tối') && d.dose.join() === '1,1,0,1'; }) && isTca(drugById('imipr25')) && /25–300 mg/.test(drugById('imipr25').how)"), 'thiếu amitriptylin / imipramin'
            ai = pg.evaluate("""() => { const v0 = {date:'2026-11-02', hpi:'', dx:{}, rx:[]};
              const B = (id, p) => { const q = {sex:'Nam', condNote:'', birthYear:1980, ...p}; return drugBlockReasons(q, v0, drugById(id), ctxOf(q, v0)).length > 0; };
              return [B('amitri25', {}), B('imipr25', {}), B('amitri25f', {condNote:'bệnh mạch vành'}), B('imipr25', {condNote:'rung nhĩ'}), B('imipr25', {conds:['bph']}),
                B('amitri25', {condNote:'phì đại tiền liệt tuyến'}), B('imipr25', {birthYear:1955}), B('amitri25', {birthYear:1955})]; }""")
            assert ai == [False, False, True, True, True, True, True, True], 'quy tắc amitriptylin / imipramin sai: ' + str(ai)
            assert pg.evaluate("() => ['diaz5','diaz5f'].every(id => { const d = drugById(id); return d && expandTags(d.tags).has('bzd') && /5–20 mg/.test(d.how); }) && drugById('diaz5f').o === 'Ngoại'"), 'thiếu diazepam Ngoại / liều'
            assert pg.evaluate("() => [[118, 78], [125, 78], [135, 82], [150, 85], [165, 102], [185, 95]].map(([s, d]) => bpClass(s, d))") == ['Huyết áp bình thường', 'Huyết áp bình thường cao', 'Tiền tăng huyết áp', 'Tăng huyết áp độ 1 (tâm thu đơn độc)', 'Tăng huyết áp độ 2', 'Tăng huyết áp độ 2 — ≥ 180/110: đánh giá ngay tổn thương cơ quan đích'], 'phân độ huyết áp theo VNHA 2026'
            assert pg.evaluate("() => [['pss', 20], ['pcptsd5', 4]].map(([k, v]) => scaleResult(k, v).t)") == ['Stress cảm nhận vừa', 'Dương tính — đánh giá thêm bằng PCL-5 / CAPS-5']
            assert pg.evaluate("() => [['gad7', 12], ['gad2', 3], ['phq4_d', 1], ['phq9', 20], ['mmse', 23], ['moca', 27]].map(([k, v]) => (scaleResult(k, v) || {}).t)") == ['Lo âu vừa', 'Dương tính — làm GAD-7', 'Âm tính', 'Trầm cảm nặng', 'Nhẹ', 'Bình thường']
            assert pg.evaluate("() => [30, 24, 23, 19, 18, 10, 9, 0].map(x => scaleResult('mmse', x).t).join()") == 'Bình thường,Bình thường,Nhẹ,Nhẹ,Vừa,Vừa,Nặng,Nặng'
            assert pg.evaluate("() => Object.keys(SCALE_BANDS).every(k => LABS.some(x => x[1] === k))"), 'SCALE_BANDS có key không có trong LABS'
            # bộ chỉ định "Điện giải đồ (Na, K, Clo)": tích -> thêm 3 dòng Na, K, Clo; bỏ tích -> bỏ cả 3
            pg.evaluate("go({name: 'visit', pid: curP().id, vid: curV().id, step: 2})"); pg.wait_for_timeout(300)
            od0 = pg.evaluate("() => JSON.stringify(curV().orders)")
            pg.evaluate("() => { curV().orders = curV().orders.filter(o => !['na','k','cl'].includes(o.key)); renderMain(true); }"); pg.wait_for_timeout(200)
            pg.click('input[data-act="ordPanel"][data-id="dgd"]'); pg.wait_for_timeout(300)
            assert sorted(pg.evaluate("curV().orders.filter(o => ['na','k','cl'].includes(o.key)).map(o => o.key)")) == ['cl', 'k', 'na']
            assert pg.is_checked('input[data-act="ordPanel"][data-id="dgd"]')
            assert pg.locator('input[data-act="ord"][data-key="k"]').count() == 0, 'Na, K, Clo không còn ô chọn riêng'
            assert 'Điện giải đồ (Na, K, Clo)' in pg.inner_text('tr.panel-hdr')
            pg.click('input[data-act="ordPanel"][data-id="dgd"]'); pg.wait_for_timeout(300)
            assert pg.evaluate("curV().orders.filter(o => ['na','k','cl'].includes(o.key)).length") == 0
            pg.evaluate("(s) => { curV().orders = JSON.parse(s); renderMain(true); }", od0)
            assert pg.evaluate("() => [20, 44, 45, 59, 60, 69, 70, 80].map(x => scaleResult('zung_d', x).t).join('|')") == 'Bình thường hoặc tối thiểu|Bình thường hoặc tối thiểu|Nhẹ|Nhẹ|Vừa|Vừa|Nặng|Nặng', 'ngưỡng Zung SDS'
            assert pg.evaluate("() => [0, 4, 5, 7, 8, 9, 10, 15].map(x => scaleResult('gds', x).t).join('|')") == 'Bình thường|Bình thường|Nhẹ|Nhẹ|Vừa|Vừa|Nặng|Nặng', 'ngưỡng GDS-15'
            assert pg.evaluate("() => [0, 9, 10, 12, 13, 30].map(x => scaleResult('epds', x).t).join('|')") == 'Nguy cơ thấp|Nguy cơ thấp|Theo dõi|Theo dõi|Nguy cơ cao|Nguy cơ cao', 'ngưỡng EPDS'
            assert pg.evaluate("() => [0, 6, 7, 8, 9, 24].map(x => scaleResult('ess', x).t).join('|')") == 'Bình thường|Bình thường|Buồn ngủ vừa phải|Buồn ngủ vừa phải|Buồn ngủ bất thường|Buồn ngủ bất thường', 'ngưỡng ESS'
            assert pg.evaluate("() => FLAG_OPTS.ess") == ['Bình thường', 'Buồn ngủ vừa phải', 'Buồn ngủ bất thường']
            # Zung SAS: ô đánh giá chỉ có Bình thường / Nhẹ – vừa / Nặng / Rất nặng
            pg.click('input[data-act="ord"][data-key="zung_a"]'); pg.wait_for_timeout(300)
            zid = pg.evaluate("curV().orders.find(o => o.key === 'zung_a').id")
            opts = pg.evaluate("(id) => [...document.querySelectorAll(`select[data-b=\"v.orders.#${id}.flag\"] option`)].map(o => o.textContent)", zid)
            assert opts == ['— đánh giá —', 'Bình thường', 'Nhẹ – vừa', 'Nặng', 'Rất nặng'], opts
            pg.evaluate("(id) => { curV().orders = curV().orders.filter(o => o.id !== id); renderMain(true); }", zid); pg.wait_for_timeout(200)
            # DASS-21 (trầm cảm, lo âu, stress): ô đánh giá 5 mức; tự diễn giải theo điểm đã × 2
            for dk in ['dass_d', 'dass_a', 'dass_s']:
                pg.click(f'input[data-act="ord"][data-key="{dk}"]'); pg.wait_for_timeout(300)
                did = pg.evaluate("(k) => curV().orders.find(o => o.key === k).id", dk)
                opts = pg.evaluate("(id) => [...document.querySelectorAll(`select[data-b=\"v.orders.#${id}.flag\"] option`)].map(o => o.textContent)", did)
                assert opts == ['— đánh giá —', 'Bình thường', 'Nhẹ', 'Vừa', 'Nặng', 'Rất nặng'], (dk, opts)
                pg.evaluate("(id) => { curV().orders = curV().orders.filter(o => o.id !== id); renderMain(true); }", did); pg.wait_for_timeout(200)
            assert pg.evaluate("() => [['dass_d', 16], ['dass_a', 8], ['dass_s', 34]].map(([k, v]) => scaleResult(k, v).t)") == ['Trầm cảm vừa', 'Lo âu nhẹ', 'Stress rất nặng']
            # PSQI: ô đánh giá chỉ có Tốt / Kém
            pg.click('input[data-act="ord"][data-key="psqi"]'); pg.wait_for_timeout(300)
            qid = pg.evaluate("curV().orders.find(o => o.key === 'psqi').id")
            opts = pg.evaluate("(id) => [...document.querySelectorAll(`select[data-b=\"v.orders.#${id}.flag\"] option`)].map(o => o.textContent)", qid)
            assert opts == ['— đánh giá —', 'Tốt', 'Kém'], opts
            pg.evaluate("(id) => { curV().orders = curV().orders.filter(o => o.id !== id); renderMain(true); }", qid); pg.wait_for_timeout(200)
            # giao diện: chọn GAD-7 ở bước 2, nhập 12 -> ô Kết quả hiện "Lo âu vừa"
            pg.evaluate("go({name: 'visit', pid: curP().id, vid: curV().id, step: 2})"); pg.wait_for_timeout(300)
            pg.click('input[data-act="ord"][data-key="gad7"]'); pg.wait_for_timeout(300)
            gid = pg.evaluate("curV().orders.find(o => o.key === 'gad7').id")
            pg.fill(f'input[data-b="v.orders.#{gid}.value"]', '12'); pg.wait_for_timeout(300)
            assert 'Lo âu vừa' in pg.inner_text(f'[data-live="scale"][data-id="{gid}"]')
            pg.evaluate("(id) => { curV().orders = curV().orders.filter(o => o.id !== id); }", gid)
            assert pg.evaluate("(ks) => ks.every(k => LABS.some(x => x[1] === k))", ['phq2', 'madrs', 'hads_a', 'hads_d', 'ymrs', 'rads', 'panss', 'bfcrs', 'audit', 'ciwa', 'isi', 'minicog', 'gpcog', 'adascog', 'clock', 'adl', 'cam', 'rass', 'wechsler', 'raven', 'denver', 'cbcl', 'mchat', 'cars', 'ados', 'vanderbilt', 'asq', 'asex', 'iief5', 'sdq_sex', 'ddimer', 'ntprobnp', 'tnths']), 'thiếu thang điểm / xét nghiệm mới'
            assert pg.evaluate("() => ['mg','phos','cl','ca','hco3','amylase','ft3','e2','testo','sa_tim','eeg','dexa','edeq'].every(k => LABS.some(x => x[1] === k))")
            # duloxetin: phì đại tiền liệt tuyến (ô / tiền sử), tiền sử ghi suy gan -> chặn
            DB = "() => drugBlockReasons(curP(), curV(), drugById('dulox30n')).filter(r => /tiền liệt tuyến|suy gan/.test(r)).length"
            du0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote})")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => !['bph','liver'].includes(k)); p.condNote = 'Không phì đại tiền liệt tuyến'; }")
            assert pg.evaluate(DB) == 0
            pg.evaluate("() => { curP().conds.push('bph'); }")
            assert pg.evaluate(DB) == 1, 'ô phì đại tiền liệt tuyến phải chặn duloxetin'
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'bph'); p.condNote = 'Suy gan do rượu'; }")
            assert pg.evaluate(DB) == 1, 'tiền sử ghi suy gan phải chặn duloxetin'
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; }", du0)
            # mẫu lời dặn "Tâm bệnh" có trong thư viện, gợi ý khi đơn có SSRI
            assert pg.evaluate("() => { const t = S.tpls.find(x => x.id === 'adv_psych'); return !!t && t.cat === 'advice' && t.title === 'Tâm bệnh' && tplMatches(t, ctxOf(curP(), curV()), new Set(['ssri'])); }"), 'thiếu mẫu lời dặn Tâm bệnh'
            assert pg.evaluate("() => S.tpls.find(x => x.id === 'adv_psych').text.includes('Tránh mang thai trong thời gian sử dụng thuốc')"), 'mẫu Tâm bệnh thiếu câu tránh mang thai'
            assert pg.evaluate("() => { const t = S.tpls.find(x => x.id === 'adv_viagra'); const p = curP(), v = curV(); const c0 = p.conds; p.conds = c0.concat(['sexual_dysf']); const a = !!t && t.cat === 'advice' && /Ăn ít dầu mỡ/.test(t.text) && /> 1 giờ/.test(t.text) && tplMatches(t, ctxOf(p, v), new Set()); p.conds = c0.filter(k => k !== 'sexual_dysf'); const b = tplMatches(t, ctxOf(p, v), new Set(['pde5'])); p.conds = c0; return a && b; }"), 'mẫu lời dặn Viagra phải gợi ý khi rối loạn tình dục hoặc đơn có sildenafil'
            assert pg.evaluate("() => { const t = S.tpls.find(x => x.id === 'adv_ed'); const v = curV(), d0 = JSON.stringify(v.dx); v.dx = {...v.dx, icd: 'F52.2 – Thất bại trong đáp ứng sinh dục (rối loạn cương)'}; const a = !!t && /Masters và Johnson/.test(t.text) && tplMatches(t, ctxOf(curP(), v), new Set()); v.dx = {...v.dx, icd: 'F52.0 – Thiếu hoặc mất ham muốn tình dục'}; const b = !tplMatches(t, ctxOf(curP(), v), new Set()); v.dx = JSON.parse(d0); return a && b; }"), 'mẫu rối loạn cương dương chỉ gợi ý khi chẩn đoán rối loạn cương'
            assert pg.evaluate("() => { const t = S.tpls.find(x => x.id === 'adv_pe'); const v = curV(), d0 = JSON.stringify(v.dx); v.dx = {...v.dx, icd: 'F52.4 – Phóng tinh sớm'}; const a = !!t && /Kegel/.test(t.text) && /Semans/.test(t.text) && tplMatches(t, ctxOf(curP(), v), new Set()); v.dx = {...v.dx, icd: 'F52.2 – Thất bại trong đáp ứng sinh dục (rối loạn cương)'}; const b = !tplMatches(t, ctxOf(curP(), v), new Set()); v.dx = JSON.parse(d0); return a && b; }"), 'mẫu xuất tinh sớm chỉ gợi ý khi chẩn đoán xuất tinh sớm'
            assert pg.evaluate("() => { const tf = S.tpls.find(x => x.id === 'adv_sex_f'), tr = S.tpls.find(x => x.id === 'adv_relax'), p = curP(), v = curV(), d0 = JSON.stringify(v.dx), s0 = p.sex; v.dx = {...v.dx, icd: 'F52.0 – Thiếu hoặc mất ham muốn tình dục'}; p.sex = 'Nữ'; const a = tplMatches(tf, ctxOf(p, v), new Set()) && tplMatches(tr, ctxOf(p, v), new Set()) && /Kegel/.test(tf.text) && /Jacobson/.test(tr.text); p.sex = 'Nam'; const b = !tplMatches(tf, ctxOf(p, v), new Set()) && tplMatches(tr, ctxOf(p, v), new Set()); v.dx = {...v.dx, icd: 'K29.7 – Viêm dạ dày, không đặc hiệu'}; const c0 = p.conds; p.conds = c0.filter(k => k !== 'sexual_dysf'); const c = !tplMatches(tr, ctxOf(p, v), new Set()); p.conds = c0; p.sex = s0; v.dx = JSON.parse(d0); return a && b && c; }"), 'mẫu nữ chỉ gợi ý khi bệnh nhân nữ có rối loạn tình dục; mẫu thư giãn cho mọi rối loạn tình dục'
            # máy đang dùng có mẫu bản cũ -> updateSeedTpls thêm câu một lần
            assert pg.evaluate("async () => { const t = S.tpls.find(x => x.id === 'adv_psych'); t.text = t.text.replace(' Tránh mang thai trong thời gian sử dụng thuốc.', ''); S.settings.tplUpdated = []; await updateSeedTpls(); return (t.text.match(/Tránh mang thai/g) || []).length; }") == 1
            # tiền sử ghi "đang sử dụng rượu" -> chặn benzodiazepin; "không ..." hoặc "đã bỏ rượu" không chặn; zopiclon không bị quy tắc này chặn
            RB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /đang sử dụng rượu|có uống rượu bia/.test(r)).length"
            rb0 = pg.evaluate("() => curP().condNote"); al0 = pg.evaluate("() => (curP().risk || {}).alcohol || 'no'")
            pg.evaluate("() => { curP().risk = {...(curP().risk || {}), alcohol: 'no'}; }")
            pg.evaluate("() => { curP().condNote = 'Đã bỏ rượu 2 năm; không đang sử dụng rượu'; }")
            assert pg.evaluate(RB, 'diaz5') == 0
            pg.evaluate("() => { curP().condNote = 'THA 5 năm. Đang sử dụng rượu 3 cốc/ngày'; }")
            assert [pg.evaluate(RB, x) for x in ['diaz5', 'loraz1', 'alpra05n', 'clona2', 'broma6']] == [1, 1, 1, 1, 1], 'đang sử dụng rượu phải chặn benzodiazepin'
            assert pg.evaluate(RB, 'zopi7n') == 0
            pg.evaluate("() => { curP().condNote = ''; curP().risk.alcohol = 'heavy'; }")
            assert pg.evaluate(RB, 'diaz5') == 1, 'uống rượu bia thường xuyên, nhiều phải chặn benzodiazepin'
            pg.evaluate("() => { curP().risk.alcohol = 'some'; }")
            assert pg.evaluate(RB, 'diaz5') == 1, 'uống rượu bia thỉnh thoảng cũng chặn benzodiazepin'
            pg.evaluate("([s, a]) => { curP().condNote = s; curP().risk.alcohol = a; }", [rb0, al0])
            # tích ô đang cho con bú -> chặn mọi thuốc thần kinh – tâm thần; thuốc nhóm khác không bị chặn
            BB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /cho con bú/.test(r)).length"
            bb0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, sex: curP().sex, hpi: curV().hpi})")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'breastfeeding'); p.condNote = ''; curV().hpi = ''; }")
            assert pg.evaluate(BB, 'sert50') == 0
            pg.evaluate("() => { curP().conds.push('breastfeeding'); curP().sex = 'Nữ'; }")
            neuro_b = pg.evaluate("() => DRUGS_SEED.filter(d => d.g === 'neuro' && !/sertralin|paroxetin/.test(d.hc)).map(d => d.id)")
            assert all(pg.evaluate(BB, x) == 1 for x in neuro_b), 'cho con bú phải chặn mọi thuốc thần kinh – tâm thần'
            assert pg.evaluate(BB, 'cipro500') == 0
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = o.sex; curV().hpi = o.hpi; }", bb0)
            # pregabalin: tiền sử ghi không dung nạp galactose / thiếu lactase Lapp / kém hấp thu glucose – galactose -> chặn
            GB = "() => drugBlockReasons(curP(), curV(), drugById('pregab75')).filter(r => /galactose/.test(r)).length"
            assert pg.evaluate("() => { const d = drugById('pregab75'); return !!d && d.renal.length === 3 && /15–29: 25–150/.test(d.dnote); }"), 'thiếu pregabalin / liều theo thận'
            gl0 = pg.evaluate("() => curP().condNote")
            pg.evaluate("() => { curP().condNote = 'Viêm dạ dày'; }")
            assert pg.evaluate(GB) == 0
            for note in ['Không dung nạp galactose bẩm sinh', 'Thiếu lactase Lapp', 'Kém hấp thu glucose – galactose']:
                pg.evaluate("(s) => { curP().condNote = s; }", note)
                assert pg.evaluate(GB) == 1, note
            assert pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('gaba300n')).filter(r => /galactose/.test(r)).length") == 0
            pg.evaluate("(s) => { curP().condNote = s; }", gl0)
            # propranolol: hen/COPD, rối loạn nhịp, suy tim (ô bệnh nền), bệnh mạch ngoại biên nặng (tiền sử) -> chặn
            PRB = "() => drugBlockReasons(curP(), curV(), drugById('propra40')).filter(r => /^propranolol:/.test(r)).length"
            pr0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, dx: curV().dx})")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => !['asthma','af','heart_failure'].includes(k)); p.condNote = ''; curV().dx = {...curV().dx, main: 'Lo âu', secondary: '', icd: ''}; }")
            assert pg.evaluate(PRB) == 0
            for k in ['asthma', 'af', 'heart_failure']:
                pg.evaluate("(k) => { const p = curP(); p.conds = p.conds.filter(x => !['asthma','af','heart_failure'].includes(x)).concat([k]); }", k)
                assert pg.evaluate(PRB) == 1, k
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(x => !['asthma','af','heart_failure'].includes(x)); p.condNote = 'Bệnh mạch ngoại biên nặng, đau cách hồi'; }")
            assert pg.evaluate(PRB) == 1, 'bệnh mạch ngoại biên nặng phải chặn propranolol'
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; curV().dx = o.dx; }", pr0)
            assert pg.evaluate("() => ['piracetam','ginkgo','vinpocetin','cholalf','nicergolin','silymarin'].every(id => { const d = drugById(id); return d && !/mg/.test(d.n); })"), 'thiếu thuốc hỗ trợ thần kinh / silymarin'
            # tuổi < 18 hoặc > 65 -> chặn benzodiazepin; 40 tuổi không chặn
            AGB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /benzodiazepin —/.test(r)).length"
            ag0 = pg.evaluate("() => JSON.stringify({dob: curP().dob || '', by: curP().birthYear ?? null})")
            for age, exp in [(40, 0), (16, 1), (70, 1), (65, 0), (18, 0)]:
                pg.evaluate("(a) => { const p = curP(); p.dob = ''; p.birthYear = Number(curV().date.slice(0, 4)) - a; }", age)
                assert pg.evaluate(AGB, 'diaz5') == exp, (age, exp)
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.dob = o.dob; p.birthYear = o.by; }", ag0)
            # thuốc THA nhóm A–D: chống chỉ định -> chặn, thận trọng -> cảnh báo (VNHA 2026 Bảng 10.5)
            HB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /VNHA 2026/.test(r)).length"
            HC = "(id) => checkAll(curP(), curV(), [{line: {id: 'L_h', drugId: id}, drug: drugById(id)}]).items.filter(w => w.kind === 'Thận trọng (VNHA 2026)').length"
            h0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, sex: curP().sex, vit: curV().vitals, orders: curV().orders, hpi: curV().hpi})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.conds = p.conds.filter(k => !['asthma','heart_failure','gout','diabetes','pregnant'].includes(k)); p.condNote = ''; v.hpi = ''; v.vitals = {...v.vitals, pulse: 72}; v.orders = v.orders.filter(o => !['na','k','bhcg'].includes(o.key)); }")
            assert [pg.evaluate(HB, x) for x in ['telmi40', 'meto50', 'nife30', 'hctz25']] == [0, 0, 0, 0]
            pg.evaluate("() => { curP().condNote = 'Tiền sử phù mạch khi dùng captopril'; }")
            assert pg.evaluate(HB, 'lisi10') == 1 and pg.evaluate(HB, 'telmi40') == 0, 'phù mạch chỉ chống chỉ định ức chế men chuyển'
            pg.evaluate("() => { curP().condNote = 'Đang mang thai 12 tuần'; curP().sex = 'Nữ'; }")
            assert [pg.evaluate(HB, x) for x in ['telmi40', 'peri5', 'hctz25', 'nife30']] == [1, 1, 1, 0], 'mang thai: chặn A và D, không chặn nifedipin'
            pg.evaluate("() => { const p = curP(); p.condNote = ''; p.conds.push('asthma'); }")
            assert pg.evaluate(HB, 'carve625') == 1 and pg.evaluate(HB, 'meto50') == 0 and pg.evaluate(HC, 'meto50') == 1, 'hen: chặn chẹn beta không chọn lọc, chọn lọc chỉ thận trọng'
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'asthma'); curV().vitals.pulse = 45; }")
            assert pg.evaluate(HB, 'biso25') == 1, 'mạch < 50 phải chặn chẹn beta'
            pg.evaluate("() => { curV().vitals.pulse = 72; curP().conds.push('heart_failure'); }")
            assert pg.evaluate(HB, 'dilti60') == 1 and pg.evaluate(HB, 'amlo5') == 0 and pg.evaluate(HC, 'amlo5') == 1
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'heart_failure'); curV().orders.push({id: 'o_k_h', key: 'k', name: 'Kali', unit: 'mmol/L', ref: '', type: 'n', value: 2.8, flag: '', note: ''}); }")
            assert pg.evaluate(HB, 'inda15') == 1, 'K < 3 phải chặn lợi tiểu thiazid'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = o.sex; v.vitals = o.vit; v.orders = o.orders; v.hpi = o.hpi; }", h0)
            # nguy cơ tim mạch: bảng kiểm VNHA 2026 + SCORE2-AP
            cv0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, sex: curP().sex, dob: curP().dob || '', by: curP().birthYear ?? null, risk: curP().risk, fam: curP().famNote || '', vit: curV().vitals, orders: curV().orders, w: curP().weight, waist: curP().waist})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.conds = []; p.sex = 'Nữ'; p.dob = ''; p.birthYear = Number(v.date.slice(0, 4)) - 45; p.risk = {...(p.risk || {}), smoke: 'never'}; p.famNote = ''; p.weight = 50; p.waist = 70; v.vitals = {...v.vitals, sbp: 135, dbp: 82, weight: 50, height: 160, waist: 70}; v.orders = v.orders.filter(o => !['ldl','hdl','chol','tg','glu','hba1c','acr','creat'].includes(o.key)); }")
            pg.evaluate("() => { window._rOf = renalOf; renalOf = () => null; }")   # bỏ eGFR của lượt khám cũ khi thử
            assert pg.evaluate("() => cvRisk(curP(), curV()).level") == 'Thấp', 'tiền THA, không YTNC -> thấp'
            pg.evaluate("() => { curV().vitals.sbp = 150; curV().vitals.dbp = 92; }")
            assert pg.evaluate("() => cvRisk(curP(), curV()).level") == 'Trung bình'
            pg.evaluate("() => { curP().conds = ['diabetes']; }")
            assert pg.evaluate("() => cvRisk(curP(), curV()).level") == 'Cao', 'đái tháo đường -> cao'
            pg.evaluate("() => { curP().conds = []; curV().orders.push({id: 'o_tc', key: 'chol', name: 'Cholesterol', unit: 'mmol/L', ref: '', type: 'n', value: 6.2, flag: '', note: ''}, {id: 'o_hdl', key: 'hdl', name: 'HDL', unit: 'mmol/L', ref: '', type: 'n', value: 1.3, flag: '', note: ''}); curP().risk.smoke = 'current'; }")
            assert pg.evaluate("() => cvRisk(curP(), curV()).score") == 15, 'SCORE2-AP: nữ 45 tuổi hút thuốc, HATT 150, non-HDL 4,9 -> 15%'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.sex = o.sex; p.dob = o.dob; p.birthYear = o.by; p.risk = o.risk; p.famNote = o.fam; v.vitals = o.vit; v.orders = o.orders; p.weight = o.w; p.waist = o.waist; }", cv0)
            pg.evaluate("() => { renalOf = window._rOf; }")
            pg.evaluate("go({name: 'visit', pid: curP().id, vid: curV().id, step: 1})"); pg.wait_for_timeout(300)
            assert 'VNHA 2026' in pg.inner_text('[data-live="cvrisk"]'), 'thẻ Nguy cơ tim mạch phải hiện ở bước 1'
            assert pg.locator('[data-live="cvrisk"] a[href*="caremeyeulayminh.com"]').count() == 1 and pg.locator('[data-live="cvrisk"] a[href*="prevent-calculator"]').count() == 1 and pg.locator('[data-live="cvrisk"] a[href*="mdcalc.com"]').count() == 3
            assert 'Chỉ số để nhập PREVENT-CVD' in pg.inner_text('[data-live="cvrisk"]')
            # sửa 2026-11-02: không tích ô mang thai thì không chặn nhầm vì câu tiền sử sản khoa / dự định / phòng tránh / β-hCG cũ đã sinh
            pf0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, sex: curP().sex, hpi: curV().hpi, reason: curV().reason, orders: curV().orders})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.sex = 'Nữ'; p.conds = p.conds.filter(k => !['pregnant','breastfeeding'].includes(k)); v.hpi = ''; v.reason = ''; v.orders = v.orders.filter(o => o.key !== 'bhcg'); }")
            for note in ['PARA 2002, mang thai 2 lần', 'Tránh mang thai khi dùng thuốc', 'Dự định mang thai năm sau', 'Lần mang thai trước bị tiền sản giật', 'Không mang thai', 'Chưa có thai', 'Sau mang thai bị trầm cảm']:
                pg.evaluate("(s) => { curP().condNote = s; }", note)
                assert pg.evaluate("() => pregnancyReason(curP(), curV())") == '', note
            for note in ['Đang mang thai 10 tuần', 'Có thai 8 tuần', 'mang thai', 'Đang mang thai lần đầu']:
                pg.evaluate("(s) => { curP().condNote = s; }", note)
                assert pg.evaluate("() => pregnancyReason(curP(), curV())") != '', note
            pg.evaluate("() => { const p = curP(), v = curV(); p.condNote = 'Sau sinh 3 tháng'; p.visits.find(x => x !== v).orders.push({id: 'o_hcg_old', key: 'bhcg', name: 'β-hCG', unit: 'mIU/mL', ref: '', type: 'n', value: 5000, flag: '', note: ''}); }")
            assert pg.evaluate("() => pregnancyReason(curP(), curV())") == '', 'β-hCG cũ sau khi đã sinh không tính'
            pg.evaluate("() => { curP().sex = 'Nam'; curP().condNote = 'mang thai'; }")
            assert pg.evaluate("() => pregnancyReason(curP(), curV())") == '', 'bệnh nhân nam không bao giờ mang thai'
            pg.evaluate("() => { const p = curP(); p.sex = 'Nữ'; p.conds = p.conds.filter(k => k !== 'breastfeeding'); }")
            for note, exp in [('Đã cai sữa, thôi cho con bú', False), ('Trước đây cho con bú 12 tháng', False), ('Không cho con bú', False), ('Sinh con 3 tháng, đang cho con bú', True)]:
                pg.evaluate("(s) => { curP().condNote = s; }", note)
                assert pg.evaluate("() => breastfeeding(curP(), curV())") == exp, note
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = o.sex; v.hpi = o.hpi; v.reason = o.reason; v.orders = o.orders; p.visits.forEach(x => { if(x !== v) x.orders = (x.orders || []).filter(q => q.id !== 'o_hcg_old'); }); }", pf0)
            # sildenafil: nitrat, tiền sử tim mạch, HA < 90/50 hoặc > 170/100 -> chặn
            SB2 = "() => drugBlockReasons(curP(), curV(), drugById('silde50')).filter(r => /^sildenafil:/.test(r)).length"
            sd0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, meds: curP().meds, vit: curV().vitals, hpi: curV().hpi, dx: curV().dx, sex: curP().sex, dob: curP().dob || '', by: curP().birthYear ?? null})")
            pg.evaluate("() => { window._rOf2 = renalOf; renalOf = () => ({egfr: 75, crcl: 80}); }")
            pg.evaluate("() => { const p = curP(), v = curV(); p.sex = 'Nam'; p.conds = p.conds.filter(k => !['af','heart_failure','cvd'].includes(k)); p.condNote = ''; p.meds = []; v.hpi = ''; v.dx = {...v.dx, icd: '', icd2: ''}; v.vitals = {...v.vitals, sbp: 125, dbp: 78}; }")
            assert pg.evaluate(SB2) == 0 and pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('tada20')).filter(r => /^tadalafil:/.test(r)).length") == 0
            for setup in ["() => { curP().meds = [{id: 'm_n', text: 'Isosorbid mononitrat 60 mg', dose: ''}]; }",
                          "() => { curP().meds = []; curP().condNote = 'Nhồi máu cơ tim 2023'; }",
                          "() => { curP().condNote = ''; curP().conds.push('af'); }",
                          "() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'af'); curV().vitals.sbp = 85; }",
                          "() => { curV().vitals.sbp = 175; }",
                          "() => { curV().vitals.sbp = 125; curP().sex = 'Nữ'; }",
                          "() => { curP().sex = 'Nam'; renalOf = () => ({egfr: 25, crcl: 40}); }",
                          "() => { renalOf = () => ({egfr: 45, crcl: 28}); }",
                          "() => { renalOf = () => ({egfr: 75, crcl: 80}); const p = curP(); p.dob = ''; p.birthYear = Number(curV().date.slice(0, 4)) - 16; }"]:
                pg.evaluate(setup)
                assert pg.evaluate(SB2) == 1, setup
                assert pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('tada20')).filter(r => /^tadalafil:/.test(r)).length") == 1, 'tadalafil cùng quy tắc: ' + setup
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.meds = o.meds; v.vitals = o.vit; v.hpi = o.hpi; v.dx = o.dx; p.sex = o.sex; p.dob = o.dob; p.birthYear = o.by; renalOf = window._rOf2; }", sd0)
            # mang thai (ô hồ sơ / tiền sử ghi) -> chặn toàn bộ nhóm thần kinh – tâm thần; thuốc nhóm khác không bị chặn
            PB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /^đang mang thai/.test(r)).length"
            pg0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote, sex: curP().sex, hpi: curV().hpi, reason: curV().reason, orders: curV().orders})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.conds = p.conds.filter(k => k !== 'pregnant'); p.condNote = 'Đã từng mang thai 2 lần'; v.hpi = ''; v.reason = ''; v.orders = (v.orders || []).filter(o => o.key !== 'bhcg'); }")
            assert pg.evaluate(PB, 'sert50') == 0 and pg.evaluate(PB, 'gaba300n') == 0
            pg.evaluate("() => { curP().condNote = 'Đang mang thai 10 tuần'; curP().sex = 'Nữ'; }")
            neuro = pg.evaluate("() => DRUGS_SEED.filter(d => d.g === 'neuro').map(d => d.id)")
            assert all(pg.evaluate(PB, x) == 1 for x in neuro), 'mang thai phải chặn mọi thuốc thần kinh – tâm thần'
            assert pg.evaluate(PB, 'tiane12') == 1 and pg.evaluate(PB, 'cipro500') == 0
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; p.sex = o.sex; v.hpi = o.hpi; v.reason = o.reason; v.orders = o.orders; }", pg0)
            # chẩn đoán phụ có mã ICD riêng: bệnh nền lấy từ mã phụ; cảnh báo ½ liều sertralin nhận mã trầm cảm ở cột phụ
            d20 = pg.evaluate("() => JSON.stringify(curV().dx)")
            pg.evaluate("() => { curV().dx = {...curV().dx, main: 'Viêm dạ dày', icd: 'K29.7 – Viêm dạ dày, không đặc hiệu', icd2: 'G40.9 – Động kinh, không đặc hiệu', secondary: ''}; }")
            assert pg.evaluate("() => ctxOf(curP(), curV()).conds.has('epilepsy')"), 'mã ICD phụ phải đưa bệnh nền vào kiểm tra'
            assert pg.evaluate("() => dxCodes(curV())") == ['K29.7', 'G40.9']
            pg.evaluate("(s) => { curV().dx = JSON.parse(s); }", d20)
            # sertralin: ICD trầm cảm + (gan mạn hoặc 6–12 tuổi) -> cảnh báo giảm ½ liều (không chặn)
            HD = "(id) => checkAll(curP(), curV(), [{line: {id: 'L_hd', drugId: id}, drug: drugById(id)}]).items.filter(w => w.kind === 'Liều (quy tắc phòng khám)' && !/— chỉnh liều$/.test(w.title)).length"
            hd0 = pg.evaluate("() => JSON.stringify({dx: curV().dx, conds: curP().conds, dob: curP().dob || null, by: curP().birthYear || null})")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'liver'); curV().dx = {...curV().dx, main: 'Giai đoạn trầm cảm vừa', secondary: '', icd: 'F32.1 – Giai đoạn trầm cảm vừa'}; }")
            assert pg.evaluate(HD, 'sert50') == 0
            pg.evaluate("() => { curP().conds.push('liver'); }")
            assert pg.evaluate(HD, 'sert50') == 1 and pg.evaluate(HD, 'fluox20n') == 0, 'gan mạn + trầm cảm phải cảnh báo ½ liều sertralin'
            assert 'Quy tắc phòng khám' not in pg.evaluate("() => { const p = curP(), j0 = p.job; p.job = ''; const k = checkAll(p, curV(), [{line: {id: 'L_hd', drugId: 'sert50'}, drug: drugById('sert50')}]).items.map(w => w.kind); p.job = j0; return k; }"), 'chỉ cảnh báo, không chặn'
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'liver'); p.dob = (Number(curV().date.slice(0, 4)) - 9) + '-01-01'; }")
            assert pg.evaluate(HD, 'sert50') == 1, 'trẻ 9 tuổi + trầm cảm phải cảnh báo ½ liều'
            assert pg.evaluate("() => halfDoseReasons(curP(), curV(), drugById('fluvo100')).length") == 1, 'fluvoxamin cũng cảnh báo ½ liều'
            assert pg.evaluate("() => { const d = drugById('fluvo100'); return d && d.cls === 'SSRI' && isSsriSnri(d); }"), 'fluvoxamin có trong danh mục, nhóm SSRI'
            pg.evaluate("() => { curV().dx = {...curV().dx, icd: 'F41.1 – Rối loạn lo âu lan toả'}; }")
            assert pg.evaluate(HD, 'sert50') == 0
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); curV().dx = o.dx; p.conds = o.conds; p.dob = o.dob || ''; if(o.by) p.birthYear = o.by; }", hd0)
            # olanzapin: QT kéo dài (ô hồ sơ) / hạ huyết áp tư thế (ICD I95.1 hoặc ghi chữ) -> chặn
            OB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /^olanzapin:/.test(r)).length"
            ol0 = pg.evaluate("() => JSON.stringify({dx: curV().dx, hpi: curV().hpi, conds: curP().conds, note: curP().condNote, risk: curP().risk || {}})")
            pg.evaluate("() => { curP().risk = {...(curP().risk || {}), smoke: 'never'}; }")   # từ 2026-11-16 tiền sử hút thuốc (kể cả đã bỏ) chặn olanzapin
            pg.evaluate("() => { const p = curP(), v = curV(); p.conds = p.conds.filter(k => k !== 'qt_long'); p.condNote = 'Không hạ huyết áp tư thế'; v.hpi = ''; v.dx = {...v.dx, main: 'Viêm dạ dày', secondary: '', icd: ''}; v.orders = (v.orders || []).filter(o => o.key !== 'ecg'); }")
            assert pg.evaluate(OB, 'olan10n') == 0
            pg.evaluate("() => { curP().conds.push('qt_long'); }")
            assert pg.evaluate(OB, 'olan10n') == 1, 'QT kéo dài phải chặn olanzapin'
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'qt_long'); curV().dx = {...curV().dx, icd: 'I95.1 – Hạ huyết áp tư thế'}; }")
            assert pg.evaluate(OB, 'olan10f') == 1 and pg.evaluate(OB, 'sert50') == 0, 'hạ huyết áp tư thế phải chặn olanzapin'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); v.dx = o.dx; v.hpi = o.hpi; p.conds = o.conds; p.condNote = o.note; p.risk = o.risk; }", ol0)
            # fluoxetin: mất ngủ (bệnh sử / ICD), động kinh theo ICD, lo ngại tình dục -> chặn; sertralin không bị quy tắc này chặn
            FB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /^fluoxetin:/.test(r)).length"
            fl0 = pg.evaluate("() => JSON.stringify({dx: curV().dx, hpi: curV().hpi, reason: curV().reason, conds: curP().conds, note: curP().condNote, mental: curV().mental})")
            pg.evaluate("() => { const p = curP(), v = curV(); p.conds = p.conds.filter(k => !['epilepsy','sexual_dysf'].includes(k)); p.condNote = ''; v.mental = {sx: [], hist: [], excl: []}; v.reason = ''; v.hpi = 'Ngủ tốt, không mất ngủ'; v.dx = {...v.dx, main: 'Viêm dạ dày', secondary: '', icd: ''}; }")
            assert pg.evaluate(FB, 'fluox20n') == 0
            pg.evaluate("() => { curV().hpi = 'Khó ngủ 2 tuần'; }")
            assert pg.evaluate(FB, 'fluox20n') == 1 and pg.evaluate(FB, 'sert50') == 0, 'mất ngủ phải chặn fluoxetin'
            pg.evaluate("() => { const v = curV(); v.hpi = ''; v.dx = {...v.dx, icd: 'G40.9 – Động kinh, không đặc hiệu'}; }")
            assert pg.evaluate(FB, 'fluox20f') == 1, 'ICD động kinh phải chặn fluoxetin'
            pg.evaluate("() => { const v = curV(); v.dx = {...v.dx, icd: ''}; curP().condNote = 'Lo ngại rối loạn cương'; }")
            assert pg.evaluate(FB, 'fluox20n') == 1, 'lo ngại tình dục phải chặn fluoxetin'
            pg.evaluate("(s) => { const p = curP(), v = curV(), o = JSON.parse(s); v.dx = o.dx; v.hpi = o.hpi; v.reason = o.reason; p.conds = o.conds; p.condNote = o.note; v.mental = o.mental; }", fl0)
            # rối loạn / lo ngại tình dục (ô hồ sơ hoặc ghi chữ) -> chặn paroxetin
            XB = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /paroxetin gây rối loạn chức năng tình dục/.test(r)).length"
            sx0 = pg.evaluate("() => JSON.stringify({conds: curP().conds, note: curP().condNote})")
            pg.evaluate("() => { const p = curP(); p.conds = p.conds.filter(k => k !== 'sexual_dysf'); p.condNote = 'Không rối loạn cương'; curV().mental = {sx: [], hist: [], excl: []}; }")
            assert pg.evaluate(XB, 'parox20n') == 0
            pg.evaluate("() => { curP().condNote = 'Lo ngại rối loạn cương dương'; }")
            assert pg.evaluate(XB, 'parox20n') == 1 and pg.evaluate(XB, 'escit10') == 0
            pg.evaluate("() => { const p = curP(); p.condNote = ''; p.conds = p.conds.concat(['sexual_dysf']); }")
            assert pg.evaluate(XB, 'parox20f') == 1, 'ô hồ sơ "Rối loạn / lo ngại chức năng tình dục" phải chặn paroxetin'
            pg.evaluate("(s) => { const p = curP(), o = JSON.parse(s); p.conds = o.conds; p.condNote = o.note; }", sx0)
            # venlafaxin: bệnh nền tăng huyết áp -> chặn (ca mẫu có THA)
            VH = "(id) => drugBlockReasons(curP(), curV(), drugById(id)).filter(r => /^bệnh nền tăng huyết áp/.test(r)).length"
            assert pg.evaluate("curP().conds.includes('htn')") and pg.evaluate(VH, 'venla75n') == 1 and pg.evaluate(VH, 'dulox30n') == 0
            dx0 = pg.evaluate("() => JSON.stringify(curV().dx)")
            pg.evaluate("() => { const v = curV(); curP().conds = curP().conds.filter(k => k !== 'htn'); v.dx = {...v.dx, icd: '', main: 'Viêm dạ dày', secondary: ''}; }")
            assert pg.evaluate(VH, 'venla75f') == 0, 'không có THA (hồ sơ, ICD, chẩn đoán) thì không chặn'
            pg.evaluate("() => { curV().dx.secondary = 'Tăng huyết áp độ 1'; }")
            assert pg.evaluate(VH, 'venla75f') == 1, 'THA ghi trong chẩn đoán kèm theo cũng phải chặn'
            pg.evaluate("(s) => { curP().conds.push('htn'); curV().dx = JSON.parse(s); }", dx0)
            # carbamazepin: điện tim có block nhĩ thất -> chặn
            A = "(t) => avBlockText(t)"
            for txt in ['Block nhĩ thất độ I', 'Blốc nhĩ thất cấp II', 'BAV độ III', 'AV block 1st degree', 'Nhịp xoang, block AV độ I']:
                assert pg.evaluate(A, txt), txt
            for txt in ['Không block nhĩ thất', 'Nhịp xoang, trục trung gian', 'Block nhánh phải hoàn toàn']:
                assert not pg.evaluate(A, txt), txt
            pg.evaluate("() => { const v = curV(); v.rx = []; v.orders = v.orders.filter(o => o.key !== 'ecg').concat([{id: 'o_ecg_av', key: 'ecg', name: 'Điện tim (ECG)', type: 't', value: 'Nhịp xoang 60 l/ph, block nhĩ thất độ I', note: ''}]); }")
            pg.evaluate("addRx('carba200n')"); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().rx.length") == 0, 'carbamazepin phải bị chặn khi có block nhĩ thất'
            assert 'block nhĩ thất' in pg.evaluate("() => drugBlockReasons(curP(), curV(), drugById('carba200f')).join(' ')")
            pg.evaluate("(s) => { const v = curV(), o = JSON.parse(s); v.rx = o.rx; v.orders = o.orders; curP().meds = o.meds; savePatient(curP()); }", st2)

            # 6c. Khám tâm thần + gợi ý chẩn đoán (BYT 2020, Bài 18–23)
            DX = """(o) => { const v = curV(); v.mental = Object.assign({sx: [], hist: [], excl: []}, o);
                       const r = psyDx(curP(), v); return {codes: r.sugs.filter(s => s.ok).map(s => s.code), all: r.sugs.map(s => s.code),
                       alerts: r.alerts.map(a => a.t), todo: r.todo.join(' | ')}; }"""
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 1})"); pg.wait_for_timeout(200)
            dep = ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_sleep', 'dep_pessim']
            r = pg.evaluate(DX, {'sx': dep, 'weeks': 3})
            assert r['codes'] == ['F32.1'], r
            assert 'MDQ' in r['todo'] and 'TSH' in r['todo'], r
            assert pg.evaluate(DX, {'sx': dep, 'weeks': 1})['codes'] == [], 'trầm cảm < 2 tuần không được đủ tiêu chuẩn'
            assert pg.evaluate(DX, {'sx': dep, 'weeks': 3, 'hist': ['hypomania']})['codes'] == ['F31.3']
            sev = ['dep_mood', 'dep_anhed', 'dep_energy', 'dep_conc', 'dep_guilt', 'dep_sleep', 'dep_appetite', 'psy_delus']
            assert pg.evaluate(DX, {'sx': sev, 'weeks': 4, 'hist': ['dep']})['codes'] == ['F33.3']
            # trầm cảm đủ số lượng nặng (3/3 + 4/7): chưa xác nhận "đặc biệt nặng" -> vừa; xác nhận -> nặng
            sev4 = ['dep_mood', 'dep_anhed', 'dep_energy', 'dep_conc', 'dep_guilt', 'dep_pessim', 'dep_sleep']
            r = pg.evaluate("(o) => { const v = curV(); v.mental = Object.assign({sx: [], hist: [], excl: []}, o); const s = psyDx(curP(), v).sugs.find(x => x.ok); return s && [s.code, s.note]; }", {'sx': sev4, 'weeks': 3, 'hist': ['hypomania']})
            assert r[0] == 'F31.3' and 'chưa xác nhận' in r[1], r
            assert pg.evaluate(DX, {'sx': sev4, 'weeks': 3, 'hist': ['hypomania'], 'severe': True})['codes'] == ['F31.4']
            assert pg.evaluate(DX, {'sx': sev4, 'weeks': 3, 'severe': True})['codes'] == ['F32.2']
            man = ['man_mood', 'man_talk', 'man_sleep', 'man_grand']
            assert pg.evaluate(DX, {'sx': man, 'weeks': 1, 'impair': 'marked'})['codes'] == ['F30.1']
            assert pg.evaluate(DX, {'sx': man, 'weeks': 1, 'impair': 'none'})['codes'] == ['F30.0']
            # ICD-10 bản VN tr. 101: F31.7 cần hưng cảm + thêm ≥ 1 giai đoạn khác; F31.6 cần ≥ 2 tuần, tiền sử bất kỳ giai đoạn cảm xúc
            assert pg.evaluate(DX, {'hist': ['mania']})['codes'] == [] and pg.evaluate(DX, {'hist': ['mania', 'dep']})['codes'] == ['F31.7']
            assert pg.evaluate(DX, {'sx': ['mix_now'], 'weeks': 3, 'hist': ['dep']})['codes'] == ['F31.6']
            assert pg.evaluate(DX, {'sx': ['mix_now'], 'weeks': 1, 'hist': ['dep']})['codes'] == []
            assert pg.evaluate(DX, {'sx': man, 'weeks': 0.3, 'impair': 'none'})['codes'] == [], 'hưng cảm nhẹ cần ≥ 4 ngày'
            I11 = "(o) => { const v = curV(); v.mental = Object.assign({sx: [], hist: [], excl: []}, o); return psyDx(curP(), v).sugs.map(s => [s.code, s.i11 || '', s.note || '']); }"
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': dep, 'weeks': 3}))
            assert '6A70' in r['F32.1'][1] and '5/10' in r['F32.1'][1] and 'mức nhẹ' in r['F32.1'][2], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_avoid'], 'weeks': 8}))
            assert '6B40' in r['F43.1'][1], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['adhd_inatt', 'adhd_perv'], 'weeks': 30}))
            assert '6A05.0' in r['F90.0'][1], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['sud_alc', 'sud_crave', 'sud_toler', 'sud_neglect'], 'weeks': 60}))
            assert '3/3' in r['F10.2'][1] and '6C40.2' in r['F10.2'][1], r
            assert pg.evaluate("() => ICD11_MAP.every(r => r.length === 3) && icd11Of('F43.25')[1] === '6B43' && icd11Of('F31.6')[1].startsWith('6A60')")
            # Trẻ em – vị thành niên (ICD-10 bản VN tr. 162–191)
            assert pg.evaluate("() => ['thinh_luc', 'thi_luc'].every(k => LABS.some(r => r[1] === k && r[5] === 't'))"), 'thiếu đo thính lực / thị lực'
            assert pg.evaluate("() => ['F82','F83','F84.2','F84.3','F93.3','F93.8','F94.1','F94.2','F98.6'].every(c => ICD.some(r => r[0] === c))"), 'thiếu mã ICD trẻ em'
            dv = ['dev_read', 'dev_math', 'dev_motor', 'dev_iq', 'dev_impair', 'dev_excl']
            r = pg.evaluate(DX, {'sx': dv})
            assert set(r['codes']) == {'F81.3', 'F82', 'F83'}, r
            assert pg.evaluate(DX, {'sx': ['dev_expr', 'dev_iq', 'dev_excl']})['codes'] == ['F80.1']
            assert pg.evaluate(DX, {'sx': ['sep_anx', 'sep_6y', 'emo_4wk', 'emo_excl']})['codes'] == ['F93.0']
            assert pg.evaluate(DX, {'sx': ['sep_anx', 'emo_4wk', 'emo_excl']})['codes'] == [], 'lo âu chia ly cần khởi phát < 6 tuổi'
            assert pg.evaluate(DX, {'sx': ['mut_sel']})['codes'] == ['F94.0']
            assert pg.evaluate(DX, {'sx': ['mut_sel', 'asd_social']})['codes'] == [] or 'F94.0' not in pg.evaluate(DX, {'sx': ['mut_sel', 'asd_social']})['codes']
            tic = ['tic_daily', 'tic_18', 'tic_excl']
            assert pg.evaluate(DX, {'sx': ['tic_motor'] + tic})['codes'] == ['F95.0']
            assert pg.evaluate(DX, {'sx': ['tic_motor', 'tic_12m'] + tic})['codes'] == ['F95.1']
            assert pg.evaluate(DX, {'sx': ['tic_motor', 'tic_vocal', 'tic_12m'] + tic})['codes'] == ['F95.2']
            assert pg.evaluate(DX, {'sx': ['asd_s1', 'asd_s3', 'asd_r1', 'asd_nodelay', 'asd_excl']})['codes'] == ['F84.5']
            assert pg.evaluate(DX, {'sx': ['stereo', 'stereo_self', 'f98_excl']})['codes'] == ['F98.4']
            assert pg.evaluate(DX, {'sx': ['stutter']})['codes'] == ['F98.5']
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['tic_motor', 'tic_vocal', 'tic_12m'] + tic}))
            assert '8A05.00' in r['F95.2'][1], r
            assert pg.evaluate(DX, {'sx': dep + ['dep_suicide'], 'weeks': 3})['alerts'] == ['Có ý tưởng / hành vi tự sát']
            r = pg.evaluate(DX, {'sx': dep, 'weeks': 3, 'excl': ['subst']})
            assert r['codes'] == [] and 'F32.1' in r['all'], 'có yếu tố do chất thì không được "đủ tiêu chuẩn"'
            r = pg.evaluate(DX, {'sx': ['dep_mood', 'anx_fear', 'anx_motor', 'anx_auto'], 'weeks': 8})
            assert 'F41.2' in r['codes'], r
            # rối loạn sự thích ứng: chọn mã con theo biểu hiện ưu thế; thiếu khởi phát / suy giảm thì "Chưa đủ"
            ADJ = "(o) => { const v = curV(); v.mental = Object.assign({sx: [], hist: [], excl: []}, o); return psyDx(curP(), v).sugs.filter(s => /^F43\\.2/.test(s.code)).map(s => [s.code, s.ok]); }"
            base = ['adj_stressor', 'adj_onset', 'adj_impair']
            assert pg.evaluate(ADJ, {'sx': base + ['adj_dep'], 'weeks': 3}) == [['F43.20', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_dep'], 'weeks': 10}) == [['F43.21', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_dep', 'adj_anx'], 'weeks': 6}) == [['F43.22', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_anx'], 'weeks': 6}) == [['F43.23', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_behav'], 'weeks': 6}) == [['F43.24', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_emo', 'adj_behav'], 'weeks': 6}) == [['F43.25', True]]
            assert pg.evaluate(ADJ, {'sx': ['adj_stressor', 'adj_anx'], 'weeks': 6}) == [['F43.23', False]], 'thiếu khởi phát / suy giảm -> Chưa đủ'
            assert pg.evaluate(ADJ, {'sx': ['adj_anx'], 'weeks': 6}) == [], 'không có sự kiện stress -> không gợi ý F43.2'
            # rà lại F43.2 (2026-11-16): F43.28; loạn thần, sự kiện thảm hoạ, lo âu lan toả đủ → Chưa đủ
            assert pg.evaluate(ADJ, {'sx': base + ['adj_other'], 'weeks': 6}) == [['F43.28', True]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_dep', 'psy_halluc'], 'weeks': 3}) == [['F43.20', False]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_anx', 'ptsd_event'], 'weeks': 3}) == [['F43.23', False]]
            assert pg.evaluate(ADJ, {'sx': base + ['adj_anx', 'gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_21', 'gad_excl'], 'weeks': 30}) == [['F43.23', False]]
            # lo âu khác + ăn uống: gợi ý mã đúng, đủ / chưa đủ
            SG = "(o) => { const v = curV(); v.mental = Object.assign({sx: [], hist: [], excl: []}, o); return psyDx(curP(), v).sugs.map(s => [s.code, s.ok]); }"
            assert ['F41.0', True] in pg.evaluate(SG, {'sx': ['pan_attacks', 'pan_sx', 'pan_excl'], 'weeks': 6})
            assert ['F41.0', False] in pg.evaluate(SG, {'sx': ['pan_attacks', 'pan_sx', 'pan_excl', 'phob_agora'], 'weeks': 6})
            assert ['F40.1', True] in pg.evaluate(SG, {'sx': ['phob_social', 'phob_sx', 'phob_avoid', 'phob_insight', 'phob_excl'], 'weeks': 6})
            assert ['F42.2', True] in pg.evaluate(SG, {'sx': ['ocd_obs', 'ocd_comp', 'ocd_own', 'ocd_2wk', 'ocd_impair'], 'weeks': 6})
            assert ['F42.1', False] in pg.evaluate(SG, {'sx': ['ocd_comp'], 'weeks': 6})
            assert ['F43.1', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_avoid', 'ptsd_arousal', 'ptsd_6m'], 'weeks': 10})
            assert ['F43.1', False] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_arousal', 'ptsd_6m'], 'weeks': 10}), 'sách: né tránh là bắt buộc'
            assert ['F43.0', False] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ast_acute'], 'weeks': 0}), 'F43.0 thiếu C1, E'
            assert ['F43.00', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ast_acute', 'ast_gad', 'ast_excl'], 'weeks': 0})
            assert ['F43.01', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ast_acute', 'ast_gad', 'ast_excl', 'ast_c2a', 'ast_c2b'], 'weeks': 0})
            assert ['F43.02', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ast_acute', 'ast_gad', 'ast_excl', 'ast_c2a', 'ast_c2b', 'ast_c2c', 'ast_c2e'], 'weeks': 0})
            assert ['F43.02', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ast_acute', 'ast_gad', 'ast_excl', 'ast_stupor'], 'weeks': 0})
            assert ['F43.1', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_avoid', 'ptsd_d1', 'ptsd_d4', 'ptsd_6m'], 'weeks': 10})
            assert ['F43.1', False] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_avoid', 'ptsd_d1', 'ptsd_6m'], 'weeks': 10}), 'D2 cần ≥ 2'
            assert ['F43.8', True] in pg.evaluate(SG, {'sx': ['ptsd_event', 'ptsd_reexp', 'ptsd_avoid', 'ptsd_amn', 'ptsd_6m', 'cptsd_affect', 'cptsd_self', 'cptsd_rel'], 'weeks': 20})
            assert ['F43.8', True] in pg.evaluate(SG, {'sx': ['pgd_loss', 'pgd_long', 'pgd_6m', 'pgd_impair'], 'weeks': 40})
            assert ['F50.0', True] in pg.evaluate(SG, {'sx': ['an_weight', 'an_self', 'an_body', 'an_endo'], 'weeks': 20})
            assert ['F50.1', False] in pg.evaluate(SG, {'sx': ['an_weight', 'an_self', 'an_body'], 'weeks': 20})
            assert ['F50.2', True] in pg.evaluate(SG, {'sx': ['bn_binge', 'bn_crave', 'bn_comp', 'bn_fat'], 'weeks': 20})
            assert not any(c.startswith('F50') for c, _ in pg.evaluate(SG, {'sx': ['scoff_s'], 'weeks': 2}))
            # rối loạn chức năng tình dục F52 (LEC6): đủ tiêu chuẩn chung -> đủ; thiếu -> chưa đủ; có trầm cảm -> chưa đủ (phân biệt)
            gen = ['sxg_unable', 'sxg_freq', 'sxg_6m', 'sxg_excl']
            assert ['F52.4', True] in pg.evaluate(SG, {'sx': ['sex_pe'] + gen, 'weeks': 30})
            assert ['F52.10', True] in pg.evaluate(SG, {'sx': ['sex_aversion'] + gen, 'weeks': 30})
            assert ['F52.0', False] in pg.evaluate(SG, {'sx': ['sex_libido', 'sxg_unable'], 'weeks': 30})
            assert ['F52.2', False] in pg.evaluate(SG, {'sx': ['sex_ed', 'dep_mood', 'dep_anhed', 'dep_conc', 'dep_sleep'] + gen, 'weeks': 30})
            assert ['F52.7', True] in pg.evaluate(SG, {'sx': ['sxg_hyper'], 'weeks': 30})
            # nhóm bổ sung 2026-10-30
            # Rối loạn nhận thức — ICD-10 bản VN tr. 47–62
            dg = ['dem_mem', 'dem_cog', 'dem_func', 'dem_clear', 'dem_emo', 'dem_6m']
            assert ['F00.1', True] in pg.evaluate(SG, {'sx': dg + ['dem_slow', 'dem_ad_excl'], 'weeks': 40})
            assert ['F00.1', False] in pg.evaluate(SG, {'sx': dg + ['dem_slow'], 'weeks': 40}), 'F00 cần loại trừ nguyên nhân khác (B)'
            assert ['F00.0', True] in pg.evaluate(SG, {'sx': dg + ['dem_early', 'dem_cortical', 'dem_ad_excl'], 'weeks': 40})
            assert ['F00.9', True] in pg.evaluate(SG, {'sx': dg + ['dem_early', 'dem_ad_excl'], 'weeks': 40})
            assert ['F03', True] in pg.evaluate(SG, {'sx': dg, 'weeks': 40})
            assert ['F02.0', True] in pg.evaluate(SG, {'sx': dg + ['dem_front', 'dem_front_mem'], 'weeks': 40})
            assert ['F02.1', True] in pg.evaluate(SG, {'sx': dg + ['dem_cjd', 'dem_cjd_neuro'], 'weeks': 10})
            assert ['F02.4', False] in pg.evaluate(SG, {'sx': dg + ['dem_hiv'], 'weeks': 40}), 'F02.4 cần loại trừ nguyên nhân khác'
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': dg + ['dem_slow', 'dem_ad_excl', 'dem_sev2', 'dem_x1', 'dem_x3'], 'weeks': 40}))
            assert 'Chữ số thứ 5: 4' in r['F00.1'][2] and 'chữ số thứ 6: 1' in r['F00.1'][2] and '6D80.1' in r['F00.1'][1] and '6D86.0' in r['F00.1'][1], r
            r = pg.evaluate(DX, {'sx': ['ad_rf1', 'ad_rf7']})
            assert 'Cờ đỏ Alzheimer' in r['alerts'] and r['codes'] == [] and r['all'] == [], r
            assert pg.evaluate("() => MENTAL_SX.find(g => g.g === 'dem').items.filter(i => /^ad_rf/.test(i[0])).length") == 10
            amn = ['amn_recent', 'amn_past', 'amn_noimm', 'amn_clear', 'amn_noglobal', 'amn_cause']
            assert pg.evaluate(DX, {'sx': amn})['codes'] == ['F04']
            assert ['F04', False] in pg.evaluate(SG, {'sx': amn + dg, 'weeks': 40}), 'hội chứng quên không đi cùng mất trí'
            mci = ['mci_f06', 'mci_2w', 'mci_mem', 'mci_test', 'mci_excl']
            assert pg.evaluate(DX, {'sx': mci})['codes'] == ['F06.70']
            assert pg.evaluate(DX, {'sx': mci + ['mci_sys']})['codes'] == ['F06.71']
            assert pg.evaluate(DX, {'sx': ['mci_f06', 'mci_2w', 'mci_excl']})['codes'] == [], 'cần ≥ 1 lĩnh vực'
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': [k for k in mci if k != 'mci_f06']}))
            assert '6D71' in r['F06.70'][1] and 'không bắt buộc' in r['F06.70'][1], r
            assert pg.evaluate("() => ['F02.8', 'F06.70', 'F06.71'].every(c => ICD.some(r => r[0] === c)) && icd11Of('F02.3')[1] === '6D85.0' && icd11Of('F04')[1] === '6D72'")
            assert ['F01.0', True] in pg.evaluate(SG, {'sx': dg + ['dem_vasc', 'dem_uneven', 'dem_focal', 'dem_step'], 'weeks': 40})
            assert ['F01.9', False] in pg.evaluate(SG, {'sx': dg + ['dem_vasc'], 'weeks': 40}), 'F01 cần G2, G3'
            # Cập nhật F00–F03 theo BYT 2020 Bài 1–3, ICD-11 (2026-11-06)
            lbd = ['dem_lbd_vh', 'dem_lbd_rbd']
            assert ['F02.8', True] in pg.evaluate(SG, {'sx': dg + lbd + ['dem_f02_excl'], 'weeks': 40})
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': dg + lbd + ['dem_f02_excl', 'dem_sev2'], 'weeks': 40}))
            assert '6D82&XS0T' in r['F02.8'][1] and 'G31.8' in r['F02.8'][2], r['F02.8']
            assert ['F02.3', False] in pg.evaluate(SG, {'sx': dg + ['dem_pd', 'dem_lbd_vh', 'dem_pd_1y'], 'weeks': 40})
            assert ['F02.8', False] in pg.evaluate(SG, {'sx': dg + ['dem_pd', 'dem_f02_excl'] + lbd, 'weeks': 40}), 'Parkinson + 2 dấu Lewy, chưa đủ 1 năm → thể Lewy'
            assert ['F02.3', True] in pg.evaluate(SG, {'sx': dg + ['dem_pd', 'dem_pd_1y', 'dem_f02_excl'] + lbd, 'weeks': 40})
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': dg + ['dem_vasc', 'dem_uneven', 'dem_focal', 'dem_step'], 'weeks': 40}))
            assert 'CT / MRI' in r['F01.0'][2] and '3 tháng' in r['F01.0'][2] and 'XS5W' in r['F01.0'][1], r['F01.0']
            assert ['F05.1', True] in pg.evaluate(SG, {'sx': ['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute', 'del_cause'] + dg, 'weeks': 40})
            assert ['F05.0', True] in pg.evaluate(SG, {'sx': ['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute', 'del_cause'], 'weeks': 0})
            assert ['F51.0', True] in pg.evaluate(SG, {'sx': ['ins_compl', 'ins_freq', 'slp_impair', 'slp_excl'], 'weeks': 6})
            assert ['F10.2', True] in pg.evaluate(SG, {'sx': ['sud_alc', 'sud_crave', 'sud_control', 'sud_withdraw', 'sud_12m'], 'weeks': 20})
            assert ['F17.1', False] in pg.evaluate(SG, {'sx': ['sud_tob', 'sud_harm'], 'weeks': 20})
            assert ['F63.0', True] in pg.evaluate(SG, {'sx': ['f63_excl', 'gam_2ep', 'gam_cont', 'gam_urge', 'gam_preocc'], 'weeks': 60})
            assert ['F91.3', False] in pg.evaluate(SG, {'sx': ['cd_odd', 'cd_pattern'], 'weeks': 30}), 'khoá cũ: F91.3 nay cần C, loại trừ'
            # F91, F63.8 theo ICD-10 bản VN tr. 177–181, ICD-11 6C73 (2026-11-07)
            _age = pg.evaluate("() => { const p = curP(), o = [p.dob, p.birthYear]; p.dob = ''; p.birthYear = Number(todayISO().slice(0, 4)) - 12; return o; }")
            assert ['F91.3', True] in pg.evaluate(SG, {'sx': ['cd1', 'cd2', 'cd3', 'cd7', 'cd_6m', 'cd_odd_c', 'cd_excl'], 'weeks': 30})
            assert ['F91.3', False] in pg.evaluate(SG, {'sx': ['cd1', 'cd2', 'cd3', 'cd7', 'cd_odd_c', 'cd_excl'], 'weeks': 8}), 'F91.3 cần ≥ 6 tháng'
            _r = pg.evaluate(SG, {'sx': ['cd10', 'cd17', 'cd18', 'cd_6m', 'cd_excl', 'cd_social'], 'weeks': 30}); assert ['F91.2', True] in _r, _r
            assert ['F91.0', True] in pg.evaluate(SG, {'sx': ['cd10', 'cd15', 'cd9', 'cd_6m', 'cd_excl', 'cd_family'], 'weeks': 30})
            assert ['F91.1', True] in pg.evaluate(SG, {'sx': ['cd10', 'cd15', 'cd22', 'cd_6m', 'cd_excl', 'cd_peer'], 'weeks': 30})
            r = pg.evaluate(SG, {'sx': ['cd1', 'cd2', 'cd10', 'cd15', 'cd22', 'cd_6m', 'cd_excl', 'cd_social'], 'weeks': 30})
            assert ['F91.2', True] in r and not any(x[0] == 'F91.3' for x in r), r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['cd1', 'cd2', 'cd3', 'cd7', 'cd_6m', 'cd_odd_c', 'cd_excl', 'odd_sev2'], 'weeks': 30}))
            assert 'Mức độ: trung bình' in r['F91.3'][2], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['cd10', 'cd17', 'cd18', 'cd_6m', 'cd_excl', 'cd_sev3', 'cd_social'], 'weeks': 30}))
            assert 'Mức độ: nặng' in r['F91.2'][2], r
            ied = ['ied_ep', 'ied_dispro', 'ied_3m', 'ied_imp', 'ied_excl', 'ied_impair']
            assert ['F63.8', True] in pg.evaluate(SG, {'sx': ied, 'weeks': 20})
            assert ['F63.8', False] in pg.evaluate(SG, {'sx': ied[:3], 'weeks': 20})
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ied, 'weeks': 20}))
            assert '6C73' in r['F63.8'][1], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ied + ['ied_sev2'], 'weeks': 20}))
            assert 'Mức độ: A2' in r['F63.8'][2], r
            pg.evaluate("(o) => { const p = curP(); p.dob = o[0]; p.birthYear = o[1]; }", _age)
            assert ['F44', True] in pg.evaluate(SG, {'sx': ['dis_sx', 'dis_noorg', 'dis_time'], 'weeks': 2})
            assert pg.evaluate("() => [7, 8, 13, 14, 18, 19, 22, 23, 52].map(x => scaleResult('hamd', x).t).join('|')") == 'Bình thường|Nhẹ|Nhẹ|Vừa|Vừa|Nặng|Nặng|Rất nặng|Rất nặng', 'ngưỡng HAM-D'
            # Ngưỡng MADRS (bác sĩ đặt 2026-11-12)
            assert pg.evaluate("() => [6, 7, 19, 20, 30, 31, 39, 40, 60].map(x => scaleResult('madrs', x).t).join('|')") == 'Bình thường / không có triệu chứng|Nhẹ|Nhẹ|Mức độ vừa phải|Mức độ vừa phải|Nghiêm trọng|Nghiêm trọng|Cực kỳ nghiêm trọng|Cực kỳ nghiêm trọng'
            # Trắc nghiệm tâm lý: sàng lọc trước, chẩn đoán / mức độ sau (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const ks = LABS.filter(l => l[0] === 'Trắc nghiệm tâm lý').map(l => l[1]);
              return [ks.length === new Set(ks).size, ks[0], ks.indexOf('bdi') > ks.indexOf('scs_f'), ks.indexOf('mmse') < ks.indexOf('bdi'), ks.length]; }""")
            assert r == [True, 'phq2', True, True, 73], r   # +Fagerström 2026-11-16, +ChEAT, ABOS 2026-12-05
            # Bảng chống chỉ định thuốc tâm thần + tiền sử tim mạch (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, m0 = p.meds, rx0 = v.rx, o0 = v.orders, n0 = p.condNote;
              const K = id => drugBlockReasons(p, v, drugById(id)).filter(x => /^chống chỉ định/.test(x)).join('|');
              const has = (id, re) => re.test(K(id));
              const rkC = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};   // từ 2026-11-16 rượu chặn TCA
              p.conds = []; p.meds = []; v.rx = []; v.orders = []; p.condNote = '';
              const z = ['sert50', 'amitri25', 'venla75n', 'carba200n', 'olan10n'].map(K).join('');
              p.conds = ['htn']; const a = [has('amitri25', /tim mạch/), has('venla75n', /tim mạch/), has('sert50', /tim mạch/), has('escit10n', /tim mạch/)];
              p.conds = ['bipolar']; const b = [has('sert50', /lưỡng cực/), has('mirta30n', /lưỡng cực/), has('olan10n', /lưỡng cực/)];
              p.conds = ['glaucoma']; const c = [has('dulox30n', /glôcôm/), has('amitri25', /glôcôm/)];
              p.conds = ['af']; const dd = has('carba200n', /rối loạn nhịp/);
              p.conds = ['dementia']; p.dob = ''; const by0 = p.birthYear; p.birthYear = +v.date.slice(0, 4) - 70; const e = has('quet100n', /sa sút/); p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX);
              p.conds = ['qt_long']; const f = [has('escit10n', /QT/), has('quet100n', /QT/)];
              p.conds = []; p.meds = [{id: 'mm', text: 'Moclobemid 150 mg'}]; const g = [has('sert50', /IMAO/), has('carba200n', /IMAO/)];
              p.risk = JSON.parse(rkC); p.conds = c0; p.meds = m0; v.rx = rx0; v.orders = o0; p.condNote = n0; return [z, a, b, c, dd, e, f, g]; }""")
            assert r == ['', [True, True, False, False], [True, True, False], [True, True], True, True, [True, True], [True, True]], r
            # Sertralin: NSAID / rối loạn đông máu (chữ), glôcôm (ô), lái xe, QTc dài (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, j0 = p.job, o0 = v.orders, d = drugById('sert50');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^sertralin:/.test(x)).length;
              p.conds = []; p.condNote = ''; p.job = 'Giáo viên'; v.orders = []; const b0 = B();
              p.condNote = 'Đang sử dụng các thuốc thuộc nhóm NSAIDs'; const b1 = B(); p.condNote = 'Đang dùng diclofenac'; const b2 = B();
              p.condNote = 'Rối loạn đông máu'; const b3 = B(); p.condNote = 'Không rối loạn đông máu'; const b3n = B(); p.condNote = '';
              p.conds = ['glaucoma']; const b4 = B(); p.conds = []; p.job = 'Lái xe taxi'; const b5 = B(); p.job = 'Giáo viên';
              v.orders = [{id: 'qe', key: 'ecg', name: 'Điện tim', type: 't', value: 'Nhịp xoang, QTc dài 490 ms', flag: '', note: ''}]; const b6 = B();
              const f = drugBlockReasons(p, v, drugById('prozac10')).filter(x => /^sertralin:/.test(x)).length;
              p.conds = c0; p.condNote = n0; p.job = j0; v.orders = o0; return [b0, b1, b2, b3, b3n, b4, b5, b6, f]; }""")
            assert r == [0, 1, 1, 1, 0, 1, 1, 1, 0], r
            # Prozac 10 mg thay fluoxetin 20 mg (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, m0 = p.meds, r0 = p.renalManual, d = drugById('prozac10');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^prozac/.test(x)).length;
              const hits = drugSearch('fluox').map(x => x.id);
              p.conds = []; p.condNote = ''; p.meds = []; p.renalManual = null; const b0 = B();
              p.conds = ['bipolar']; const b1 = B(); p.conds = ['epilepsy']; const b2 = B(); p.conds = [];
              p.renalManual = {egfr: 8, date: v.date}; const b3 = B(); p.renalManual = {egfr: 40, date: v.date}; const b3b = B(); p.renalManual = null;
              p.condNote = 'Rối loạn cảm xúc lưỡng cực'; const b4 = B(); p.condNote = 'Đang điều trị thuốc nhóm MAOI'; const b5 = B(); p.condNote = 'Không có rối loạn cảm xúc lưỡng cực'; const b6 = B(); const y0 = p.birthYear, dob0 = p.dob; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 15; const b7 = B(); p.birthYear = +v.date.slice(0, 4) - 30; const b8 = B(); p.birthYear = y0; p.dob = dob0;
              p.conds = c0; p.condNote = n0; p.meds = m0; p.renalManual = r0;
              return [hits.includes('prozac10'), hits.includes('fluox20n') || hits.includes('fluox20f'), d.howOpts[0], d.dose.join(''), b0, b1, b2, b3, b3b, b4, b5, b6, b7, b8]; }""")
            assert r == [True, False, 'Uống mỗi lần 2 viên, ngày uống 1 lần sau ăn sáng', '2000', 0, 1, 1, 1, 0, 1, 1, 0, 1, 0], r
            # Sertralin: cách dùng 2 lựa chọn + lưu ý liều (bác sĩ đặt 2026-11-12)
            assert pg.evaluate("() => ['sert50', 'sert50f'].map(id => { const d = drugById(id); return [d.how, d.howOpts.join('|'), /tối đa thường 200 mg/.test(d.dnote)]; })") == [['', 'Uống mỗi lần 1 viên, ngày uống 1 lần sau ăn sáng', True]] * 2
            # Fluvoxamin: cách dùng 2 lựa chọn + lưu ý liều (bác sĩ đặt 2026-11-12)
            assert pg.evaluate("() => { const d = drugById('fluvo100'); return [d.how, d.howOpts.join('|'), d.dose.join(','), /8–17 tuổi .OCD./.test(d.dnote)]; }") == ['', 'Uống mỗi lần 1/2 viên, ngày uống 1 lần sau ăn tối', '0,0,0,0.5', True]
            # Venlafaxin: cách dùng 2 lựa chọn + lưu ý liều (bác sĩ đặt 2026-11-12)
            assert pg.evaluate("() => ['venla75n', 'venla75f'].map(id => { const d = drugById(id); return [d.how, d.howOpts.join('|'), d.dose.join(','), /tối đa thường 375 mg/.test(d.dnote)]; })") == [['', 'Uống mỗi lần 1/2 viên, ngày uống 1 lần sau ăn sáng', '0.5,0,0,0', True]] * 2
            # Bupropion 150 mg (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, h0 = v.hpi, dx0 = JSON.stringify(v.dx), d = drugById('bupro150');
              const B = () => drugBlockReasons(p, v, d).filter(x => /bupropion|động kinh|ăn uống/.test(x)).length;
              const rk0 = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};   // từ 2026-11-16 uống rượu cũng chặn bupropion
              p.conds = []; p.condNote = ''; v.hpi = 'Buồn chán 1 tháng'; v.dx = {...v.dx, icd: '', icd2: ''}; const b0 = B();
              p.conds = ['epilepsy']; const b1 = B(); p.conds = [];
              p.condNote = 'Rối loạn ăn uống 2 năm trước'; const b2 = B(); p.condNote = '';
              const H = t => { v.hpi = t; return B(); };
              const h = [H('Khó vào giấc, nằm 1 tiếng mới ngủ'), H('Mỗi đêm ngủ 4 tiếng'), H('Ngủ < 6h/ngày'), H('Ngủ 7 tiếng'), H('Tỉnh giữa giấc 3 lần'), H('Tỉnh giữa giấc 1 lần'),
                H('Sáng thức sớm, khó vào giấc lại'), H('Không khó vào giấc')];
              p.conds = c0; p.condNote = n0; v.hpi = h0; v.dx = JSON.parse(dx0); if(typeof rk0 !== 'undefined') p.risk = JSON.parse(rk0);
              return [d.howOpts.length, d.how, b0, b1, b2, h]; }""")
            assert r == [1, '', 0, 1, 1, [1, 1, 1, 0, 1, 0, 1, 0]], r
            # Mirtazapin: chặn tiền đình, rối loạn lipid, táo bón; cách dùng + lưu ý (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, h0 = v.hpi, d = drugById('mirta30n');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^mirtazapin:/.test(x)).length;
              p.conds = []; p.condNote = ''; v.hpi = ''; const b0 = B(); p.conds = ['vestibular']; const b1 = B(); p.conds = ['dyslipid']; const b2 = B(); p.conds = [];
              p.condNote = 'Rối loạn lipid máu'; const b3 = B(); p.condNote = ''; v.hpi = 'Táo bón 2 tuần'; const b4 = B(); v.hpi = 'Không táo bón'; const b5 = B();
              p.conds = c0; p.condNote = n0; v.hpi = h0; return [b0, b1, b2, b3, b4, b5, d.how, d.howOpts[0], /Theo dõi cân nặng/.test(d.dnote)]; }""")
            assert r == [0, 1, 1, 1, 1, 0, '', 'Uống mỗi lần 1/2 viên, ngày uống 1 lần sau ăn tối', True], r
            assert pg.evaluate("() => ['amitri25', 'amitri25f'].every(id => /Duy trì > 3 tháng/.test(drugById(id).dnote) && /đau mạn thường chỉ cần liều thấp/.test(drugById(id).dnote))"), 'lưu ý amitriptylin'
            # Natri valproat (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, h0 = v.hpi, m0 = p.meds, rx0 = v.rx, a0 = p.allergyText, by0 = p.birthYear, dob0 = p.dob, d = drugById('valp500n');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^natri valproat:/.test(x)).length;
              p.conds = []; p.condNote = ''; v.hpi = ''; p.meds = []; v.rx = []; p.allergyText = ''; const b0 = B();
              p.condNote = 'Xơ gan'; const b1 = B(); p.condNote = 'Dị ứng Depakine'; const b2 = B(); p.condNote = 'Dị ứng penicillin'; const b2n = B(); p.condNote = '';
              p.conds = ['vestibular']; const b3 = B(); p.conds = [];
              p.condNote = 'Đang dùng aspirin 81 mg'; const b4 = B(); p.condNote = ''; p.meds = [{id: 'm1', text: 'Ibuprofen 400 mg'}]; const b5 = B(); p.meds = [];
              v.hpi = 'Tiêu chảy 3 ngày'; const b6 = B(); v.hpi = 'Buồn nôn, nôn'; const b7 = B(); v.hpi = 'Run tay'; const b8 = B(); v.hpi = 'Không nôn, không run'; const b9 = B(); v.hpi = '';
              p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 8; const b10 = B(); p.birthYear = +v.date.slice(0, 4) - 30; const b11 = B();
              p.conds = c0; p.condNote = n0; v.hpi = h0; p.meds = m0; v.rx = rx0; p.allergyText = a0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0;
              return [b0, b1, b2, b2n, b3, b4, b5, b6, b7, b8, b9, b10, b11, d.how, d.howOpts[0]]; }""")
            assert r == [0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0, '', 'Uống mỗi lần 1 viên, ngày uống 2 lần sau ăn sáng, tối'], r
            # Olanzapin (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, d = drugById('olan10n');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^olanzapin: tiền sử/.test(x)).length;
              const rkO = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};   // từ 2026-11-16 tiền sử hút thuốc cũng chặn
              p.conds = []; p.condNote = ''; const b0 = B();
              const c = ['glaucoma', 'diabetes', 'dyslipid', 'vestibular', 'epilepsy'].map(k => { p.conds = [k]; return B(); }); p.conds = [];
              p.condNote = 'Đái tháo đường type 2'; const b1 = B(); p.condNote = 'Không đái tháo đường'; const b2 = B();
              p.risk = JSON.parse(rkO); p.conds = c0; p.condNote = n0; return [b0, c, b1, b2, d.how, d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, [1, 1, 1, 1, 1], 1, 0, '', 'Uống mỗi lần 1 viên, ngày uống 1 lần sau ăn tối', '0,0,0,1'], r
            assert pg.evaluate("() => ['quet100n', 'quet100f'].every(id => { const d = drugById(id); return d.how === '' && /^Ngày 1 uống 1.2 viên/.test(d.howOpts[0]) && /tối đa 200 mg/.test(d.dnote); })"), 'quetiapin cách dùng + lưu ý'
            assert pg.evaluate("() => ['risp2n', 'risp2f', 'risperdal1'].every(id => /đặc biệt khi có rung nhĩ/.test(drugById(id).dnote)) && /Thiếu niên/.test(drugById('risperdal1').dnote)"), 'lưu ý risperidon'
            r = pg.evaluate("""() => { const p = curP(), v = curV(), by0 = p.birthYear, dob0 = p.dob, d = drugById('sulpi50'), B = () => drugBlockReasons(p, v, d).filter(x => /^sulpirid:/.test(x)).length;
              p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 12; const a = B(); p.birthYear = +v.date.slice(0, 4) - 16; const b = B(); p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; return [a, b, d.how, d.howOpts[0], d.dnote]; }""")
            assert r[:4] == [1, 0, '', '150–300 mg/ngày'] and r[4].startswith('15–18 tuổi: 3–5 mg/kg') and 'Clcr < 10 mL/phút' in r[4], r
            # Lo âu lan toả F41.1 theo ICD-10 bản VN tr. 115–117 (2026-11-14)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const S1 = (sx, weeks) => { v.mental = {sx, hist: [], excl: [], weeks: weeks ?? null, impair: ''}; const s = psyDx(p, v).sugs.find(x => x.code === 'F41.1'); return s ? s.miss.length : -1; };
              const full = S1(['gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_21', 'gad_excl']);
              const noAuto = S1(['gad_a', 'gad_15', 'gad_16', 'gad_21', 'gad_22', 'gad_excl']);
              const three = S1(['gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_excl']);
              const wk = S1(['gad_2', 'gad_15', 'gad_16', 'gad_21', 'gad_excl'], 30), wkShort = S1(['gad_2', 'gad_15', 'gad_16', 'gad_21', 'gad_excl'], 10);
              const withPanic = S1(['gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_21', 'gad_excl', 'pan_attacks']);
              v.mental = {sx: ['dep_mood', 'gad_3', 'gad_16'], hist: [], excl: [], weeks: 4, impair: ''}; const mix = psyDx(p, v).sugs.some(x => x.code === 'F41.2');
              v.mental = JSON.parse(m0); return [full, noAuto, three, wk, wkShort, withPanic, mix]; }""")
            assert r == [0, 1, 1, 0, 1, 1, True], r
            # F41.2 rà lại (2026-11-16): lo âu đủ F41.1, dấu hiệu hoảng sợ, tiền sử hưng cảm → không đủ F41.2
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), c0 = p.conds;
              p.conds = (p.conds || []).filter(k => k !== 'bipolar');
              const M = (sx, hist) => { v.mental = {sx, hist: hist || [], excl: [], weeks: 30, impair: ''}; const s = psyDx(p, v).sugs.find(x => x.code === 'F41.2'); return s ? s.miss.length : -1; };
              const base = ['dep_mood', 'gad_3', 'gad_16'];
              const r = [M(base), M(['dep_mood', 'gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_21', 'gad_excl']), M(base.concat(['pan_attacks'])), M(base, ['mania']), M(['dep_mood', 'gad_16', 'gad_21'])];
              v.mental = JSON.parse(m0); p.conds = c0; return r; }""")
            assert r == [0, 1, 1, 1, 1], r
            # Suy nhược thần kinh F48.0 (ICD-10 bản VN tr. 129–130; 2026-11-13)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const S1 = (sx, weeks) => { v.mental = {sx, hist: [], excl: [], weeks: weeks ?? null, impair: ''}; const s = psyDx(p, v).sugs.find(x => x.code === 'F48.0'); return s ? s.miss.length : -1; };
              const full = S1(['neu_a1', 'neu_b2', 'neu_c', 'neu_d', 'neu_excl']), noB = S1(['neu_a2', 'neu_c', 'neu_d', 'neu_excl']), wk = S1(['neu_a1', 'neu_b1', 'neu_c', 'neu_excl'], 14), wk2 = S1(['neu_a1', 'neu_b1', 'neu_c', 'neu_excl'], 6), none = S1([]);
              const grp = MENTAL_SX.some(g => g.g === 'neur' && g.items.length === 11), i11 = icd11Of('F48.0');
              v.mental = JSON.parse(m0); return [full, noB, wk, wk2, none, grp, !!i11]; }""")
            assert r == [0, 1, 0, 1, -1, True, True], r
            assert pg.evaluate("() => ['escit10', 'escit10n'].every(id => { const d = drugById(id); return d.how === '' && d.howOpts[0] === 'Ngày uống 1 viên sau ăn sáng' && /suy thận nhẹ – vừa không chỉnh/.test(d.dnote); })"), 'escitalopram cách dùng + lưu ý'
            assert pg.evaluate("() => ['parox20n', 'parox20f'].every(id => { const d = drugById(id); return d.how === '' && d.howOpts[0] === 'Ngày uống 1 viên sau ăn sáng' && /tối đa 40 mg.ngày/.test(d.dnote); })"), 'paroxetin cách dùng + lưu ý'
            # Ô cách dùng: một ô duy nhất, để trống thì tự ghi, có danh sách câu thiết lập (bác sĩ đặt 2026-11-14)
            r = pg.evaluate("""() => { const v = curV(), rx0 = v.rx, s0 = S.view.step;
              v.rx = [{id: 'h1', drugId: 'sert50', s: 1, tr: 0, c: 0, t: 0, days: 7, how: '', note: ''}];
              go({name: 'visit', pid: S.view.pid, vid: v.id, step: 3});
              const e = document.querySelectorAll('[data-b="v.rx.#h1.how"]'), dl = document.getElementById(e[0].getAttribute('list'));
              const out = [e.length, e[0].tagName, e[0].value, [...dl.options].map(o => o.value).join('|'), document.querySelectorAll('select.howpick[data-for^="v.rx"]').length];
              e[0].value = 'Uống khi lên cơn hoảng sợ'; e[0].dispatchEvent(new Event('input', {bubbles: true})); out.push(v.rx[0].how);
              v.rx = rx0; go({name: 'visit', pid: S.view.pid, vid: v.id, step: s0 || 1}); return out; }""")
            assert r == [1, 'INPUT', '', 'Uống mỗi lần 1 viên, ngày uống 1 lần sau ăn sáng', 0, 'Uống khi lên cơn hoảng sợ'], r
            # Duloxetin (bác sĩ đặt 2026-11-14)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, rk0 = JSON.stringify(p.risk || {}), rm0 = p.renalManual, me0 = p.meds, h0 = v.hpi, rs0 = v.reason, dx0 = JSON.stringify(v.dx), d = drugById('dulox30n'); p.meds = []; v.hpi = ''; v.reason = ''; v.dx = {...v.dx, icd: '', icd2: '', main: '', secondary: ''};
              const B = () => drugBlockReasons(p, v, d).length;
              p.conds = []; p.condNote = ''; p.risk = {alcohol: 'no'}; p.renalManual = {egfr: 80, date: v.date}; const b0 = B();
              p.conds = ['glaucoma']; const b1 = B(); p.conds = ['liver']; const b2 = B(); p.conds = [];
              p.risk = {alcohol: 'some'}; const b3 = B(); p.risk = {alcohol: 'no'}; p.condNote = 'Uống rượu nhiều năm'; const b4 = B(); p.condNote = 'Không uống rượu'; const b5 = B(); p.condNote = '';
              p.renalManual = {egfr: 25, date: v.date}; const b6 = B() > 0 && drugBlockReasons(p, v, d).some(x => /< 30/.test(x));
              p.conds = c0; p.condNote = n0; p.risk = JSON.parse(rk0); p.renalManual = rm0; p.meds = me0; v.hpi = h0; v.reason = rs0; v.dx = JSON.parse(dx0);
              return [b0, b1 > 0, b2 > 0, b3 > 0, b4 > 0, b5, b6, d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, True, True, True, True, 0, True, 'Uống 2 viên sau ăn sáng', '2,0,0,0'], r
            # Bỏ ca mẫu (bác sĩ đặt 2026-11-14): không có cờ kiểm thử thì ca mẫu bị xoá khi tải dữ liệu, không hiện nút thêm lại
            r = pg.evaluate("""async () => { const n0 = S.patients.length, orig = S.patients.find(p => p.id === 'p_demoA'), dc0 = S.settings.demoCleared; const x = {...demoPatient(), id: 'p_demoX'}; S.patients.push(x);
              const keep = await purgeDemo(); window.__HSBN_DEMO = false; const n = await purgeDemo(); const gone = !S.patients.some(p => p.id === 'p_demoX' || p.id === 'p_demoA');
              const btn = (() => { go({name: 'settings'}); return !!document.querySelector('[data-act="addDemo"],[data-act="clearDemo"]'); })();
              window.__HSBN_DEMO = true; S.patients.push(orig); await Store.put('patients', orig); S.settings.demoCleared = dc0; await saveSettings();
              go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 1}); return [keep, n, gone, btn, S.patients.length === n0]; }""")
            assert r == [0, 2, True, False, True], r
            assert pg.evaluate("() => { const d = drugById('propra40'); return [d.how, d.howOpts[0], d.dose.join(','), /Không ngừng đột ngột/.test(d.dnote)]; }") == ['', 'Ngày uống 1/2 viên sau ăn sáng', '0.5,0,0,0', True]
            # Dinh dưỡng theo BYT 2022 + chọn môn tập (bác sĩ đặt 2026-11-14)
            r = pg.evaluate("""() => { const R = x => Math.round(x);
              const P = {sex: 'Nữ', birthYear: +todayISO().slice(0, 4) - 40, conds: [], visits: []}, V = {date: todayISO(), vitals: {weight: 70, height: 155, waist: 85}, nutrition: {}, activity: {sports: ['walk7', 'weights', 'run10']}};
              const n = nutriCalc(P, V);
              const a = [R(n.bmi * 10), n.bmiCls, n.central, n.goal, n.tBmi, R(n.tW * 10), R(n.maint), R(n.target), R(n.deficit), R(n.w6 * 10), R(n.protPct), n.meals.length];
              V.nutrition = {labor: 'moderate'}; const b = [R(nutriCalc(P, V).maint), R(nutriCalc(P, V).target)];
              V.nutrition = {}; V.vitals = {weight: 45, height: 160}; const c = nutriCalc(P, V); const g = [c.goal, c.tBmi, R(c.target)];
              V.vitals = {weight: 70, height: 155}; const sp = sportPlan(P, V); const s = sp.rows.map(x => [x.key, x.int, R(x.k30)]);
              return [a, b, g, s, sp.hr.map(R), sp.tips.length]; }""")
            assert r == [[291, 'Béo phì độ I', True, 'lose', 22, 529, 1750, 1200, 550, 630, 18, 3], [2100, 1454], ['gain', 18.5, 1408], [['walk7', 'Vừa', 206], ['weights', 'Vừa', 111], ['run10', 'Nặng', 360]], [90, 126], 1], r
            # Seduxen 5 mg thay diazepam 5 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("() => { const d = drugById('seduxen5'), h = drugSearch('diazepam').map(x => x.id); return [d.hc, isBzd(d), d.how, d.howOpts[0], /cai rượu/.test(d.dnote), h.includes('seduxen5'), h.includes('diaz5') || h.includes('diaz5f'), !!drugById('diaz5')]; }")
            assert r == ['diazepam', True, '', 'Uống ngày 1 viên trước đi ngủ', True, True, False, True], r
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, d = drugById('pregab75'), B = () => drugBlockReasons(p, v, d).filter(x => /^pregabalin: hồ sơ nền tích rối loạn tiền đình/.test(x)).length;
              p.conds = []; const a = B(); p.conds = ['vestibular']; const b = B(); p.conds = c0; return [a, b, d.how, d.howOpts[0], /tối đa 600 mg/.test(d.dnote)]; }""")
            assert r == [0, 1, '', 'Mỗi lần uống 1 viên, ngày uống 2 lần sau ăn sáng, tối', True], r
            # Buspiron 5 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, rm0 = p.renalManual, rx0 = v.rx, m0 = p.meds, d = drugById('buspi5');
              const B = x => drugBlockReasons(p, v, x || d).filter(t => /buspiron/.test(t)).length;
              p.conds = []; p.renalManual = {egfr: 80, date: v.date}; v.rx = []; p.meds = []; const b0 = B();
              p.renalManual = {egfr: 50, date: v.date}; const b1 = B(); p.renalManual = {egfr: 80, date: v.date};
              p.conds = ['liver']; const b2 = B(); p.conds = ['vestibular']; const b3 = B(); p.conds = [];
              v.rx = [{id: 'f1', drugId: 'prozac10', s: 2, tr: 0, c: 0, t: 0, days: 7}]; const b4 = B();
              v.rx = [{id: 'f2', drugId: 'buspi5', s: 2, tr: 0, c: 0, t: 2, days: 7}]; const b5 = B(drugById('fluvo100')), b6 = B(drugById('sert50'));
              p.conds = c0; p.renalManual = rm0; v.rx = rx0; p.meds = m0; return [b0, b1, b2, b3, b4, b5, b6, d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, 1, 1, 1, 1, 1, 0, 'Mỗi lần uống 2 viên, ngày uống 2 lần sau ăn sáng, tối', '2,0,0,2'], r
            # Hydroxyzin 25 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, sx0 = p.sex, o0 = v.orders, h0 = v.hpi, d = drugById('hydro25');
              const B = () => drugBlockReasons(p, v, d).length > 0;
              p.conds = []; p.condNote = ''; v.orders = []; v.hpi = ''; p.sex = 'Nữ'; const b0 = drugBlockReasons(p, v, d).filter(x => /hydroxyzin|mang thai|cho con bú/.test(x)).length;
              p.conds = ['epilepsy']; const b1 = B(); p.conds = []; p.condNote = 'Động kinh từ nhỏ'; const b2 = B(); p.condNote = '';
              p.conds = ['qt_long']; const b3 = B(); p.conds = [];
              v.orders = [{id: 'qe2', key: 'ecg', name: 'Điện tim', type: 't', value: 'QTc dài 500 ms', flag: '', note: ''}]; const b4 = B(); v.orders = [];
              v.orders = [{id: 'hc1', key: 'bhcg', name: 'β-hCG', type: 'n', value: 1200, flag: '', note: ''}]; const b5 = drugBlockReasons(p, v, d).some(x => /mang thai/.test(x)); v.orders = [];
              p.conds = ['breastfeeding']; const b6 = drugBlockReasons(p, v, d).some(x => /cho con bú/.test(x));
              p.conds = c0; p.condNote = n0; p.sex = sx0; v.orders = o0; v.hpi = h0; return [b0, b1, b2, b3, b4, b5, b6, d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, True, True, True, True, True, True, 'Uống mỗi lần 1 viên, ngày dùng 4 lần sau ăn sáng, trưa, chiều, trước ngủ', '1,1,1,1'], r
            # Stresam 50 mg thay etifoxin 50 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, a0 = p.allergyText, m0 = p.meds, rm0 = p.renalManual, d = drugById('stresam50');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^etifoxin:/.test(x)).length;
              p.conds = []; p.condNote = ''; p.allergyText = ''; p.meds = []; p.renalManual = {egfr: 80, date: v.date}; const b0 = B();
              p.allergyText = 'Stresam'; const b1 = B(); p.allergyText = '';
              p.condNote = 'Đang uống thuốc tránh thai hằng ngày'; const b2 = B(); p.condNote = '';
              p.meds = [{id: 'oc', text: 'Ethinyl estradiol + levonorgestrel'}]; const b3 = B(); p.meds = [];
              p.conds = ['liver']; const b4 = B(); p.conds = [];
              p.renalManual = {egfr: 45, date: v.date}; const b5 = B();
              const h = drugSearch('etifoxin').map(x => x.id);
              p.conds = c0; p.condNote = n0; p.allergyText = a0; p.meds = m0; p.renalManual = rm0;
              return [b0, b1, b2, b3, b4, b5, h.includes('stresam50'), h.includes('etifo50'), d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, 1, 1, 1, 1, 1, True, False, 'Mỗi lần uống 1 viên, ngày uống 3 lần sau ăn sáng, trưa, tối', '1,1,0,1'], r
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, d = drugById('zopi7n'), B = () => drugBlockReasons(p, v, d).filter(x => /^zopiclon: hồ sơ nền tích/.test(x)).length;
              p.conds = []; const a = B(); p.conds = ['vestibular']; const b = B(); p.conds = ['asthma']; const c = B(); p.conds = c0; return [a, b, c, d.how, d.howOpts[0], /CKD giảm 1\/2 liều/.test(d.dnote)]; }""")
            assert r == [0, 1, 1, '', 'Uống 1 viên trước đi ngủ.', True], r
            # Rối loạn giấc ngủ: ICD-11 + thời gian mất ngủ (2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const G = (sx, w, c) => { v.mental = {sx, hist: [], excl: [], weeks: w, impair: ''}; const s = psyDx(p, v).sugs.find(x => x.code === c); return s ? [s.note.slice(0, 30), (s.i11 || '').slice(0, 12)] : null; };
              const a = G(['ins_compl', 'ins_freq', 'slp_impair', 'slp_excl'], 6, 'F51.0'), b = G(['ins_compl', 'ins_freq', 'slp_impair', 'slp_excl'], 20, 'F51.0'), c = G(['sw_walk', 'slp_excl'], null, 'F51.3');
              v.mental = JSON.parse(m0); return [/ngắn hạn/.test(psyDx(p, {...v, mental: {sx: ['ins_compl'], hist: [], excl: [], weeks: 6}}).sugs.find(x => x.code === 'F51.0').note), a[1], b[0].includes('mạn tính') || /mạn tính/.test(b[0]), c[1]]; }""")
            assert r[0] and r[1].startswith('7A00') and r[3].startswith('7B00.1'), r
            # Khung khám tâm thần: trầm cảm, hưng cảm, loạn thần, lo âu thành đề mục thu gọn (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), s0 = S.view.step;
              v.mental = {sx: ['dep_mood'], hist: [], excl: []}; S.mentalOpen = true; go({name: 'visit', pid: p.id, vid: v.id, step: 1});
              const d = id => document.querySelector(`details.mdet[data-g="${id}"]`);
              const out = [!!d('c_dep') && d('c_dep').open, !!d('c_man') && !d('c_man').open, !!d('c_psy'), !!d('anx') && !d('anx').open, !!document.querySelector('details.mdet[data-g="c_dep"] [data-b="v.mental.severe"]'),
                document.querySelectorAll('[data-v="dep_mood"]').length, !document.querySelector('details.mdet[data-g="dep_common"]')];
              v.mental = JSON.parse(m0); go({name: 'visit', pid: p.id, vid: v.id, step: s0 || 1}); return out; }""")
            assert r == [True, True, True, True, True, 1, True], r
            # Melatonin, eszopiclon (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, sx0 = p.sex, d = drugById('melato3');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^melatonin:/.test(x)).length, Y = n => { p.dob = ''; p.birthYear = +v.date.slice(0, 4) - n; };
              p.conds = []; p.condNote = ''; Y(40); const b0 = B(); Y(70); const b1 = B(); Y(15); const b2 = B(); Y(40);
              p.conds = ['liver']; const b3 = B(); p.conds = ['ckd']; const b4 = B(); p.conds = [];
              p.sex = 'Nữ'; p.conds = ['pregnant']; const b5 = drugBlockReasons(p, v, d).some(x => /mang thai/.test(x)); p.conds = ['breastfeeding']; const b6 = drugBlockReasons(p, v, d).some(x => /cho con bú/.test(x));
              p.conds = c0; p.condNote = n0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; p.sex = sx0;
              const e = drugById('eszopi2');
              return [b0, b1, b2, b3, b4, b5, b6, d.how, d.howOpts[0], e.g, e.cls, !!S.drugs.find(x => x.id === 'eszopi2')]; }""")
            assert r == [0, 1, 1, 1, 1, True, True, '', 'Ngày uống 1 viên trước ngủ', 'neuro', 'Thuốc ngủ nhóm Z', True], r
            # Doxepin 3 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, sx0 = p.sex, d = drugById('doxep3');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^doxepin: tiền sử/.test(x)).length;
              p.conds = []; p.condNote = ''; const b0 = B();
              const c = ['bph', 'glaucoma', 'bipolar', 'liver'].map(k => { p.conds = [k]; return B(); }); p.conds = [];
              p.condNote = 'Phì đại tiền liệt tuyến'; const b1 = B(); p.condNote = 'Xơ gan do rượu'; const b2 = B(); p.condNote = '';
              p.sex = 'Nữ'; p.conds = ['pregnant']; const b3 = drugBlockReasons(p, v, d).some(x => /mang thai/.test(x)); p.conds = ['breastfeeding']; const b4 = drugBlockReasons(p, v, d).some(x => /cho con bú/.test(x));
              p.conds = c0; p.condNote = n0; p.sex = sx0; return [b0, c, b1, b2, b3, b4, d.howOpts[0], d.dnote]; }""")
            assert r == [0, [1, 1, 1, 1], 1, 1, True, True, 'Uống 1 viên trước ngủ', 'Liều mất ngủ: 3–6 mg.'], r
            assert pg.evaluate("() => { const d = drugById('diphen25'); return !!d && d.howOpts[0] === 'Ngày uống 2 viên trước ngủ' && d.dose.join(',') === '0,0,0,2' && d.g === 'neuro' && !!S.drugs.find(x => x.id === 'diphen25'); }"), 'diphenhydramin 25 mg'
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, sx0 = p.sex, d = drugById('zolpi10'), B = () => drugBlockReasons(p, v, d).filter(x => /^zolpidem: tiền sử/.test(x)).length;
              p.conds = []; p.condNote = ''; const a = B(); p.conds = ['asthma']; const b = B(); p.conds = ['liver']; const c = B(); p.conds = []; p.condNote = 'Xơ gan'; const e = B(); p.condNote = '';
              p.sex = 'Nữ'; p.conds = ['pregnant']; const f = drugBlockReasons(p, v, d).some(x => /mang thai/.test(x)); p.conds = ['breastfeeding']; const g = drugBlockReasons(p, v, d).some(x => /cho con bú/.test(x));
              p.conds = c0; p.condNote = n0; p.sex = sx0; return [a, b, c, e, f, g, d.how, d.howOpts[0], d.dnote.startsWith('5 mg ở người cao tuổi')]; }""")
            assert r == [0, 1, 1, 1, True, True, '', 'Uống 1 viên trước ngủ', True], r
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, d = drugById('zale10'), B = () => drugBlockReasons(p, v, d).filter(x => /^zaleplon: tiền sử xơ gan/.test(x)).length;
              p.conds = []; p.condNote = ''; const a = B(); p.conds = ['liver']; const b = B(); p.conds = []; p.condNote = 'Xơ gan'; const c = B(); p.conds = c0; p.condNote = n0; return [a, b, c, d.how, d.howOpts[0], d.dnote.startsWith('5–20 mg/ngày')]; }""")
            assert r == [0, 1, 1, '', 'Uống 1 viên trước ngủ, có thể dùng khi thức giấc giữa đêm nếu còn ≥ 4 giờ ngủ.', True], r
            # Modafinil 200 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, m0 = p.meds, sx0 = p.sex, d = drugById('moda200'), B = () => drugBlockReasons(p, v, d).filter(x => /^modafinil:/.test(x)).length;
              p.conds = []; p.condNote = ''; p.meds = []; const a = B(); p.condNote = 'Đang sử dụng tránh thai hàng ngày'; const b = B(); p.condNote = ''; p.meds = [{id: 'oc', text: 'Drospirenon + ethinyl estradiol'}]; const c = B(); p.meds = [];
              p.sex = 'Nữ'; p.conds = ['pregnant']; const e = drugBlockReasons(p, v, d).some(x => /mang thai/.test(x)); p.conds = ['breastfeeding']; const f = drugBlockReasons(p, v, d).some(x => /cho con bú/.test(x));
              p.conds = c0; p.condNote = n0; p.meds = m0; p.sex = sx0; return [a, b, c, e, f, d.howOpts[0], d.dnote, !!S.drugs.find(x => x.id === 'moda200')]; }""")
            assert r == [0, 1, 1, True, True, 'Dùng 1 viên sau ăn sáng', 'Xơ gan, > 65 tuổi giảm 1/2 liều.', True], r
            # Rối loạn hành vi: thể F91.0–F91.2 / F91.9, F92.0 (bác sĩ yêu cầu rà 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), by0 = p.birthYear, dob0 = p.dob; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 12;
              const C = (extra, w) => { v.mental = {sx: ['cd9', 'cd10', 'cd18', 'cd_6m', 'cd_excl'].concat(extra), hist: [], excl: [], weeks: w ?? 30, impair: ''}; return psyDx(p, v).sugs.map(s => s.code).filter(c => /^F9[12]/.test(c)); };
              const r = [C([]), C(['cd_family']), C(['cd_peer']), C(['cd_social']), C(['dep_mood', 'dep_anhed', 'dep_energy', 'dep_conc', 'dep_sleep'])];
              v.mental = JSON.parse(m0); p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; return r; }""")
            assert r[0] == ['F91.9'] and r[1] == ['F91.0'] and r[2] == ['F91.1'] and r[3] == ['F91.2'] and 'F92.0' in r[4], r
            # Rối loạn ăn uống: cuồng ăn tâm thần, mức độ, kiểu chán ăn (2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), vt0 = JSON.stringify(v.vitals || {});
              const G = (sx, vit) => { v.mental = {sx, hist: [], excl: [], weeks: 20, impair: ''}; v.vitals = {...JSON.parse(vt0), ...(vit || {})}; return psyDx(p, v).sugs.filter(s => /^F50/.test(s.code)).map(s => [s.code, s.miss.length === 0, s.note.slice(0, 60), (s.i11 || '')]); };
              const bed = G(['bed_binge', 'bed_feat', 'bed_nocomp', 'bed_distress', 'bed_excl', 'ed_f2']);
              const bedComp = G(['bed_binge', 'bed_feat', 'bed_nocomp', 'bed_distress', 'bed_excl', 'bn_comp']);
              const bn = G(['bn_binge', 'bn_crave', 'bn_comp', 'bn_fat', 'ed_f3']);
              const an = G(['an_weight', 'an_self', 'an_body', 'an_endo'], {weight: 38, height: 165});
              const anE = G(['an_weight', 'an_self', 'an_body', 'an_endo', 'bn_binge', 'bn_crave'], {weight: 38, height: 165});
              v.mental = JSON.parse(m0); v.vitals = JSON.parse(vt0);
              return [bed[0][0], bed[0][1], /trung bình/.test(bed[0][2]), bedComp[0][1], bn[0][0], /nặng/.test(bn[0][2]), an[0][0], an[0][3].includes('6B80.0'), anE.find(x => /^F50\.[01]/.test(x[0]))[0]]; }""")
            assert r == ['F50.8', True, True, False, 'F50.2', True, 'F50.0', True, 'F50.1'], r
            # Mức độ các mã tâm thần (2026-11-15): hoảng sợ, ám ảnh sợ khoảng trống, thang đã làm, ICD-11 6C20
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), o0 = v.orders;
              const G = (sx, re) => { v.mental = {sx, hist: [], excl: [], weeks: 30, impair: ''}; return psyDx(p, v).sugs.filter(s => re.test(s.code)).map(s => [s.code, s.note]); };
              const pan = [G(['pan_attacks', 'pan_sx', 'pan_excl', 'pan_f1'], /^F41\.0/)[0][0], G(['pan_attacks', 'pan_sx', 'pan_excl', 'pan_f2'], /^F41\.0/)[0][0], G(['pan_attacks', 'pan_sx', 'pan_excl'], /^F41\.0/)[0][0]];
              const ago = [G(['phob_agora', 'phob_sx'], /^F40\.0/)[0][0], G(['phob_agora', 'phob_sx', 'pan_attacks'], /^F40\.0/)[0][0]];
              v.orders = [{id: 'g7', key: 'gad7', name: 'GAD-7', type: 'n', value: 16, flag: '', note: ''}];
              const gad = G(['gad_a', 'gad_1', 'gad_15', 'gad_16', 'gad_21', 'gad_excl'], /^F41\.1/)[0][1];
              const som = G(['som_2y', 'som_visits', 'som_refuse', 'som_d1', 'som_d2', 'som_d7', 'som_d9', 'som_d12', 'som_d13', 'som_excl', 'som_sev2'], /^F45\.[01]/)[0][1];
              v.mental = JSON.parse(m0); v.orders = o0; return [pan, ago, /GAD-7 = 16/.test(gad), /6C20\.1 vừa/.test(som)]; }""")
            assert r == [['F41.00', 'F41.01', 'F41.0'], ['F40.00', 'F40.01'], True, True], r
            r = pg.evaluate("""() => { const p = curP(), v = curV(), m0 = p.meds, rx0 = v.rx, d = drugById('silde50'), B = x => drugBlockReasons(p, v, x).filter(t => /chẹn alpha/.test(t)).length;
              p.meds = []; v.rx = []; const a = B(d); p.meds = [{id: 'ab', text: 'Tamsulosin 0,4 mg'}]; const b = B(d); p.meds = [];
              v.rx = [{id: 's1', drugId: 'silde50', s: 0, tr: 0, c: 0, t: 1, days: 1}]; const c = B({id: 'x', n: 'Doxazosin 2 mg', hc: 'doxazosin', tags: []});
              p.meds = m0; v.rx = rx0; return [a, b, c, d.how, /kích thích tình dục/.test(d.howOpts[0])]; }""")
            assert r == [0, 1, 1, '', True], r
            # Flibanserin 100 mg (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, sx0 = p.sex, vt0 = JSON.stringify(v.vitals || {}), d = drugById('flib100');
              const B = () => drugBlockReasons(p, v, d).filter(x => /^flibanserin:/.test(x)).length;
              p.conds = []; p.condNote = ''; p.sex = 'Nữ'; v.vitals = {sbp: 115, dbp: 70}; const a = B();
              p.conds = ['vestibular']; const b = B(); p.conds = ['liver']; const c = B(); p.conds = [];
              p.condNote = 'Hạ huyết áp tư thế'; const e = B(); p.condNote = ''; v.vitals = {sbp: 85, dbp: 55}; const f = B(); v.vitals = {sbp: 115, dbp: 70};
              p.sex = 'Nam'; const g = B();
              p.conds = c0; p.condNote = n0; p.sex = sx0; v.vitals = JSON.parse(vt0); return [a, b, c, e, f, g, d.dnote, !!S.drugs.find(x => x.id === 'flib100')]; }""")
            assert r == [0, 1, 1, 1, 1, 1, 'Ngừng nếu không cải thiện sau 8 tuần.', True], r
            # Tự chọn trắc nghiệm tâm lý (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = (hpi, sx) => { v.hpi = hpi; v.mental = {sx: sx || [], hist: [], excl: []}; return psyAutoPlan(v).keys.join(','); };
              const r = [P('Mệt mỏi, buồn chán kèm mất ngủ, lo âu, mất thích thú'), P('Buồn chán, mất ngủ, không lo âu'), P('Buồn chán, lo âu, ngủ được'), P('Buồn chán 1 tháng'),
                P('', ['dep_mood', 'ins_compl']), P('', ['dep_mood', 'gad_3']), P('Cáu gắt, hưng phấn'), P('', ['man_mood', 'gad_3']), P('', ['man_mood']), P('Có ý tưởng tự sát'), P('Không có ý tưởng tự sát'), P('', ['dep_suicide'])];
              v.hpi = h0; v.mental = JSON.parse(m0); return r; }""")
            assert r == ['hamd,dass_d,dass_a,dass_s,hcl32,psqi', 'madrs,dass_d,dass_a,dass_s,hcl32,psqi', 'hamd,dass_d,dass_a,dass_s,hcl32,zung_a', '',
              'madrs,dass_d,dass_a,dass_s,hcl32,psqi,ess,isi', 'hamd,dass_d,dass_a,dass_s,hcl32,zung_a', 'dass_d,dass_a,dass_s,hcl32,psqi,ymrs', 'dass_d,dass_a,dass_s,hcl32,psqi,ymrs', '', 'cssrs', '', 'cssrs'], r
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {}), o0 = v.orders, a0 = v.psyAutoKeys;
              const K = () => v.orders.map(o => o.key).filter(k => ['hamd', 'madrs', 'dass_d', 'dass_a', 'dass_s', 'hcl32', 'psqi', 'zung_a', 'cssrs'].includes(k)).length;
              v.orders = []; v.psyAutoKeys = []; v.mental = {sx: [], hist: [], excl: []};
              v.hpi = 'Buồn chán kèm mất ngủ, lo âu'; afterChange('v.hpi'); const a = K();
              v.orders = v.orders.filter(o => o.key !== 'hcl32'); afterChange('v.hpi'); const b = K();
              v.hpi = 'Buồn chán kèm mất ngủ, lo âu, có ý tưởng tự sát'; afterChange('v.hpi'); const c = K();
              v.hpi = h0; v.mental = JSON.parse(m0); v.orders = o0; v.psyAutoKeys = a0; return [a, b, c]; }""")
            assert r == [6, 5, 6], r
            # Tiền sử F33 → lượt khám mới tự chọn MADRS, PSQI, Beck (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), n0 = p.condNote, vis0 = p.visits.slice();
              const v1 = newVisitObj(p, 'clinic'); const a = autoF33Orders(p, v1);
              p.condNote = 'Rối loạn trầm cảm tái diễn 2 năm'; const v2 = newVisitObj(p, 'clinic'); const b = autoF33Orders(p, v2), bk = v2.orders.map(o => o.key).filter(k => ['madrs', 'psqi', 'bdi'].includes(k)).sort().join(',');
              p.condNote = ''; const old = newVisitObj(p, 'clinic'); old.dx = {...old.dx, icd: 'F33.1 – Rối loạn trầm cảm tái diễn, giai đoạn hiện tại vừa'}; p.visits.push(old);
              const v3 = newVisitObj(p, 'clinic'); const c = autoF33Orders(p, v3); const v4 = newVisitObj(p, 'old'); v4.kind = 'old'; const d = autoF33Orders(p, v4);
              p.condNote = n0; p.visits = vis0; return [a, b, bk, c, d]; }""")
            assert r == [0, 3, 'bdi,madrs,psqi', 3, 0], r
            # Tiền sử F31 → MADRS, YMRS, PHQ-9, PSQI (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), n0 = p.condNote, c0 = p.conds, vis0 = p.visits.slice(); p.condNote = ''; p.conds = [];
              const K = v => v.orders.map(o => o.key).filter(k => ['madrs', 'ymrs', 'phq9', 'psqi', 'bdi'].includes(k)).sort().join(',');
              const v1 = newVisitObj(p, 'clinic'); autoF33Orders(p, v1);
              p.conds = ['bipolar']; const v2 = newVisitObj(p, 'clinic'); autoF33Orders(p, v2); p.conds = [];
              const old = newVisitObj(p, 'clinic'); old.dx = {...old.dx, icd: 'F31.3 – RLCXLC, hiện tại trầm cảm nhẹ hoặc vừa'}; p.visits.push(old);
              const v3 = newVisitObj(p, 'clinic'); autoF33Orders(p, v3);
              p.condNote = 'Trầm cảm tái diễn'; const v4 = newVisitObj(p, 'clinic'); autoF33Orders(p, v4);
              p.condNote = n0; p.conds = c0; p.visits = vis0; return [K(v1), K(v2), K(v3), K(v4)]; }""")
            assert r == ['', 'madrs,phq9,psqi,ymrs', 'madrs,phq9,psqi,ymrs', 'bdi,madrs,phq9,psqi,ymrs'], r
            # Tự chọn sertralin khi F32 / F33 + bệnh sử lo âu (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, s0 = p.sex, by0 = p.birthYear, dob0 = p.dob;
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkX = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const S1 = () => v.rx.filter(l => /sertralin/.test(norm((drugById(l.drugId) || {}).hc || ''))).map(l => [l.s + l.tr + l.c + l.t, l.days, l.how]);
              v.rx = []; v.autoAD = []; v.hpi = 'Buồn chán, lo âu 1 tháng'; v.dx = {...v.dx, icd: 'K29.7 – Viêm dạ dày', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); const a = S1().length;
              v.dx.icd = 'F32.1 – Giai đoạn trầm cảm vừa'; afterChange('v.dx.icd'); const b = S1();
              v.rx = []; afterChange('v.hpi'); const c = S1().length;
              v.rx = []; v.autoAD = []; v.hpi = 'Buồn chán, không lo âu'; v.dx.icd = 'F33.1 – Trầm cảm tái diễn'; afterChange('v.dx.icd'); const d = S1().length;
              v.hpi = 'Lo lắng nhiều'; afterChange('v.hpi'); const e = S1().length;
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.sex = s0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0;
              return [a, b, c, d, e]; }""")
            assert r == [0, [[0, None, '']], 0, 1, 1], r   # từ 2026-11-15 mọi F32 / F33 tự chọn sertralin
            # Tự chọn mirtazapin khi F32 / F33 + mất ngủ / ăn kém, sụt cân (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob, vt0 = JSON.stringify(v.vitals), rk0 = JSON.stringify(p.risk || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; v.vitals = {weight: 55, height: 165}; p.risk = {smoke: 'never', alcohol: 'no'};
              const H = hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length;
              v.rx = []; v.autoAD = []; v.hpi = 'Buồn chán, mất ngủ, ăn kém, sụt cân 3 kg'; v.dx = {...v.dx, icd: 'F32.1 – Giai đoạn trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd');
              const a = [H('mirtazapin'), H('sertralin')];
              v.rx = []; v.autoAD = []; v.hpi = 'Buồn chán, lo âu, mất ngủ'; afterChange('v.hpi'); const b = [H('mirtazapin'), H('sertralin')];
              v.rx = []; v.autoAD = []; v.hpi = 'Buồn chán, không mất ngủ, ăn uống bình thường'; afterChange('v.hpi'); const c = [H('mirtazapin'), H('sertralin')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; p.dob = dob0; v.vitals = JSON.parse(vt0); p.risk = JSON.parse(rk0);
              return [a, b, c]; }""")
            assert r == [[1, 1], [1, 0], [0, 1]], r   # từ 2026-11-15 mọi F32 / F33 tự chọn sertralin, trừ lo âu kèm mất ngủ (chặn sertralin)
            # Tự chọn bupropion + sertralin khi F32 / F33 + mệt mỏi, giảm năng lượng (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob;
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkB = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const H = hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length;
              v.rx = []; v.autoAD = []; v.hpi = 'Mệt mỏi, giảm năng lượng, buồn chán'; v.dx = {...v.dx, icd: 'F33.1 – Trầm cảm tái diễn', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd');
              const a = [H('bupropion'), H('sertralin')];
              v.rx = []; v.autoAD = []; v.hpi = 'Mệt mỏi, giảm năng lượng, khó vào giấc'; afterChange('v.hpi'); const b = [H('bupropion'), H('sertralin')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0;
              p.risk = JSON.parse(rkB); return [a, b]; }""")
            assert r == [[1, 1], [0, 0]], r   # khó vào giấc → bupropion bị chặn → chỉ venlafaxin (2026-11-15)
            # Tự chọn: đau kéo dài → sertralin + duloxetin; giảm ham muốn / lo ngại tình dục → bupropion (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob, rk0 = JSON.stringify(p.risk || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; p.risk = {smoke: 'never', alcohol: 'no'};
              const H = hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length;
              const R = (hpi, conds) => { v.rx = []; v.autoAD = []; v.hpi = hpi; p.conds = conds || []; v.dx = {...v.dx, icd: 'F32.1 – Giai đoạn trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return ['sertralin', 'duloxetin', 'bupropion'].map(H); };
              const r = [R('Buồn chán, đau lưng kéo dài 6 tháng'), R('Buồn chán, không đau, ngủ được'), R('Buồn chán, giảm ham muốn tình dục'), R('Buồn chán', ['sexual_dysf']), R('Buồn chán, rối loạn nhịp sinh học').concat([H('agomelatin')])];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; p.dob = dob0; p.risk = JSON.parse(rk0);
              return r; }""")
            assert r == [[1, 1, 0], [1, 0, 0], [1, 0, 1], [1, 0, 1], [1, 0, 0, 1]], r   # từ 2026-11-15 mọi F32 / F33 tự chọn sertralin
            # Hưng cảm + mất ngủ → quetiapin (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, o0 = v.orders;
              p.meds = []; p.conds = []; p.condNote = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; v.orders = []; const rk1 = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'}; const vt1 = JSON.stringify(v.vitals); v.vitals = {weight: 60, height: 165};
              const R = (icd, hpi) => { v.rx = []; v.autoAD = []; v.hpi = hpi; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return ['quetiapin', 'mirtazapin', 'risperidon'].map(hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length); };
              const r = [R('F30.1 – Hưng cảm không loạn thần', 'Hưng phấn, mất ngủ 1 tuần'), R('F31.1 – Lưỡng cực, hiện tại hưng cảm', 'Mất ngủ'), R('F30.1 – Hưng cảm không loạn thần', 'Hưng phấn, ngủ được'), R('F30.2 – Hưng cảm có loạn thần', 'Kích động, la hét'), R('F30.1 – Hưng cảm không loạn thần', 'Không kích động')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; v.orders = o0; p.risk = JSON.parse(rk1); v.vitals = JSON.parse(vt1); return r; }""")
            assert r == [[1, 0, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1], [0, 0, 0]], r
            # Hưng cảm + béo phì / ĐTĐ / rối loạn lipid → quetiapin (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, vt0 = JSON.stringify(v.vitals), w0 = p.weight, h1 = p.height;
              p.meds = []; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkX = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const R = (conds, note, w) => { v.rx = []; v.autoAD = []; v.hpi = 'Hưng phấn'; p.conds = conds; p.condNote = note; v.vitals = {weight: w, height: 165}; v.dx = {...v.dx, icd: 'F30.1 – Hưng cảm', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('quetiapin')).length; };
              const r = [R([], '', 60), R(['diabetes'], '', 60), R(['dyslipid'], '', 60), R([], 'Béo phì 5 năm', 60), R([], '', 80), R([], 'Không đái tháo đường', 60)];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; v.vitals = JSON.parse(vt0); p.weight = w0; p.height = h1; return r; }""")
            assert r == [0, 1, 1, 1, 1, 0], r
            # Hưng cảm → natri valproat (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, s0 = p.sex, vt0 = JSON.stringify(v.vitals), rk0 = JSON.stringify(p.risk || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; p.sex = 'Nam'; v.vitals = {weight: 60, height: 165}; p.risk = {smoke: 'never', alcohol: 'no'}; const jb0 = p.job; p.job = ''; const mt0 = JSON.stringify(v.mental || {}), od0 = v.orders; v.mental = {sx: [], hist: [], excl: []}; v.orders = [];
              const R = icd => { v.rx = []; v.autoAD = []; p.conds = []; v.hpi = 'Hưng phấn'; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('valpro')).map(l => [l.s + l.tr + l.c + l.t, l.days]); };
              const Q = () => v.rx.map(l => norm((drugById(l.drugId) || {}).hc || '')).filter(h => /valpro|quetiapin|sertralin/.test(h)).sort().join(',');
              const r = [R('F30.1 – Hưng cảm'), R('F32.1 – Trầm cảm vừa'), (R('F31.3 – Lưỡng cực, hiện tại trầm cảm nhẹ hoặc vừa'), Q()), (R('F33.1 – Trầm cảm tái diễn'), v.rx.map(l => norm((drugById(l.drugId) || {}).hc || '')).filter(h => /olanzapin|sertralin/.test(h)).sort().join(','))];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.sex = s0; v.vitals = JSON.parse(vt0); p.risk = JSON.parse(rk0); p.job = jb0; v.mental = JSON.parse(mt0); v.orders = od0; return r; }""")
            assert r == [[[0, None]], [], 'quetiapin,valproat natri', 'olanzapin,sertralin'], r
            # F32 / F33 + lo âu → không tự chọn bupropion (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob;
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkX = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const R = hpi => { v.rx = []; v.autoAD = []; v.hpi = hpi; v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('bupropion')).length; };
              const r = [R('Mệt mỏi, giảm năng lượng'), R('Mệt mỏi, giảm năng lượng, lo âu')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; return r; }""")
            assert r == [1, 0], r
            # Mệt mỏi + bupropion chống chỉ định → chỉ venlafaxin, không sertralin (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob;
              p.meds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkX = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const H = () => ['bupropion', 'sertralin', 'venlafaxin'].map(hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length);
              const R = conds => { v.rx = []; v.autoAD = []; v.autoADLines = []; p.conds = conds; v.hpi = 'Mệt mỏi, giảm năng lượng'; v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return H(); };
              const r = [R([]), R(['epilepsy'])];
              v.rx = []; v.autoAD = []; v.autoADLines = []; p.conds = []; v.hpi = 'Buồn chán'; afterChange('v.dx.icd'); const before = H(); p.conds = ['epilepsy']; v.hpi = 'Mệt mỏi, giảm năng lượng'; afterChange('v.hpi'); r.push(before, H());
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; return r; }""")
            assert r == [[1, 1, 0], [0, 0, 1], [0, 1, 0], [0, 0, 1]], r
            # F32 / F33 + ≥ 4/8 triệu chứng cơ thể → sertralin + sulpirid (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob, mm0 = JSON.stringify(v.mental || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; var rkX = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              const som = MENTAL_SX.find(x => x.g === 'dep_som').items.map(([k]) => k);
              const R = n => { v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Buồn chán'; v.mental = {sx: som.slice(0, n), hist: [], excl: []}; v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.mental.sx'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('sulpirid')).length; };
              const r = [R(3), R(4)];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; if(typeof rkX !== 'undefined') p.risk = JSON.parse(rkX); p.dob = dob0; v.mental = JSON.parse(mm0); return r; }""")
            assert r == [0, 1], r
            # Tramadol + thuốc tâm thần → chặn hai chiều, tăng nguy cơ co giật (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds;
              p.meds = []; const T = drugById('trama37'), Sx = S.drugs.find(x => x.id === 'sert50'), Pi = S.drugs.find(x => x.g === 'neuro' && /cholinesterase/.test(norm(x.cls || '')));
              const B = d => drugBlockReasons(p, v, d).some(x => x.includes('co giật'));
              v.rx = []; const a = B(T);
              v.rx = [{id: 'x1', drugId: Sx.id}]; const b = B(T);
              v.rx = [{id: 'x2', drugId: T.id}]; const c = B(Sx), d2 = Pi ? B(Pi) : false;
              v.rx = rx0; p.meds = m0; return [a, b, c, d2]; }""")
            assert r == [False, True, True, False], r
            # F32 / F33 + tiêu chảy / nôn → mirtazapin (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob, vt0 = JSON.stringify(v.vitals), rk0 = JSON.stringify(p.risk || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; v.vitals = {weight: 55, height: 165}; p.risk = {smoke: 'never', alcohol: 'no'};
              const R = (icd, hpi) => { v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = hpi; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('mirtazapin')).length; };
              const r = [R('F32.1 – Giai đoạn trầm cảm vừa', 'Buồn chán, tiêu chảy 3 ngày'), R('F33.1 – Trầm cảm tái diễn', 'Buồn chán, nôn nhiều'), R('F32.1 – Giai đoạn trầm cảm vừa', 'Buồn chán, không tiêu chảy, không nôn'), R('K29.7 – Viêm dạ dày', 'Tiêu chảy, nôn')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; p.dob = dob0; v.vitals = JSON.parse(vt0); p.risk = JSON.parse(rk0); return r; }""")
            assert r == [1, 1, 0, 0], r
            # Chặn fluoxetin: F32 / F33 + lo âu / cơn hoảng sợ; đang dùng statin (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, m0 = p.meds;
              p.meds = []; const F = drugById('prozac10'), St = S.drugs.find(x => !x.off && norm(x.hc || '').includes('atorvastatin'));
              const B = (icd, hpi, rx) => { v.hpi = hpi; v.rx = rx || []; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; const r = fluoxBlockReasons(p, v); return [r.some(x => /lo âu|hoảng sợ/.test(x)), r.some(x => x.includes('statin'))]; };
              const r = [B('F32.1 – Trầm cảm vừa', 'Buồn chán, lo âu'), B('F33.1 – Trầm cảm tái diễn', 'Có cơn hoảng sợ'), B('F32.1 – Trầm cảm vừa', 'Không lo âu, không hoảng sợ'), B('K29.7 – Viêm dạ dày', 'Lo âu'), B('K29.7 – Viêm dạ dày', 'Đau bụng', [{id: 'x1', drugId: St.id}])];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [[True, False], [True, False], [False, False], [False, False], [False, True]], r
            # Fluoxetin không kê cùng TCA, thioridazin, pimozid, alprazolam, codein; sertralin không kê cùng pimozid, disulfiram (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds;
              p.meds = []; const F = drugById('prozac10'), Al = drugById('alpra025n'), Tc = S.drugs.find(x => !x.off && /3 vong/.test(norm(x.cls || ''))), Se = drugById('sert50');
              const B = (d, rx, meds) => { v.rx = rx.map((x, i) => ({id: 'y' + i, drugId: x.id})); p.meds = meds || []; return drugBlockReasons(p, v, d).some(x => /không kê cùng/.test(x)); };
              const r = [B(F, [Al]), B(F, [Tc]), B(Al, [F]), B(Tc, [F]), B(F, [Se]), B(F, [], [{text: 'Pimozid 2 mg'}]), B(F, [], [{text: 'Codein 30 mg'}]), B(Se, [], [{text: 'Pimozid 2 mg'}]), B(Se, [], [{text: 'Disulfiram 500 mg'}]), B(Se, [Al])];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [True, True, True, True, False, True, True, True, True, False], r
            # Sertralin: tiền sử hội chứng ruột kích thích → chặn (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), n0 = p.condNote, dx0 = JSON.stringify(v.dx), d = drugById('sert50');
              const B = () => drugBlockReasons(p, v, d).some(x => x.includes('ruột kích thích'));
              v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''}; p.condNote = ''; const a = B();
              p.condNote = 'Hội chứng ruột kích thích 2 năm'; const b = B(); p.condNote = 'Không ruột kích thích'; const c = B();
              p.condNote = ''; v.dx = {...v.dx, icd2: 'K58.9 – Hội chứng ruột kích thích'}; const e = B();
              p.condNote = n0; v.dx = JSON.parse(dx0); return [a, b, c, e]; }""")
            assert r == [False, True, False, True], r
            # Sertralin: F32 / F33 + lo âu kèm mất ngủ → chặn (bác sĩ đặt 2026-11-15)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), d = drugById('sert50');
              const B = (icd, hpi) => { v.hpi = hpi; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; return drugBlockReasons(p, v, d).some(x => x.includes('lo âu và mất ngủ')); };
              const r = [B('F32.1 – Trầm cảm vừa', 'Lo lắng, mất ngủ'), B('F33.1 – Trầm cảm tái diễn', 'Lo âu, khó ngủ'), B('F32.1 – Trầm cảm vừa', 'Lo âu, ngủ được, không mất ngủ'), B('F32.1 – Trầm cảm vừa', 'Mất ngủ'), B('F41.1 – Lo âu lan toả', 'Lo âu, mất ngủ')];
              v.hpi = h0; v.dx = JSON.parse(dx0); return r; }""")
            assert r == [True, True, False, False, False], r
            # Gligca 25 mg (milnacipran; bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, rx0 = v.rx, m0 = p.meds, rm0 = p.renalManual, d = drugById('milna25'), Dg = drugById('digo025'), Cl = drugById('clon025');
              p.meds = []; v.rx = []; v.hpi = 'Buồn chán'; p.renalManual = {egfr: 80, date: v.date};
              const B = x => drugBlockReasons(p, v, x || d).filter(t => /milnacipran/.test(t)).length;
              const a = B(); v.hpi = 'Táo bón 1 tuần'; const b = B(); v.hpi = 'Không táo bón'; const c = B();
              p.renalManual = {egfr: 25, date: v.date}; const e = B(); p.renalManual = {egfr: 45, date: v.date}; const f = B(); p.renalManual = {egfr: 80, date: v.date};
              v.rx = [{id: 'm1', drugId: Dg.id}]; const g = B(); v.rx = [{id: 'm2', drugId: Cl.id}]; const h = B(); v.rx = []; p.meds = [{text: 'Clomipramin 25 mg'}]; const i = B(); p.meds = [];
              v.rx = [{id: 'm3', drugId: d.id}]; const j = B(Dg), k = B(Cl);
              v.hpi = h0; v.rx = rx0; p.meds = m0; p.renalManual = rm0; return [a, b, c, e, f, g, h, i, j, k, d.howOpts[0], d.dose.join(',')]; }""")
            assert r == [0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 'Uống mỗi lần 1 viên, ngày uống 2 lần sau ăn sáng tối', '1,0,0,1'], r
            # Bupropion: động kinh, rượu, chấn thương sọ não, IMAO, mất ngủ, rối loạn ăn uống; không kê cùng Wellbutrin, thioridazin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, n0 = p.condNote, rk0 = JSON.stringify(p.risk || {}), rx0 = v.rx, m0 = p.meds, c0 = p.conds, dx0 = JSON.stringify(v.dx), d = drugById('bupro150');
              p.meds = []; v.rx = []; p.conds = []; p.condNote = ''; v.hpi = 'Buồn chán'; p.risk = {smoke: 'never', alcohol: 'no'}; v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''};
              const B = re => drugBlockReasons(p, v, d).some(x => re.test(x));
              const r = [B(/bupropion/)];
              p.condNote = 'Động kinh'; r.push(B(/động kinh/)); p.condNote = 'Chấn thương sọ não 2019'; r.push(B(/sọ não/)); p.condNote = 'Đã dùng IMAO'; r.push(B(/IMAO/)); p.condNote = '';
              p.risk = {smoke: 'never', alcohol: 'some'}; r.push(B(/rượu/)); p.risk = {smoke: 'never', alcohol: 'no'};
              v.hpi = 'Mất ngủ'; r.push(B(/mất ngủ/)); v.hpi = 'Không mất ngủ'; r.push(B(/mất ngủ/)); v.hpi = 'Buồn chán';
              v.dx = {...v.dx, icd2: 'F50.2 – Chứng ăn vô độ tâm thần'}; r.push(B(/ăn uống/)); v.dx = {...v.dx, icd2: ''};
              p.meds = [{text: 'Wellbutrin XL 150 mg'}]; r.push(B(/Wellbutrin/)); p.meds = [{text: 'Thioridazin 25 mg'}]; r.push(B(/thioridazin/)); p.meds = [];
              const Pr = S.drugs.find(x => !x.off && norm(x.hc || '').includes('propranolol')), Tc = S.drugs.find(x => !x.off && /3 vong/.test(norm(x.cls || '')));
              v.rx = [{id: 'b1', drugId: Pr.id}]; r.push(B(/chẹn beta/)); v.rx = [{id: 'b2', drugId: Tc.id}]; r.push(B(/TCA/)); v.rx = [];
              p.meds = [{text: 'Levodopa 250 mg'}]; r.push(B(/levodopa/)); p.meds = [{text: 'Amantadin 100 mg'}]; r.push(B(/amantadin/)); p.meds = [{text: 'Codein 30 mg'}]; r.push(B(/codein/)); p.meds = [];
              v.rx = [{id: 'b3', drugId: d.id}]; r.push(drugBlockReasons(p, v, Pr).some(x => /đang dùng bupropion/.test(x))); v.rx = [];
              r.push(B(/bupropion/));
              v.hpi = h0; p.condNote = n0; p.risk = JSON.parse(rk0); v.rx = rx0; p.meds = m0; p.conds = c0; v.dx = JSON.parse(dx0); return r; }""")
            assert r == [False, True, True, True, True, True, False, True, True, True, True, True, True, True, True, True, False], r
            # Trazodon 50 mg: cách dùng, lưu ý, chặn thêm (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, rx0 = v.rx, m0 = p.meds, by0 = p.birthYear, dob0 = p.dob, d = drugById('trazo50'), Dg = drugById('digo025');
              p.conds = []; p.condNote = ''; v.rx = []; p.meds = []; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40;
              const B = x => drugBlockReasons(p, v, x || d).filter(t => /trazodon/.test(t)).length;
              const r = [B()]; ['Xơ gan', 'Rối loạn chức năng tình dục', 'Ngất 2 lần', 'Rối loạn tiền đình'].forEach(t => { p.condNote = t; r.push(B()); }); p.condNote = '';
              p.conds = ['sexual_dysf']; r.push(B()); p.conds = [];
              v.rx = [{id: 't1', drugId: Dg.id}]; r.push(B()); v.rx = []; p.meds = [{text: 'Phenytoin 100 mg'}]; r.push(B()); p.meds = [{text: 'Clonidin 0,15 mg'}]; r.push(B()); p.meds = [];
              v.rx = [{id: 't2', drugId: d.id}]; r.push(B(Dg)); v.rx = [];
              p.conds = c0; p.condNote = n0; v.rx = rx0; p.meds = m0; p.birthYear = by0; p.dob = dob0; return [r, d.howOpts[0], d.dose.join(','), /Cương đau dương vật/.test(d.dnote)]; }""")
            assert r == [[0, 1, 1, 1, 1, 1, 1, 1, 1, 1], 'Uống mỗi lần 1 viên, ngày uống 3 lần sau ăn sáng, trưa, tối', '1,1,0,1', True], r
            # TCA: chặn theo tiền sử ghi chữ, BMI < 19, rượu; không kê cùng pimozid, thioridazin, moxifloxacin, paroxetin, duloxetin, cimetidin, phenothiazin, haloperidol, clonidin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, rx0 = v.rx, m0 = p.meds, vt0 = JSON.stringify(v.vitals || {}), dx0 = JSON.stringify(v.dx), d = S.drugs.find(x => !x.off && norm(x.hc || '').includes('amitriptylin'));
              const rkT = JSON.stringify(p.risk || {}); p.risk = {smoke: 'never', alcohol: 'no'};
              p.conds = []; p.condNote = ''; v.rx = []; p.meds = []; v.vitals = {weight: 60, height: 165}; v.dx = {...v.dx, icd: '', icd2: '', main: '', secondary: ''};
              const B = re => drugBlockReasons(p, v, d).some(x => re.test(x));
              const r = [B(/tiền sử ghi|BMI|không kê cùng/)];
              [['QT dài', /QT dài/], ['Bệnh mạch vành', /mạch vành/], ['Rung nhĩ', /rối loạn nhịp/], ['Suy tim', /suy tim/], ['Động kinh', /động kinh/], ['Phì đại tiền liệt tuyến', /tiền liệt/],
               ['Glôcôm góc đóng', /glôcôm/], ['Cường giáp', /cường giáp/], ['Hạ kali máu', /điện giải/], ['Xơ gan', /xơ gan/]].forEach(([t, re]) => { p.condNote = t; r.push(B(re)); });
              p.condNote = ''; v.vitals = {weight: 48, height: 165}; r.push(B(/BMI/)); v.vitals = {weight: 60, height: 165};
              p.meds = [{text: 'Pimozid 2 mg'}]; r.push(B(/pimozid/)); p.meds = [{text: 'Thioridazin 25 mg'}]; r.push(B(/thioridazin/)); p.meds = [{text: 'Moxifloxacin 400 mg'}]; r.push(B(/moxifloxacin/)); p.meds = [];
              v.rx = [{id: 'c1', drugId: d.id}]; r.push(drugBlockReasons(p, v, {id: 'mx', n: 'Moxifloxacin 400 mg', hc: 'moxifloxacin', tags: []}).some(x => /3 vòng/.test(x))); v.rx = [];
              const Px = S.drugs.find(x => !x.off && norm(x.hc || '').includes('paroxetin')), Cd = drugById('clon025');
              v.rx = [{id: 'c2', drugId: Px.id}]; r.push(B(/CYP2D6/)); v.rx = [{id: 'c3', drugId: Cd.id}]; r.push(B(/clonidin/)); v.rx = [];
              p.meds = [{text: 'Haloperidol 1,5 mg'}]; r.push(B(/haloperidol/)); p.meds = [{text: 'Cimetidin 200 mg'}]; r.push(B(/cimetidin/)); p.meds = [{text: 'Levomepromazin 25 mg'}]; r.push(B(/phenothiazin/)); p.meds = [];
              v.rx = [{id: 'c4', drugId: d.id}]; r.push(drugBlockReasons(p, v, Cd).some(x => /3 vòng/.test(x))); v.rx = [];
              p.risk = {smoke: 'never', alcohol: 'some'}; r.push(B(/rượu/)); p.risk = {smoke: 'never', alcohol: 'no'}; p.condNote = 'Nghiện rượu 10 năm'; r.push(B(/rượu/)); p.condNote = '';
              p.risk = JSON.parse(rkT); p.conds = c0; p.condNote = n0; v.rx = rx0; p.meds = m0; v.vitals = JSON.parse(vt0); v.dx = JSON.parse(dx0); return r; }""")
            assert r == [False] + [True] * 23, r
            # Amitriptylin không kê cùng fluvoxamin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds, A = drugById('amitri25'), F = drugById('fluvo100'), Im = S.drugs.find(x => !x.off && norm(x.hc || '').includes('imipramin'));
              p.meds = []; const B = (d, rx) => { v.rx = rx.map((x, i) => ({id: 'af' + i, drugId: x.id})); return drugBlockReasons(p, v, d).some(t => /amitriptylin.*fluvoxamin|fluvoxamin.*amitriptylin/i.test(t)); };
              const r = [B(A, [F]), B(F, [A]), B(A, []), Im ? B(Im, [F]) : false];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [True, True, False, False], r
            # Valproat không kê cùng carbamazepin, …, clonazepam — hai chiều; lamotrigin được kê cùng (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds, V = drugById('valp500n');
              const Lm = S.drugs.find(x => !x.off && norm(x.hc || '').includes('lamotrigin')), Cz = S.drugs.find(x => !x.off && norm(x.hc || '').includes('clonazepam')), Ib = S.drugs.find(x => !x.off && norm(x.hc || '').includes('ibuprofen'));
              const B = (d, rx, meds) => { v.rx = (rx || []).map((x, i) => ({id: 'vp' + i, drugId: x.id})); p.meds = meds || []; return drugBlockReasons(p, v, d).some(t => /valproat không kê cùng|đang dùng valproat/.test(t)); };
              const r = [B(V, []), !B(V, [Lm]), B(V, [Cz]), !B(Lm, [V]), B(Cz, [V]), B(Ib, [V]), B(V, [], [{text: 'Topiramat 25 mg'}]), B(V, [], [{text: 'Erythromycin 500 mg'}]), B(V, [], [{text: 'Rifampicin 300 mg'}]),
                B(V, [drugById('prozac10')]), B(V, [], [{text: 'Phenobarbital 100 mg'}]), B(V, [], [{text: 'Clorpromazin 25 mg'}])];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [False] + [True] * 11, r
            # Lamotrigin: cách dùng, lưu ý, chặn khi dị ứng, cảnh báo cùng valproat (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), a0 = p.allergies, at0 = p.allergyText, n0 = p.condNote, rx0 = v.rx, d = drugById('lamo50n');
              const B = () => drugBlockReasons(p, v, d).some(t => /^lamotrigin: tiền sử dị ứng/.test(t));
              p.allergies = []; p.allergyText = ''; p.condNote = ''; const r = [B()];
              p.allergies = ['penicillin']; r.push(B()); p.allergies = []; p.allergyText = 'Hải sản'; r.push(B()); p.allergyText = 'Không'; r.push(B()); p.allergyText = '';
              p.condNote = 'Dị ứng thuốc'; r.push(B()); p.condNote = 'Không dị ứng'; r.push(B()); p.condNote = '';
              v.rx = [{id: 'lv', drugId: 'valp500n'}]; r.push(pairBlockReasons(p, v, d).length);
              const iw = RULES.find(x => x.a === 'valproate' && x.b === 'lamotrigine');
              p.allergies = a0; p.allergyText = at0; p.condNote = n0; v.rx = rx0;
              return [r, d.howOpts[0], d.dose.join(','), /Phối valproate/.test(d.dnote), iw.lv, /^Nguy cơ ban nặng — giảm 50% liều lamotrigin/.test(iw.m)]; }""")
            assert r == [[False, True, True, False, True, False, 0], 'Uống mỗi lần 1/2 viên, ngày uống 1 lần sau ăn sáng', '0.5,0,0,0', True, 2, True], r
            # Carbamazepin, lamotrigin + thuốc tránh thai hằng ngày → chặn hai chiều (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), n0 = p.condNote, m0 = p.meds, rx0 = v.rx, C = drugById('carba200n');
              const B = x => drugBlockReasons(p, v, x || C).some(t => /tránh thai/.test(t));
              p.condNote = ''; p.meds = []; v.rx = []; const r = [B()];
              p.condNote = 'Đang uống thuốc tránh thai'; r.push(B()); p.condNote = ''; p.meds = [{text: 'Levonorgestrel + ethinyl estradiol'}]; r.push(B()); p.meds = [];
              v.rx = [{id: 'cb', drugId: C.id}]; r.push(B({id: 'oc', n: 'Thuốc tránh thai hằng ngày', hc: 'levonorgestrel, ethinyl estradiol', tags: []})); v.rx = [];
              const L = drugById('lamo50n'); p.meds = [{text: 'Thuốc tránh thai hằng ngày'}]; r.push(B(L)); p.meds = [];
              v.rx = [{id: 'lm', drugId: L.id}]; r.push(B({id: 'oc', n: 'Thuốc tránh thai hằng ngày', hc: 'desogestrel', tags: []})); v.rx = [];
              p.condNote = n0; p.meds = m0; v.rx = rx0; return r; }""")
            assert r == [False, True, True, True, True, True], r
            # Olanzapin: tiền sử hút thuốc; không kê cùng fluvoxamin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rk0 = JSON.stringify(p.risk || {}), n0 = p.condNote, rx0 = v.rx, m0 = p.meds, O = drugById('olan10n'), F = drugById('fluvo100');
              const B = (x, re) => drugBlockReasons(p, v, x || O).some(t => re.test(t));
              p.risk = {smoke: 'never', alcohol: 'no'}; p.condNote = ''; v.rx = []; p.meds = []; const r = [B(O, /hút thuốc|fluvoxamin/)];
              p.risk = {smoke: 'former', alcohol: 'no'}; r.push(B(O, /tiền sử hút thuốc/)); p.risk = {smoke: 'current', alcohol: 'no'}; r.push(B(O, /hút thuốc/)); p.risk = {smoke: 'never', alcohol: 'no'};
              p.condNote = 'Hút thuốc 20 năm, đã bỏ'; r.push(B(O, /tiền sử hút thuốc/)); p.condNote = '';
              v.rx = [{id: 'of', drugId: F.id}]; r.push(B(O, /fluvoxamin/)); v.rx = [{id: 'oo', drugId: O.id}]; r.push(B(F, /đang dùng olanzapin/)); v.rx = [];
              p.risk = JSON.parse(rk0); p.condNote = n0; v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [False, True, True, True, True, True], r
            # Quetiapin không kê cùng ketoconazol, erythromycin, fluvoxamin, nefazodon, carbamazepin, phenytoin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds, Q = drugById('quet100n'), F = drugById('fluvo100'), C = drugById('carba200n');
              const B = (d, rx, meds) => { v.rx = (rx || []).map((x, i) => ({id: 'q' + i, drugId: x.id})); p.meds = meds || []; return drugBlockReasons(p, v, d).some(t => /quetiapin không kê cùng|đang dùng quetiapin/.test(t)); };
              const r = [B(Q, []), B(Q, [F]), B(Q, [C]), B(F, [Q]), B(C, [Q]), B(Q, [], [{text: 'Ketoconazol 200 mg'}]), B(Q, [], [{text: 'Erythromycin 500 mg'}]), B(Q, [], [{text: 'Nefazodon 100 mg'}]), B(Q, [], [{text: 'Phenytoin 100 mg'}]), B(Q, [drugById('sert50')])];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [False, True, True, True, True, True, True, True, True, False], r
            # Risperidon không kê cùng fluoxetin, paroxetin, carbamazepin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds, R = drugById('risp2n'), Px = S.drugs.find(x => !x.off && norm(x.hc || '').includes('paroxetin')), C = drugById('carba200n'), F = drugById('prozac10');
              const B = (d, rx) => { v.rx = (rx || []).map((x, i) => ({id: 'rs' + i, drugId: x.id})); p.meds = []; return drugBlockReasons(p, v, d).some(t => /risperidon không kê cùng|đang dùng risperidon/.test(t)); };
              const r = [B(R, []), B(R, [F]), B(R, [Px]), B(R, [C]), B(F, [R]), B(Px, [R]), B(C, [R]), B(R, [drugById('sert50')])];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [False, True, True, True, True, True, True, False], r
            # Alprazolam không kê cùng fluvoxamin, nefazodon, azol, macrolid, carbamazepin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), rx0 = v.rx, m0 = p.meds, A = drugById('alpra025n');
              const B = (d, rx, meds) => { v.rx = (rx || []).map((x, i) => ({id: 'al' + i, drugId: x.id})); p.meds = meds || []; return drugBlockReasons(p, v, d).some(t => /alprazolam không kê cùng|đang dùng alprazolam/.test(t)); };
              const r = [B(A, []), B(A, [drugById('fluvo100')]), B(A, [drugById('fluco150')]), B(A, [drugById('clari500')]), B(A, [drugById('azi500')]), B(A, [drugById('carba200n')]),
                B(A, [], [{text: 'Nefazodon 100 mg'}]), B(A, [], [{text: 'Itraconazol 100 mg'}]), B(drugById('fluco150'), [A]), B(drugById('clari500'), [A]), B(A, [drugById('sert50')])];
              v.rx = rx0; p.meds = m0; return r; }""")
            assert r == [False, True, True, True, True, True, True, True, True, True, False], r
            # Tự chọn trắc nghiệm: chỉ tích ô lo âu lan toả + bệnh sử lo âu, không mất hứng thú, không mệt mỏi (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = (hpi, sx) => { v.hpi = hpi; v.mental = {sx: sx || [], hist: [], excl: []}; return psyAutoPlan(v).keys.join(','); };
              const r = [P('Lo âu, lo lắng nhiều, không mất quan tâm thích thú, không mệt mỏi', ['gad_15']), P('Lo lắng, mất ngủ', ['gad_3', 'gad_16']),
                P('Lo lắng, mệt mỏi', ['gad_15']), P('Lo lắng', ['gad_15', 'dep_mood']), P('Lo lắng', []), P('Lo lắng, mất hứng thú', ['gad_15'])];
              v.hpi = h0; v.mental = JSON.parse(m0); return r; }""")
            assert r[0] == 'dass_d,dass_a,dass_s,zung_a,hama' and r[1] == 'dass_d,dass_a,dass_s,zung_a,hama,psqi', r
            assert all('hama' not in x for x in r[2:]), r
            # F41.1 + điện tim không QTc dài → tự chọn escitalopram (bác sĩ đặt 2026-11-16)
            r = pg.evaluate("""() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, o0 = v.orders, m0 = p.meds, c0 = p.conds, n0 = p.condNote, vs0 = p.visits;
              p.meds = []; p.conds = []; p.condNote = ''; p.visits = [v];
              const R = ecg => { v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Lo âu'; v.orders = ecg == null ? [] : [{key: 'ecg', value: ecg}]; v.dx = {...v.dx, icd: 'F41.1 – Rối loạn lo âu lan toả', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd');
                return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('escitalopram')).length; };
              const r = [R('Nhịp xoang 75 l/p, QTc 420 ms, không kéo dài QT'), R('Nhịp xoang, QTc kéo dài 500 ms'), R(null)];
              v.rx = []; v.autoAD = []; v.autoADLines = []; v.orders = []; afterChange('v.dx.icd'); v.orders = [{key: 'ecg', value: 'Nhịp xoang, bình thường'}]; afterChange('v.orders.0.value');
              r.push(v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('escitalopram')).length);
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; v.orders = o0; p.meds = m0; p.conds = c0; p.condNote = n0; p.visits = vs0; return r; }""")
            assert r == [1, 0, 0, 1], r
            # F41.2 → tự chọn sertralin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, rk0 = JSON.stringify(p.risk || {});
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.risk = {smoke: 'never', alcohol: 'no'}; var vtS = JSON.stringify(v.vitals || {}); v.vitals = {weight: 55, height: 165};   // BMI > 23 cũng tự chọn sertralin (2026-11-16)
              const R = icd => { v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Buồn, lo'; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('sertralin')).length; };
              const r = [R('F41.2 – Rối loạn hỗn hợp lo âu và trầm cảm'), R('F41.1 – Rối loạn lo âu lan toả'), R('K29.7 – Viêm dạ dày')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.risk = JSON.parse(rk0); v.vitals = JSON.parse(vtS); return r; }''')
            assert r == [1, 0, 0], r
            # Rối loạn lo âu F40 / F41 + béo phì / ĐTĐ / rối loạn lipid / BMI > 23 → tự chọn sertralin (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, rk0 = JSON.stringify(p.risk || {}), vt0 = JSON.stringify(v.vitals || {}), o0 = v.orders;
              p.meds = []; p.condNote = ''; p.job = ''; p.risk = {smoke: 'never', alcohol: 'no'}; v.orders = [];
              const R = (icd, conds, w) => { p.conds = conds || []; v.vitals = {weight: w || 55, height: 165}; v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Lo âu'; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('sertralin')).length; };
              const r = [R('F41.1 – Rối loạn lo âu lan toả', ['diabetes']), R('F40.1 – Ám ảnh sợ xã hội', ['dyslipid']), R('F41.0 – Rối loạn hoảng sợ', [], 65), R('F41.1 – Rối loạn lo âu lan toả', [], 55), R('K29.7 – Viêm dạ dày', ['diabetes'])];
              p.condNote = 'Béo phì'; r.push(R('F41.0 – Rối loạn hoảng sợ', [], 55)); p.condNote = '';
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.risk = JSON.parse(rk0); v.vitals = JSON.parse(vt0); v.orders = o0; return r; }''')
            assert r == [1, 1, 1, 0, 0, 1], r
            # Khám tâm thần xếp theo thứ tự ICD (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), o0 = S.mOpen; S.mOpen = {...(S.mOpen || {}), [v.id]: true};
              const h = mentalCard(p, v); S.mOpen = o0; return [...h.matchAll(/data-g="([a-z_0-9]+)"/g)].map(m => m[1]); }''')
            assert r[:7] == ['dem', 'amn', 'del', 'mci', 'sud', 'wd', 'c_man'] and r.index('c_man') < r.index('c_dep') < r.index('c_psy') < r.index('phob') < r.index('ed') < r.index('id') < r.index('kid2'), r
            assert len(r) == len(set(r)) and r[-1] == 'kid2', r
            # Tự chọn trắc nghiệm khi tích ô nhóm F43 (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = (hpi, sx) => { v.hpi = hpi; v.mental = {sx: sx || [], hist: [], excl: []}; return psyAutoPlan(v).keys.join(','); };
              const r = [P('', ['adj_stressor']), P('', ['ptsd_event']), P('', ['gad_15'])];
              v.hpi = h0; v.mental = JSON.parse(m0); return r; }''')
            assert r[0] == r[1] == 'pss,pcptsd5,adnm20,dass_d,dass_a,dass_s' and 'pcptsd5' not in r[2], r
            # Hội chứng chân không yên G25.8 (IRLSSG 2014; bổ sung 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const S1 = sx => { v.mental = {sx, hist: [], excl: [], weeks: 20, impair: ''}; const s = psyDx(p, v).sugs.find(x => x.code === 'G25.8'); return s ? [s.ok, s.miss.length] : null; };
              const r = [S1(['rls_urge', 'rls_rest', 'rls_move', 'rls_night', 'rls_excl', 'rls_freq']), S1(['rls_urge', 'rls_night']), S1(['ins_compl'])];
              v.mental = JSON.parse(m0); return r; }''')
            assert r == [[True, 0], [False, 3], None], r
            # Tự chọn trắc nghiệm khi tích ô nhóm giấc ngủ (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = (hpi, sx) => { v.hpi = hpi; v.mental = {sx: sx || [], hist: [], excl: []}; return psyAutoPlan(v).keys.join(','); };
              const r = [P('', ['ins_compl']), P('', ['rls_urge']), P('', ['adj_dep'])];
              v.hpi = h0; v.mental = JSON.parse(m0); return r; }''')
            assert r[0] == r[1] == 'dass_d,dass_a,dass_s,ess,psqi,isi' and 'ess' not in r[2], r
            # Hội chứng cai F1x.3 / F1x.4 (ICD-10 bản VN tr. 77–81; 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const W = sx => { v.mental = {sx, hist: [], excl: [], weeks: 1, impair: ''}; return psyDx(p, v).sugs.filter(s => /^F1\d\.[34]/.test(s.code)).map(s => [s.code, s.ok]); };
              const r = [W(['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2', 'wa_4']), W(['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2']), W(['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2', 'wa_10']),
                W(['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2', 'wa_4', 'wd_delir', 'del_cons', 'del_cog', 'del_psymo', 'del_sleep']), W(['wd_tob', 'wd_g1', 'wd_g3', 'wt_1', 'wt_6']),
                W(['wd_coc', 'wd_g1', 'wd_g3', 'wk_1', 'wk_3']), W(['wd_coc', 'wd_g1', 'wd_g3', 'wk_mood', 'wk_1', 'wk_3']), W(['wo_1', 'wo_2', 'wo_3', 'wd_g1', 'wd_g3'])];
              v.mental = JSON.parse(m0); return r; }''')
            assert r == [[['F10.30', True]], [['F10.30', False]], [['F10.31', True]], [['F10.40', True]], [['F17.30', True]], [['F14.30', False]], [['F14.30', True]], [['F11.30', True]]], r
            assert pg.evaluate("() => ['F10.31', 'F11.40', 'F13.41', 'F17.30', 'F19.3'].every(c => ICD.some(x => x[0] === c))")
            # Thang Fagerström; tự chọn trắc nghiệm khi tích ô nhóm nghiện (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = sx => { v.hpi = ''; v.mental = {sx, hist: [], excl: []}; return psyAutoPlan(v).keys.join(','); };
              const r = [P(['sud_tob']), P(['sud_crave']), P(['adj_dep'])];
              v.hpi = h0; v.mental = JSON.parse(m0); return [r, LABS.some(l => l[1] === 'fager'), scaleResult('fager', 6)]; }''')
            assert r[0][0] == r[0][1] == 'ciwa,dass_d,dass_a,dass_s,audit,fager' and 'fager' not in r[0][2] and r[1], r
            # CIWA-Ar: ngưỡng và lựa chọn đánh giá (bác sĩ đặt 2026-11-16)
            assert pg.evaluate("() => [0, 8, 9, 19, 20, 67].map(x => scaleResult('ciwa', x).t).join('|') + '#' + FLAG_OPTS.ciwa.join('|') + '#' + (SCALE_LINKS.ciwa || []).length") == 'Bình thường|Bình thường|Nhẹ → trung bình|Nhẹ → trung bình|Nặng|Nặng#Bình thường|Nhẹ → trung bình|Nặng#1'
            # Fagerström: ngưỡng và lựa chọn đánh giá (bác sĩ đặt 2026-11-16)
            assert pg.evaluate("() => [1, 2, 3, 4, 5, 7, 8, 10].map(x => scaleResult('fager', x).t).join('|') + '#' + FLAG_OPTS.fager.length") == 'Lệ thuộc thấp|Lệ thuộc thấp|Lệ thuộc thấp → trung bình|Lệ thuộc thấp → trung bình|Lệ thuộc trung bình|Lệ thuộc trung bình|Lệ thuộc nặng|Lệ thuộc nặng#4'
            # AUDIT: ngưỡng theo giới / tuổi, 4 lựa chọn đánh giá (bác sĩ đặt 2026-11-16)
            r = pg.evaluate('''() => { const v = {date: '2026-11-16'}, M = {sex: 'Nam', birthYear: 1980}, F = {sex: 'Nữ', birthYear: 1980}, O = {sex: 'Nam', birthYear: 1950};
              const R = (p, xs) => xs.map(x => scaleResult('audit', x, p, v).t.split(' ')[0]).join(','); return [R(M, [4, 5, 14, 15, 19, 20]), R(F, [3, 4, 12, 13, 19, 20]), R(O, [3, 4]), FLAG_OPTS.audit.length]; }''')
            assert r == ['I,II,II,III,III,IV', 'I,II,II,III,III,IV', 'I,II', 4], r
            # Rối loạn thói quen và xung động F63 (ICD-10 bản VN tr. 152–154; ICD-11; 2026-11-16)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              const G = sx => { v.mental = {sx, hist: [], excl: [], weeks: 60, impair: ''}; return psyDx(p, v).sugs.filter(s => /^F63\.[0-38]/.test(s.code) && s.src.indexOf('6C73') < 0).map(s => [s.code, s.ok]); };
              const r = [G(['f63_excl', 'gam_2ep', 'gam_cont', 'gam_urge', 'gam_preocc']), G(['gam_2ep', 'gam_cont', 'gam_urge', 'gam_preocc']), G(['f63_excl', 'pyr_2', 'pyr_urge', 'pyr_preocc']),
                G(['f63_excl', 'klep_2', 'klep_urge']), G(['f63_excl', 'tri_loss', 'tri_urge']), G(['f63_excl', 'gm_ctrl', 'gm_prio', 'gm_cont', 'gm_12m', 'gm_impair']), G(['game_net'])];
              v.mental = JSON.parse(m0); return r; }''')
            assert r == [[['F63.0', True]], [['F63.0', False]], [['F63.1', True]], [['F63.2', True]], [['F63.3', False]], [['F63.8', True]], [['F63.8', False]]], r
            # Naltrexon 25 mg (bác sĩ đặt 2026-11-17)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, o0 = v.orders, vs0 = p.visits, d = drugById('naltrex25');
              p.visits = [v]; const B = () => drugBlockReasons(p, v, d).some(t => /^naltrexon:/.test(t));
              p.conds = []; p.condNote = ''; v.orders = []; const r = [B()];
              p.conds = ['liver']; r.push(B()); p.conds = []; p.condNote = 'Xơ gan do rượu'; r.push(B()); p.condNote = 'Rối loạn tiền đình'; r.push(B()); p.condNote = '';
              v.orders = [{id: 'o1', key: 'alt', value: 90, ref: '< 40'}]; r.push(B()); v.orders = [{id: 'o2', key: 'ast', value: 70, ref: '< 40'}]; r.push(B());
              p.conds = c0; p.condNote = n0; v.orders = o0; p.visits = vs0; return [r, d.howOpts[0], d.dnote, d.dose.join(','), !!S.drugs.find(x => x.id === 'naltrex25')]; }''')
            assert r == [[False, True, True, True, True, False], 'Ngày uống 1 viên sau ăn sáng', 'Duy trì 50mg/ngày.', '1,0,0,0', True], r
            # Vareniclin 0,5 mg (bác sĩ đặt 2026-11-17)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), c0 = p.conds, n0 = p.condNote, d = drugById('varen05');
              const B = () => drugBlockReasons(p, v, d).some(t => /^vareniclin:/.test(t));
              p.conds = []; p.condNote = ''; const r = [B()]; p.conds = ['epilepsy']; r.push(B()); p.conds = []; p.condNote = 'Động kinh từ nhỏ'; r.push(B()); p.condNote = 'Không động kinh'; r.push(B());
              p.conds = c0; p.condNote = n0; return [r, /3 ngày đầu/.test(d.howOpts[0]), d.dnote, !!S.drugs.find(x => x.id === 'varen05')]; }''')
            assert r == [[False, True, True, False], True, '(ClCr < 30) tối đa 0,5 mg × 2 lần/ngày.', True], r
            # > 65 tuổi có trầm cảm → thêm GDS-15 (bác sĩ đặt 2026-12-09, thay quy tắc 2026-11-17); tự chọn venlafaxin + mirtazapin → không olanzapin (bác sĩ đặt 2026-11-17)
            r = pg.evaluate('''() => { const v = curV(), h0 = v.hpi, m0 = JSON.stringify(v.mental || {});
              const P = (age, hpi) => { v.hpi = hpi; v.mental = {sx: [], hist: [], excl: []}; return psyAutoPlan(v, {birthYear: +v.date.slice(0, 4) - age}).keys.includes('gds'); };
              const r = [P(70, 'Mệt mỏi, buồn chán kèm mất ngủ, lo âu, mất thích thú'), P(60, 'Mệt mỏi, buồn chán kèm mất ngủ, lo âu, mất thích thú'), P(70, 'Buồn chán, lo âu, ngủ được'), P(70, 'Mệt mỏi, buồn chán, mất ngủ'), P(66, 'Lo âu, ngủ được'), P(65, 'Buồn chán, mất ngủ')];
              v.hpi = h0; v.mental = JSON.parse(m0); return r; }''')
            assert r == [True, False, True, True, False, False], r
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, by0 = p.birthYear, dob0 = p.dob, rk0 = JSON.stringify(p.risk || {}), vt0 = JSON.stringify(v.vitals || {});
              p.meds = []; p.condNote = ''; p.job = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; p.risk = {smoke: 'never', alcohol: 'no'}; v.vitals = {weight: 55, height: 165};
              const H = hc => v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes(hc)).length;
              const R = (conds, hpi) => { v.rx = []; v.autoAD = []; v.autoADLines = []; p.conds = conds; v.hpi = hpi; v.dx = {...v.dx, icd: 'F32.1 – Trầm cảm vừa', icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return ['venlafaxin', 'mirtazapin', 'olanzapin'].map(H); };
              const r = [R([], 'Mệt mỏi, giảm năng lượng, mất ngủ'), R([], 'Buồn chán, ăn kém')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.birthYear = by0; p.dob = dob0; p.risk = JSON.parse(rk0); v.vitals = JSON.parse(vt0); return r; }''')
            assert r == [[1, 1, 0], [0, 1, 1]], r
            # F41 + ăn kém → mirtazapin (bác sĩ đặt 2026-11-17)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, j0 = p.job, rk0 = JSON.stringify(p.risk || {}), vt0 = JSON.stringify(v.vitals || {}), o0 = v.orders;
              p.meds = []; p.conds = []; p.condNote = ''; p.job = ''; p.risk = {smoke: 'never', alcohol: 'no'}; v.vitals = {weight: 55, height: 165}; v.orders = [];
              const R = (icd, hpi) => { v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = hpi; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd'); return v.rx.filter(l => norm((drugById(l.drugId) || {}).hc || '').includes('mirtazapin')).length; };
              const r = [R('F41.1 – Rối loạn lo âu lan toả', 'Lo âu, ăn kém'), R('F41.0 – Rối loạn hoảng sợ', 'Hoảng sợ, ăn kém 2 tuần'), R('F41.1 – Rối loạn lo âu lan toả', 'Lo âu, không ăn kém'), R('F40.1 – Ám ảnh sợ xã hội', 'Ăn kém')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.job = j0; p.risk = JSON.parse(rk0); v.vitals = JSON.parse(vt0); v.orders = o0; return r; }''')
            assert r == [1, 1, 0, 0], r
            # Trầm cảm nặng: ghi chú lưu ý F32.2 khi có kích động / chậm chạp rõ (2026-11-17)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {});
              v.mental = {sx: ['dep_mood', 'dep_anhed', 'dep_energy', 'dep_conc', 'dep_esteem', 'dep_sleep', 'som_psychomotor'], hist: [], excl: [], weeks: 4, impair: '', severe: true};
              const s = psyDx(p, v).sugs.find(x => /^F3[23]\.[0-3]/.test(x.code)); v.mental = JSON.parse(m0); return s ? [s.code, /lưu ý F32.2/.test(s.note)] : null; }''')
            assert r is not None and r[1] is True and not r[0].endswith('.2'), r
            # Rối loạn do rượu / thuốc lá: F10.0x, F17.0, F1x.1, F10.5x, F10.6 (ICD-10 bản VN tr. 68–83; 2026-11-17)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), m0 = JSON.stringify(v.mental || {}), rk0 = JSON.stringify(p.risk || {});
              p.risk = {smoke: 'never', alcohol: 'no'};
              const A = sx => { v.mental = {sx, hist: [], excl: [], weeks: 2, impair: ''}; return psyDx(p, v).sugs.filter(s => /^F1[07]\.[0156]/.test(s.code)).map(s => [s.code, s.ok]); };
              const r = [A(['sud_alc', 'ix_g1', 'ix_g3', 'ia_b1', 'ia_c1']), A(['sud_alc', 'ix_g1', 'ix_g3', 'ia_b1']), A(['sud_alc', 'ix_g1', 'ix_g3', 'ia_b1', 'ia_c5', 'ix_05']),
                A(['sud_alc', 'ix_g1', 'ix_g3', 'ia_path']), A(['sud_tob', 'ix_g1', 'ix_g3', 'it_b1', 'it_c3']), A(['sud_alc', 'sud_harm', 'hu_b', 'hu_c']), A(['sud_alc', 'sud_harm']),
                A(['sud_alc', 'ps_onset', 'ps_48h', 'ps_6m', 'ps_t2']), A(['sud_alc', 'am_recent', 'am_remote', 'am_noimm', 'am_clear', 'am_nodem', 'am_nobrain'])];
              v.mental = JSON.parse(m0); p.risk = JSON.parse(rk0); return r; }''')
            assert r == [[['F10.00', True]], [['F10.00', False]], [['F10.05', True]], [['F10.07', True]], [['F17.00', True]], [['F10.1', True]], [['F10.1', False]], [['F10.52', True]], [['F10.6', True]]], r
            # Khám bệnh bổ sung theo bệnh án tâm thần mẫu (2026-11-22): khoá cũ còn, khoá mới có, examText đọc được
            r = pg.evaluate('''() => { const ks = EXAM_FORM.filter(x => x[0] === 'f').map(x => x[1]), v = curV(), e0 = JSON.stringify(v.examSys || {});
              v.examSys = {...(v.examSys || {}), p_life_si: 'Có, thoáng qua', soc_fam: 'Hoà thuận'}; const t = examText(v); v.examSys = JSON.parse(e0);
              return [['gen', 'p_gen', 'p_att', 'p_int_syn', 'p_mem_rote'].every(k => ks.includes(k)), ['p_ori_around', 'p_100_7', 'p_life_si', 'p_sub', 'soc_fam', 'n_power_arm', 'endo_thy'].every(k => ks.includes(k)), ks.length === new Set(ks).size, /Ý tưởng tự sát: Có/.test(t)]; }''')
            assert r == [True, True, True, True], r
            # Hành chính theo bệnh án tâm thần mẫu (2026-11-24): học vấn, dân tộc, tôn giáo (hồ sơ); người cung cấp thông tin, độ tin cậy (lượt khám)
            r = pg.evaluate('''() => { const p = curP(), v = curV(); return [tabProfile(p).includes('data-b="p.edu"') && tabProfile(p).includes('data-b="p.religion"'), step1(p, v).includes('data-b="v.informant"') && step1(p, v).includes('data-b="v.reliability"')]; }''')
            assert r == [True, True], r
            # ICD cúm J09–J11 (2026-11-29)
            assert pg.evaluate("() => ['J09', 'J10.0', 'J10.1', 'J10.8', 'J11.0', 'J11.1', 'J11.8'].every(c => ICD.some(x => x[0] === c))")
            # Tiêm chủng trong sàng lọc & nhắc hẹn (2026-11-29)
            r = pg.evaluate('''() => { const ids = (age, conds) => { const p = {sex: 'Nam', birthYear: new Date().getFullYear() - age, conds: conds || [], visits: [], risk: {}}; return screenList(p).filter(s => s.r.grp === 'vx').map(s => s.r.id).sort().join(','); };
              const h = tabScreen({id: 'px', sex: 'Nam', birthYear: 1980, conds: [], visits: [], risk: {}, screen: {}, recalls: []}); return [ids(0), ids(30), ids(80), ids(55, ['diabetes']), h.includes('Tiêm chủng (vắc xin)')]; }''')
            assert r == ['vx_epi,vx_flu,vx_rota', 'vx_covid,vx_dengue,vx_flu,vx_hbv,vx_vzv', 'vx_covid,vx_dengue,vx_flu,vx_hbv,vx_rsv,vx_vzv', 'vx_covid,vx_dengue,vx_flu,vx_hbv,vx_rsv,vx_vzv', True], r   # + thuỷ đậu 2026-11-30
            # Qdenga: không nhắc khi mang thai / cho con bú (EMA SmPC 4.3, 4.6; PGV-017, ca T1N5-2)
            r = pg.evaluate('''() => ['pregnant', 'breastfeeding', null].map(k => screenList({sex: 'Nữ', birthYear: new Date().getFullYear() - 29, conds: k ? [k] : [], visits: [], risk: {}}).some(s => s.r.id === 'vx_dengue'))''')
            assert r == [False, False, True], r
            # COVID-19: mọi người ≥ 18 tuổi; dưới 18 tuổi: trầm cảm (ô bệnh nền hoặc ICD ở lượt khám), đang / từng hút thuốc (bác sĩ đặt 2026-12-07)
            r = pg.evaluate('''() => { const C = o => screenList({sex: 'Nam', birthYear: new Date().getFullYear() - 16, conds: [], visits: [], risk: {}, ...o}).some(s => s.r.id === 'vx_covid'), V = icd => ({visits: [{id: 'a', date: todayISO(), dx: {icd}, orders: []}]});
              return [C({}), C({conds: ['depression']}), C(V('F32.0 – x')), C(V('F41.1 – x')), C({risk: {smoke: 'current'}}), C({risk: {smoke: 'former'}}), C({risk: {smoke: 'never'}}), C({birthYear: new Date().getFullYear() - 19})]; }''')
            assert r == [False, True, True, False, True, True, False, True], r
            # RSV: 50–74 tuổi có rung nhĩ / rối loạn nhịp → nhắc; tăng huyết áp đơn thuần, dưới 50 tuổi → không (bác sĩ đặt 2026-12-08)
            r = pg.evaluate('''() => [[68, ['af']], [50, ['af']], [49, ['af']], [68, []], [68, ['htn']]].map(([a, conds]) => screenList({sex: 'Nam', birthYear: new Date().getFullYear() - a, conds, visits: [], risk: {}}).some(s => s.r.id === 'vx_rsv'))''')
            assert r == [True, True, False, False, False], r
            # Test nhanh: cúm, COVID, Dengue NS1, Dengue IgM/IgG — ô tải ảnh + chọn Dương / Âm tính (2026-11-29)
            r = pg.evaluate('''() => { const ks = ['rt_flu', 'rt_covid', 'dengue_ns1', 'dengue_ab']; const v = curV(), p = curP(), o0 = v.orders, f0 = v.files;
              v.orders = [{id: 'o_rt', key: 'rt_flu', name: 'Test nhanh cúm (A/B)', unit: '', ref: 'Âm tính', type: 'r', value: 'Dương tính', flag: '', note: ''}]; v.files = [{id: 'f_rt', name: 'cum.jpg', type: 'image/jpeg', size: 1, ord: 'o_rt'}];
              const h = step2(p, v); v.orders = o0; v.files = f0;
              return [ks.every(k => LABS.some(l => l[1] === k && l[5] === 'r')) && LABS.some(l => l[1] === 'pcr' && l[5] === 't' && l[4] === ''), h.includes('class="ordFileUp" data-id="o_rt"'), h.includes('cum.jpg'), /<option value="Dương tính" selected/.test(h)]; }''')
            assert r == [True, True, True, True], r
            # Cúm (J09–J11) + aspirin → lưu ý dừng aspirin (bác sĩ đặt 2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), dx0 = JSON.stringify(v.dx), rx0 = v.rx, m0 = p.meds;
              p.meds = []; v.rx = [{id: 'ra', drugId: 'asp81', s: 1, tr: 0, c: 0, t: 0, days: 5}];
              const W = icd => { v.dx = {...v.dx, icd, icd2: ''}; return checkAll(p, v).items.some(x => /dừng aspirin/.test(x.m)); };
              const r = [W('J10.1 – Cúm có biểu hiện hô hấp khác'), W('J11.0 – Cúm có viêm phổi'), W('K29.7 – Viêm dạ dày')];
              v.rx = []; p.meds = [{id: 'ma', drugId: 'asp81'}]; r.push(W('J09 – Cúm'));
              v.dx = JSON.parse(dx0); v.rx = rx0; p.meds = m0; return r; }''')
            assert r == [True, True, False, True], r
            # CK, CK-MB (2026-11-29)
            assert pg.evaluate("() => ['ck', 'ckmb'].every(k => LABS.some(l => l[1] === k && l[5] === 'n' && l[3] === 'U/L'))")
            # Oseltamivir 75 mg (bác sĩ đặt 2026-11-29): sáng 1, tối 1 × 5 ngày; cách dùng có sẵn
            r = pg.evaluate('''() => { const d = drugById('osel75'), l = rxLine(d, curV()); return [!!S.drugs.find(x => x.id === 'osel75'), [l.s, l.tr, l.c, l.t, l.days].join(','), d.howOpts[0], /BYT 2026/.test(d.dnote)]; }''')
            assert r == [True, '1,0,0,1,5', 'Uống sau ăn 1 viên, ngày uống 2 lần sáng-tối', True], r
            # Oseltamivir — liều theo tuổi, cân nặng (bảng BYT 2025; 2026-11-29)
            r = pg.evaluate('''() => { const v = {date: '2026-11-29', vitals: {}}; const D = (p, kg) => oseltamivirDose(p, {...v, vitals: {weight: kg}});
              return [D({birthYear: 1990}, 60), D({birthYear: 2020}, 14), D({birthYear: 2018}, 30), D({dob: '2026-01-10'}, 8), D({dob: '2026-05-01'}, 6)]; }''')
            assert '75 mg × 2' in r[0] and '30 mg × 2' in r[1] and '60 mg × 2' in r[2] and '3,5 mg/kg' in r[3] and '28 mg' in r[3] and '0–8 tháng' in r[4] and '18 mg' in r[4], r
            # Oseltamivir — chặn CrCl < 10, tiền sử thận nhân tạo (2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), n0 = p.condNote, rm0 = p.renalManual, d = drugById('osel75');
              const B = () => drugBlockReasons(p, v, d).some(t => /^oseltamivir:/.test(t));
              p.condNote = ''; p.renalManual = {egfr: 80, date: v.date}; const r = [B()];
              p.condNote = 'Thận nhân tạo 3 lần/tuần'; r.push(B()); p.condNote = 'Không chạy thận'; r.push(B()); p.condNote = '';
              p.condNote = n0; p.renalManual = rm0; return r; }''')
            assert r == [False, True, False], r
            # Lời dặn cúm (bác sĩ soạn 2026-11-29): mẫu adv_flu, gợi ý khi chẩn đoán J09–J11 (cond flu)
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_flu'); return [!!t && t.tags.includes('flu') && /Tái khám sau 1 tuần/.test(t.text), ['J09', 'J10.1', 'J11.8'].every(c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('flu')), S.tpls.some(x => x.id === 'adv_flu')]; }''')
            assert r == [True, True, True], r
            # Cúm + > 18 tuổi → tự kê oseltamivir đủ liều; bị chặn thì không (bác sĩ đặt 2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, rm0 = p.renalManual;
              p.meds = []; p.conds = []; p.condNote = ''; p.dob = ''; p.renalManual = {egfr: 80, date: v.date};
              const R = (age, icd, note) => { p.birthYear = +v.date.slice(0, 4) - age; p.condNote = note || ''; v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Sốt, ho'; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd');
                const l = v.rx.find(x => x.drugId === 'osel75'); return l ? [l.s, l.tr, l.c, l.t, l.days, l.how].join('|') : ''; };
              const r = [R(40, 'J10.1 – Cúm'), R(15, 'J10.1 – Cúm'), R(40, 'J06.9 – Nhiễm khuẩn hô hấp trên'), R(40, 'J11.0 – Cúm', 'Thận nhân tạo')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.renalManual = rm0; return r; }''')
            assert r == ['1|0|0|1|5|Uống sau ăn 1 viên, ngày uống 2 lần sáng-tối', '', '', ''], r
            # LDH, procalcitonin (bác sĩ yêu cầu 2026-11-29)
            assert pg.evaluate("() => ['ldh', 'pct'].every(k => LABS.some(r => r[1] === k && r[5] === 'n'))")
            # Sốt → tự chọn CLS (bác sĩ đặt 2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), o0 = v.orders, r0 = v.reason, h0 = v.hpi, f0 = v.feverAuto;
              const R = (reason, hpi) => { v.orders = []; v.feverAuto = false; v.reason = reason; v.hpi = hpi; afterChange('v.reason'); return v.orders.map(o => o.key).join(','); };
              const r = [R('Sốt 2 ngày', ''), R('Ho', 'Ho khan, sốt nhẹ về chiều'), R('Ho', 'Không sốt, ho khan'), R('Mất ngủ', 'Hay sốt ruột')];
              v.orders = []; v.feverAuto = false; v.reason = 'Sốt'; afterChange('v.reason'); v.orders = []; afterChange('v.hpi'); const again = v.orders.length;
              v.orders = o0; v.reason = r0; v.hpi = h0; v.feverAuto = f0; return r.concat([again]); }''')
            full = 'ctm,na,k,cl,ure,ast,alt,creat,crp,rt_covid,rt_flu,xq_nguc'
            assert r == [full, full, '', '', 0], r
            # ICD COVID-19 (bác sĩ yêu cầu 2026-11-29)
            assert pg.evaluate("() => ['U07.1', 'U07.2', 'U08.9', 'U09.9', 'U10.9', 'U11.9', 'U12.9', 'B34.2', 'B97.2'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # Sinh hiệu: nhịp thở (bác sĩ yêu cầu 2026-11-29)
            assert pg.evaluate("() => step1(curP(), curV()).includes('v.vitals.rr')")
            # Cúm / COVID-19 → nhập viện (bác sĩ đặt 2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), dx0 = JSON.stringify(v.dx), vt0 = JSON.stringify(v.vitals), c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob;
              p.conds = []; p.condNote = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40;
              const R = (icd, vt, f) => { v.vitals = {weight: 60, height: 165, ...vt}; if(f) f(); v.dx = {icd, icd2: ''}; const r = fluAdmitReasons(p, v).length > 0; p.conds = []; p.condNote = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 40; return r; };
              const dobAgo = m => { const d = new Date(+v.date.slice(0, 4), +v.date.slice(5, 7) - 1 - m, 1); p.dob = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; };
              const r = [R('J10.1 – Cúm', {rr: 20, spo2: 98}), R('J10.1 – Cúm', {rr: 24, spo2: 98}), R('U07.1 – COVID-19', {rr: 18, spo2: 95}), R('J11.0 – Cúm', {rr: 18, spo2: 98}, () => { p.conds = ['diabetes']; }),
                R('J11.0 – Cúm', {rr: 18, spo2: 98}, () => { p.condNote = 'Đẻ non 32 tuần'; }), R('J11.0 – Cúm', {rr: 18, spo2: 98, weight: 80}), R('J06.9 – Viêm họng', {rr: 30, spo2: 90}),
                R('J10.1 – Cúm', {rr: 45, spo2: 98}, () => dobAgo(3)), R('J10.1 – Cúm', {rr: 55, spo2: 98}, () => dobAgo(1)), R('J10.1 – Cúm', {rr: 24, spo2: 98, weight: 20, height: 120}, () => { p.birthYear = +v.date.slice(0, 4) - 8; })];
              v.dx = JSON.parse(dx0); v.vitals = JSON.parse(vt0); p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; return r; }''')
            assert r == [False, True, True, True, True, True, False, False, False, False], r
            # Ribavirin 200 mg (bác sĩ đặt 2026-12-07)
            r = pg.evaluate('''() => { const d = drugById('riba200'), B = (o, f) => { const p = {...demoPatient(), id: 'rb', sex: 'Nam', birthYear: new Date().getFullYear() - 40, dob: '', height: 168, weight: 60, conds: [], condNote: '', meds: [], visits: [], ...o}; if(!o.renalManual) delete p.renalManual;
                const v = newVisitObj(p, 'clinic'); p.visits = [v]; if(f) f(v); return drugBlockReasons(p, v, d).filter(x => /^ribavirin/.test(x)).length; };
              const hb = x => v => { v.orders = [{key: 'ctm', value: x}]; }, cr = x => v => { v.orders = [{key: 'creat', value: x}]; };
              return [!!d && S.drugs.some(x => x.id === 'riba200') && /tránh thai 6 tháng/.test(d.dnote) && /tuần 2, tuần 4/.test(d.dnote), B({}), B({condNote: 'Không thiếu máu, không suy tim'}), B({condNote: 'Thiếu máu não thoáng qua'}), B({}, hb('140')), B({}, cr('80')),
                ...['cvd', 'af', 'heart_failure', 'liver'].map(c => B({conds: [c]})), B({sex: 'Nữ', conds: ['pregnant']}), ...['Bệnh mạch vành', 'Rối loạn nhịp tim', 'Suy tim độ II', 'Xơ gan', 'Thiếu máu thiếu sắt', 'Thalassemia'].map(t => B({condNote: t})),
                B({}, hb('95')), B({}, cr('200')), B({renalManual: {egfr: 45, date: todayISO()}})]; }''')
            assert r == [True, 0, 0, 0, 0, 0] + [1] * 14, r
            # Molnupiravir 400 mg: chặn < 18 tuổi, mang thai (bác sĩ đặt 2026-11-29)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), d = drugById('molnu400'), c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, sx0 = p.sex, h0 = v.hpi;
              p.conds = []; p.condNote = ''; p.dob = ''; v.hpi = '';
              const B = (age, sex, f) => { p.birthYear = +v.date.slice(0, 4) - age; p.sex = sex; p.conds = []; if(f) f(); return drugBlockReasons(p, v, d).some(x => /molnupiravir/.test(x)); };
              const r = [!!d && d.dose.join('') === '2002' && d.defDays === 5 && d.howOpts[0] === 'Uống 2 viên sau ăn, ngày dùng 2 lần sau ăn sáng tối' && /vắt bỏ sữa/.test(d.dnote) && /quá 10 giờ/.test(d.dnote), B(40, 'Nữ'), B(16, 'Nam'), B(30, 'Nữ', () => { p.conds = ['pregnant']; })];
              p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.sex = sx0; v.hpi = h0; return r; }''')
            assert r == [True, False, True, True], r
            # Vắc xin COVID-19: lưu ý Pfizer ≥ 5 tuổi (bác sĩ thêm 2026-11-30)
            assert pg.evaluate("() => /Pfizer dùng cho trẻ ≥ 5 tuổi/.test(SCREEN.find(x => x.id === 'vx_covid').how)")
            # ICD sởi B05 (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => ['B05.0', 'B05.1', 'B05.2', 'B05.3', 'B05.4', 'B05.8', 'B05.9'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # Measles IgM: test dạng 'r' (tải ảnh + Âm / Dương tính), lưu ý test lại sau 72h (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => { const l = LABS.find(r => r[1] === 'measles_igm'); return !!l && l[5] === 'r' && /test lại sau 72h/.test(l[4]); }")
            # Mumps IgM, Rubella IgM: cùng dạng (bác sĩ yêu cầu 2026-12-07)
            assert pg.evaluate("() => ['mumps_igm', 'rubella_igm'].every(k => { const l = LABS.filter(r => r[1] === k); return l.length === 1 && l[0][5] === 'r' && l[0][0] === 'Test nhanh'; })")
            # Sởi → tự tích chuyển tuyến (bác sĩ đặt 2026-11-30)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), j = JSON.stringify({dx: v.dx, vt: v.vitals, h: v.hpi, ex: v.examSys, e: v.exam}), c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, sx0 = p.sex, so0 = p.social;
              const reset = () => { p.conds = []; p.condNote = ''; p.social = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 30; p.sex = 'Nam'; v.hpi = ''; v.examSys = {}; v.exam = ''; v.vitals = {weight: 60, height: 165, spo2: 98}; };
              const R = (icd, f) => { reset(); if(f) f(); v.dx = {icd, icd2: ''}; return measlesReferReasons(p, v).length > 0; };
              const r = [R('B05.9 – Sởi'), R('B05.9 – Sởi', () => { const d = new Date(+v.date.slice(0, 4), +v.date.slice(5, 7) - 7, 1); p.dob = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'; }),
                R('B05.2 – Sởi', () => { p.condNote = 'Chưa tiêm vắc xin sởi'; }), R('B05.9 – Sởi', () => { v.vitals.weight = 50; }), R('B05.9 – Sởi', () => { p.sex = 'Nữ'; p.conds = ['pregnant']; }),
                R('B05.9 – Sởi', () => { v.vitals.spo2 = 93; }), R('B05.9 – Sởi', () => { v.hpi = 'Sốt, phát ban, bỏ ăn 2 ngày'; }), R('B05.9 – Sởi', () => { v.exam = 'Loét miệng'; }), R('J06.9 – Viêm họng', () => { v.vitals.spo2 = 90; })];
              reset(); const x = JSON.parse(j); v.dx = x.dx; v.vitals = x.vt; v.hpi = x.h; v.examSys = x.ex; v.exam = x.e; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.sex = sx0; p.social = so0; return r; }''')
            assert r == [False, True, True, True, True, True, True, True, False], r
            # Sởi + < 18 tuổi → chặn aspirin (bác sĩ đặt 2026-11-30)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), d = drugById('asp81'), dx0 = JSON.stringify(v.dx), by0 = p.birthYear, dob0 = p.dob; p.dob = '';
              const B = (age, icd) => { p.birthYear = +v.date.slice(0, 4) - age; v.dx = {icd, icd2: ''}; return drugBlockReasons(p, v, d).some(x => /sởi/.test(x)); };
              const r = [B(10, 'B05.9 – Sởi'), B(30, 'B05.9 – Sởi'), B(10, 'J06.9 – Viêm họng')];
              v.dx = JSON.parse(dx0); p.birthYear = by0; p.dob = dob0; return r; }''')
            assert r == [True, False, False], r
            # ICD thuỷ đậu B01 (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => ['B01.0', 'B01.1', 'B01.2', 'B01.8', 'B01.9'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # ICD sốt xuất huyết Dengue (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => ['A90', 'A91', 'A97.0', 'A97.1', 'A97.2', 'A97.9'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # Sốt xuất huyết Dengue + dấu hiệu cảnh báo → tự đổi sang A97.1; lưu ý khi test Dengue dương tính (bác sĩ đặt 2026-11-30)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), j = JSON.stringify({dx: v.dx, h: v.hpi, o: v.orders, ex: v.examSys, e: v.exam, a: v.dengueWarnAuto});
              const R = (icd, f) => { v.dx = {icd, icd2: '', main: '', secondary: ''}; v.hpi = 'Sốt 3 ngày'; v.orders = []; v.examSys = {}; v.exam = ''; v.dengueWarnAuto = false; if(f) f(); afterChange('v.hpi'); return v.dx.icd.split(' ')[0]; };
              const r = [R('A90 – Sốt Dengue'), R('A90 – Sốt Dengue', () => { v.hpi = 'Sốt 3 ngày, đau bụng'; }), R('A91 – Sốt xuất huyết Dengue', () => { v.hpi = 'Không đau bụng'; }),
                R('A97.0 – Sốt xuất huyết Dengue không có dấu hiệu cảnh báo', () => { v.exam = 'Gan to 2 cm dưới bờ sườn'; }),
                R('A90 – Sốt Dengue', () => { v.orders = [{id: 'o1', key: 'sa_bung', type: 't', value: 'Tràn dịch màng bụng lượng ít'}]; }),
                R('A90 – Sốt Dengue', () => { v.orders = [{id: 'o2', key: 'ast', type: 'n', value: '450'}]; }), R('J10.1 – Cúm', () => { v.hpi = 'Đau bụng'; })];
              const o = {id: 'o3', key: 'dengue_ns1', type: 'r', value: 'Dương tính'}; v.orders = [o]; const el = document.createElement('div'); el.dataset.id = 'o3'; const note = LIVE.dengueNote(el);
              const x = JSON.parse(j); v.dx = x.dx; v.hpi = x.h; v.orders = x.o; v.examSys = x.ex; v.exam = x.e; v.dengueWarnAuto = x.a; return r.concat([/li bì/.test(note)]); }''')
            assert r == ['A90', 'A97.1', 'A91', 'A97.1', 'A97.1', 'A97.1', 'J10.1', True], r
            # Dengue không có dấu hiệu cảnh báo + yếu tố nguy cơ → nhập viện (bác sĩ đặt 2026-11-30)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), j = JSON.stringify({dx: v.dx, vt: v.vitals}), c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, sx0 = p.sex;
              const reset = () => { p.conds = []; p.condNote = ''; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 30; p.sex = 'Nam'; v.vitals = {weight: 55, height: 165}; };
              const R = (icd, f) => { reset(); if(f) f(); v.dx = {icd, icd2: ''}; return dengueAdmitReasons(p, v).length > 0; };
              const r = [R('A97.0 – Dengue'), R('A97.0 – Dengue', () => { v.vitals.weight = 70; }), R('A97.0 – Dengue', () => { p.birthYear -= 35; }), R('A97.0 – Dengue', () => { p.condNote = 'Hen/COPD kém kiểm soát'; }),
                R('A97.0 – Dengue', () => { p.condNote = 'Hen phế quản ổn định'; }), R('A97.0 – Dengue', () => { p.conds = ['diabetes']; }), R('A97.0 – Dengue', () => { p.sex = 'Nữ'; p.conds = ['pregnant']; }), R('A90 – Sốt Dengue', () => { v.vitals.weight = 70; }), R('A97.1 – Dengue có DHCB')];
              reset(); const x = JSON.parse(j); v.dx = x.dx; v.vitals = x.vt; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.sex = sx0; return r; }''')
            assert r == [False, True, True, True, False, True, True, False, True], r
            # Sốt xuất huyết Dengue → chặn aspirin, ibuprofen (bác sĩ đặt 2026-11-30)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), dx0 = JSON.stringify(v.dx), ib = S.drugs.find(d => /ibuprofen/i.test(d.hc || '') && !d.off), as = drugById('asp81');
              const B = (icd, d) => { v.dx = {icd, icd2: ''}; return drugBlockReasons(p, v, d).some(x => /Dengue/.test(x)); };
              const r = [!!ib, B('A97.0 – Dengue', as), B('A90 – Sốt Dengue', ib), B('A97.2 – Dengue nặng', ib), B('J06.9 – Viêm họng', ib)];
              v.dx = JSON.parse(dx0); return r; }''')
            assert r == [True, True, True, True, False], r
            # Lời dặn sốt xuất huyết Dengue (bác sĩ soạn 2026-11-30): mẫu adv_dengue, gợi ý khi chẩn đoán A90 / A91 / A97.x (cond dengue)
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_dengue'); return [!!t && t.tags.includes('dengue') && /không tiểu >4 giờ/.test(t.text), ['A90', 'A91', 'A97.0', 'A97.1', 'A97.2', 'A97.9'].every(c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('dengue')), S.tpls.some(x => x.id === 'adv_dengue')]; }''')
            assert r == [True, True, True], r
            # Aciclovir 800 mg (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => { const d = drugById('acic800'); return !!d && /20 mg\/kg mỗi 6 giờ/.test(d.dnote) && /BYT 5642\/2015/.test(d.dnote) && /10–25: 800 mg mỗi 8 giờ/.test(d.dnote) && S.drugs.some(x => x.id === 'acic800'); }")
            # ICD zona B02 (bác sĩ yêu cầu 2026-11-30)
            assert pg.evaluate("() => ['B02.0', 'B02.1', 'B02.2', 'B02.3', 'B02.7', 'B02.8', 'B02.9'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # ChEAT, ABOS (bác sĩ yêu cầu 2026-12-05): đánh giá kết quả 2 lựa chọn theo tham chiếu
            assert pg.evaluate("() => FLAG_OPTS.cheat.length === 2 && FLAG_OPTS.abos.length === 2 && ['cheat', 'abos'].every(k => LABS.some(l => l[1] === k && l[0] === 'Trắc nghiệm tâm lý'))")
            # ICD liên quan sởi (bác sĩ yêu cầu 2026-12-06)
            assert pg.evaluate("() => ['A81.1', 'B06.0', 'B06.8', 'B06.9', 'P35.0', 'Z24.4', 'Z27.4'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # Lời dặn sởi (bác sĩ soạn 2026-12-06): mẫu adv_measles, gợi ý khi chẩn đoán B05.x (cond measles)
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_measles'); return [!!t && t.tags.includes('measles') && /nghỉ học 4 ngày sau phát ban/.test(t.text), ['B05.0', 'B05.2', 'B05.9'].every(c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('measles')), S.tpls.some(x => x.id === 'adv_measles')]; }''')
            assert r == [True, True, True], r
            # Vitamin A 5000 UI (bác sĩ yêu cầu 2026-12-06)
            assert pg.evaluate("() => { const d = drugById('vita5000'); return !!d && /bổ sung liều 3 sau 4–6 tuần/.test(d.dnote) && S.drugs.some(x => x.id === 'vita5000'); }")
            # Lời dặn sởi bổ sung chăm sóc mắt, miệng (2026-12-06): bản đã cài được nối thêm một lần qua TPL_UPDATES
            assert pg.evaluate("async () => { const t = S.tpls.find(x => x.id === 'adv_measles'); t.text = t.text.replace(/ Nếu mắt chảy mủ.*$/, ''); S.settings.tplUpdated = (S.settings.tplUpdated || []).filter(v => v !== 'soi-mat-mieng-2026-12-06'); await updateSeedTpls(); await updateSeedTpls(); return (t.text.match(/tetracyclin/g) || []).length === 1 && /≥ 4 lần\/ngày\.$/.test(t.text); }")
            # Vitamin A: chống chỉ định, tương tác nghiêm trọng theo DTQG 3 (bác sĩ đặt 2026-12-06)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), d = drugById('vita5000'), j = JSON.stringify({rx: v.rx, n: p.condNote, a: p.allergyText, c: p.conds, s: p.sex, m: p.meds});
              const reset = () => { v.rx = []; p.condNote = ''; p.allergyText = ''; p.conds = []; p.sex = 'Nam'; p.meds = []; };
              const B = (f, dd) => { reset(); if(f) f(); return drugBlockReasons(p, v, dd || d).some(x => /vitamin A/.test(x)); };
              const doxy = {id: 'tmp_doxy', n: 'Doxycyclin 100 mg', hc: 'doxycyclin', tags: [], g: 'abx'}; S.drugs.push(doxy);
              const r = [B(), B(() => { p.condNote = 'Hội chứng kém hấp thu'; }), B(() => { p.allergyText = 'Vitamin A'; }), B(() => { p.sex = 'Nữ'; p.conds = ['pregnant']; }),
                B(() => { v.rx = [{id: 'r1', drugId: 'tmp_doxy'}]; }), B(() => { v.rx = [{id: 'r2', drugId: 'vita5000'}]; }, doxy)];
              S.drugs = S.drugs.filter(x => x.id !== 'tmp_doxy'); const x = JSON.parse(j); v.rx = x.rx; p.condNote = x.n; p.allergyText = x.a; p.conds = x.c; p.sex = x.s; p.meds = x.m; return r; }''')
            assert r == [False, True, True, True, True, True], r
            # ICD liên quan rubella (bác sĩ yêu cầu 2026-12-07); O35.3, O98.5 tính là đang mang thai
            assert pg.evaluate("() => ['B06.0', 'B06.8', 'B06.9', 'P35.0', 'O35.3', 'O98.5', 'B08.2', 'B08.3', 'Z20.4', 'Z24.5', 'Z27.4'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            r = pg.evaluate('''() => { const p = {...demoPatient(), id: 'rub', sex: 'Nữ', conds: [], condNote: '', visits: []}, R = c => { const v = newVisitObj(p, 'clinic'); p.visits = [v]; v.dx.icd = c + ' – x'; return drugBlockReasons(p, v, drugById('molnu400')).some(x => /mang thai/.test(x)); }; return [R('O35.3'), R('O98.5'), R('B06.9')]; }''')
            assert r == [True, True, False], r
            # ICD quai bị và liên quan (bác sĩ yêu cầu 2026-12-07)
            assert pg.evaluate("() => ['B26.0', 'B26.1', 'B26.2', 'B26.3', 'B26.8', 'B26.9', 'K11.2', 'N45.9', 'N44', 'Z25.0', 'Z27.4', 'Z20.8'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # ICD liên quan thuỷ đậu (bác sĩ yêu cầu 2026-12-06)
            assert pg.evaluate("() => ['P35.8', 'L08.9', 'G93.7', 'Z20.8', 'Z25.8'].every(c => ICD.filter(r => r[0] === c).length === 1)")
            # Aciclovir 800 mg: chặn < 2 tuổi, mang thai, thận mạn, eGFR < 60, động kinh, xơ gan (bác sĩ đặt 2026-12-06)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), d = drugById('acic800'), j = JSON.stringify({n: p.condNote, c: p.conds, s: p.sex, by: p.birthYear, dob: p.dob, rm: p.renalManual});
              const reset = () => { p.condNote = ''; p.conds = []; p.sex = 'Nam'; p.dob = ''; p.birthYear = +v.date.slice(0, 4) - 30; p.renalManual = {egfr: 90, date: v.date}; };
              const B = f => { reset(); if(f) f(); return drugBlockReasons(p, v, d).some(x => /aciclovir 800/.test(x)); };
              const r = [B(), B(() => { p.birthYear = +v.date.slice(0, 4) - 1; }), B(() => { p.sex = 'Nữ'; p.conds = ['pregnant']; }), B(() => { p.condNote = 'Bệnh thận mạn giai đoạn 3'; }),
                B(() => { p.renalManual = {egfr: 50, date: v.date}; }), B(() => { p.conds = ['epilepsy']; }), B(() => { p.condNote = 'Xơ gan Child A'; })];
              const x = JSON.parse(j); p.condNote = x.n; p.conds = x.c; p.sex = x.s; p.birthYear = x.by; p.dob = x.dob; p.renalManual = x.rm; return r; }''')
            assert r == [False, True, True, True, True, True, True], r
            # Thuỷ đậu / zona → tự kê aciclovir 800 mg 5 viên × 7 ngày; bị chặn thì không (bác sĩ đặt 2026-12-06)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), h0 = v.hpi, dx0 = JSON.stringify(v.dx), rx0 = v.rx, a0 = v.autoAD, l0 = v.autoADLines, m0 = p.meds, c0 = p.conds, n0 = p.condNote, by0 = p.birthYear, dob0 = p.dob, rm0 = p.renalManual;
              p.meds = []; p.conds = []; p.dob = ''; p.renalManual = {egfr: 90, date: v.date};
              const R = (age, icd, note) => { p.birthYear = +v.date.slice(0, 4) - age; p.condNote = note || ''; v.rx = []; v.autoAD = []; v.autoADLines = []; v.hpi = 'Phát ban'; v.dx = {...v.dx, icd, icd2: '', main: '', secondary: ''}; afterChange('v.dx.icd');
                const l = v.rx.find(x => x.drugId === 'acic800'); return l ? [l.s + l.tr + l.c + l.t, l.days, l.how].join('|') : ''; };
              const r = [R(30, 'B01.9 – Thuỷ đậu'), R(60, 'B02.9 – Zona'), R(30, 'B05.9 – Sởi'), R(30, 'B01.9 – Thuỷ đậu', 'Động kinh'), R(11, 'B01.9 – Thuỷ đậu'), R(12, 'B01.9 – Thuỷ đậu')];
              v.hpi = h0; v.dx = JSON.parse(dx0); v.rx = rx0; v.autoAD = a0; v.autoADLines = l0; p.meds = m0; p.conds = c0; p.condNote = n0; p.birthYear = by0; p.dob = dob0; p.renalManual = rm0; return r; }''')
            full = '5|7|Mỗi lần uống 1 viên, ngày uống 5 lần 6h-10h-14h-18h-22h'
            assert r == [full, full, '', '', '', full], r
            # Aciclovir × zidovudin, theophylin, methotrexat: chặn hai chiều (bác sĩ đặt 2026-12-06)
            r = pg.evaluate('''() => { const p = curP(), v = curV(), ac = drugById('acic800'), rx0 = v.rx, m0 = p.meds, c0 = p.conds, n0 = p.condNote, rm0 = p.renalManual; p.conds = []; p.condNote = ''; p.renalManual = {egfr: 90, date: v.date};
              const mk = (id, n, hc) => { const x = {id, n, hc, tags: [], g: 'other'}; S.drugs.push(x); return x; };
              const az = mk('tmp_azt', 'Zidovudin 300 mg', 'zidovudin'), th = mk('tmp_theo', 'Theophylin 100 mg', 'theophylin'), mt = mk('tmp_mtx', 'Methotrexat 2,5 mg', 'methotrexat');
              const B = (rxIds, d) => { v.rx = rxIds.map((id, i) => ({id: 'r' + i, drugId: id})); p.meds = []; return drugBlockReasons(p, v, d).some(x => /aciclovir/.test(x)); };
              const r = [B([], ac), B(['tmp_azt'], ac), B(['tmp_theo'], ac), B(['tmp_mtx'], ac), B(['acic800'], th), B(['acic800'], mt)];
              S.drugs = S.drugs.filter(x => !x.id.startsWith('tmp_')); v.rx = rx0; p.meds = m0; p.conds = c0; p.condNote = n0; p.renalManual = rm0; return r; }''')
            assert r == [False, True, True, True, True, True], r
            # Lời dặn quai bị (bác sĩ soạn 2026-12-07): mẫu adv_mumps, gợi ý khi chẩn đoán B26.x (cond mumps), không gợi ý ở mã phân biệt
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_mumps'), M = c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('mumps'); return [!!t && /^Ăn lỏng/.test(t.text) && /nghe kém\. Tái khám sau 1 tuần\./.test(t.text), ['B26.0', 'B26.1', 'B26.2', 'B26.3', 'B26.8', 'B26.9'].every(M), M('K11.2'), S.tpls.some(x => x.id === 'adv_mumps')]; }''')
            assert r == [True, True, False, True], r
            # Lời dặn rubella (bác sĩ soạn 2026-12-07): mẫu adv_rubella, gợi ý khi chẩn đoán B06.x, P35.0 (cond rubella)
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_rubella'), M = c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('rubella'); return [!!t && /^Nghỉ ngơi/.test(t.text) && t.text.includes('Cách ly 7 ngày từ khi phát ban') && t.text.endsWith('đau khớp nhiều).') && !t.text.includes('  '), ['B06.0', 'B06.8', 'B06.9', 'P35.0'].every(M), M('B05.9'), M('Z20.4'), S.tpls.some(x => x.id === 'adv_rubella')]; }''')
            assert r == [True, True, False, False, True], r
            # Đoạn đình chỉ thai tách khỏi lời dặn in, thành ghi chú ở bước 3 cho nữ (bác sĩ đặt 2026-12-08); mẫu đã lưu được cập nhật
            r = pg.evaluate('''async () => { const t = S.tpls.find(x => x.id === 'adv_rubella'), u = TPL_UPDATES.find(x => x.id === 'adv_rubella'), ok = !/đình chỉ/.test(t.text) && /khám chuyên khoa sản ngay/.test(t.text);
              t.text = t.text.replace(u.to, u.from); S.settings.tplUpdated = (S.settings.tplUpdated || []).filter(x => x !== u.ver); await updateSeedTpls();
              const N = (sex, c) => /đình chỉ thai/.test(rubellaPregNote({sex}, {dx: {icd: c + ' – x'}})), p = curP(), v = curV(), s0 = p.sex, d0 = JSON.stringify(v.dx); p.sex = 'Nữ'; v.dx = {...v.dx, icd: 'B06.9 – x', icd2: ''};
              const ui = step3(p, v).includes('data-live="rubellaNote"') && /đình chỉ thai/.test(LIVE.rubellaNote()); p.sex = s0; v.dx = JSON.parse(d0);
              return [ok, !/đình chỉ/.test(t.text), N('Nữ', 'B06.9'), N('Nữ', 'O35.3'), N('Nam', 'B06.9'), N('Nữ', 'B05.9'), ui]; }''')
            assert r == [True, True, True, True, False, False, True], r
            # Lời dặn thuỷ đậu (bác sĩ soạn 2026-12-06): mẫu adv_varicella, gợi ý khi chẩn đoán B01.x (cond varicella)
            r = pg.evaluate('''() => { const t = TEMPLATES_SEED.find(x => x.id === 'adv_varicella'); return [!!t && /nghỉ học đến khi khỏi/.test(t.text), ['B01.0', 'B01.9'].every(c => (ICD.find(x => x[0] === c) || [, , []])[2].includes('varicella')), S.tpls.some(x => x.id === 'adv_varicella')]; }''')
            assert r == [True, True, True], r
            # Ca giả lập tuần 1 ngày 1 (2026-12-07): chẹn kênh calci × CYP3A4; "Nên làm thêm" nhắc xét nghiệm thường quy, thang điểm (BYT 2020), không tự chọn
            CC = "([a, b]) => { const p = JSON.parse(JSON.stringify(curP())), v = JSON.parse(JSON.stringify(curV())); p.meds = []; v.rx = [a, b].map((d, i) => ({id: 'z' + i, drugId: d, s: 1, tr: 0, c: 0, t: 0, days: 5})); return Math.max(0, ...checkAll(p, v).items.filter(i => ['z0', 'z1'].every(z => (i.lines || []).includes(z))).map(i => i.lv)); }"
            assert [pg.evaluate(CC, x) for x in (['amlo5', 'clari500'], ['lerca10', 'clari500'], ['amlo5', 'carba200n'], ['amlo5', 'azi500'])] == [2, 3, 2, 0], 'tương tác chẹn kênh calci × CYP3A4'
            r = pg.evaluate("""() => { const p = {...JSON.parse(JSON.stringify(curP())), visits: []}, v = {...JSON.parse(JSON.stringify(curV())), orders: [], mental: {sx: ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_esteem'], hist: [], excl: [], weeks: 3}};
                const a = psyDx(p, v).todo.join(' | '), n = v.orders.length; v.orders = ['ctm', 'glu', 'chol', 'ast', 'creat', 'ecg', 'hbsag', 'phq9', 'cssrs'].map(k => ({key: k, value: ''})); const b = psyDx(p, v).todo.join(' | ');
                v.orders = []; v.mental = {sx: ['man_mood', 'man_act', 'man_talk', 'man_flight'], hist: [], excl: [], weeks: 2, impair: 'marked'}; return {a, n, b, c: psyDx(p, v).todo.join(' | ')}; }""")
            assert all(x in r['a'] for x in ['công thức máu', 'điện tim', 'Beck', 'C-SSRS']) and 'YMRS' not in r['a'] and r['n'] == 0, r
            assert not any(x in r['b'] for x in ['thường quy', 'Beck', 'C-SSRS']) and 'YMRS' in r['c'] and 'Beck' not in r['c'], r
            # Phủ định liệt kê "không A, B hay ý nghĩ tự sát" (2026-12-12, ca giả lập tuần 2 ngày 1); nhắc cận lâm sàng lo âu / mất ngủ (BYT 2020 Bài 22–23, 27)
            r = pg.evaluate("""() => [['Không có cơn hoảng sợ, không hoang tưởng, ảo giác hay ý nghĩ tự sát.', 'tu sat'], ['Không hoang tưởng hay ý tưởng tự sát', 'tu sat'], ['Không muốn sống, ý tưởng tự sát', 'tu sat'],
                ['Không ngủ được, hay nghĩ đến tự sát', 'tu sat'], ['Không còn thiết sống hay ý nghĩ tự sát', 'tu sat'], ['Không sốt, ho hay khó thở nhưng có ý nghĩ tự sát', 'tu sat'], ['không có ý tưởng tự sát', 'tu sat'],
                ['Không ngủ, hay khóc, ý nghĩ tự sát', 'tu sat']].map(([t, k]) => saysNotNeg(t, k))""")
            assert r == [False, False, True, True, True, True, False, True], r
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), visits: []}, V = JSON.parse(JSON.stringify(curV()));
                const t = (sx, orders) => psyDx(P, {...V, hpi: '', orders: orders || [], mental: {sx, hist: [], excl: [], weeks: 30, impair: 'marked'}}).todo.join(' | ');
                return [t(['pan_attacks', 'pan_sx', 'pan_excl']), t(['ins_compl', 'ins_freq', 'slp_impair', 'slp_excl']), t(['pan_attacks', 'pan_sx', 'pan_excl'], ['ctm', 'glu', 'ast', 'creat', 'ecg', 'tsh', 'hama', 'bdi'].map(k => ({key: k, value: ''})))]; }""")
            assert all(x in r[0] for x in ['điện tim', 'TSH', 'HAM-A', 'Beck']) and 'điện tim' in r[1] and 'PSQI' in r[1] and 'LEC2' in r[1] and 'HAM-A' not in r[2] and 'điện tim còn thiếu' not in r[2], r
            # Đau ngực → chuyển tuyến + nhắc điện tim, troponin, X-quang; benzodiazepin chặn khi ngưng thở khi ngủ (2026-12-13, ESC 2023, SmPC; PGV-034)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], risk: {smoke: 'current'}}, V = JSON.parse(JSON.stringify(curV()));
                const v1 = {...V, reason: 'Đau ngực', hpi: 'Đau ngực trái đột ngột 1 giờ, vã mồ hôi.', orders: [], mental: {sx: ['pan_attacks'], hist: [], excl: []}, dx: {}};
                const v2 = {...V, reason: 'Mất ngủ', hpi: 'Không đau ngực, không khó thở.', orders: [], mental: {sx: [], hist: [], excl: []}, dx: {}};
                const v3 = {...V, reason: '', hpi: 'Ngáy to', orders: [], mental: {sx: ['osa_snore', 'osa_day'], hist: [], excl: []}, dx: {}};
                return [chestPainReferReasons(P, v1).length, chestPainReferReasons(P, v2).length, psyDx(P, v1).todo.join(' ').includes('troponin'), drugBlockReasons(P, v3, drugById('seduxen5')).join(' ').includes('ngưng thở'), drugBlockReasons(P, v2, drugById('seduxen5')).join(' ').includes('ngưng thở')]; }""")
            assert r == [1, 0, True, True, False], r
            # Zopiclon / eszopiclon × ngưng thở khi ngủ: nặng → chặn; có / nghi chưa rõ mức → cảnh báo mức 2 (2026-12-16, SmPC mục 4.3; PGV-129)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], job: '', birthYear: new Date().getFullYear() - 50}, V = JSON.parse(JSON.stringify(curV()));
                const T = (id, o) => { const p = {...P, condNote: o.note || ''}, v = {...V, reason: '', hpi: o.hpi || '', orders: o.ahi != null ? [{id: 'a1', key: 'ahi', value: String(o.ahi)}] : [], dx: {icd: o.icd || ''}, mental: {sx: o.sx || [], hist: [], excl: []}, rx: [{id: 'z0', drugId: id, s: 0, tr: 0, c: 0, t: 1, days: 5}]};
                  return (drugBlockReasons(p, v, drugById(id)).some(x => /mức độ nặng/.test(x)) ? 'C' : '') + checkAll(p, v).items.filter(i => i.kind === 'Thận trọng (SmPC)' && /ngưng thở/.test(i.title)).map(i => i.lv).join(); };
                const A = id => [T(id, {}), T(id, {sx: ['osa_snore']}), T(id, {icd: 'G47.3 – x'}), T(id, {icd: 'G47.3 – x', ahi: 30}), T(id, {icd: 'G47.3 – x', ahi: 30.5}), T(id, {note: 'Ngưng thở khi ngủ nặng'}), T(id, {hpi: 'Ngừng thở lúc ngủ mức độ nặng.'}), T(id, {note: 'Không ngưng thở khi ngủ'})].join('|');
                return [A('zopi7f'), A('eszopi2'), T('loraz1', {icd: 'G47.3 – x', ahi: 45}), A('zale10')]; }""")
            assert r == ['|2|2|2|C|C|C|', '|2|2|2|C|C|C|', '', '|2|2|2|2|2|2|'], r   # zaleplon: chỉ cảnh báo mức 2, không chặn (bác sĩ đặt 2026-12-17)
            # Zolpidem × ngưng thở khi ngủ đã rõ hoặc nghi → chặn, giống benzodiazepin (bác sĩ đặt 2026-12-16; Dược thư QG 2022 tr. 1725)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], job: ''}, V = JSON.parse(JSON.stringify(curV()));
                const B = (o, id) => drugBlockReasons({...P, condNote: o.note || ''}, {...V, reason: '', hpi: o.hpi || '', orders: [], rx: [], dx: {icd: o.icd || ''}, mental: {sx: o.sx || [], hist: [], excl: []}}, drugById(id)).some(x => /ngưng thở/.test(x));
                return ['zolpi10', 'seduxen5'].map(id => [{}, {sx: ['osa_snore']}, {sx: ['osa_day']}, {hpi: 'Vợ thấy có ngưng thở khi ngủ.'}, {note: 'Ngưng thở khi ngủ'}, {icd: 'G47.3 – x'}, {hpi: 'Mất ngủ, không ngưng thở khi ngủ.'}].map(o => B(o, id) ? 1 : 0).join('')); }""")
            assert r == ['0111110', '0111110'], r
            # Liều ở người > 65 tuổi / suy gan: zopiclon 3,75 mg, eszopiclon 1 mg – tối đa 2 mg (bác sĩ đặt 2026-12-16)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', dob: '', meds: [], visits: [], job: ''}, V = JSON.parse(JSON.stringify(curV())), Y = +V.date.slice(0, 4);
                const L = (id, tuoi, note) => { const p = {...P, birthYear: Y - tuoi, condNote: note}, v = {...V, reason: '', hpi: '', orders: [], dx: {}, mental: {sx: [], hist: [], excl: []}, rx: [{id: 'z0', drugId: id, s: 0, tr: 0, c: 0, t: 1, days: 5}]};
                  const m = checkAll(p, v).items.filter(i => i.kind === 'Liều (quy tắc phòng khám)' && / — giảm (½ )?liều$/.test(i.title)).map(i => i.m).join(' | ');
                  return (m.includes('3,75 mg') ? 'Z' : '') + (m.includes('eszopiclon 1 mg') && m.includes('tối đa 2 mg') ? 'E' : ''); };
                return ['zopi7n', 'zopi7f', 'eszopi2'].map(id => [L(id, 40, ''), L(id, 70, ''), L(id, 40, 'suy gan')].join('|')); }""")
            assert r == ['|Z|Z', '|Z|Z', '|E|E'], r
            # Thuốc chống trầm cảm ở người < 25 tuổi → lưu ý mức 2 nguy cơ tự sát, không chặn (bác sĩ đặt 2026-12-17; SmPC 4.4, FDA)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), sex: 'Nam', conds: [], condNote: '', dob: '', meds: [], visits: [], job: '', allergies: []}, V = JSON.parse(JSON.stringify(curV())), Y = +V.date.slice(0, 4);
                const L = (id, tuoi, dai) => { const p = {...P, birthYear: Y - tuoi, meds: dai ? [{id: 'm1', drugId: id}] : []}, v = {...V, reason: '', hpi: '', orders: [], dx: {}, mental: {sx: [], hist: [], excl: []}, rx: dai ? [] : [{id: 'z0', drugId: id, s: 1, tr: 0, c: 0, t: 0, days: 7}]};
                  return checkAll(p, v).items.filter(i => / — dưới 25 tuổi$/.test(i.title) && /tự sát/.test(i.m)).map(i => i.lv).join(); };
                return [['sert50', 'venla75n', 'mirta30n', 'amitri25', 'bupro150', 'agome25'].map(id => L(id, 24)).join('|'), L('sert50', 15), L('sert50', 25), L('sert50', 60), L('olan10n', 20), L('para500', 20), L('sert50', 20, true)]; }""")
            assert r == ['2|2|2|2|2|2', '2', '', '', '', '', ''], r
            # TCA × ý tưởng tự sát → chặn (bác sĩ đặt 2026-12-14)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], job: '', birthYear: new Date().getFullYear() - 40}, V = JSON.parse(JSON.stringify(curV()));
                const B = (hpi, sx) => drugBlockReasons(P, {...V, reason: '', hpi, orders: [], mental: {sx, hist: [], excl: []}}, drugById('amitri25')).join(' ').includes('tự sát'); return [B('Có ý tưởng tự sát 1 tuần', []), B('', ['dep_suicide']), B('Không có ý tưởng tự sát', [])]; }""")
            assert r == [True, True, False], r
            # Benzodiazepin × OCD / hoảng sợ / PTSD → mức 2 (bác sĩ đặt 2026-12-14)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], job: '', birthYear: new Date().getFullYear() - 30}, V = JSON.parse(JSON.stringify(curV()));
                const L = (icd, sx) => { const v = {...V, hpi: '', orders: [], dx: {icd}, mental: {sx, hist: [], excl: []}, rx: [{id: 'z0', drugId: 'loraz1', s: 1, tr: 0, c: 0, t: 0, days: 5}]}; return checkAll(P, v).items.filter(i => (i.lines || []).includes('z0') && i.kind === 'Quy tắc phòng khám' && /ám ảnh|hoảng sợ|PTSD/.test(i.title)).map(i => i.lv).join(); };
                return [L('F42.0 – x', []), L('', ['pan_attacks']), L('F43.1 – x', []), L('F41.1 – x', [])]; }""")
            assert r == ['2', '2', '2', ''], r
            # Người lái xe → chặn nhóm Z, benzodiazepin (bác sĩ đặt 2026-12-14)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], birthYear: new Date().getFullYear() - 35}, V = {...JSON.parse(JSON.stringify(curV())), hpi: '', rx: [], orders: []};
                const B = (job, id) => drugBlockReasons({...P, job}, V, drugById(id)).join(' ').includes('lái xe'); return [B('Lái xe tải', 'zolpi10'), B('Tài xế taxi', 'seduxen5'), B('Giáo viên', 'zolpi10')]; }""")
            assert r == [True, True, False], r
            # Tuyến giáp × levothyroxin / methylphenidat / amiodaron; nhóm Z × miên hành; F06.4 (2026-12-14, PGV-120, ICD-10 bản VN tr. 61)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], sex: 'Nữ', birthYear: new Date().getFullYear() - 33}, V = JSON.parse(JSON.stringify(curV()));
                const vh = {...V, hpi: '', dx: {}, rx: [], orders: [{key: 'tsh', value: '0,01', ref: '0,4–4,0'}, {key: 'ft4', value: '45', ref: '12–22'}], mental: {sx: [], hist: [], excl: []}}, vn = {...vh, orders: []};
                const B = (v, id) => drugBlockReasons(P, v, drugById(id)).length > 0;
                const vs = {...vn, hpi: 'Hay đi trong lúc ngủ', rx: [{id: 'z0', drugId: 'zolpi10', s: 0, tr: 0, c: 0, t: 1, days: 5}]};
                const va = {...vh, mental: {sx: ['gad_a', 'gad_1', 'gad_3', 'gad_9', 'gad_15', 'gad_16'], hist: [], excl: ['organic'], weeks: 30, impair: 'marked'}};
                return [B(vh, 'levoth50'), B(vh, 'mph5'), B(vh, 'amio200'), B(vn, 'levoth50'), B(vn, 'amio200'), Math.max(0, ...checkAll(P, vs).items.filter(i => (i.lines || []).includes('z0')).map(i => i.lv)), psyDx(P, va).sugs.some(s => s.code === 'F06.4')]; }""")
            assert r == [True, True, True, False, False, 3, True], r
            # Cai rượu F10.30 không bị ô loại trừ "liên quan chất" chặn + nhắc CIWA-Ar / magie; QTc dài → nhắc kali, magie (2026-12-15, PGV-127; ASAM 2020, AHA/ACCF 2010)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: []}, V = JSON.parse(JSON.stringify(curV()));
                const vw = {...V, hpi: '', dx: {}, rx: [], orders: [], mental: {sx: ['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2', 'wa_4'], hist: [], excl: ['subst'], impair: 'marked'}};
                const vg = {...V, hpi: '', dx: {}, rx: [], orders: [], mental: {sx: ['gad_a', 'gad_1', 'gad_3', 'gad_9', 'gad_15', 'gad_16'], hist: [], excl: ['subst'], weeks: 30, impair: 'marked'}};
                const d = psyDx(P, vw), f = d.sugs.find(s => s.code === 'F10.30'), g = psyDx(P, vg).sugs.find(s => s.code === 'F41.1');
                return [!!f && !f.miss.some(m => m.includes('do chất')), d.todo.join(' ').includes('CIWA-Ar') && d.todo.join(' ').includes('magie'), !!g && g.miss.some(m => m.includes('do chất')),
                  psyDx({...P, conds: ['qt_long']}, vg).todo.join(' ').includes('kali'), psyDx(P, vg).todo.join(' ').includes('kali')]; }""")
            assert r == [True, True, True, True, False], r
            # Rối loạn khí sắc thực tổn F06.3x + ICD E03.x (bác sĩ đặt 2026-12-12; ICD-10 bản VN tr. 58–61)
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), visits: []}, V = JSON.parse(JSON.stringify(curV())), D = ['dep_mood', 'dep_anhed', 'dep_energy', 'dep_conc', 'dep_appetite'], M = ['man_mood', 'man_act', 'man_talk', 'man_flight'];
                const t = (sx, excl, weeks, hist) => psyDx(P, {...V, orders: [], mental: {sx, hist: hist || [], excl, weeks, impair: 'marked'}}).sugs.filter(s => /^F06\.3/.test(s.code)).map(s => s.code + (s.ok ? '+' : '-')).join();
                return [t(D, ['organic'], 8), t(D, [], 8), t(D, ['organic'], 1), t(M, ['organic'], 2), t(M, ['organic'], 2, ['dep']), t(D, ['organic'], 8, ['mania']), ['E03.9', 'E02', 'F06.32'].every(c => ICD.some(x => x[0] === c))]; }""")
            assert r == ['F06.32+', '', 'F06.32-', 'F06.30+', 'F06.31+', 'F06.31+', True], r
            # Ca giả lập tuần 1 ngày 4 (2026-12-10, PGV-014): thuyên giảm + thuốc tâm thần dài hạn → xét nghiệm theo dõi điều trị; F41.2 → CTM, điện tim; gad_* → TSH
            r = pg.evaluate("""() => { const P = JSON.parse(JSON.stringify(curP())), V = JSON.parse(JSON.stringify(curV()));
                const t = (meds, sx, orders) => { const p = {...P, conds: [], condNote: '', meds, visits: []}, v = {...V, hpi: '', reason: '', orders: orders || [], mental: {sx, hist: [], excl: [], weeks: 6, impair: 'none'}}; return psyDx(p, v).todo.join(' | '); };
                const VAL = [{id: 'm1', drugId: 'valp500n'}];
                return [t(VAL, []), t(VAL, [], [{key: 'ctm', value: ''}]), t([], []), t(VAL, ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_esteem']), t([], ['gad_1', 'gad_3'])]; }""")
            assert all(x in r[0] for x in ['theo dõi điều trị', 'công thức máu', 'men gan', 'creatinin', 'điện tim', 'glucose', 'mỡ máu']), r[0]
            assert 'theo dõi điều trị' in r[1] and 'công thức máu' not in r[1] and 'theo dõi điều trị' not in r[2] and 'theo dõi điều trị' not in r[3] and 'TSH' in r[4], r
            # Ca giả lập tuần 1 ngày 3 (2026-12-09, PGV-012): phủ định lan qua "hay / hoặc", không qua câu khác / từ đối lập; saysNotNeg cắt câu; YMRS ở lưỡng cực
            r = pg.evaluate("""() => { const T = ['không buồn nôn hay tiêu chảy', 'Không có triệu chứng loạn thần, không buồn nôn hay tiêu chảy.', 'không sốt, không buồn nôn hoặc tiêu chảy', 'không có buồn nôn hay tiêu chảy', 'không tiêu chảy', 'chưa tiêu chảy', 'hết tiêu chảy',
                'không buồn nôn nhưng có tiêu chảy', 'không sốt. Tiêu chảy 3 lần/ngày', 'tiêu chảy 2 ngày', 'không đau bụng, bị tiêu chảy'];
                return {m: T.map(x => mentionsSymptom(x, 'tieu chay')), s: [saysNotNeg('Không muốn sống, ý tưởng tự sát', 'tu sat'), saysNotNeg('Không sốt. Ý tưởng tự sát', 'tu sat'), saysNotNeg('không có ý tưởng tự sát', 'tu sat')]}; }""")
            assert r == {'m': [False, False, False, False, False, False, False, True, True, True, True], 's': [True, True, False]}, r
            assert pg.evaluate("() => { const p = JSON.parse(JSON.stringify(curP())), v = {...JSON.parse(JSON.stringify(curV())), hpi: 'Không muốn sống, ý tưởng tự sát 1 tuần nay.'}; return admitReasons(v, p).filter(x => /tự sát/.test(x)).length; }") > 0, 'ý tưởng tự sát sau dấu phẩy phải tự tích nhập viện'
            r = pg.evaluate("""() => { const p = {...JSON.parse(JSON.stringify(curP())), visits: []}, v = {...JSON.parse(JSON.stringify(curV())), orders: []}, t = (sx, hist) => { v.mental = {sx, hist, excl: [], weeks: 4, impair: 'marked'}; return psyDx(p, v).todo.join(' | ').includes('YMRS'); };
                const D = ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_esteem', 'dep_pessim']; return [t(D, ['mania']), t(D, ['hypomania']), t(D, [])]; }""")
            assert r == [True, True, False], r
            # Ca giả lập tuần 1 ngày 2 (2026-12-08, PGV-010): nữ 15–49 tuổi hưng cảm chưa thử β-hCG → nhắc; carbamazepin mới kê → nhắc HLA-B*1502
            r = pg.evaluate("""() => { const V = JSON.parse(JSON.stringify(curV())), P = JSON.parse(JSON.stringify(curP())), y = +String(V.date).slice(0, 4);
                const MAN = ['man_mood', 'man_act', 'man_talk', 'man_flight'], DEP = ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_esteem'];
                const t = (sex, age, sx, o = {}) => { const p = {...P, sex, dob: '', birthYear: y - age, conds: o.conds || [], condNote: '', meds: [], visits: o.visits || []}, v = {...V, reason: '', hpi: '', dx: {}, rx: [], orders: o.orders || [], mental: {sx, hist: o.hist || [], excl: [], weeks: 3, impair: 'marked'}}; return psyDx(p, v).todo.join(' | ').includes('β-hCG'); };
                const old = n => [{id: 'vo', date: addDays(V.date, -n), orders: [{key: 'bhcg', value: '< 5'}]}];
                const h = (id, meds) => { const p = {...P, conds: [], condNote: '', meds}, v = {...V, dx: {}, rx: [{id: 'z0', drugId: id, s: 1, tr: 0, c: 0, t: 0, days: 5}]}; return checkAll(p, v).items.filter(i => i.title.includes('HLA-B*1502')).map(i => i.lv).join(); };
                return {b: [t('Nữ', 27, MAN), t('Nữ', 27, DEP, {hist: ['mania']}), t('Nữ', 27, DEP), t('Nam', 27, MAN), t('Nữ', 55, MAN), t('Nữ', 27, MAN, {orders: [{key: 'bhcg', value: ''}]}), t('Nữ', 27, MAN, {conds: ['pregnant']}), t('Nữ', 27, MAN, {visits: old(5)}), t('Nữ', 27, MAN, {visits: old(20)})],
                    h: [h('carba200n', []), h('carba200f', []), h('oxca300', []), h('carba200n', [{id: 'm1', drugId: 'carba200f'}]), h('carba200n', [{id: 'm1', text: 'Tegretol 200 mg'}])]}; }""")
            assert r == {'b': [True, True, False, False, False, False, False, False, True], 'h': ['2', '2', '', '', '']}, r

            # Trầm cảm nhẹ không loạn thần → không tự kê olanzapin (bác sĩ đặt 2026-12-07); thể vừa hoặc có loạn thần vẫn tự kê
            r = pg.evaluate("""() => { const p = demoPatient(); Object.assign(p, {id: 'olz', job: '', sex: 'Nữ', birthYear: 1996, dob: '', height: 160, weight: 50, conds: [], condNote: '', meds: [], allergies: [], risk: {smoke: 'never', alcohol: 'no'}, visits: []}); delete p.renalManual;
                const R = (icd, sx, hpi) => { const v = newVisitObj(p, 'clinic'); p.visits = [v]; v.hpi = hpi || 'Buồn chán'; v.mental.sx = sx; v.dx.icd = icd + ' – x'; autoSertraline(p, v); return v.rx.map(l => drugById(l.drugId).hc).sort().join(); };
                const B = (icd, sx) => R(icd, sx, 'Mệt mỏi nhiều').includes('bupropion');
                return [R('F32.0', []), R('F33.0', []), R('F32.1', []), R('F32.0', ['psy_delus']), B('F32.2', []), B('F32.3', []), B('F33.3', []), B('F32.2', ['psy_halluc'])]; }""")
            assert r == ['sertralin', 'sertralin', 'olanzapin,sertralin', 'olanzapin,sertralin', True, False, False, False], r   # có loạn thần → không tự kê bupropion (bác sĩ đặt 2026-12-07)

            # Tự hại / tự sát (app tự tích nhập viện) → không tự kê thuốc tâm thần nào (bác sĩ đặt 2026-12-16); chỉ kích động, hoặc "từ hai" / "từ từ" thì vẫn tự kê
            r = pg.evaluate("""() => { const p = demoPatient(); Object.assign(p, {id: 'shx', job: '', sex: 'Nam', birthYear: 1990, dob: '', height: 165, weight: 55, conds: [], condNote: '', meds: [], allergies: [], risk: {smoke: 'never', alcohol: 'no'}, visits: []}); delete p.renalManual;
                const H = v => v.rx.map(l => drugById(l.drugId).hc).sort().join(), N = (icd, hpi) => { const v = newVisitObj(p, 'clinic'); p.visits = [v]; v.hpi = hpi; v.dx.icd = icd + ' – x'; autoSertraline(p, v); return v; }, R = (icd, hpi) => H(N(icd, hpi));
                const a = [R('F32.2', 'Buồn chán, mất ngủ, có ý tưởng tự sát.'), R('F41.2', 'Lo âu, tự hại bằng dao lam.'), R('F31.4', 'Buồn chán, ý định tự tử.'), R('F32.2', 'Mệt mỏi nhiều, tự gây thương tích ở tay.')];
                const b = [R('F32.1', 'Buồn chán, mất ngủ từ hai tuần nay.'), R('F32.1', 'Buồn chán, mất ngủ, không có ý tưởng tự sát.'), R('F32.1', 'Buồn chán, mất ngủ, khởi phát từ từ.')], k = R('F31.1', 'Nói nhiều, kích động.');
                const flu = N('F32.2', 'Sốt, có ý tưởng tự sát.'); flu.dx.icd2 = 'J10.1 – x'; autoSertraline(p, flu);
                const v = N('F32.1', 'Buồn chán, mất ngủ.'), c0 = H(v); v.rx.find(l => drugById(l.drugId).hc === 'sertralin').s = 1;   // bác sĩ đã điền liều sertralin
                v.hpi = 'Buồn chán, mất ngủ, có ý tưởng tự sát.'; autoSertraline(p, v); const c1 = H(v); v.hpi = 'Buồn chán, mất ngủ, không có ý tưởng tự sát.'; autoSertraline(p, v);
                return [a, b, k, H(flu), [c0, c1, H(v)]]; }""")
            assert r[0] == ['', '', '', ''] and r[1] == ['mirtazapin,olanzapin,sertralin'] * 3, r
            assert 'risperidon' in r[2] and r[3] == 'oseltamivir' and r[4] == ['mirtazapin,olanzapin,sertralin', 'sertralin', 'mirtazapin,olanzapin,sertralin'], r
            # "từ hai", "từ từ" không phải tự hại / tự tử (2026-12-16); gõ không dấu, sai dấu vẫn tính là có (an toàn)
            r = pg.evaluate("""() => ['Mất ngủ từ hai tuần nay', 'Từ hai tháng nay buồn chán', 'Khởi phát từ từ', 'Nặng dần từ từ từ hai năm nay', 'Mất ngủ từ hai tuần nay'.normalize('NFD'), 'Từ hai tháng nay có ý tưởng tự sát', 'Lúc đầu từ từ, sau tự tử', 'Tự hại', 'Có ý định tự tử'.normalize('NFD'), 'co y dinh tu tu', 'hay tu hai', 'từ hại bản thân', 'từ tử']
                .map(h => admitReasons({hpi: h, dx: {}}, null).length ? 1 : 0).join('')""")
            assert r == '0000011111111', r
            # "muốn chết", "không (còn) muốn sống", ô dep_suicide → cũng tự tích nhập viện, không tự kê thuốc tâm thần (bác sĩ đặt 2026-12-16)
            r = pg.evaluate("""() => ['Nói muốn chết', 'Không muốn sống nữa', 'Buồn, không còn muốn sống', 'Không muốn sống với căn bệnh này', 'Không muốn sống chung với bệnh tật', 'khong muon song',
                'Không muốn chết', 'Không có ý nghĩ muốn chết', 'Không muốn sống chung với mẹ chồng', 'Không còn muốn sống với chồng', 'Muốn sống khoẻ', 'Buồn chán']
                .map(h => admitReasons({hpi: h, dx: {}}, null).length ? 1 : 0).join('') + '|' + [['dep_suicide'], ['dep_mood']].map(sx => admitReasons({hpi: 'Buồn chán', mental: {sx}, dx: {}}, null).length).join('')""")
            assert r == '111111000000|10', r
            r = pg.evaluate("""() => { const p = demoPatient(); Object.assign(p, {id: 'shy', job: '', sex: 'Nam', birthYear: 1990, dob: '', height: 165, weight: 55, conds: [], condNote: '', meds: [], allergies: [], risk: {smoke: 'never', alcohol: 'no'}, visits: []}); delete p.renalManual;
                const keep = [S.patients, S.view], R = (hpi, sx, tay) => { const v = newVisitObj(p, 'clinic'); p.visits = [v]; S.patients = [p]; S.view = {name: 'visit', pid: p.id, vid: v.id, step: 1}; if(tay){ v.dx.dispManual = true; v.dx.disp = 'outpatient'; }
                  v.hpi = hpi; v.mental.sx = sx; afterChange('v.hpi'); afterChange('v.mental.sx'); v.dx.icd = 'F32.1 – x'; afterChange('v.dx.icd'); const a = v.dx.disp + ':' + v.rx.length; v.mental.sx = ['dep_mood']; v.hpi = 'Buồn chán.'; afterChange('v.mental.sx'); afterChange('v.hpi'); return a + '>' + v.dx.disp + ':' + v.rx.length; };
                const o = [R('Buồn chán.', ['dep_mood', 'dep_suicide']), R('Buồn chán, muốn chết.', ['dep_mood']), R('Buồn chán, không muốn sống.', ['dep_mood']), R('Buồn chán.', ['dep_mood']), R('Buồn chán.', ['dep_suicide'], true)];
                clearTimeout(timers[p.id]); delete timers[p.id]; [S.patients, S.view] = keep; return o; }""")
            assert r == ['admit:0>outpatient:2', 'admit:0>outpatient:2', 'admit:0>outpatient:2', 'outpatient:2>outpatient:2', 'outpatient:0>outpatient:2'], r

            # Tiền sử liệt kê "không tiền sử A, B, C hay D" → mọi mục là phủ định (2026-12-17, ca giả lập T3N2-1); câu mơ hồ vẫn tính là có
            r = pg.evaluate("""() => [['Không tiền sử tăng huyết áp, đái tháo đường, bệnh gan, động kinh hay rối loạn tâm thần trước đây.', 'dong kinh'], ['Không tiền sử tăng huyết áp, loét dạ dày, xơ gan hoặc hen.', 'xo gan'], ['Không có tiền sử bệnh cơ tim, loét dạ dày, động kinh hay hen', 'dong kinh'], ['Không mắc hen, động kinh, suy gan hay đột quỵ', 'suy gan'],
                ['Hen phế quản 10 năm. Không tiền sử động kinh, suy gan hay đột quỵ', 'hen phe quan'], ['Không tiền sử dị ứng, động kinh từ nhỏ', 'dong kinh'], ['Không tiền sử dị ứng, động kinh từ nhỏ hay lên cơn', 'dong kinh'], ['Không tiền sử dị ứng, động kinh hay lên cơn', 'dong kinh'],
                ['Không hút thuốc, hen phế quản hay khó thở', 'hen phe quan'], ['Không tiền sử bệnh gan nhưng có động kinh, hen hay viêm loét', 'dong kinh'], ['Không tiền sử dị ứng, động kinh', 'dong kinh'], ['Không tiền sử dị ứng, động kinh đang uống valproat hay quên thuốc', 'dong kinh'],
                ['Không hút thuốc, hen phế quản 10 năm', 'hen phe quan'], ['Không hút thuốc, động kinh từ nhỏ', 'dong kinh'], ['Không dị ứng, xơ gan đang điều trị', 'xo gan'], ['Không sốt, tiêu chảy 3 lần hôm nay', 'tieu chay'],
                ['Không sốt, nôn, tiêu chảy', 'tieu chay'], ['Không nôn, tiêu chảy trong 2 tuần nay', 'tieu chay'], ['Không sốt, hết tiêu chảy 2 ngày', 'tieu chay'], ['Không sốt, không tiêu chảy 3 ngày nay', 'tieu chay']].map(([t, k]) => mentionsSymptom(t, k) ? 1 : 0).join('')
                + '|' + [saysNotNeg('Không tiền sử tăng huyết áp, đái tháo đường, bệnh gan hay động kinh', 'dai thao duong'), saysNotNeg('Không có tiền sử bệnh tâm thần, tự sát hay tự hại', 'tu sat')].map(Number).join('')""")
            assert r == '00001111111111110000|01', r
            # Nhóm nhận thức: nhắc cận lâm sàng còn thiếu (BYT 2020 Bài 1–5; 2026-12-17)
            r = pg.evaluate("""() => { const p = {...demoPatient(), id: 'cogx', sex: 'Nữ', birthYear: 1950, dob: '', conds: [], condNote: '', meds: [], visits: []}; delete p.renalManual;
                const T = (sx, ks) => { const v = newVisitObj(p, 'clinic'); v.hpi = ''; v.mental = {sx, hist: [], excl: [], weeks: 60, impair: 'marked'}; v.orders = (ks || []).map(k => ({id: k, key: k, value: ''})); return psyDx(p, v).todo.join(' | '); };
                const D = ['dem_mem', 'dem_cog', 'dem_func', 'dem_clear', 'dem_emo', 'dem_6m', 'dem_ad_excl', 'dem_slow'], a = T(D), b = T(D, ['ctm', 'glu', 'na', 'ast', 'creat', 'tsh', 'ca', 'chol', 'ecg', 'mmse', 'gds', 'b12', 'folate', 'mri_so']), c = T(['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute', 'del_cause']), d = T(['ins_compl', 'ins_freq', 'slp_impair', 'slp_excl']);
                return [['công thức máu', 'điện giải', 'men gan', 'creatinin', 'TSH', 'canxi', 'điện tim', 'vitamin B12', 'folat', 'CT hoặc MRI sọ não', 'MMSE', 'GDS-15', 'Bài 1–3'].every(x => a.includes(x)), b.includes('tìm nguyên nhân') || b.includes('trắc nghiệm nhận thức') || b.includes('GDS-15'), ['glucose', 'nước tiểu', 'X-quang ngực', 'Bài 4'].every(x => c.includes(x)) && !c.includes('GDS-15'), d.includes('tìm nguyên nhân')]; }""")
            assert r == [True, False, True, False], r
            # 6 mục chỉ định mới (2026-12-17); chỉ định gõ tay "MRI sọ não" tính là đã có; kết quả HIV không in ra phiếu
            r = pg.evaluate("""() => { const p = {...demoPatient(), id: 'lab6', conds: [], condNote: '', visits: []}, v = newVisitObj(p, 'clinic'); p.visits = [v]; v.mental = {sx: ['dem_mem', 'dem_cog', 'dem_func', 'dem_clear', 'dem_emo', 'dem_6m'], hist: [], excl: [], weeks: 60, impair: 'marked'};
                v.orders = [{id: 'c1', key: 'custom', name: 'Cộng hưởng từ sọ não', type: 't', value: ''}]; const a = psyDx(p, v).todo.join(' | ');
                const O = (k, val) => { const l = LABS.find(x => x[1] === k); return {id: k, key: k, name: l[2], unit: l[3], ref: l[4], type: l[5], value: val}; };
                v.orders = [O('hiv_ab', 'Dương tính (xem riêng)'), O('b12', 150), O('giang_mai', 'Âm tính'), O('mri_so', 'Teo hồi hải mã')]; const h = sheetHTML(p, v);
                return [['hiv_ab', 'giang_mai', 'b12', 'folate', 'ct_so', 'mri_so'].every(k => LABS.filter(x => x[1] === k).length === 1), a.includes('vitamin B12') && !a.includes('MRI sọ não'), /HIV|xem riêng/.test(h), h.includes('Vitamin B12') && h.includes('Teo hồi hải mã') && h.includes('Giang mai')]; }""")
            assert r == [True, True, False, True], r

            # Sảng đủ tiêu chuẩn (F05.x, F10.4x) hoặc chọn mã đó → tự tích nhập viện; mới nghi thì không (bác sĩ đặt 2026-12-17)
            r = pg.evaluate("""() => { const p = demoPatient(); Object.assign(p, {id: 'shd', job: '', sex: 'Nữ', birthYear: 1946, dob: '', height: 155, weight: 50, conds: [], condNote: '', meds: [], allergies: [], risk: {smoke: 'never', alcohol: 'no'}, visits: []}); delete p.renalManual;
                const keep = [S.patients, S.view], R = (sx, icd, icd2, tay) => { const v = newVisitObj(p, 'clinic'); p.visits = [v]; S.patients = [p]; S.view = {name: 'visit', pid: p.id, vid: v.id, step: 1}; if(tay){ v.dx.dispManual = true; v.dx.disp = 'outpatient'; }
                  v.hpi = 'Lơ mơ 2 ngày nay.'; afterChange('v.hpi'); v.mental.sx = sx; afterChange('v.mental.sx'); if(icd) v.dx.icd = icd + ' – x'; if(icd2) v.dx.icd2 = icd2 + ' – x'; afterChange('v.dx.icd'); const a = v.dx.disp; v.mental.sx = []; v.dx.icd = ''; v.dx.icd2 = ''; afterChange('v.mental.sx'); afterChange('v.dx.icd'); return a + '>' + v.dx.disp; };
                const D = ['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute'], W = ['wd_alc', 'wd_g1', 'wd_g3', 'wa_1', 'wa_2', 'wa_4'];
                const o = [R(D.concat('del_cause')), R(D), R([], 'F05.1'), R([], 'N39.0', 'F10.41'), R(W.concat('wd_delir', D)), R(W), R(D.concat('del_cause'), '', '', true)];
                clearTimeout(timers[p.id]); delete timers[p.id]; [S.patients, S.view] = keep; return o; }""")
            assert r == ['admit>outpatient', 'outpatient>outpatient', 'admit>outpatient', 'admit>outpatient', 'admit>outpatient', 'outpatient>outpatient', 'outpatient>outpatient'], r

            # Ức chế cholinesterase × nhịp chậm → mức 2 (Dược thư 2022 tr. 628); PPI × levothyroxin → mức 2 (nhãn FDA levothyroxin 7.1) — 2026-12-18
            r = pg.evaluate("""() => { const P = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: [], job: '', birthYear: new Date().getFullYear() - 75}, V = JSON.parse(JSON.stringify(curV()));
                const L = (id, o) => { const v = {...V, hpi: '', dx: {}, orders: o.ecg ? [{id: 'e1', key: 'ecg', value: o.ecg}] : [], vitals: {...(V.vitals || {}), pulse: o.mach}, mental: {sx: [], hist: [], excl: []}, rx: [{id: 'z0', drugId: id, s: 1, tr: 0, c: 0, t: 0, days: 7}].concat(o.them ? [{id: 'z1', drugId: o.them, s: 1, tr: 0, c: 0, t: 0, days: 7}] : [])}; P.visits = [v];
                  return checkAll(P, v).items.filter(i => (/nhịp chậm$/.test(i.title) || /levothyroxin/.test(i.m) && /bơm proton/.test(i.m))).map(i => i.lv).join(); };
                return [L('done5n', {mach: 58}), L('gala4', {mach: 72, ecg: 'Nhịp xoang chậm, block nhĩ thất độ I'}), L('done5n', {mach: 72, ecg: 'Nhịp xoang 72, không block'}), L('mema5', {mach: 50}), L('levoth50', {mach: 70, them: 'omep20n'}), L('levoth50', {mach: 70, them: 'para500'})]; }""")
            assert r == ['2', '2', '', '', '2', ''], r

            # Sa sút trí tuệ Huntington / não úng thuỷ áp lực bình thường → tự chuyển tuyến (bác sĩ đặt 2026-12-19, câu 27)
            r = pg.evaluate("""() => { const P0 = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', meds: [], visits: []}, V = JSON.parse(JSON.stringify(curV()));
                const L = (o) => { const P = {...P0, condNote: o.tien || ''}, v = {...V, reason: o.ly || '', hpi: o.hpi || '', exam: '', examSys: {}, dx: {icd: o.icd || ''}, orders: [], mental: {sx: o.sx || [], hist: [], excl: []}}; P.visits = [v]; return dementiaReferReasons(P, v).length; };
                return [L({sx: ['dem_mem', 'dem_hd']}), L({icd: 'F02.2 – Huntington'}), L({tien: 'Đã chẩn đoán não úng thủy áp lực bình thường'}), L({sx: ['dem_mem', 'dem_other'], hpi: 'Dáng đi lê, bước ngắn, tiểu không tự chủ từ 1 năm'}),
                  L({sx: ['dem_mem'], hpi: 'Đang đi làm, không tiểu không tự chủ'}), L({hpi: 'Dáng đi lê, tiểu không tự chủ'}), L({sx: ['dem_mem'], hpi: 'Không bệnh Huntington trong gia đình'})]; }""")
            assert r == [1, 1, 1, 1, 0, 0, 0], r

            # Rivastigmin × cân nặng < 50 kg → mức 2 (EMA SmPC Exelon 4.4); antacid × rosuvastatin dài hạn → mức 2 (nhãn FDA Crestor mục 7) — 2026-12-19
            r = pg.evaluate("""() => { const P0 = {...JSON.parse(JSON.stringify(curP())), conds: [], condNote: '', visits: [], job: '', birthYear: new Date().getFullYear() - 80}, V = JSON.parse(JSON.stringify(curV()));
                const L = (id, kg, meds) => { const P = {...P0, weight: kg, meds: meds || []}, v = {...V, hpi: '', dx: {}, orders: [], vitals: {pulse: 72, weight: kg}, mental: {sx: [], hist: [], excl: []}, rx: [{id: 'z0', drugId: id, s: 1, tr: 0, c: 1, t: 0, days: 7}]}; P.visits = [v];
                  return checkAll(P, v).items.filter(i => /cân nặng thấp$/.test(i.title) || /rosuvastatin/.test(i.m) && /Antacid/.test(i.m)).map(i => i.lv).join(); };
                return [L('riva3', 46), L('riva15', 46), L('riva3', 55), L('done5n', 46), L('almg', 60, [{id: 'm1', drugId: 'rosu10', dose: '', note: ''}]), L('almg', 60, [{id: 'm1', drugId: 'ator20', dose: '', note: ''}])]; }""")
            assert r == ['2', '2', '', '', '2', ''], r

            # Khám lâm sàng theo cơ quan (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const v = curV(), s0 = S.view.step, e0 = JSON.stringify(v.examSys || {}); v.examSys = {};
              go({name: 'visit', pid: S.view.pid, vid: v.id, step: 1}); const sel = document.querySelector('select.howpick[data-for="v.examSys.cv"]');
              const n = document.querySelectorAll('.exrow').length; sel.value = sel.options[1].value; sel.dispatchEvent(new Event('input', {bubbles: true}));
              const a = v.examSys.cv, inp = document.querySelector('[data-b="v.examSys.cv"]').value, t = examText(v);
              sel.value = ''; sel.dispatchEvent(new Event('input', {bubbles: true})); const b = v.examSys.cv;
              const ov = document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth;
              v.examSys = JSON.parse(e0); go({name: 'visit', pid: S.view.pid, vid: v.id, step: s0 || 1});
              return [n, a, inp === a, t.startsWith('Tuần hoàn: Tim đều'), b, ov]; }""")
            assert r == [109, 'Tim đều T1 T2 rõ không có tiếng thổi bất thường', True, True, '', 0], r   # 31 → 109 ô (bệnh án tâm thần mẫu, 2026-11-22)
            # Link MDCalc khi chọn MADRS (bác sĩ đặt 2026-11-12)
            r = pg.evaluate("""() => { const v = curV(), o0 = v.orders, s0 = S.view.step; const l = LABS.find(x => x[1] === 'madrs');
              v.orders = [{id: 'om', key: 'madrs', name: l[2], unit: l[3], ref: l[4], type: l[5], value: '', flag: '', note: ''}];
              go({name: 'visit', pid: S.view.pid, vid: v.id, step: 2}); const a = document.querySelector('a[href*="mdcalc.com/calc/4058"]');
              const ok = !!a && a.target === '_blank' && /noopener/.test(a.rel); v.orders = o0; go({name: 'visit', pid: S.view.pid, vid: v.id, step: s0 || 1});
              return [ok, scaleLinkHTML('phq9') === '' && scaleLinkHTML('hamd').includes('mdcalc.com/calc/10043/hamilton-depression-rating-scale-hamd') && scaleLinkHTML('gds').includes('mdcalc.com/calc/10566/geriatric-depression-scale-gds-15') && scaleLinkHTML('epds').includes('mdcalc.com/calc/10466/edinburgh-postnatal-depression-scale-epds') && scaleLinkHTML('ess').includes('msdmanuals.com/vi/professional/multimedia/clinical-calculator/thang-%C4%91i%E1%BB%83m-gi%E1%BA%A5c-ng%E1%BB%A7-epworth-ess')]; }""")
            assert r == [True, True], r
            # Bảng kiểm dạng cây (2026-11-09): bệnh → tiêu chuẩn → danh sách; mọi nhóm vẫn đủ mục, không trùng khoá
            r = pg.evaluate("""() => { const g = MENTAL_SX.find(x => x.g === 'som'), h = checklistHTML(g, []), d = document.createElement('div'); d.innerHTML = '<div class="checks">' + h + '</div>';
              const lvOf = k => d.querySelector('[data-v="' + k + '"]').closest('.csec').className.match(/ind(\\d)/)[1];
              const keys = MENTAL_SX.flatMap(x => x.items.map(i => i[0]));
              return {a: lvOf('som_2y'), sym: lvOf('som_d1'), excl: lvOf('som_excl'), first: d.querySelector('.subhd').textContent, dup: keys.length - new Set(keys).size, n: d.querySelectorAll('input').length === g.items.length,
                order: MENTAL_SX.find(x => x.g === 'cond').items.map(i => i[0]).indexOf('cd_sev1') < MENTAL_SX.find(x => x.g === 'cond').items.map(i => i[0]).indexOf('cd_6m')}; }""")
            assert r['a'] == '1' and r['sym'] == '3' and r['excl'] == '1' and r['first'].startswith('Rối loạn cơ thể hoá') and r['dup'] == 0 and r['n'] and r['order'], r
            # F45 theo ICD-10 bản VN tr. 125–129 (2026-11-07)
            assert ['F45.0', True] in pg.evaluate(SG, {'sx': ['som_2y', 'som_visits', 'som_refuse', 'som_6sx', 'som_excl'], 'weeks': 110})
            assert ['F45.0', False] in pg.evaluate(SG, {'sx': ['som_2y', 'som_visits', 'som_refuse', 'som_6sx'], 'weeks': 110}), 'F45.0 cần E'
            assert ['F45.1', True] in pg.evaluate(SG, {'sx': ['som_6m', 'som_visits', 'som_refuse', 'som_excl'], 'weeks': 30})
            assert ['F45.1', False] in pg.evaluate(SG, {'sx': ['som_visits', 'som_refuse', 'som_excl'], 'weeks': 8}), 'F45.1 cần ≥ 6 tháng'
            assert ['F45.2', True] in pg.evaluate(SG, {'sx': ['hyp_a1', 'hyp_b', 'hyp_c', 'hyp_excl'], 'weeks': 30})
            assert ['F45.2', False] in pg.evaluate(SG, {'sx': ['hyp_b', 'hyp_c', 'hyp_excl'], 'weeks': 30})
            assert ['F45.30', True] in pg.evaluate(SG, {'sx': ['aut_a', 'aut_cv', 'aut_b', 'aut_c', 'aut_d', 'aut_excl'], 'weeks': 30})
            assert ['F45.3', False] in pg.evaluate(SG, {'sx': ['aut_a', 'aut_cv', 'aut_ugi', 'aut_b'], 'weeks': 30})
            assert ['F45.4', True] in pg.evaluate(SG, {'sx': ['pain_a', 'pain_excl'], 'weeks': 30})
            # Tách triệu chứng F45.0 D, F45.3 B, C; F45.8, F45.9 (2026-11-09)
            sd = ['som_d1', 'som_d2', 'som_d3', 'som_d4', 'som_d7', 'som_d13']
            assert ['F45.0', True] in pg.evaluate(SG, {'sx': ['som_2y', 'som_visits', 'som_refuse', 'som_excl'] + sd, 'weeks': 110})
            assert ['F45.1', True] in pg.evaluate(SG, {'sx': ['som_2y', 'som_visits', 'som_refuse', 'som_excl', 'som_d1', 'som_d2', 'som_d3', 'som_d4', 'som_d5', 'som_d6'], 'weeks': 110}), '6 triệu chứng cùng 1 nhóm chưa đủ D'
            ab = ['aut_a', 'aut_cv', 'aut_d', 'aut_excl']
            assert ['F45.30', True] in pg.evaluate(SG, {'sx': ab + ['aut_b1', 'aut_b2', 'aut_c1'], 'weeks': 30})
            assert ['F45.30', False] in pg.evaluate(SG, {'sx': ab + ['aut_b1', 'aut_c1'], 'weeks': 30}), 'B cần ≥ 2'
            assert ['F45.30', False] in pg.evaluate(SG, {'sx': ab + ['aut_b1', 'aut_b2'], 'weeks': 30}), 'C cần ≥ 1'
            assert ['F45.8', True] in pg.evaluate(SG, {'sx': ['so8_local', 'so8_noles'], 'weeks': 10})
            assert ['F45.8', False] in pg.evaluate(SG, {'sx': ['so8_stress'], 'weeks': 10})
            assert ['F45.9', True] in pg.evaluate(SG, {'sx': ['so9'], 'weeks': 10})
            assert pg.evaluate("() => icd11Of('F45.8')[1] === '6C2Y' && icd11Of('F45.9')[1] === '6C2Z' && ['F45.0','F45.1','F45.2','F45.3','F45.30','F45.31','F45.32','F45.33','F45.34','F45.38','F45.4','F45.8','F45.9'].every(c => ICD.some(r => r[0] === c))")
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['hyp_a2', 'hyp_b', 'hyp_c', 'hyp_excl'], 'weeks': 30}))
            assert '6B21' in r['F45.2'][1], r
            assert pg.evaluate("() => ['F45.30', 'F45.31', 'F45.32', 'F45.33', 'F45.34', 'F45.38'].every(c => ICD.some(r => r[0] === c)) && icd11Of('F45.2')[1] === '6B23'")
            # khoá cũ adhd_inatt / adhd_hyper / adhd_imp vẫn được tính (hồ sơ trước 2026-11-04)
            assert ['F90.0', True] in pg.evaluate(SG, {'sx': ['adhd_inatt', 'adhd_hyper', 'adhd_imp', 'adhd_7y', 'adhd_perv', 'adhd_impair', 'adhd_excl'], 'weeks': 30})
            # ADHD theo BYT 2020 Bài 30 (ICD-10): giảm chú ý ≥ 6/9, tăng động ≥ 3/5, xung động ≥ 1/4
            adc = ['adhd_6m', 'adhd_7y', 'adhd_perv', 'adhd_impair', 'adhd_excl']
            ad = ['adhd_i1', 'adhd_i2', 'adhd_i3', 'adhd_i5', 'adhd_i8', 'adhd_i9', 'adhd_h1', 'adhd_h2', 'adhd_h5', 'adhd_m2'] + adc
            assert pg.evaluate(DX, {'sx': ad})['codes'] == ['F90.0']
            assert pg.evaluate(DX, {'sx': [k for k in ad if k != 'adhd_i9']})['codes'] == [], 'giảm chú ý 5/9 chưa đủ'
            assert pg.evaluate(DX, {'sx': ad, 'weeks': 10})['codes'] == [], 'ADHD cần ≥ 6 tháng'
            assert 'F90.1' in pg.evaluate(DX, {'sx': ad + ['cd_pattern', 'cd_aggr']})['codes']
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ad}))
            assert '6A05.2' in r['F90.0'][1], r
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['adhd_h1', 'adhd_h2', 'adhd_h3', 'adhd_m1'] + adc}))
            assert '6A05.1' in r['F90.0'][1], r
            # Đái dầm F98.0 / ỉa bậy F98.1 — ICD-10 bản VN tr. 189–190
            enu = ['enu_age', 'enu_wet', 'enu_excl', 'enu_nopsy', 'enu_3m']
            assert pg.evaluate(DX, {'sx': enu + ['enu_night']})['codes'] == ['F98.0']
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': enu + ['enu_night', 'enu_day']}))
            assert 'F98.02' in r['F98.0'][2] and '6C00.2' in r['F98.0'][1], r
            assert pg.evaluate(DX, {'sx': enu, 'weeks': 6})['codes'] == [], 'đái dầm cần ≥ 3 tháng'
            assert pg.evaluate(DX, {'sx': [k for k in enu if k != 'enu_excl']})['codes'] == []
            assert pg.evaluate(DX, {'sx': [k for k in enu if k != 'enu_excl'] + ['elim_excl']})['codes'] == ['F98.0'], 'khoá cũ elim_excl'
            enc = ['enc_soil', 'enc_age', 'enc_freq', 'enc_6m', 'enc_excl']
            assert pg.evaluate(DX, {'sx': enc})['codes'] == ['F98.1']
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': enc + ['enc_overflow']}))
            assert 'F98.12' in r['F98.1'][2] and '6C01.0' in r['F98.1'][1], r
            assert pg.evaluate(DX, {'sx': enc, 'weeks': 20})['codes'] == [], 'ỉa bậy cần ≥ 6 tháng'
            pg.evaluate("() => { curP().dob0 = curP().dob; curP().dob = (Number(todayISO().slice(0, 4)) - 3) + '-01-01'; }")
            assert pg.evaluate(SG, {'sx': enc}) == [['F98.1', False]], 'trẻ 3 tuổi chưa đủ tuổi'
            pg.evaluate("() => { const p = curP(); p.dob = p.dob0; delete p.dob0; }")
            # Chậm phát triển tâm thần — BYT 2020 Bài 28; ICD-11 cần cả trí tuệ và hành vi thích ứng
            ORD = "(x) => { const v = curV(); v.orders = (v.orders || []).filter(o => o.key !== 'wechsler').concat(x == null ? [] : [{id: 'o_iq_t', key: 'wechsler', name: 'IQ', unit: 'IQ', ref: '', type: 'n', value: x, flag: '', note: ''}]); }"
            idc = ['id_concept', 'id_practical', 'id_onset', 'id_excl']
            pg.evaluate(ORD, 42)
            assert pg.evaluate(DX, {'sx': idc})['codes'] == ['F71']
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': idc}))
            assert 'F71.0' in r['F71'][2] and '6A00.1' in r['F71'][1], r
            assert pg.evaluate(SG, {'sx': ['id_onset', 'id_excl']}) == [['F71', False]], 'thiếu hành vi thích ứng'
            assert 'F71.1' in dict((x[0], x) for x in pg.evaluate(I11, {'sx': idc + ['id_behav']}))['F71'][2]
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': idc + ['id_l3']}))
            assert 'khác mức theo lâm sàng' in r['F71'][2], r
            # tự kỷ kèm IQ < 70 → gợi ý F70–F79 và mã ICD-11 6A02.3
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': ['asd_before3', 'asd_s1', 'asd_s2', 'asd_s4', 'asd_c1', 'asd_c3', 'asd_r2', 'asd_excl']}))
            assert 'F70–F79' in r['F84.0'][2] and '6A02.3' in r['F84.0'][1], r
            pg.evaluate(ORD, 85)
            assert ['F70', False] not in pg.evaluate(SG, {'sx': idc}) and pg.evaluate(SG, {'sx': idc}) == [['F79', False]], 'IQ ≥ 70'
            pg.evaluate(ORD, None)
            assert pg.evaluate(DX, {'sx': idc + ['id_l2']})['all'] == ['F71'] and pg.evaluate(DX, {'sx': idc + ['id_l2']})['codes'] == [], 'chưa có IQ'
            r = dict((x[0], x) for x in pg.evaluate(I11, {'sx': idc + ['id_sensory']}))
            assert 'F78' in r and '6A00.4' in r['F78'][1], r
            r = pg.evaluate(DX, {'sx': ['rf_word', 'rf_loss']})
            assert 'Cờ đỏ tự kỷ' in r['alerts'] and r['codes'] == [], r
            # khoá cũ asd_social / asd_comm vẫn được tính (hồ sơ trước 2026-11-04)
            assert ['F84.1', True] in pg.evaluate(SG, {'sx': ['asd_social', 'asd_comm', 'asd_excl'], 'weeks': 30})
            # Tự kỷ F84.0 (ICD-10 bản VN tr. 167–168): A trước 3 tuổi + B ≥ 6 triệu chứng (xã hội ≥ 2, giao tiếp ≥ 1, hành vi ≥ 1) + C loại trừ
            a6 = ['asd_before3', 'asd_s1', 'asd_s2', 'asd_s4', 'asd_c1', 'asd_c3', 'asd_r2', 'asd_excl']
            assert ['F84.0', True] in pg.evaluate(SG, {'sx': a6})
            r = pg.evaluate(I11, {'sx': ['asd_before3', 'asd_s1', 'asd_c1', 'asd_c3', 'asd_r2', 'asd_r3', 'asd_excl']})
            f841 = [x for x in r if x[0] == 'F84.1']
            assert f841 and 'F84.11' in f841[0][2] and 'xã hội 1/2' in f841[0][2], r
            r = pg.evaluate(I11, {'sx': [k for k in a6 if k != 'asd_before3']})
            assert any(x[0] == 'F84.1' and 'F84.10' in x[2] for x in r), r
            assert ['F84.0', False] in pg.evaluate(SG, {'sx': [k for k in a6 if k != 'asd_excl']}), 'thiếu tiêu chuẩn C loại trừ'
            # rối loạn giấc ngủ khác (ICD-10 bản VN F51.2–F51.5; LEC2 G47.3, G47.4)
            assert ['F51.2', True] in pg.evaluate(SG, {'sx': ['cir_mismatch', 'slp_impair', 'slp_excl'], 'weeks': 6})
            assert ['F51.3', True] in pg.evaluate(SG, {'sx': ['sw_walk', 'slp_excl'], 'weeks': 6})
            assert ['F51.4', True] in pg.evaluate(SG, {'sx': ['nt_terror', 'slp_excl'], 'weeks': 6})
            assert ['F51.5', True] in pg.evaluate(SG, {'sx': ['nm_dream', 'slp_impair', 'slp_excl'], 'weeks': 6})
            assert ['G47.3', False] in pg.evaluate(SG, {'sx': ['osa_snore', 'osa_day'], 'weeks': 6}), 'chưa có AHI -> chưa đủ'
            assert ['G47.4', True] in pg.evaluate(SG, {'sx': ['nar_attack', 'nar_cata'], 'weeks': 20})
            assert pg.evaluate("() => [scaleResult('ahi', 22).t, scaleResult('ess', 14).t]") == ['Ngưng thở khi ngủ mức trung bình', 'Buồn ngủ bất thường']
            assert pg.evaluate("() => FLAG_OPTS.ess") == ['Bình thường', 'Buồn ngủ vừa phải', 'Buồn ngủ bất thường']
            assert pg.evaluate("() => FLAG_OPTS.madrs") == ['Bình thường', 'Nhẹ', 'Vừa', 'Nghiêm trọng', 'Cực kỳ nghiêm trọng']
            assert pg.evaluate("() => FLAG_OPTS.hamd") == ['Bình thường', 'Nhẹ', 'Vừa', 'Nặng', 'Rất nặng']
            assert pg.evaluate("() => FLAG_OPTS.bdi") == ['Tối thiểu', 'Nhẹ', 'Vừa', 'Nặng']
            assert pg.evaluate("() => FLAG_OPTS.zung_d") == ['Bình thường', 'Nhẹ', 'Vừa', 'Nặng']
            assert pg.evaluate("() => FLAG_OPTS.gds") == ['Bình thường', 'Nhẹ', 'Vừa', 'Nặng']
            assert pg.evaluate("() => FLAG_OPTS.epds") == ['Nguy cơ thấp', 'Theo dõi', 'Nguy cơ cao']
            assert pg.evaluate("() => [FLAG_OPTS.isi, LABS.find(x => x[1] === 'isi')[2]]") == [['Không mất ngủ', 'Dưới ngưỡng', 'Vừa', 'Nặng'], 'ISI – Chỉ số mức độ mất ngủ']
            assert pg.evaluate("() => [2, 3, 6].map(n => scaleResult('stopbang', n).lv)") == [0, 1, 2]
            # giao diện: bảng kiểm ở bước 1 cập nhật tức thời, bước 3 hiện gợi ý và chọn được
            pg.evaluate("() => { curV().mental = {sx: [], hist: [], excl: []}; S.mOpen = {}; renderMain(true); }")
            if not pg.query_selector('details[data-g="c_dep"]'): pg.click('[data-act="mentalToggle"]')
            assert not pg.is_visible('input[data-v="dep_mood"]'), 'đề mục trầm cảm phải thu gọn khi chưa tích (2026-11-15)'
            pg.click('details[data-g="c_dep"] > summary'); pg.wait_for_timeout(100)
            assert not pg.is_visible('input[data-v="dem_mem"]'), 'nhóm sa sút trí tuệ phải thu gọn khi chưa tích'
            pg.click('details[data-g="dem"] > summary'); pg.wait_for_timeout(100)
            assert pg.is_visible('input[data-v="dem_mem"]')
            for k in dep: pg.check(f'input[data-v="{k}"]')
            pg.fill('input[data-b="v.mental.weeks"]', '3'); pg.wait_for_timeout(200)
            assert '2/3 chính' in pg.inner_text('[data-live="mentalSum"]')
            if not pg.is_visible('input[data-v="scoff_s"]'): pg.click('details[data-g="scoff"] > summary')
            pg.check('input[data-v="scoff_s"]'); pg.check('input[data-v="scoff_f1"]'); pg.wait_for_timeout(200)
            assert 'SCOFF = 2/5: nghi rối loạn ăn uống' in pg.inner_text('[data-live="mentalSum"]')
            pg.fill('textarea[data-b="v.mental.premorbid"]', 'Hướng nội, cầu toàn'); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().mental.premorbid") == 'Hướng nội, cầu toàn', 'ô nhân cách tiền bệnh lý phải lưu vào lần khám'
            pg.fill('textarea[data-b="v.mental.trauma"]', 'Mất người thân 2024'); pg.wait_for_timeout(200)
            assert pg.evaluate("curV().mental.trauma") == 'Mất người thân 2024', 'ô tiền sử sang chấn phải lưu vào lần khám'
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(300)
            assert 'F32.1' in pg.inner_text('[data-live="dxsug"]')
            pg.click('[data-act="dxPick"][data-code="F32.1"]'); pg.wait_for_timeout(300)
            assert pg.evaluate("curV().dx.icd").startswith('F32.1 – ')
            assert 'depression' in pg.evaluate("curP().conds")
            pg.evaluate("() => { const v = curV(); v.mental = {sx: [], hist: [], excl: []}; v.dx.icd = ''; v.dx.main = ''; savePatient(curP()); }")

            # giao diện bước 3: 2 cột, chọn mã ICD phụ -> tự điền "Chẩn đoán phụ"
            pg.evaluate("go({name: 'visit', pid: 'p_demoA', vid: 'v_demo_now', step: 3})"); pg.wait_for_timeout(300)
            dx0 = pg.evaluate("() => JSON.stringify(curV().dx)")
            pg.evaluate("() => { curV().dx.secondary = ''; curV().dx.icd2 = ''; renderMain(true); }"); pg.wait_for_timeout(200)
            assert pg.locator('.dxcol').count() == 2
            pg.fill('input[data-b="v.dx.icd2"]', 'I10 – Tăng huyết áp vô căn'); pg.wait_for_timeout(300)
            assert pg.evaluate("() => curV().dx.secondary") == 'Tăng huyết áp vô căn'
            pg.evaluate("(s) => { curV().dx = JSON.parse(s); savePatient(curP()); }", dx0)

            # 7. Xoá bệnh nhân -> file chuyển vào da-xoa
            pg.evaluate("go({name: 'patient', pid: 'p_test1'})"); pg.evaluate('ACT.delP()'); pg.wait_for_timeout(1200)
            files = pg.evaluate(LIST)
            assert not any('/du-lieu/benh-nhan/tran-thi-binh' in f for f in files)
            assert any('/da-xoa/benh-nhan/' in f for f in files)

            # 7z. Tương tác với thuốc kháng HIV, viêm gan B (bác sĩ yêu cầu 2026-12-16; arv.js) — chỉ lưu ý, không chặn
            r = pg.evaluate("""() => {
              const K = 'Tương tác thuốc HIV / viêm gan B', hcId = h => S.drugs.find(d => norm(d.hc).startsWith(h)).id;
              const base = {id: 'arv', name: 'Thử ARV', sex: 'Nam', birthYear: new Date().getFullYear() - 40, dob: '', job: '', height: 168, weight: 60, conds: [], condNote: '', allergies: [], meds: [], risk: {}, visits: []};
              const W = (o, hc, rx2) => { const p = {...base, ...o}, v = {id: 'va', date: todayISO(), kind: 'visit', hpi: '', reason: '', dx: {main: '', secondary: '', icd: o.icd || '', icd2: ''}, vitals: {}, mental: {sx: [], hist: [], excl: []}, orders: [], plan: {},
                rx: [{id: 'z0', drugId: hcId(hc), s: 1, tr: 0, c: 0, t: 0, days: 5}]}; return checkAll(p, v).items.filter(i => (i.kind === K || i.kind === 'Viêm gan B') && i.lines.includes('z0')); };
              const med = (...t) => ({meds: t.map((x, i) => ({id: 'm' + i, drugId: null, text: x, grp: '', dose: '', note: ''}))}), mx = l => l.reduce((m, i) => Math.max(m, i.lv), 0), tx = l => l.map(i => i.m).join(' ');
              const hiv = {conds: ['hiv']}, hbv = {conds: ['hbv']};
              return {
                khong: ['simvastatin', 'metformin', 'ibuprofen', 'methylprednisolon'].map(h => W({}, h).length),
                o: CONDS.some(c => c.k === 'hiv'),
                hivChuaGhi: [mx(W(hiv, 'simvastatin')), /hỏi tên thuốc/.test(tx(W(hiv, 'simvastatin'))), W(hiv, 'simvastatin').length, W(hiv, 'cetirizin').length],
                note: [{condNote: 'Nhiễm HIV từ 2019'}, {condNote: 'Không HIV'}, {condNote: 'HIV âm tính'}, {condNote: 'Xét nghiệm HIV tháng 3'}, {icd: 'B24'}].map(o => W(o, 'simvastatin').length),
                noteB: [{condNote: 'Viêm gan B mạn'}, {condNote: 'Viêm gan virus B'}, {condNote: 'Đã tiêm vắc xin viêm gan B'}, {condNote: 'Không viêm gan B'}, {icd: 'B18.1'}].map(o => W(o, 'ibuprofen').length),
                tld: [tx(W({...hiv, ...med('TLD')}, 'metformin')), W({...hiv, ...med('TLD')}, 'simvastatin').length, mx(W({...hiv, ...med('TLD')}, 'carbamazepin')), mx(W({...hiv, ...med('TLD')}, 'nhom'))],
                lpv: ['simvastatin', 'amiodaron', 'rivaroxaban', 'clopidogrel', 'quetiapin', 'amlodipin', 'colchicin'].map(h => mx(W({...hiv, ...med('AZT + 3TC + LPV/r')}, h))),
                drv: /không quá 20 mg/.test(tx(W({...hiv, ...med('Darunavir/ritonavir')}, 'atorvastatin'))),
                hbvTaf: [mx(W({...hbv, ...med('Vemlidy 25 mg')}, 'oxcarbazepin')), W({...hbv, ...med('Entecavir 0,5 mg')}, 'oxcarbazepin').length, mx(W({...hbv, ...med('Tenofovir 300 mg')}, 'ibuprofen')), mx(W({...hbv, ...med('Tenofovir 25 mg')}, 'oxcarbazepin'))],
                hbvCort: [W(hbv, 'methylprednisolon').some(i => /tái hoạt/.test(i.m)), W(hiv, 'methylprednisolon').some(i => /tái hoạt/.test(i.m))],
                khongO: W(med('Efavirenz 400 mg'), 'quetiapin').length > 0,
                code: ['Tenofovir alafenamid 25 mg', 'Tenofovir disoproxil 300 mg', 'TLE400', 'Combivir', 'Paracetamol', 'Amlodipin 5 mg', 'Lisinopril'].map(x => arvCodes(x).join('+')),
                chan: drugBlockReasons({...base, ...hiv, ...med('LPV/r')}, {id: 'x', date: todayISO(), dx: {}, vitals: {}, mental: {sx: []}, orders: [], rx: []}, drugById(hcId('simvastatin'))).length}; }""")
            assert r['khong'] == [0, 0, 0, 0] and r['o'], r
            assert r['hivChuaGhi'] == [2, True, 1, 0], r
            assert r['note'] == [1, 0, 0, 0, 1] and r['noteB'] == [1, 1, 0, 0, 1], r
            assert '79%' in r['tld'][0] and r['tld'][1:] == [0, 3, 2], r
            assert r['lpv'] == [3, 3, 3, 3, 3, 2, 3] and r['drv'], r
            assert r['hbvTaf'] == [3, 0, 2, 3] and r['hbvCort'] == [True, False] and r['khongO'], r
            assert r['code'] == ['TAF', 'TDF', 'EFV+TDF+3TC', '3TC+AZT', '', '', ''] and r['chan'] == 0, r

            # 7z2. Tiền sử viêm gan B mạn / viêm gan C → tự chọn glucose, siêu âm ổ bụng, FibroScan, nội soi dạ dày, triglycerid, HDL, LDL, cholesterol, AFP (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => {
              const base = {id: 'hep', name: 'Thử viêm gan', sex: 'Nam', birthYear: 1980, conds: [], condNote: '', allergies: [], meds: [], risk: {}, visits: []};
              const run = (o, kind, pre) => { const p = {...base, ...o, visits: []}; if(o.oldIcd) p.visits.push({id: 'o1', date: '2025-01-01', kind: 'clinic', dx: {icd: o.oldIcd}, orders: []});
                const v = newVisitObj(p, kind || 'clinic'); (pre || []).forEach(k => v.orders.push({id: 'x' + k, key: k, value: ''})); p.visits.push(v); const n = autoHepOrders(p, v);
                return [n, v.orders.map(o => o.key).sort().join(), autoHepOrders(p, v)]; };
              const want = [...HEP_LABS].sort().join();
              return {
                tich: [run({conds: ['hcv']}), run({conds: ['hbv']}), run({conds: ['hbv', 'hcv']})], cu: run({conds: ['hcv']}, 'old')[0], trung: run({conds: ['hbv']}, 'clinic', ['glu', 'afp'])[0],
                note: ['Viêm gan C đã điều trị khỏi 2020', 'Viêm gan virus C mạn', 'HCV', 'Không viêm gan C', 'Anti-HCV âm tính', 'Xét nghiệm viêm gan C năm 2023',
                       'Viêm gan B mạn', 'Viêm gan virus B', 'Đã tiêm vắc xin viêm gan B', 'Không viêm gan B', 'HBsAg âm tính', 'Viêm gan B cấp'].map(t => run({condNote: t})[0]),
                icd: ['B18.2 – Viêm gan virus C mạn', 'B18.1 – Viêm gan virus B mạn'].map(c => run({oldIcd: c})[0]), khong: run({})[0], want,
                afp: LABS.some(x => x[1] === 'afp'), why: hepHistory({...base, conds: ['hbv', 'hcv']}, null).join()};
            }""")
            assert [t[0] for t in r['tich']] == [11, 18, 17] and all(k in r['tich'][2][1].split(',') for k in r['want'].split(',') + ['hbeag', 'hbvdna', 'pt', 'bili_tp', 'alb', 'ctm']) and all(t[2] == 0 for t in r['tich']) and 'antihcv' in r['tich'][1][1] and 'antihbs' in r['tich'][0][1] and r['afp'] and 'fibroscan' in r['want'] and 'ns_dd' in r['want'] and r['why'] == 'viêm gan B,viêm gan C', r
            assert r['cu'] == 0 and r['trung'] == 16 and r['icd'] == [11, 18] and r['khong'] == 0, r
            assert r['note'] == [11, 11, 11, 0, 0, 0, 18, 18, 0, 0, 0, 0], r

            # 7z3. Sàng lọc viêm gan B → tự chọn HBsAg, anti-HBs; HBsAg (+) → gợi ý chuyển tuyến (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => {
              const Y = new Date().getFullYear(), base = {id: 'scr', name: 'Thử sàng lọc', sex: 'Nam', birthYear: 2005, dob: '', conds: [], condNote: '', famNote: '', allergies: [], meds: [], risk: {}, visits: []};
              const run = (o, prev) => { const p = {...base, ...o, visits: []}; if(prev) p.visits.push({id: 'o1', date: '2025-01-01', kind: 'clinic', dx: {}, orders: prev});
                const v = newVisitObj(p, 'clinic'); p.visits.push(v); const n = autoHbvScreen(p, v); return n + ':' + v.orders.map(o => o.key).filter(k => /hbsag|antihbs/.test(k)).join('+'); };
              const ref = val => { const p = {...base}, v = newVisitObj(p, 'clinic'); v.orders.push({id: 'h', key: 'hbsag', value: val}); return hbsagReferReasons(p, v).length; };
              return {
                tre: run({}), gia: run({birthYear: 1990}), dob: run({birthYear: null, dob: '2002-12-31'}), dob2: run({birthYear: null, dob: '2003-01-01'}),
                ly: [{conds: ['hiv']}, {conds: ['hcv']}, {condNote: 'Viêm gan A năm 2010'}, {condNote: 'Chạy thận nhân tạo 3 lần/tuần'}, {condNote: 'Truyền máu năm 2015'}, {condNote: 'Ung thư vú đã mổ'}, {famNote: 'Mẹ viêm gan B'}].map(o => run(o)),
                khong: [{condNote: 'Không truyền máu'}, {condNote: 'Đã tiêm vắc xin viêm gan A'}, {famNote: 'Không ai viêm gan B'}, {conds: ['hbv']}, {birthYear: 1990, conds: ['hbv']}].map(o => run(o)),
                daCo: run({birthYear: 1980}, [{id: 'x', key: 'hbsag', value: 'Âm tính'}]),
                why: hbvScreenWhy({...base, birthYear: 1970, conds: ['hiv'], condNote: 'Truyền máu 2001'}, null).join('|'),
                anti: LABS.some(x => x[1] === 'antihbs'),
                ref: ['Dương tính', '(+)', '+', 'Positive', 'Âm tính', '(-)', 'Negative', '0,3'].map(ref)};
            }""")
            assert r['tre'] == '0:' and r['gia'] == '2:hbsag+antihbs' and r['dob'] == '2:hbsag+antihbs' and r['dob2'] == '0:', r
            assert all(x == '2:hbsag+antihbs' for x in r['ly']) and all(x == '0:' for x in r['khong']) and r['daCo'] == '1:antihbs', r
            assert r['why'] == 'HIV|sinh năm 1970 (trước 2003)|truyền máu' and r['anti'] and r['ref'] == [1, 1, 1, 1, 0, 0, 0, 0], r
            pg.evaluate("""() => { const p = S.patients.find(x => x.id === 'p_demoA'); go({name: 'patient', pid: p.id, tab: 'visits'}); }""")
            r = pg.evaluate("""() => { const p = curP(), v = newVisitObj(p, 'clinic'); p.visits.push(v); v.orders.push({id: 'hb', key: 'hbsag', value: ''}); v.dx = v.dx || {};
              v.orders[v.orders.length - 1].value = 'Dương tính'; autoRefer(v, p); const a = v.dx.disp; v.orders[v.orders.length - 1].value = 'Âm tính'; autoRefer(v, p); const b = v.dx.disp;
              p.visits = p.visits.filter(x => x !== v); return [a, b || '']; }""")
            assert r[0] == 'refer' and r[1] != 'refer', r
            r = pg.evaluate("""async () => { const p = curP(), v = newVisitObj(p, 'clinic'); p.visits.push(v); v.orders.push({id: 'b1', key: 'hbsag', value: 'Dương tính'});
              go({name: 'visit', pid: p.id, vid: v.id, step: 3}); await new Promise(r => setTimeout(r, 300));
              const k = [...document.querySelectorAll('[data-live="hbvVaxNote"]')].some(e => /anti-HBc IgM\/IgG/.test(e.textContent));
              p.visits = p.visits.filter(x => x !== v); go({name: 'patient', pid: p.id, tab: 'visits'}); return [k, LABS.some(x => x[1] === 'antihbc_igm') && LABS.some(x => x[1] === 'antihbc_igg')]; }""")
            assert r == [True, True], r
            r = pg.evaluate("""() => { const base = {id: 'k', sex: 'Nam', birthYear: 1980, conds: [], condNote: '', visits: []};
              const R = (o, prev, icd) => { const p = {...base, ...o, visits: []}; if(prev) p.visits.push({id: 'o', date: '2025-01-01', dx: {icd: prev.icd || ''}, orders: prev.orders || []});
                const v = {id: 'v', date: todayISO(), dx: {icd: icd || ''}, orders: [{key: 'hbsag', value: 'Dương tính'}]}; p.visits.push(v); return hbsagReferReasons(p, v).length; };
              return [R({}), R({conds: ['hbv']}), R({condNote: 'Viêm gan B mạn 10 năm'}), R({}, {icd: 'B18.1 – Viêm gan virus B mạn'}), R({}, {orders: [{key: 'hbsag', value: '(+)'}]}),
                      R({conds: ['hbv']}, null, 'B18.1 – Viêm gan virus B mạn'), R({}, {orders: [{key: 'hbsag', value: 'Âm tính'}]}), R({condNote: 'Đã tiêm vắc xin viêm gan B'})]; }""")
            assert r == [1, 0, 0, 0, 0, 1, 1, 1], r

            # 7z4. Anti-HBs < 10 + HBsAg âm tính → lưu ý tiêm vắc xin viêm gan B (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => {
              const T = (hb, ab, prevHb) => { const p = {id: 'vx', sex: 'Nam', birthYear: 1990, conds: [], visits: []}; if(prevHb) p.visits.push({id: 'o', date: '2025-01-01', orders: [{key: 'hbsag', value: prevHb}]});
                const v = {id: 'v', date: todayISO(), orders: []}; if(hb != null) v.orders.push({key: 'hbsag', value: hb}); if(ab != null) v.orders.push({key: 'antihbs', value: ab}); p.visits.push(v); return hbvVaxNote(p, v) ? 1 : 0; };
              return [T('Âm tính', 3), T('Âm tính', '< 2'), T('(-)', 9.9), T('Âm tính', 10), T('Âm tính', 150), T('Dương tính', 3), T(null, 3), T('Âm tính', null), T(null, 5, 'Âm tính'), T('Negative', '<10')]; }""")
            assert r == [1, 1, 1, 0, 0, 0, 0, 0, 1, 1], r
            pg.evaluate("go({name: 'patient', pid: 'p_demoA', tab: 'visits'})")
            n = pg.evaluate("""async () => { const p = curP(), v = newVisitObj(p, 'clinic'); p.visits.push(v); v.orders.push({id: 'h1', key: 'hbsag', value: 'Âm tính'}, {id: 'h2', key: 'antihbs', value: 4});
              go({name: 'visit', pid: p.id, vid: v.id, step: 2}); await new Promise(r => setTimeout(r, 300)); const k = [...document.querySelectorAll('[data-live="hbvVaxNote"]')].filter(e => /tiêm vắc xin viêm gan B/.test(e.textContent)).length;
              p.visits = p.visits.filter(x => x !== v); go({name: 'patient', pid: p.id, tab: 'visits'}); return k; }""")
            assert n == 1, n

            # 7z5. Người ≥ 18 tuổi → lưu ý khuyến cáo sàng lọc HCV (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const Y = new Date().getFullYear();
              const N = (o, cur, prev) => { const p = {id: 'h', sex: 'Nữ', birthYear: Y - 30, dob: '', conds: [], condNote: '', visits: [], ...o}; if(prev) p.visits.push({id: 'o', date: '2024-01-01', orders: [{key: 'antihcv', value: prev}]});
                const v = {id: 'v', date: todayISO(), dx: {}, orders: cur ? [{key: 'antihcv', value: ''}] : []}; p.visits.push(v); return hcvScreenNote(p, v) ? 1 : 0; };
              return [N({}), N({birthYear: Y - 17}), N({birthYear: Y - 18}), N({conds: ['hcv']}), N({}, true), N({}, false, 'Âm tính'), N({birthYear: null})]; }""")
            assert r == [1, 0, 1, 0, 0, 0, 0], r

            # 7z6. Anti-HCV (+) mới phát hiện → chuyển tuyến + lưu ý HCV-RNA (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const base = {id: 'c', sex: 'Nam', birthYear: 1980, conds: [], condNote: '', visits: []};
              const R = (o, val, prev) => { const p = {...base, ...o, visits: []}; if(prev) p.visits.push({id: 'o', date: '2025-01-01', dx: {icd: prev.icd || ''}, orders: prev.orders || []});
                const v = {id: 'v', date: todayISO(), dx: {}, orders: [{key: 'antihcv', value: val}]}; p.visits.push(v); return hcvReferReasons(p, v).length; };
              return {r: [R({}, 'Dương tính'), R({}, '(+)'), R({}, 'Âm tính'), R({conds: ['hcv']}, 'Dương tính'), R({condNote: 'Viêm gan C đã điều trị'}, 'Dương tính'),
                          R({}, 'Dương tính', {orders: [{key: 'antihcv', value: 'Dương tính'}]}), R({}, 'Dương tính', {icd: 'B18.2 – Viêm gan virus C mạn'}), R({}, '')],
                      lab: LABS.some(x => x[1] === 'hcvrna')}; }""")
            assert r['r'] == [1, 1, 0, 0, 0, 0, 0, 0] and r['lab'], r
            pg.evaluate("go({name: 'patient', pid: 'p_demoA', tab: 'visits'})")
            r = pg.evaluate("""async () => { const p = curP(), v = newVisitObj(p, 'clinic'); p.visits.push(v); v.orders.push({id: 'c1', key: 'antihcv', value: 'Dương tính'}); autoRefer(v, p);
              go({name: 'visit', pid: p.id, vid: v.id, step: 2}); await new Promise(r => setTimeout(r, 300));
              const k = [...document.querySelectorAll('[data-live="hbvVaxNote"]')].some(e => /HCV-RNA để khẳng định/.test(e.textContent)), d = v.dx.disp;
              p.visits = p.visits.filter(x => x !== v); go({name: 'patient', pid: p.id, tab: 'visits'}); return [d, k]; }""")
            assert r == ['refer', True], r

            # 7z7. Mẹ viêm gan C: < 18 tháng → HCV RNA lúc 6, 12 tháng; ≥ 18 tháng → anti-HCV, (+) → HCV RNA sau 3 tuổi (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const d = n => { const x = new Date(); x.setMonth(x.getMonth() - n); x.setDate(x.getDate() - 2); return x.toISOString().slice(0, 10); }, Y = new Date().getFullYear();
              const M = (o) => { const p = {id: 't', sex: 'Nam', dob: '', birthYear: null, conds: [], condNote: '', famNote: '', visits: [], ...o}; return hcvMotherNote(p, {date: todayISO()}).map(t => /< 18 tháng/.test(t) ? 'U' : 'O').join(''); };
              return [M({dob: d(5), famNote: 'Mẹ viêm gan C'}), M({dob: d(17), famNote: 'Mẹ bị viêm gan virus C, bố khoẻ'}), M({dob: d(18), famNote: 'Mẹ HCV'}), M({dob: d(40), condNote: 'Mẹ nhiễm viêm gan C lúc mang thai'}),
                      M({dob: d(5), famNote: 'Mẹ không viêm gan C'}), M({dob: d(5), famNote: 'Bố viêm gan C'}), M({dob: d(5)}), M({birthYear: Y - 1, famNote: 'Mẹ viêm gan C'}), M({birthYear: Y - 30, famNote: 'Mẹ viêm gan C'})]; }""")
            assert r == ['U', 'U', 'O', 'O', '', '', '', 'UO', 'O'], r

            # 7z8. Vàng da → tự chọn 11 cận lâm sàng; Child-Turcotte-Pugh; chống chỉ định ETV, TAF, TDF (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const Y = new Date().getFullYear(), base = {id: 'j', sex: 'Nam', birthYear: 1980, dob: '', conds: [], condNote: '', meds: [], visits: []};
              const J = (reason, hpi, kind) => { const p = {...base, visits: []}, v = newVisitObj(p, kind || 'clinic'); v.reason = reason; v.hpi = hpi; p.visits.push(v); const n = autoJaundiceOrders(p, v); return [n, autoJaundiceOrders(p, v)].join(); };
              const C = (vals, asc, enc) => { const p = {...base, conds: ['hbv'], visits: []}, v = {id: 'v', date: todayISO(), dx: {}, orders: Object.entries(vals).map(([key, value]) => ({key, value})), ctp: {asc, enc}}; p.visits.push(v); const r = ctpScore(p, v); return r.pts + r.cls + (r.miss.length ? '-' + r.miss.length : ''); };
              const D = o => hbvDrugCI({...base, conds: ['hbv'], ...o}, {date: todayISO(), vitals: o.vit || {}}).map(t => (t.match(/\\((ETV|TAF|TDF)\\)/) || [])[1]).join();
              const d = n => { const x = new Date(); x.setMonth(x.getMonth() - n); return x.toISOString().slice(0, 10); };
              return {
                j: [J('Vàng da 3 ngày', ''), J('', 'Vàng da, vàng mắt, nước tiểu sẫm'), J('Đau bụng', 'Không vàng da'), J('Vàng da', '', 'old'), J('Sốt', '')],
                labs: JAUNDICE_LABS.every(k => LABS.some(x => x[1] === k)),
                c: [C({bili_tp: 20, alb: 40, inr: 1.1}, '1', '1'), C({bili_tp: 40, alb: 30, inr: 2}, '2', '1'), C({bili_tp: 60, alb: 2.5, inr: 2.5}, '3', '3'), C({bili_tp: 20}, '1', '')],
                ci: [D({dob: d(18), condNote: 'Viêm gan B đang điều trị ETV'}), D({birthYear: Y - 3, condNote: 'Viêm gan B đang điều trị ETV'}), D({birthYear: Y - 5, condNote: 'Viêm gan B đang điều trị TAF'}),
                     D({birthYear: Y - 10, condNote: 'Viêm gan B đang điều trị TAF', vit: {weight: 22}}), D({birthYear: Y - 10, condNote: 'Viêm gan B đang điều trị TAF', vit: {weight: 30}}),
                     D({conds: ['hbv', 'osteoporosis'], condNote: 'Viêm gan B đang điều trị TDF'}), D({conds: ['hbv', 'ckd'], meds: [{id: 'm', text: 'Tenofovir disoproxil 300 mg'}]}), D({condNote: 'Viêm gan B đang điều trị TDF'}),
                     hbvDrugCI({...base, conds: [], dob: d(10), condNote: 'Đang dùng ETV'}, {date: todayISO()}).length]};
            }""")
            assert r['j'] == ['11,0', '11,0', '0,0', '0,0', '0,0'] and r['labs'], r
            assert r['c'] == ['5A', '9B', '15C', '2-3'], r
            assert r['ci'] == ['ETV', '', 'TAF', 'TAF', '', 'TDF', 'TDF', '', 0], r
            pg.evaluate("go({name: 'patient', pid: 'p_demoA', tab: 'visits'})")
            r = pg.evaluate("""async () => { const p = curP(), c0 = [...p.conds], n0 = p.condNote; p.conds = c0.concat('hbv', 'ckd'); p.condNote = 'Viêm gan B đang điều trị TDF';
              const v = newVisitObj(p, 'clinic'); p.visits.push(v); go({name: 'visit', pid: p.id, vid: v.id, step: 2}); await new Promise(r => setTimeout(r, 300));
              const out = [!!document.querySelector('[data-live="ctp"] table'), /Chống chỉ định tenofovir disoproxil/.test((document.querySelector('[data-live="hbvDrugCI"]') || {}).textContent || ''),
                checkAll(p, v).items.some(i => i.kind === 'Chống chỉ định' && /TDF/.test(i.m))];
              p.visits = p.visits.filter(x => x !== v); p.conds = c0; p.condNote = n0; go({name: 'patient', pid: p.id, tab: 'visits'}); return out; }""")
            assert r == [True, True, True], r

            # 7z9. Xơ gan + viêm gan B → cảnh báo bắt buộc điều trị, ưu tiên TDF/ETV (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const base = {id: 'x', sex: 'Nam', birthYear: 1970, conds: [], condNote: '', meds: [], visits: []};
              const X = (o, icd) => { const p = {...base, ...o, visits: []}, v = {id: 'v', date: todayISO(), dx: {icd: icd || ''}, orders: [], rx: []}; p.visits.push(v); return hbvCirrhosisWarn(p, v).length; };
              return [X({condNote: 'Xơ gan, viêm gan B'}), X({conds: ['hbv'], condNote: 'Xơ gan Child A'}), X({conds: ['hbv']}, 'K74.6 – Xơ gan, khác và không đặc hiệu'),
                      X({condNote: 'Xơ gan do rượu'}), X({conds: ['hbv'], condNote: 'Không xơ gan'}), X({conds: ['hbv']}),
                      checkAll({...base, conds: ['hbv'], condNote: 'Xơ gan'}, {id: 'v', date: todayISO(), dx: {}, orders: [], rx: [], vitals: {}, mental: {sx: []}}).items.some(i => /bắt buộc điều trị viêm gan B/.test(i.m)) ? 1 : 0]; }""")
            assert r == [1, 1, 1, 0, 0, 0, 0], r   # chỉ hiện dải cảnh báo bước 2, 3 — không vào khung cảnh báo đơn thuốc

            # 7z10. Lao đang điều trị + viêm gan C chưa / đang điều trị → lưu ý điều trị lao trước (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const base = {id: 't', sex: 'Nam', birthYear: 1975, conds: [], condNote: '', meds: [], visits: []};
              const T = o => { const p = {...base, ...o, visits: []}, v = {id: 'v', date: todayISO(), dx: {}, orders: []}; p.visits.push(v); return tbHcvNote(p, v) ? 1 : 0; };
              return [T({condNote: 'Lao phổi đang điều trị tháng thứ 2. Viêm gan C chưa điều trị'}), T({conds: ['hcv'], condNote: 'Lao hạch, đang dùng thuốc lao'}),
                      T({conds: ['hcv'], meds: [{id: 'm', text: 'RHZE 4 viên/ngày'}]}), T({conds: ['hcv'], condNote: 'Lao phổi đã điều trị xong 2019'}),
                      T({conds: ['hcv'], condNote: 'Lao động chân tay, đang dùng thuốc huyết áp'}), T({conds: ['hcv'], condNote: 'Không lao, đang điều trị tăng huyết áp'}),
                      T({conds: ['hcv'], condNote: 'Lao phổi đang điều trị. Viêm gan C đã điều trị khỏi 2021'}), T({condNote: 'Lao phổi đang điều trị'})]; }""")
            assert r == [1, 1, 1, 0, 0, 0, 0, 0], r

            # 7z11. Mang thai + viêm gan C → cảnh báo ribavirin chống chỉ định, cho con bú (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const base = {id: 'pg', sex: 'Nữ', birthYear: 1995, conds: [], condNote: '', meds: [], visits: []};
              const P = o => { const p = {...base, ...o, visits: []}, v = {id: 'v', date: todayISO(), dx: {}, orders: []}; p.visits.push(v); return hcvPregWarn(p, v).length; };
              return [P({conds: ['pregnant', 'hcv']}), P({condNote: 'Mang thai 20 tuần, viêm gan C'}), P({conds: ['hcv'], condNote: 'Không mang thai'}), P({conds: ['pregnant']}), P({conds: ['hcv']})]; }""")
            assert r == [1, 1, 0, 0, 0], r

            # 7z12. Chặn corticoid toàn thân khi tiền sử viêm gan B, C (bác sĩ đặt 2026-12-18)
            r = pg.evaluate("""() => { const base = {id: 'co', sex: 'Nam', birthYear: 1970, conds: [], condNote: '', meds: [], allergies: [], visits: []}, v = {id: 'v', date: todayISO(), dx: {}, vitals: {}, mental: {sx: []}, orders: [], rx: []};
              const B = (o, d) => drugBlockReasons({...base, ...o}, v, d).filter(x => /^corticoid/.test(x)).length, m = drugById('methyl16');
              return [B({conds: ['hbv']}, m), B({conds: ['hcv']}, m), B({condNote: 'Viêm gan B mạn'}, m), B({}, m), B({condNote: 'Đã tiêm vắc xin viêm gan B'}, m),
                      B({conds: ['hbv']}, {n: 'Budesonid 200 mcg (hít)', hc: 'budesonid', tags: ['corticoid']}), B({conds: ['hcv']}, {n: 'Dexamethason 0,5 mg', hc: 'dexamethason', tags: []}),
                      B({conds: ['hbv']}, drugById(S.drugs.find(d => norm(d.hc).startsWith('paracetamol')).id))]; }""")
            assert r == [1, 1, 1, 0, 0, 0, 1, 0], r

            # 7z13. Entecavir 0,5 mg (bác sĩ thêm 2026-12-18): có trong danh mục, 2 lựa chọn cách dùng, chặn khi mang thai, liều theo thận
            r = pg.evaluate("""() => { const d = drugById('etv05'), base = {id: 'e', sex: 'Nữ', birthYear: 1990, conds: [], condNote: '', meds: [], allergies: [], visits: []}, v = {id: 'v', date: todayISO(), dx: {}, vitals: {}, mental: {sx: []}, orders: [], rx: []};
              const B = o => drugBlockReasons({...base, ...o}, v, d).filter(x => /^entecavir/.test(x)).length;
              const R = eg => (drugChecks(d, {...ctxOf(base, null), egfr: eg, renal: {egfr: eg}}).find(x => x.kind === 'Chức năng thận') || {m: ''}).m;
              return [!!d && S.drugs.some(x => x.id === 'etv05'), d.howOpts.length === 1 && d.howOpts[0] === 'Uống 1 viên lúc đói trước ăn trưa 2h' && d.how === '', /2 giờ trước bữa kế tiếp/.test(d.dnote) && /0,05 mg\/ngày\* hoặc 0,5 mg mỗi 7 ngày/.test(d.dnote),
                      B({conds: ['pregnant']}), B({condNote: 'Đang mang thai 12 tuần'}), B({}), B({condNote: 'Không mang thai'}),
                      /30 – < 50/.test(R(45)), /10 – < 30/.test(R(20)), /< 10/.test(R(8)), R(70) === '']; }""")
            assert r == [True, True, True, 1, 1, 0, 0, True, True, True, True], r

            # 7z14. TDF 300 mg (bác sĩ thêm 2026-12-18): chặn < 12 tuổi / < 25 kg, chặn kê cùng thuốc kháng virus herpes / adefovir; đang dùng TDF → tự chọn cận lâm sàng
            r = pg.evaluate("""() => { const Y = new Date().getFullYear(), d = drugById('tdf300'), base = {id: 'td', sex: 'Nam', birthYear: Y - 40, dob: '', weight: 60, conds: [], condNote: '', meds: [], allergies: [], visits: []};
              const V = rx => ({id: 'v', date: todayISO(), dx: {}, vitals: {}, mental: {sx: []}, orders: [], rx: (rx || []).map((id, i) => ({id: 'r' + i, drugId: id}))});
              const B = (o, dr, rx) => drugBlockReasons({...base, ...o}, V(rx), dr).filter(x => /TDF/.test(x)).length;
              const A = (o, hpi) => { const p = {...base, ...o, visits: []}, v = newVisitObj(p, 'clinic'); p.visits.push(v); const n = autoTdfOrders(p, v); v.hpi = hpi || ''; const m = autoTdfOrders(p, v); return [n, m].join(); };
              return {
                cat: !!d && S.drugs.some(x => x.id === 'tdf300') && d.howOpts[0] === 'Ngày uống 1 lần 1 viên trong bữa ăn, quên liều quá 12 giờ thì bỏ qua' && d.how === '' && /8 mg\/kg\/ngày/.test(d.dnote),
                b: [B({}, d), B({birthYear: Y - 10}, d), B({weight: 22}, d), B({}, d, ['acic800']), B({}, drugById('acic800'), ['tdf300']), B({meds: [{id: 'm', text: 'Valaciclovir 500 mg'}]}, d),
                    B({meds: [{id: 'm', text: 'TDF 300 mg'}]}, drugById('acic800')), B({}, drugById('acic800')),
                    B({meds: [{id: 'm', text: 'TLD 1 viên/ngày'}]}, drugById('acic800')), B({meds: [{id: 'm', text: 'TLE'}]}, drugById('acic800')), B({meds: [{id: 'm', text: 'Vemlidy 25 mg'}]}, drugById('acic800'))],
                a: [A({conds: ['hbv'], condNote: 'Viêm gan B đang điều trị TDF'}), A({conds: ['hbv'], condNote: 'Viêm gan B đang điều trị TDF'}, 'Đau bụng thượng vị 2 ngày'), A({conds: ['hbv'], meds: [{id: 'm', drugId: 'tdf300'}]}),
                    A({conds: ['hbv'], condNote: 'Viêm gan B đang điều trị ETV'}), A({condNote: 'Đang dùng TDF'})],
                labs: TDF_LABS.concat('amylase').every(k => LABS.some(x => x[1] === k))}; }""")
            assert r['cat'] and r['labs'] and r['b'] == [0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0], r
            assert r['a'][0] in ('13,0', '8,0') and r['a'][1].endswith(',1') and r['a'][3] == '0,0' and r['a'][4] == '0,0' and r['a'][2] != '0,0', r

            # 7z15. TAF 25 mg (bác sĩ thêm 2026-12-18): danh mục, cách dùng, chặn < 6 tuổi / < 25 kg / eGFR < 15
            r = pg.evaluate("""() => { const Y = new Date().getFullYear(), d = drugById('taf25'), base = {id: 'ta', sex: 'Nam', birthYear: Y - 40, dob: '', weight: 60, conds: [], condNote: '', meds: [], allergies: [], visits: []};
              const v = {id: 'v', date: todayISO(), dx: {}, vitals: {}, mental: {sx: []}, orders: [], rx: []};
              const B = (o, eg) => drugBlockReasons({...base, ...o}, v, d, eg == null ? undefined : {...ctxOf({...base, ...o}, v), egfr: eg}).filter(x => /^TAF/.test(x)).length;
              return [!!d && S.drugs.some(x => x.id === 'taf25') && d.how === '' && d.howOpts[0] === 'Ngày dùng 1 viên sau ăn' && /Ít ảnh hưởng thận, xương/.test(d.dnote),
                      B({}), B({birthYear: Y - 5}), B({weight: 20}), B({}, 10), B({}, 40), B({birthYear: Y - 8, weight: 26}), B({condNote: 'Suy thận mạn giai đoạn cuối, chạy thận nhân tạo 3 lần/tuần'}, 8), B({condNote: 'Không chạy thận'}, 8)]; }""")
            assert r == [True, 0, 1, 1, 1, 0, 0, 0, 1], r

            # 8. Lỗi ghi file -> báo lỗi, giữ dữ liệu; ghi lại khi bấm thử lại
            pg.evaluate("""() => { window.__cw = FileSystemFileHandle.prototype.createWritable;
                FileSystemFileHandle.prototype.createWritable = () => Promise.reject(new DOMException('test', 'NotAllowedError')); }""")
            pg.evaluate("go({name: 'patient', pid: 'p_demoA'})")
            pg.evaluate("() => { const p = curP(); p.job = 'Thử lỗi ghi'; savePatient(p); }"); pg.wait_for_timeout(800)
            assert pg.evaluate('[...Store.dir.dirty]') == ['p:p_demoA']
            pg.evaluate("() => { FileSystemFileHandle.prototype.createWritable = window.__cw; }")
            pg.evaluate("go({name: 'home'})"); pg.click('.banner [data-act="dirRetry"]'); pg.wait_for_timeout(1000)
            assert pg.evaluate('[...Store.dir.dirty]') == []
            pf = [f for f in pg.evaluate(LIST) if '/benh-nhan/nguyen-van-a_' in f][0]
            assert json.loads(pg.evaluate(READ, pf))['job'] == 'Thử lỗi ghi'

            # 9. Mọi màn hình chính hiển thị được (bắt lỗi render)
            for view in ["{name:'home'}", "{name:'appts'}", "{name:'drugs'}", "{name:'tpls'}", "{name:'settings'}",
                         "{name:'patient', pid:'p_demoA', tab:'profile'}",
                         "{name:'patient', pid:'p_demoA', tab:'screen'}"] + \
                        [f"{{name:'visit', pid:'p_demoA', vid:'v_demo_now', step:{i}}}" for i in range(1, 7)]:
                pg.evaluate(f'go({view})'); pg.wait_for_timeout(120)
            pg.evaluate('ACT.newP()'); pg.wait_for_timeout(120)     # màn hình BN mới phải mở qua ACT (cần S.newP)
            b.close()
    finally:
        srv.terminate()
    assert not errs, f'Lỗi JavaScript: {errs}'
    print('OK – tất cả kiểm thử đạt')


if __name__ == '__main__':
    main()
