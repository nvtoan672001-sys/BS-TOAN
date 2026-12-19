'use strict';
// ================= TIỆN ÍCH =================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clone = o => JSON.parse(JSON.stringify(o));
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayISO = () => iso(new Date());
function parseISO(s){ const [y,m,d] = String(s).split('-').map(Number); return new Date(y, (m||1)-1, d||1); }
function addDays(s, n){ const d = parseISO(s); d.setDate(d.getDate() + Number(n)); return iso(d); }
function addMonths(s, n){ const d = parseISO(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + Number(n)); const last = new Date(d.getFullYear(), d.getMonth()+1, 0).getDate(); d.setDate(Math.min(day, last)); return iso(d); }
function daysBetween(a, b){ return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
function fmtDate(s){ if(!s) return ''; const [y,m,d] = s.split('-'); return `${d}/${m}/${y}`; }
function num(v){ if(v === '' || v == null) return null; if(typeof v === 'number') return isNaN(v) ? null : v; const n = parseFloat(String(v).replace(/\s/g,'').replace(',', '.')); return isNaN(n) ? null : n; }
const fmtN = (x, d = 0) => x == null || isNaN(x) ? '—' : Number(x).toLocaleString('vi-VN', {maximumFractionDigits: d, minimumFractionDigits: 0});
const money = x => fmtN(Math.round(x || 0)) + ' đ';
function frac(x){ x = num(x); if(!x) return ''; const w = Math.floor(x), r = +(x - w).toFixed(2); const f = {0.25:'¼', 0.5:'½', 0.75:'¾'}[r]; if(f) return (w ? w : '') + f; return fmtN(x, 2); }
function relDays(s){ const n = daysBetween(todayISO(), s); if(n === 0) return 'hôm nay'; if(n === 1) return 'ngày mai'; if(n === -1) return 'hôm qua'; return n > 0 ? `còn ${n} ngày` : `quá ${-n} ngày`; }

// ================= LƯU TRỮ =================
// Chế độ chính 'dir': dữ liệu là các file trong một thư mục trên máy (File System Access API – Chrome/Edge).
// Chế độ dự phòng 'idb'/'ls': lưu trong trình duyệt. IndexedDB luôn được dùng để nhớ "liên kết tới thư mục".
const IDB = {
  db: null, mode: 'idb',
  async init(){
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('ho-so-benh-nhan', 1);
        r.onupgradeneeded = () => { const db = r.result; for(const s of ['patients','drugs','templates','files','kv']) if(!db.objectStoreNames.contains(s)) db.createObjectStore(s, {keyPath:'id'}); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    } catch(e){ console.warn('IndexedDB lỗi, dùng localStorage', e); this.mode = 'ls'; }
    try { if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e){}
  },
  _ls(store){ try { return JSON.parse(localStorage.getItem('hsbn_' + store) || '[]'); } catch(e){ return []; } },
  _lsw(store, arr){ localStorage.setItem('hsbn_' + store, JSON.stringify(arr)); },
  _req(store, mode, fn){ return new Promise((res, rej) => { const tx = this.db.transaction(store, mode); const r = fn(tx.objectStore(store)); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); },
  async all(store){ if(this.mode === 'ls') return this._ls(store); return this._req(store, 'readonly', s => s.getAll()); },
  async get(store, id){ if(this.mode === 'ls') return this._ls(store).find(x => x.id === id); return this._req(store, 'readonly', s => s.get(id)); },
  async put(store, obj){ if(this.mode === 'ls'){ const a = this._ls(store).filter(x => x.id !== obj.id); a.push(obj); this._lsw(store, a); return; } return this._req(store, 'readwrite', s => s.put(obj)); },
  async putMany(store, arr){ if(this.mode === 'ls'){ const ids = new Set(arr.map(x=>x.id)); const a = this._ls(store).filter(x => !ids.has(x.id)).concat(arr); this._lsw(store, a); return; } return this._req(store, 'readwrite', s => { arr.forEach(o => s.put(o)); }); },
  async del(store, id){ if(this.mode === 'ls'){ this._lsw(store, this._ls(store).filter(x => x.id !== id)); return; } return this._req(store, 'readwrite', s => s.delete(id)); },
  async clear(store){ if(this.mode === 'ls'){ this._lsw(store, []); return; } return this._req(store, 'readwrite', s => s.clear()); },
};

const DIR_DATA = 'du-lieu';
const COLL_FILE = {drugs: 'danh-muc-thuoc.json', templates: 'mau-tu-van.json', kv: 'cai-dat.json'};
const LOCAL_KV = new Set(['fh', 'dirh', 'pref', 'mirror', 'pendsync']);   // chỉ lưu trong trình duyệt (liên kết thư mục, tuỳ chọn, trạng thái bản sao)
const MIRROR_STORES = ['patients', 'drugs', 'templates'];   // bản sao trong trình duyệt để mở app ngay khi chưa có quyền thư mục
const README_TXT = `THƯ MỤC DỮ LIỆU – HỒ SƠ BỆNH NHÂN
==================================
benh-nhan\\       mỗi bệnh nhân một file .json (thông tin, tiền sử, các lượt khám, đơn thuốc)
tep-dinh-kem\\    ảnh, PDF kết quả xét nghiệm / siêu âm / nội soi đã đính kèm
danh-muc-thuoc.json   danh mục thuốc (giá, liều, cảnh báo)
mau-tu-van.json       mẫu chế độ ăn, vận động, PHCN, YHCT, tâm lý…
cai-dat.json          thông tin phòng khám in trên phiếu
sao-luu\\         bản sao lưu tự động mỗi ngày (giữ 60 ngày gần nhất)
da-xoa\\          hồ sơ / file đã xoá trong app được chuyển vào đây, không mất hẳn

LƯU Ý
- Không sửa, đổi tên file trong lúc app đang mở.
- Sao chép cả thư mục này sang USB / ổ khác định kỳ để phòng hỏng máy.
- Đây là dữ liệu sức khoẻ cá nhân: giữ máy có mật khẩu, không chia sẻ thư mục.
`;
const slugName = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'benh-nhan';
const safeFile = s => String(s || 'file').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 80) || 'file';
const dataUrlToBlob = async u => (await fetch(u)).blob();
const blobToDataUrl = b => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => rej(fr.error); fr.readAsDataURL(b); });
const tsName = () => { const d = new Date(); return iso(d) + '_' + pad(d.getHours()) + 'h' + pad(d.getMinutes()) + 'm' + pad(d.getSeconds()); };

function makeDirStore(root){
  const D = {
    root, data: null, pdir: null, fdir: null, name: root.name,
    cache: {patients: new Map(), drugs: new Map(), templates: new Map(), kv: new Map()},
    pfile: new Map(),   // id bệnh nhân -> tên file
    ffile: new Map(),   // id tệp đính kèm -> tên file
    fpend: new Map(),   // tệp đính kèm chưa ghi được -> blob
    dirty: new Set(), q: new Map(), err: null,
    async open(){
      this.data = root.name === DIR_DATA ? root : await root.getDirectoryHandle(DIR_DATA, {create: true});
      this.pdir = await this.data.getDirectoryHandle('benh-nhan', {create: true});
      this.fdir = await this.data.getDirectoryHandle('tep-dinh-kem', {create: true});
      for await (const [n, h] of this.pdir.entries()){
        if(h.kind !== 'file' || !n.endsWith('.json')) continue;
        try { const p = JSON.parse(await (await h.getFile()).text()); if(p && p.id){ this.cache.patients.set(p.id, p); this.pfile.set(p.id, n); } } catch(e){ console.warn('Bỏ qua file hỏng', n, e); }
      }
      for(const [s, fn] of Object.entries(COLL_FILE)){
        try { const fh = await this.data.getFileHandle(fn); const arr = JSON.parse(await (await fh.getFile()).text()); for(const o of (Array.isArray(arr) ? arr : [])) if(o && o.id) this.cache[s].set(o.id, o); } catch(e){ if(e.name !== 'NotFoundError') console.warn('Không đọc được', fn, e); }
      }
      for await (const [n, h] of this.fdir.entries()) if(h.kind === 'file'){ const i = n.indexOf('__'); if(i > 0) this.ffile.set(n.slice(0, i), n); }
      try { await this.data.getFileHandle('DOC-TRUOC.txt'); } catch(e){ try { await this._write(this.data, 'DOC-TRUOC.txt', () => '﻿' + README_TXT.replace(/\n/g, '\r\n')); } catch(_){} }
      return this;
    },
    hasData(){ return this.cache.kv.has('settings'); },
    async _write(dir, name, make){
      const key = dir.name + '/' + name, prev = this.q.get(key) || Promise.resolve();
      const p = prev.catch(() => {}).then(async () => { const fh = await dir.getFileHandle(name, {create: true}); const w = await fh.createWritable(); try { await w.write(await make()); await w.close(); } catch(e){ try { await w.abort(); } catch(_){} throw e; } });
      this.q.set(key, p);
      try { await p; } finally { if(this.q.get(key) === p) this.q.delete(key); }
    },
    async _trash(dir, name){
      try {
        const f = await (await dir.getFileHandle(name)).getFile();
        const tr = await (await this.data.getDirectoryHandle('da-xoa', {create: true})).getDirectoryHandle(dir.name, {create: true});
        await this._write(tr, tsName() + '_' + name, () => f);
        await dir.removeEntry(name);
      } catch(e){ if(e.name !== 'NotFoundError') throw e; }
    },
    async _do(key, fn){ try { await fn(); this.dirty.delete(key); if(!this.dirty.size) this.err = null; } catch(e){ this.dirty.add(key); this.err = e; if(typeof onStoreError === 'function') onStoreError(e); throw e; } },
    _writeP(id){ return this._do('p:' + id, async () => {
      const p = this.cache.patients.get(id); if(!p) return;
      const fn = slugName(p.name) + '_' + String(p.code || id).replace(/[^\w-]/g, '') + '_' + id.replace(/[^\w-]/g, '') + '.json', old = this.pfile.get(id);
      await this._write(this.pdir, fn, () => JSON.stringify(p, null, 1));
      this.pfile.set(id, fn);
      if(old && old !== fn) try { await this.pdir.removeEntry(old); } catch(e){}
    }); },
    _writeC(s){ return this._do('c:' + s, () => this._write(this.data, COLL_FILE[s], () => JSON.stringify([...this.cache[s].values()], null, 1))); },
    _writeF(id){ return this._do('f:' + id, async () => {
      const it = this.fpend.get(id); if(!it) return;
      const fn = id + '__' + safeFile(it.name), old = this.ffile.get(id);
      await this._write(this.fdir, fn, () => it.blob);
      this.ffile.set(id, fn); this.fpend.delete(id);
      if(old && old !== fn) try { await this.fdir.removeEntry(old); } catch(e){}
    }); },
    async all(s){
      if(s === 'files'){ const out = []; for(const id of this.ffile.keys()){ const f = await this.get('files', id); if(f) out.push(f); } return out; }
      return [...this.cache[s].values()];
    },
    async get(s, id){
      if(s !== 'files') return this.cache[s].get(id);
      const pend = this.fpend.get(id); if(pend) return {id, name: pend.name, type: pend.blob.type, size: pend.blob.size, data: await blobToDataUrl(pend.blob)};
      const fn = this.ffile.get(id); if(!fn) return undefined;
      const f = await (await this.fdir.getFileHandle(fn)).getFile();
      return {id, name: fn.slice(fn.indexOf('__') + 2), type: f.type, size: f.size, data: await blobToDataUrl(f)};
    },
    async put(s, o){ return this.putMany(s, [o]); },
    async putMany(s, arr){
      if(!arr.length) return;
      if(s === 'patients'){ for(const p of arr){ this.cache.patients.set(p.id, p); await this._writeP(p.id); } return; }
      if(s === 'files'){ for(const f of arr){ const blob = f.blob || await dataUrlToBlob(f.data); this.fpend.set(f.id, {name: f.name, blob: f.type && !blob.type ? new Blob([blob], {type: f.type}) : blob}); await this._writeF(f.id); } return; }
      for(const o of arr) this.cache[s].set(o.id, o);
      await this._writeC(s);
    },
    async del(s, id){
      if(s === 'patients'){ this.cache.patients.delete(id); const fn = this.pfile.get(id); this.pfile.delete(id); this.dirty.delete('p:' + id); if(fn) await this._trash(this.pdir, fn); return; }
      if(s === 'files'){ this.fpend.delete(id); this.dirty.delete('f:' + id); const fn = this.ffile.get(id); this.ffile.delete(id); if(fn) await this._trash(this.fdir, fn); return; }
      this.cache[s].delete(id); await this._writeC(s);
    },
    async clear(s){
      if(s === 'patients'){ for(const id of [...this.cache.patients.keys()]) await this.del('patients', id); return; }
      if(s === 'files'){ for(const id of [...this.ffile.keys(), ...this.fpend.keys()]) await this.del('files', id); return; }
      this.cache[s].clear(); await this._writeC(s);
    },
    async retry(){ for(const k of [...this.dirty]){ const [t, x] = [k.slice(0, 1), k.slice(2)]; if(t === 'p') await this._writeP(x); else if(t === 'c') await this._writeC(x); else if(t === 'f') await this._writeF(x); } },
    async backup(snap, keep = 60){
      const dir = await this.data.getDirectoryHandle('sao-luu', {create: true}), fn = 'sao-luu-' + todayISO() + '.json';
      await this._write(dir, fn, () => JSON.stringify(snap));
      const names = []; for await (const [n, h] of dir.entries()) if(h.kind === 'file' && /^sao-luu-\d{4}-\d\d-\d\d\.json$/.test(n)) names.push(n);
      names.sort(); for(const n of names.slice(0, Math.max(0, names.length - keep))) try { await dir.removeEntry(n); } catch(e){}
    },
  };
  return D.open();
}

async function dirPerm(h, ask){
  if(typeof h.queryPermission !== 'function') return true;
  const o = {mode: 'readwrite'};
  if(await h.queryPermission(o) === 'granted') return true;
  if(!ask) return false;
  const r = dirPerm.last = await h.requestPermission(o);
  if(r === 'granted' || await h.queryPermission(o) === 'granted') return true;
  // Một số trình duyệt nhân Chromium (vd. Cốc Cốc, mở bằng file://) trả về khác 'granted' dù đã bấm Cho phép -> thử ghi thật
  return canWrite(h);
}
async function canWrite(h){
  const fn = '.kiem-tra-quyen';
  try { const d = h.name === DIR_DATA ? h : await h.getDirectoryHandle(DIR_DATA, {create: true}); const w = await (await d.getFileHandle(fn, {create: true})).createWritable(); await w.write('ok'); await w.close(); await d.removeEntry(fn); return true; }
  catch(e){ console.warn('Không ghi thử được vào thư mục', e); dirPerm.err = e; return false; }
}

// Bản sao + hàng chờ: ở chế độ 'dir', mọi thay đổi (trừ tệp đính kèm) được chép thêm vào IndexedDB.
// Lần mở sau nếu trình duyệt chưa cấp quyền thư mục, app chạy ngay trên bản sao ('pend' != null), ghi tạm vào IndexedDB
// và nhớ khoá đã đổi trong kv 'pendsync'; khi bác sĩ bấm để cấp quyền thì syncPending() đẩy các thay đổi đó vào thư mục.
const Store = {
  mode: 'idb', dir: null, pend: null,
  get canDir(){ return typeof window.showDirectoryPicker === 'function' && IDB.mode === 'idb'; },
  get dirName(){ return this.dir ? this.dir.name + (this.dir.root === this.dir.data ? '' : '\\' + DIR_DATA) : ''; },
  async init(){ await IDB.init(); this.mode = IDB.mode; },
  _b(s, id){ return this.mode === 'dir' && !(s === 'kv' && LOCAL_KV.has(id)) ? this.dir : IDB; },
  _local(s, id){ return s === 'kv' && LOCAL_KV.has(id); },
  _mir(s, id, fn){ if(this.mode === 'dir' && s !== 'files' && !this._local(s, id)) fn().catch(e => console.warn('Không cập nhật được bản sao trong trình duyệt', e)); },
  _mark(s, id, op){ if(!this.pend || this._local(s, id)) return; this.pend.set(s + '\t' + id, op); IDB.put('kv', {id: 'pendsync', items: [...this.pend]}).catch(e => console.warn(e)); },
  all(s){ return this._b(s).all(s); },
  get(s, id){ return this._b(s, id).get(s, id); },
  async put(s, o){ this._mark(s, o.id, 'put'); await this._b(s, o.id).put(s, o); this._mir(s, o.id, () => IDB.put(s, o)); },
  async putMany(s, a){ a.forEach(o => this._mark(s, o.id, 'put')); await this._b(s).putMany(s, a); this._mir(s, null, () => IDB.putMany(s, a)); },
  async del(s, id){ this._mark(s, id, 'del'); await this._b(s, id).del(s, id); this._mir(s, id, () => IDB.del(s, id)); },
  async clear(s){ if(this.pend) (await this.all(s)).forEach(o => this._mark(s, o.id, 'del')); await this._b(s).clear(s); this._mir(s, null, () => IDB.clear(s)); },
  local: IDB,
  async useDir(d){ this.dir = d; this.mode = 'dir'; },
  // Chép toàn bộ dữ liệu thư mục sang IndexedDB (gọi mỗi lần mở thư mục thành công)
  async mirrorAll(){
    const d = this.dir; if(!d) return;
    for(const s of MIRROR_STORES){ await IDB.clear(s); await IDB.putMany(s, await d.all(s)); }
    const st = await d.get('kv', 'settings'); if(st) await IDB.put('kv', st);
    await IDB.clear('files');   // tệp đính kèm không giữ bản sao (đã đẩy hết vào thư mục)
    await IDB.put('kv', {id: 'mirror', name: d.root.name, at: new Date().toISOString()});
  },
  // Đẩy các thay đổi làm trong lúc chưa kết nối thư mục vào thư mục d
  async syncPending(d){
    const items = [...(this.pend || new Map())];
    for(const [k, op] of items){
      const i = k.indexOf('\t'), s = k.slice(0, i), id = k.slice(i + 1);
      if(op === 'del') await d.del(s, id);
      else { const o = await IDB.get(s, id); if(o) await d.put(s, o); }
    }
    return items.length;
  },
  async copyAll(src, dst){   // src/dst: IDB hoặc dir store
    for(const s of ['drugs', 'templates', 'patients', 'files']) await dst.putMany(s, await src.all(s));
    const st = await src.get('kv', 'settings'); if(st) await dst.put('kv', st);
  },
};

// ================= TRẠNG THÁI =================
const S = {
  patients: [], drugs: [], tpls: [], settings: {},
  view: {name: 'home'}, q: '', modal: null, editDrug: null, editTpl: null, newP: null, cmp: null,
  dq: '', mq: '', dfq: '', dg: '', fileHandle: null, fileNeedsPerm: false, gate: null, storeErr: null, otherTab: false,
};
const curP = () => S.patients.find(p => p.id === S.view.pid);
const curV = () => { const p = curP(); return p && p.visits.find(v => v.id === S.view.vid); };
const drugById = id => S.drugs.find(d => d.id === id);

// ================= Y KHOA: TÍNH TOÁN =================
function ageOf(p, at){
  at = at || todayISO();
  if(p.dob){ const [y,m,d] = p.dob.split('-').map(Number); const [Y,M,D] = at.split('-').map(Number); let a = Y - y; if(M < m || (M === m && D < d)) a--; return a; }
  if(num(p.birthYear)) return Number(at.slice(0,4)) - num(p.birthYear);
  return null;
}
const bmiOf = (w, h) => (num(w) && num(h)) ? num(w) / Math.pow(num(h) / 100, 2) : null;
function bmiClass(b){ if(b == null) return ''; if(b < 18.5) return 'Thiếu cân'; if(b < 23) return 'Bình thường'; if(b < 25) return 'Thừa cân'; if(b < 30) return 'Béo phì độ I'; return 'Béo phì độ II'; }
// CKD-EPI 2021 (không dùng hệ số chủng tộc)
function egfrCKDEPI(cr, age, sex){ const scr = cr / 88.4, f = sex === 'Nữ', k = f ? 0.7 : 0.9, a = f ? -0.241 : -0.302; return 142 * Math.pow(Math.min(scr/k, 1), a) * Math.pow(Math.max(scr/k, 1), -1.2) * Math.pow(0.9938, age) * (f ? 1.012 : 1); }
function crclCG(cr, age, w, sex){ const scr = cr / 88.4; return (140 - age) * w / (72 * scr) * (sex === 'Nữ' ? 0.85 : 1); }
const EGFR_LABEL = {G1: 'bình thường hoặc cao', G2: 'giảm nhẹ', G3a: 'giảm nhẹ – vừa', G3b: 'giảm vừa – nặng', G4: 'giảm nặng', G5: 'suy thận'};   // KDIGO
function ckdStage(e){ if(e == null) return ''; if(e >= 90) return 'G1'; if(e >= 60) return 'G2'; if(e >= 45) return 'G3a'; if(e >= 30) return 'G3b'; if(e >= 15) return 'G4'; return 'G5'; }
// Phân độ huyết áp phòng khám người trưởng thành — VNHA 2026 Bảng 3.2 (hai chỉ số khác mức → lấy mức cao hơn; không áp dụng cho thai phụ).
// ≥ 180 và/hoặc ≥ 110: đánh giá ngay tổn thương cơ quan đích cấp (Bảng 3.1).
function bpClass(s, d){ s = num(s); d = num(d); if(!s || !d) return '';
  const urg = s >= 180 || d >= 110 ? ' — ≥ 180/110: đánh giá ngay tổn thương cơ quan đích' : '';
  if(s >= 160 || d >= 100) return 'Tăng huyết áp độ 2' + (d < 90 ? ' (tâm thu đơn độc)' : '') + urg;
  if(s >= 140 || d >= 90) return 'Tăng huyết áp độ 1' + (s >= 140 && d < 90 ? ' (tâm thu đơn độc)' : '');
  if(s >= 130 || d >= 80) return 'Tiền tăng huyết áp';
  if(s >= 120) return 'Huyết áp bình thường cao';
  return 'Huyết áp bình thường'; }

function renalOf(p){
  const c = [];
  const rm = p.renalManual || {};
  if(num(rm.egfr) || num(rm.creat)) c.push({creat: num(rm.creat), egfrManual: num(rm.egfr), date: rm.date || '0000-00-00', src: 'Nhập tay'});
  for(const v of p.visits || []) for(const o of v.orders || []) if(o.key === 'creat' && num(o.value)) c.push({creat: num(o.value), date: v.date, src: (v.kind === 'old' ? 'Hồ sơ cũ ' : 'Lượt khám ') + fmtDate(v.date)});
  if(!c.length) return null;
  c.sort((a, b) => b.date.localeCompare(a.date));
  const r = c[0], a = ageOf(p, r.date === '0000-00-00' ? todayISO() : r.date), w = num(p.weight);
  let egfr = r.egfrManual, crcl = null;
  if(egfr == null && r.creat && a != null && p.sex) egfr = Math.round(egfrCKDEPI(r.creat, a, p.sex));
  if(r.creat && a != null && w && p.sex) crcl = Math.round(crclCG(r.creat, a, w, p.sex));
  return {...r, egfr, crcl, stage: ckdStage(egfr)};
}
function egfrFromOrder(p, v, o){ const a = ageOf(p, v.date); if(!num(o.value) || a == null || !p.sex) return null; return Math.round(egfrCKDEPI(num(o.value), a, p.sex)); }

const IMPLY = {vka:['anticoag'], doac:['anticoag'], acei:['raas'], arb:['raas'], clopidogrel:['antiplatelet'], aspirin:['antiplatelet'], ppi_2c19:['ppi'], ssri:['serotonergic','hyponat'], snri:['serotonergic','hyponat'], bzd:['cns_dep'], carbamazepine:['inducer','hyponat'], sulfonylurea:['antidiabetic'], metformin:['antidiabetic'], simvastatin:['statin','statin_3a4'], statin_3a4:['statin'], sucralfate:['polyvalent'], antacid:['polyvalent'], iron:['polyvalent']};
function expandTags(tags){ const s = new Set(tags || []); let added = true; while(added){ added = false; for(const t of [...s]) for(const x of IMPLY[t] || []) if(!s.has(x)){ s.add(x); added = true; } } return s; }
const MED_GROUPS = ['vka','doac','antiplatelet','nsaid','corticoid','ssri','acei','arb','diuretic','k_sparing','statin','metformin','sulfonylurea','beta_blocker','digoxin','amiodarone','levothyroxine','bzd'];

function resolveMed(m){
  const d = m.drugId ? drugById(m.drugId) : null;
  if(d) return {name: d.n + (m.dose ? ' – ' + m.dose : ''), short: d.n, tags: expandTags(d.tags), drug: d, cls: d.cls};
  if(!m.text) return null;
  const t = norm(m.text); let tags = [];
  const hit = S.drugs.find(x => { const h = norm((x.hc || '').split(',')[0]); return h.length > 3 && t.includes(h); });
  if(hit) tags = hit.tags.slice();
  if(m.grp) tags.push(m.grp);
  return {name: m.text + (m.dose ? ' – ' + m.dose : ''), short: m.text, tags: expandTags(tags), drug: hit || null, cls: hit ? hit.cls : null};
}

const DX_KEYWORDS = [['viem da day','peptic'],['loet da day','peptic'],['loet ta trang','peptic'],['xuat huyet tieu hoa','gi_bleed'],['tang huyet ap','htn'],['dai thao duong','diabetes'],['suy than','ckd'],['benh than man','ckd'],['suy tim','heart_failure'],['gut','gout'],['thoai hoa khop','oa'],['luong cuc','bipolar'],['sa sut tri tue','dementia'],['alzheimer','dementia'],['parkinson','parkinson'],['nghien ruou','alcohol_heavy'],['lo au','depression'],['xo gan','liver'],['benh gan man','liver'],['suy gan','liver'],['dong kinh','epilepsy'],['chan an tam than','anorexia'],['an vo do tam than','bulimia'],['mat ngu','insomnia'],['ha huyet ap tu the','orthostatic'],['roi loan tien dinh','vestibular'],['benh mach ngoai bien','pad'],['benh dong mach ngoai bien','pad'],['benh dong mach chi duoi','pad'],['suy dinh duong','malnutrition']];
function ctxOf(p, v){
  const a = ageOf(p, v ? v.date : null);
  const conds = new Set(p.conds || []);
  if(v && v.dx){
    dxCodes(v).forEach(c => { const it = ICD.find(x => x[0] === c); if(it) it[2].forEach(k => conds.add(k)); });
    const t = ' ' + norm((v.dx.main || '') + ' ' + (v.dx.secondary || '')) + ' ';
    DX_KEYWORDS.forEach(([kw, k]) => { if(t.includes(kw)) conds.add(k); });
  }
  if(a != null && a >= 65) conds.add('elderly');
  if(a != null && a < 18) conds.add('child');
  const alc = p.risk && p.risk.alcohol; if(alc === 'some' || alc === 'heavy') conds.add('alcohol'); if(alc === 'heavy') conds.add('alcohol_heavy');
  const bmi = bmiOf(p.weight, p.height); if(bmi != null && bmi >= 23) conds.add('obese');
  if((p.activity || 'sedentary') === 'sedentary') conds.add('sedentary');
  if(v && qtcLong(p, v)) conds.add('qt_long');
  if(v && ((v.mental || {}).sx || []).includes('sex_ed')) conds.add('erectile_dysf');   // khám tâm thần tích rối loạn cương dương
  if(v && ((v.mental || {}).sx || []).includes('sex_pe')) conds.add('premature_ejac');  // khám tâm thần tích xuất tinh sớm
  if(v && ((v.mental || {}).sx || []).some(k => k.startsWith('sex_'))) conds.add('sexual_dysf');   // khám tâm thần có rối loạn chức năng tình dục
  if(conds.has('sexual_dysf') && p.sex === 'Nữ') conds.add('sexual_dysf_f');   // điện tim mô tả QTc dài → cảnh báo mọi thuốc kéo dài QT
  const renal = renalOf(p);
  const longMeds = (p.meds || []).map(resolveMed).filter(Boolean);
  const longTags = new Set(); longMeds.forEach(m => m.tags.forEach(t => longTags.add(t)));
  return {age: a, sex: p.sex, conds, renal, egfr: renal ? renal.egfr : null, longMeds, longTags, allergies: p.allergies || [], allergyText: p.allergyText || '', bmi};
}
// Rubella và thai kỳ: ghi chú chỉ bác sĩ thấy ở bước 3 (bác sĩ soạn 2026-12-07, tách khỏi lời dặn in 2026-12-08) — nữ, chẩn đoán B06.x, O35.3 hoặc O98.5
const RUBELLA_PREG_NOTE = 'Rubella ở phụ nữ mang thai (chỉ bác sĩ thấy, không in): 3 tháng đầu đình chỉ thai khi đã chẩn đoán xác định; 13–18 tuần nguy cơ cao, chọc ối xét nghiệm, dương tính thì đình chỉ, âm tính tiếp tục theo dõi; > 18 tuần – nguy cơ thấp, theo dõi thai kỳ bình thường.';
function rubellaPregNote(p, v){ return p && v && p.sex !== 'Nam' && dxCodes(v).some(c => /^(B06|O35\.3|O98\.5)/.test(c)) ? RUBELLA_PREG_NOTE : ''; }
// Tự tích "Nhập viện" (bác sĩ đặt 2026-11-09): bệnh sử ghi ý tưởng tự hại, tự gây thương tích, tự sát, kích động (bỏ câu phủ định cách ≤ 4 từ) — ưu tiên hơn chuyển tuyến
// Phủ định chỉ xét trong cùng một câu (cắt ở . ; ! ? xuống dòng) — "Không sốt. Tiêu chảy 3 lần" vẫn tính có tiêu chảy (ca giả lập ngày 3, 2026-12-09).
// saysNotNeg (tự sát, nhập viện, sốt…) cắt thêm ở dấu phẩy: "Không muốn sống, ý tưởng tự sát" trước đây bị coi là phủ định → không tự tích nhập viện.
// Tiền sử liệt kê "Không (có) tiền sử / bệnh / mắc A, B, C hay D" — "hay / hoặc" đóng danh sách nên MỌI mục là phủ định; chèn "khong" trước từng mục (2026-12-17, ca giả lập T3N2-1:
// "không tiền sử …, bệnh gan, động kinh hay rối loạn tâm thần" từng bị đọc là có động kinh → chặn nhầm citicolin). An toàn: không có "hay / hoặc" đóng danh sách, mục có chữ thời gian /
// điều trị / đối lập (từ nhỏ, đang, năm, nhưng…), "hay" nghĩa là thường (hay lên cơn), hoặc danh sách có từ khoá tự sát / tự hại → để nguyên, vẫn tính là CÓ.
const HX_ITEM = '(?: (?!(?:nhung|tuy|song|co(?! tim| xuong)|bi|con|thi|lai|ma(?! tuy)|va|tu|dang|da(?! day| lieu)|nam|thang|tuan|ngay|nay|hien|dieu|uong|dung|cach|sau|khong|chua|hay|hoac)\\b)[a-z0-9/()-]+){1,6}';
const HX_LIST = new RegExp('\\b((?:khong|chua)(?: (?:co|tung|ghi nhan|phat hien)){0,2} (?:tien su|mac|benh))((?:' + HX_ITEM + ' ,)+' + HX_ITEM + ' (?:hay|hoac))(?= (?!(?:len con|tai phat|bi|gap|dau|met|quen|kho|cau|lo|khoc|co giat|nga)\\b)[a-z])', 'g');
const _hxMemo = new Map();
function expandHx(text){
  const t0 = String(text || ''); let r = _hxMemo.get(t0); if(r != null) return r;
  r = /,/.test(t0) ? norm(t0).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?, ?/g, ' , ').replace(HX_LIST, (m, a, b) => /\b(tu sat|tu tu|tu hai|muon chet|muon song|thuong tich)\b/.test(m) ? m : a + b.replace(/ ,/g, ' , khong')) : t0;
  if(_hxMemo.size > 200) _hxMemo.clear(); _hxMemo.set(t0, r); return r;
}
// Phủ định qua liệt kê kết thúc bằng "hay / hoặc" (2026-12-12, ca giả lập tuần 2 ngày 1): "không hoang tưởng, ảo giác hay ý nghĩ tự sát" = không có tự sát.
// Chỉ khi ngay trước từ khoá là "hay / hoặc" (cho phép chen "ý nghĩ / ý tưởng / hành vi"); mỗi mục ≤ 4 từ, không qua từ đối lập. "Không muốn sống, ý tưởng tự sát",
// "…, hay nghĩ đến tự sát" (hay = thường), "không còn thiết sống hay ý nghĩ tự sát" vẫn tính là CÓ.
const NEG_CLIST = /\b(khong|ko|chua|phu nhan)\b(\s+(co|bi))?((\s+(?!(?:nhung|tuy|song|co|bi|con|thi|lai|ma|nen|va|hay|hoac)\b)\w+){1,4}\s+,)*(\s+(?!(?:nhung|tuy|song|co|bi|con|thi|lai|ma|nen|va|hay|hoac)\b)\w+){1,4}\s+(hay|hoac)(\s+(y nghi|y tuong|hanh vi))?\s*$/;
// "từ hai (tuần nay)", "từ từ" bỏ dấu thành "tu hai", "tu tu" → từng bị đọc nhầm là tự hại / tự tử, tự tích nhập viện và chặn TCA (2026-12-16).
// Chỉ thay khi chữ gốc đúng là "từ hai" / "từ từ" (dấu huyền); "tự hại", "tự tử", chữ gõ không dấu hoặc sai dấu vẫn tính là CÓ (an toàn).
const maskTu = text => String(text || '').normalize('NFC').replace(/(?<!\p{L})từ[^\S\r\n]+hai(?!\p{L})/giu, 'từ 2').replace(/(?<!\p{L})từ[^\S\r\n]+từ(?!\p{L})/giu, 'dần dần');
const negSentencesC = text => expandHx(maskTu(text)).split(/[.;!?\r\n]+/).map(s => ' ' + norm(s).replace(/,/g, ' , ').replace(/[^a-z0-9,]+/g, ' ') + ' ');
function saysNotNeg(text, kw){
  return negSentencesC(text).some(t => {
    let i = t.indexOf(' ' + kw + ' ');
    while(i >= 0){
      const b = t.slice(0, i), seg = b.slice(b.lastIndexOf(',') + 1);
      if(!/\b(khong|ko|chua|het|phu nhan)\b(\s+\w+){0,4}\s*$/.test(seg.slice(-40)) && !NEG_CLIST.test(b.slice(-160))) return true;
      i = t.indexOf(' ' + kw + ' ', i + 1);
    }
    return false;
  });
}
// Sốt → tự chọn cận lâm sàng (bác sĩ đặt 2026-11-29): lý do khám hoặc bệnh sử có "sốt" (bỏ câu phủ định, bỏ "sốt ruột")
const FEVER_LABS = ['ctm', 'na', 'k', 'cl', 'ure', 'ast', 'alt', 'creat', 'crp', 'rt_covid', 'rt_flu', 'xq_nguc'];   // + X-quang ngực thẳng (bác sĩ bổ sung 2026-11-29)
function feverText(v){ const f = s => saysNotNeg(norm(s || '').replace(/sot ruot/g, ' '), 'sot'); return !!v && (f(v.reason) || f(v.hpi)); }
// Bệnh sử ghi tự hại / tự sát (không phủ định) — dùng cho tự tích nhập viện và ngừng tự kê thuốc tâm thần (autoSertraline, bác sĩ đặt 2026-12-16)
// Bác sĩ đặt thêm 2026-12-16: cả khi bệnh sử ghi "muốn chết", "không (còn) muốn sống", hoặc khám tâm thần tích ô dep_suicide.
// "không muốn sống chung / riêng / với chồng, mẹ…" là chuyện chỗ ở → không tính (trừ "sống chung với bệnh / cơn đau…"); chữ gõ không dấu vẫn tính là CÓ (an toàn)
const maskSong = t => String(t || '').normalize('NFC').replace(/(muốn\s+)sống(?=\s+(?:chung(?!\s+với\s+(?:căn\s+)?(?:bệnh|đau|cơn|nỗi))|riêng|(?:với|cùng)\s+(?:chồng|vợ|bố|mẹ|cha|ba|má|con|gia đình|nhà|anh|chị|em|ông|bà|bạn|người))(?!\p{L}))/giu, '$1ở');
function selfHarmReasons(v){
  const h = maskSong((v && v.hpi) || '');
  const r = [['tu hai', 'ý tưởng tự hại'], ['tu gay thuong tich', 'tự gây thương tích'], ['tu sat', 'tự sát'], ['tu tu', 'tự sát'], ['muon chet', 'muốn chết'], ['khong muon song', 'không muốn sống'], ['khong con muon song', 'không muốn sống']].filter(([k]) => saysNotNeg(h, k)).map(([, l]) => l);
  if((((v && v.mental) || {}).sx || []).includes('dep_suicide')) r.push('khám tâm thần tích ý tưởng / hành vi tự sát');
  return [...new Set(r)];
}
// Sảng (bác sĩ đặt 2026-12-17): chẩn đoán chính / phụ F05.x, F10.4x, hoặc bảng kiểm đủ tiêu chuẩn F05.x / F10.4x (psyDx) → nhập viện. Mới nghi, chưa đủ tiêu chuẩn → chỉ cảnh báo "Nghi sảng" như cũ
const DELIRIUM_ICD = /^(F05|F10\.4)/i;
function deliriumAdmitReasons(v, p){
  const c = dxCodes(v).find(x => DELIRIUM_ICD.test(x)); if(c) return [`chẩn đoán sảng (${c})`];
  if(!p || !v || !(((v.mental || {}).sx) || []).includes('del_cons')) return [];
  const s = psyDx(p, v).sugs.find(x => x.ok && DELIRIUM_ICD.test(x.code)); return s ? [`đủ tiêu chuẩn sảng (${s.code})`] : [];
}
function admitReasons(v, p){
  const hpi = (v && v.hpi) || '';
  const out = selfHarmReasons(v).concat(saysNotNeg(hpi, 'kich dong') ? ['kích động'] : [], deliriumAdmitReasons(v, p));
  // Chán ăn tâm thần (bác sĩ đặt 2026-11-09; F50.0, F50.1 hoặc chẩn đoán ghi "chán ăn tâm thần"): chỉ cần một dấu hiệu
  if(p && v && ctxOf(p, v).conds.has('anorexia')){
    const ctx = ctxOf(p, v), vt = v.vitals || {}, pulse = num(vt.pulse), sbp = num(vt.sbp), temp = num(vt.temp), fat = num(p.bodyFat), bmi = bmiOf(num(vt.weight) || p.weight, num(vt.height) || p.height);
    const a = [];
    if(pulse != null && pulse < 50) a.push(`mạch ${fmtN(pulse)} lần/phút (< 50)`);
    if(sbp != null && sbp < 90) a.push(`HA tâm thu ${fmtN(sbp)} mmHg (< 90)`);
    const ecg = ((v.orders || []).find(o => o.key === 'ecg') || {}).value || '';
    if(ctx.conds.has('af') || [hpi, examText(v), p.condNote, ecg].some(t => ['roi loan nhip', 'rung nhi', 'ngoai tam thu'].some(k => saysNotNeg(t, k)))) a.push('rối loạn nhịp tim');
    if(temp != null && temp < 35.6) a.push(`nhiệt độ ${fmtN(temp, 1)} °C (< 35,6)`);
    if(bmi != null && bmi < 15) a.push(`BMI ${fmtN(bmi, 1)} (< 15)`);
    if(fat != null && fat < 10) a.push(`body fat ${fmtN(fat, 1)}% (< 10)`);
    if(saysNotNeg(hpi, 'tu choi an')) a.push('từ chối ăn');
    if(a.length) out.push('chán ăn tâm thần kèm ' + a.join(', '));
  }
  // Ăn vô độ tâm thần (bác sĩ đặt 2026-11-09; F50.2, F50.3 hoặc chẩn đoán ghi "ăn vô độ tâm thần"): chỉ cần một dấu hiệu
  if(p && v && ctxOf(p, v).conds.has('bulimia')){
    const vt = v.vitals || {}, temp = num(vt.temp), ord = k => { const o = (v.orders || []).find(x => x.key === k); return o ? num(o.value) : null; }, ka = ord('k'), cl = ord('cl');
    const a = [];
    if(ka != null && ka < 3.2) a.push(`kali ${fmtN(ka, 1)} mmol/L (< 3,2)`);
    if(cl != null && cl < 88) a.push(`clo ${fmtN(cl)} mmol/L (< 88)`);
    const ecg = ((v.orders || []).find(o => o.key === 'ecg') || {}).value || '';
    if(ctxOf(p, v).conds.has('af') || [hpi, examText(v), p.condNote, ecg].some(t => ['roi loan nhip', 'rung nhi', 'ngoai tam thu'].some(k => saysNotNeg(t, k)))) a.push('rối loạn nhịp tim');
    if(temp != null && temp < 35.6) a.push(`nhiệt độ ${fmtN(temp, 1)} °C (< 35,6)`);
    if(/ngất/i.test(hpi) && saysNotNeg(hpi, 'ngat')) a.push('ngất');
    if(saysNotNeg(hpi, 'non lien tuc')) a.push('nôn liên tục');
    if(saysNotNeg(hpi, 'non mau') || saysNotNeg(hpi, 'non ra mau')) a.push('nôn máu');
    if(a.length) out.push('ăn vô độ tâm thần kèm ' + a.join(', '));
  }
  if(p && v) out.push(...fluAdmitReasons(p, v), ...dengueAdmitReasons(p, v));
  return out.filter((l, i, x) => x.indexOf(l) === i);
}
// Cúm / COVID-19 → nhập viện (bác sĩ đặt 2026-11-29): chẩn đoán chính / phụ J09, J10.x, J11.x, U07.1, U07.2 VÀ có một trong: thở nhanh theo tuổi,
// SpO₂ ≤ 95%, tiền sử đẻ non / bệnh phổi mạn – hen / bệnh tim / bệnh thận mạn / đái tháo đường / xơ gan, BMI > 25 hoặc < 19 (chỉ tính ở người ≥ 18 tuổi)
// Sốt xuất huyết Dengue không có dấu hiệu cảnh báo (A97.0, chính / phụ) → nhập viện (bác sĩ đặt 2026-11-30) khi có một trong: BMI > 23, mang thai, ≥ 60 tuổi,
// nhũ nhi (< 12 tháng), tiền sử ghi "hen / COPD kém kiểm soát", đái tháo đường (ô bệnh nền hoặc chữ tiền sử)
function dengueAdmitReasons(p, v){
  if(dxCodes(v).some(c => /^A97\.1$/i.test(c))) return ['sốt xuất huyết Dengue có dấu hiệu cảnh báo (A97.1)'];   // bác sĩ đặt 2026-11-30
  if(!dxCodes(v).some(c => /^A97\.0$/i.test(c))) return [];
  const out = [], vt = v.vitals || {}, age = ageOf(p, v.date), mo = ageMonthsOf(p, v.date), note = p.condNote || '';
  const b = bmiOf(num(vt.weight) ?? num(p.weight), num(vt.height) ?? num(p.height));
  if(b != null && b > 23) out.push(`BMI ${fmtN(b, 1)} (> 23)`);
  if(pregnancyReason(p, v)) out.push('mang thai');
  if(age != null && age >= 60) out.push(`${age} tuổi (≥ 60)`);
  if(mo != null && mo < 12) out.push('nhũ nhi');
  if(/\b(hen|copd)( copd)? kem kiem soat/.test(' ' + norm(note).replace(/[^a-z0-9]+/g, ' ') + ' ')) out.push('hen / COPD kém kiểm soát');
  if((p.conds || []).includes('diabetes') || saysNotNeg(note, 'dai thao duong')) out.push('đái tháo đường');
  return out.length ? ['sốt xuất huyết Dengue kèm ' + out.join(', ')] : [];
}
function ageMonthsOf(p, at){
  if(p.dob){ const [y, m, d] = p.dob.split('-').map(Number), [Y, M, D] = (at || todayISO()).split('-').map(Number); return (Y - y) * 12 + (M - m) - (D < d ? 1 : 0); }
  const a = ageOf(p, at); return a == null ? null : a * 12;
}
function rrFastLimit(p, at){
  const mo = ageMonthsOf(p, at); if(mo == null) return 22;
  return mo < 2 ? 60 : mo < 12 ? 50 : mo < 72 ? 40 : mo < 156 ? 25 : 22;   // < 2 th; 2–11 th; 1–5 tuổi; 6–12 tuổi; > 12 tuổi
}
function fluAdmitReasons(p, v){
  if(!dxCodes(v).some(c => /^(J09|J1[01]|U07\.[12])/i.test(c))) return [];
  const out = [], vt = v.vitals || {}, rr = num(vt.rr), spo2 = num(vt.spo2), lim = rrFastLimit(p, v.date), age = ageOf(p, v.date);
  if(rr != null && rr > lim) out.push(`thở nhanh ${fmtN(rr)} lần/phút (> ${lim})`);
  if(spo2 != null && spo2 <= 95) out.push(`SpO₂ ${fmtN(spo2)}%`);
  const cs = ctxOf(p, v).conds, note = p.condNote || '', say = k => saysNotNeg(note, k);
  const H = [['đẻ non', say('de non') || say('sinh non')], ['bệnh phổi mạn / hen', cs.has('asthma') || cs.has('copd') || say('benh phoi man') || say('hen') || say('copd')],
    ['bệnh tim', ['cvd', 'heart_failure', 'af'].some(k => cs.has(k)) || say('benh tim')], ['bệnh thận mạn', cs.has('ckd') || say('benh than man') || say('suy than')],
    ['đái tháo đường', cs.has('diabetes') || say('dai thao duong')], ['xơ gan', say('xo gan') || /^K74/i.test(dxCodes(v).join(' '))]].filter(x => x[1]).map(x => x[0]);
  if(H.length) out.push('tiền sử ' + H.join(', '));
  const b = bmiOf(num(vt.weight) ?? num(p.weight), num(vt.height) ?? num(p.height));
  if(b != null && (age ?? 0) >= 18 && (b > 25 || b < 19)) out.push(`BMI ${fmtN(b, 1)}`);
  return out.length ? ['cúm / COVID-19 kèm ' + out.join(', ')] : [];
}
// Tự tích "Chuyển tuyến" (bác sĩ đặt 2026-11-07): có khám tâm thần (tích bất kỳ mục nào) VÀ
// bệnh sử ghi tự sát / tự hại / bạo lực / gây hại người khác / kích động nặng / không ăn uống, HOẶC
// khám lâm sàng ghi suy kiệt / dấu hiệu mất nước (+) / rối loạn định hướng, HOẶC tích bất kỳ mục loạn thần (nhóm 'psy')
// Toàn bộ chữ khám lâm sàng: các ô theo cơ quan (v.examSys, EXAM_FORM) + ô ghi thêm (v.exam) — dùng cho mọi quy tắc đọc phần khám
function examText(v){
  const s = (v && v.examSys) || {};
  return EXAM_FORM.filter(x => x[0] === 'f' && String(s[x[1]] || '').trim()).map(x => `${x[2]}: ${String(s[x[1]]).trim()}`).concat((v && v.exam) ? [v.exam] : []).join('. ');
}
// Sởi → chuyển tuyến (bác sĩ đặt 2026-11-30): mã B05.x (chính / phụ) VÀ có một trong: < 12 tháng tuổi; tiền sử / bệnh sử ghi "chưa tiêm (vắc xin / phòng) sởi";
// BMI < 19 (chỉ người ≥ 18 tuổi); mang thai; SpO₂ < 94%; bệnh sử bỏ bú, bỏ ăn; khám đục giác mạc, loét miệng, rít thanh quản
// Đau ngực nghi hội chứng vành cấp (2026-12-13, ca giả lập tuần 2 ngày 2; nguồn PGV-034): ESC 2023 ACS — điện tim 12 chuyển đạo < 10 phút, troponin hs ngay (I-B);
// bác sĩ tuyến cơ sở kích hoạt cấp cứu; phụ lục: X-quang ngực để chẩn đoán phân biệt. Tự tích "chuyển tuyến" khi có đặc điểm cấp hoặc yếu tố nguy cơ.
function chestPain(v){ const t = ((v && v.reason) || '') + ' . ' + ((v && v.hpi) || ''); return saysNotNeg(t, 'dau nguc') || saysNotNeg(t, 'tuc nguc'); }
function chestPainReferReasons(p, v){
  if(!v || !chestPain(v)) return [];
  const t = ' ' + norm(((v.reason) || '') + ' ' + (v.hpi || '')).replace(/[^a-z0-9]+/g, ' ') + ' ', ctx = ctxOf(p, v), age = ageOf(p, v.date || todayISO());
  const feat = ['dot ngot', 'du doi', 'lan ra', 'lan len', 'lan xuong', 'lan sang', 'de ep', 'bop nghet', 'va mo hoi', 'kho tho', 'gang suc'].filter(k => t.includes(' ' + k + ' '));
  const risk = [((p.risk || {}).smoke || 'never') !== 'never' ? 'hút thuốc' : '', ...['htn', 'diabetes', 'dyslipid', 'cvd', 'heart_failure'].filter(k => ctx.conds.has(k)).map(condLabel), age != null && age >= 40 ? `${age} tuổi` : ''].filter(Boolean);
  return feat.length || risk.length ? ['đau ngực — loại trừ hội chứng vành cấp (ESC 2023)' + (risk.length ? ': ' + risk.join(', ') : '')] : [];
}
// Cường giáp / rối loạn chức năng tuyến giáp (2026-12-14; nguồn PGV-120): chữ tiền sử / bệnh sử / chẩn đoán, ICD E05 / E03 / E02, TSH mới nhất ngoài 0,4–4
// kèm FT4 vượt giới hạn trên (cường giáp). Trả về mô tả hoặc ''.
function thyroidState(p, v){
  const t = (p.condNote || '') + ' . ' + ((v && v.hpi) || '') + ' . ' + ((v && v.dx && v.dx.main) || ''), codes = v ? dxCodes(v) : [];
  const hyperTxt = ['cuong giap', 'nhiem doc giap', 'basedow', 'benh graves'].some(k => saysNotNeg(t, k)) || codes.some(c => /^E05/i.test(c));
  const hypoTxt = ['suy giap'].some(k => saysNotNeg(t, k)) || codes.some(c => /^E0[23]/i.test(c));
  const ts = latestOrder(p, v, 'tsh'), f4 = latestOrder(p, v, 'ft4'), tv = ts ? num(ts.o.value) : null, fv = f4 ? num(f4.o.value) : null;
  const fUp = f4 ? (num(String(f4.o.ref || '').split(/[–-]/)[1]) ?? 22) : 22, fLo = f4 ? (num(String(f4.o.ref || '').split(/[–-]/)[0]) ?? 12) : 12;
  const hyperLab = tv != null && tv < 0.4 && fv != null && fv > fUp, hypoLab = tv != null && tv > 4 && (fv == null || fv < fLo);
  return {hyper: hyperTxt || hyperLab, any: hyperTxt || hyperLab || hypoTxt || hypoLab, why: [hyperTxt ? 'ghi cường giáp' : '', hyperLab ? `TSH ${fmtN(tv)}, FT4 ${fmtN(fv)}` : '', hypoTxt ? 'ghi suy giáp' : '', hypoLab ? `TSH ${fmtN(tv)}` : ''].filter(Boolean).join(', ')};
}
function measlesReferReasons(p, v){
  if(!v || !dxCodes(v).some(c => /^B05/i.test(c))) return [];
  const r = [], vt = v.vitals || {}, mo = ageMonthsOf(p, v.date), age = ageOf(p, v.date), hpi = v.hpi || '', ex = examText(v);
  if(mo != null && mo < 12) r.push(`${mo} tháng tuổi (< 12 tháng)`);
  if([p.condNote, hpi, p.social].some(t => /chua (duoc )?tiem (vac ?xin |vaccin |phong |mui )?soi/.test(norm(t || '')))) r.push('chưa tiêm vắc xin sởi');
  const b = bmiOf(num(vt.weight) ?? num(p.weight), num(vt.height) ?? num(p.height));
  if(b != null && (age ?? 0) >= 18 && b < 19) r.push(`BMI ${fmtN(b, 1)} (< 19)`);
  const pr = pregnancyReason(p, v); if(pr) r.push('mang thai');
  const spo2 = num(vt.spo2); if(spo2 != null && spo2 < 94) r.push(`SpO₂ ${fmtN(spo2)}% (< 94)`);
  [['bo bu', 'bỏ bú'], ['bo an', 'bỏ ăn']].forEach(([k, t]) => { if(saysNotNeg(hpi, k)) r.push('bệnh sử: ' + t); });
  [['duc giac mac', 'đục giác mạc'], ['loet mieng', 'loét miệng'], ['rit thanh quan', 'rít thanh quản']].forEach(([k, t]) => { if(saysNotNeg(ex, k)) r.push('khám: ' + t); });
  return r.length ? ['sởi kèm ' + r.join(', ')] : [];
}
// Sa sút trí tuệ cần chuyên khoa sâu → tự tích "Chuyển tuyến" (bác sĩ đặt 2026-12-19, câu hỏi 27; ca T3N5-3, T3N6-2):
// Huntington — ô dem_hd, mã F02.2 / G10, hoặc ghi chữ "Huntington" (xét nghiệm gen, quản lý đa chuyên khoa);
// não úng thuỷ áp lực bình thường — ghi chữ "não úng thuỷ / NPH", mã G91.2, hoặc sa sút trí tuệ kèm rối loạn dáng đi + tiểu không tự chủ (tam chứng Hakim; cần ngoại thần kinh: rút dịch não tuỷ, dẫn lưu).
function dementiaReferReasons(p, v){
  if(!v) return [];
  const sx = (v.mental || {}).sx || [], codes = dxCodes(v), r = [];
  const txt = [p.condNote, v.reason, v.hpi, (v.dx || {}).main, (v.dx || {}).secondary].filter(Boolean).join('. ');
  const all = txt + '. ' + examText(v), say = k => saysNotNeg(all, k);
  if(sx.includes('dem_hd') || codes.some(c => /^(F02\.2|G10)/i.test(c)) || say('huntington')) r.push('sa sút trí tuệ trong bệnh Huntington — cần chuyên khoa sâu (xét nghiệm gen)');
  const dem = sx.some(k => /^dem_/.test(k)) || codes.some(c => /^F0[0-3]/i.test(c)) || ((p.conds || []).includes('dementia'));
  const gait = ['dang di le', 'di le', 'roi loan dang di', 'dang di bat thuong', 'dang di khong vung', 'buoc ngan', 'di lai kho khan', 'kho di lai', 'roi loan di lai'].some(say);   // không dùng "dáng đi" trơn: bỏ dấu trùng "đang đi"
  const urine = ['tieu khong tu chu', 'tieu khong kiem soat', 'son tieu', 'dai dam', 'tieu dam'].some(say);
  if(['ung thuy', 'ung thuy ap luc', 'nph'].some(say) || codes.some(c => /^G91\.2/i.test(c))) r.push('não úng thuỷ áp lực bình thường — cần ngoại thần kinh (rút dịch não tuỷ, dẫn lưu)');
  else if(dem && gait && urine) r.push('nghi não úng thuỷ áp lực bình thường (sa sút trí tuệ + rối loạn dáng đi + tiểu không tự chủ) — cần ngoại thần kinh đánh giá');
  return r;
}
// Sốt xuất huyết Dengue có dấu hiệu cảnh báo (bác sĩ đặt 2026-11-30): chẩn đoán A90 / A91 / A97.0 / A97.9 (chính hoặc phụ) VÀ một trong:
// bệnh sử đau bụng, chảy máu chân răng / mũi, nôn ra máu, phân đen / có máu, ra máu âm đạo, tiểu máu, tiểu ít; khám gan to;
// X-quang / siêu âm có tràn dịch màng phổi / màng bụng; AST hoặc ALT ≥ 400 U/L (lượt khám này) → lý do để tự đổi sang A97.1
const DENGUE_WARN_DX = /^(A90|A91|A97\.[09])$/i;
function dengueWarnReasons(p, v){
  if(!v || !dxCodes(v).some(c => DENGUE_WARN_DX.test(c))) return [];
  const r = [], hpi = v.hpi || '', ex = examText(v), say = k => saysNotNeg(hpi, k);
  [['dau bung', 'đau bụng'], ['chay mau chan rang', 'chảy máu chân răng'], ['chay mau mui', 'chảy máu mũi'], ['chay mau cam', 'chảy máu mũi'], ['non ra mau', 'nôn ra máu'], ['non mau', 'nôn ra máu'],
   ['phan den', 'phân đen'], ['phan co mau', 'phân có máu'], ['ra mau am dao', 'ra máu âm đạo'], ['tieu mau', 'tiểu máu'], ['tieu it', 'tiểu ít']]
    .forEach(([k, t]) => { if(say(k) && !r.includes('bệnh sử: ' + t)) r.push('bệnh sử: ' + t); });
  if(saysNotNeg(ex, 'gan to')) r.push('khám: gan to');
  const img = (v.orders || []).filter(o => o.type === 't' && /^(xq_|sa_|ct_)/.test(o.key)).map(o => o.value || '').join('. ');
  [['tran dich mang phoi', 'tràn dịch màng phổi'], ['tran dich mang bung', 'tràn dịch màng bụng']].forEach(([k, t]) => { if(saysNotNeg(img, k)) r.push('hình ảnh: ' + t); });
  ['ast', 'alt'].forEach(k => { const o = (v.orders || []).find(x => x.key === k), n = o ? num(o.value) : null; if(n != null && n >= 400) r.push(`${k.toUpperCase()} ${fmtN(n)} U/L (≥ 400)`); });
  return r;
}
function referReasons(p, v){
  const sx = ((v && v.mental) || {}).sx || [];
  if(!sx.length) return [];
  const r = [], hpi = v.hpi || '', ex = examText(v);
  // phủ định: dùng chung saysNotNeg (cách ≤ 4 từ, cắt câu / dấu phẩy, liệt kê "không A, B hay ý nghĩ tự sát" — 2026-12-12)
  const say = (txt, kw) => saysNotNeg(txt, kw);
  const H = [['tu sat', 'tự sát'], ['tu tu', 'tự sát'], ['tu hai', 'tự hại'], ['bao luc', 'bạo lực'], ['gay hai nguoi khac', 'gây hại người khác'], ['kich dong nang', 'kích động nặng'], ['khong an uong', 'không ăn uống']];
  H.forEach(([k, t]) => { if(say(hpi, k) && !r.includes('bệnh sử: ' + t)) r.push('bệnh sử: ' + t); });
  if(say(ex, 'suy kiet')) r.push('khám: suy kiệt');
  const exN = ' ' + norm(ex) + ' ';
  if(say(ex, 'mat nuoc') && !/mat nuoc\s*(\(\s*-\s*\)|-|am tinh|khong)/.test(exN)) r.push('khám: dấu hiệu mất nước (+)');
  if(say(ex, 'roi loan dinh huong')) r.push('khám: rối loạn định hướng');
  const psy = (MENTAL_SX.find(g => g.g === 'psy') || {items: []}).items.filter(([k]) => sx.includes(k)).map(([, l]) => l.toLowerCase());
  if(psy.length) r.push('loạn thần: ' + psy.join(', '));
  return r;
}
function condLabel(k){ const c = CONDS.find(x => x.k === k); return c ? c.t : (COND_EXTRA[k] || k); }

// ================= KIỂM TRA ĐƠN THUỐC =================
function drugChecks(d, ctx){
  const out = [], tags = expandTags(d.tags);
  const push = (lv, kind, m) => out.push({lv, kind, title: d.n, m});
  for(const k of ctx.allergies){ const def = ALLERGY.find(a => a.k === k); if(!def) continue; let best = 0; for(const t of tags) best = Math.max(best, def.hit[t] || 0); if(best) push(best, 'Dị ứng', best === 3 ? `Bệnh nhân dị ứng ${def.t}.` : `Bệnh nhân dị ứng ${def.t} — có thể dị ứng chéo, thận trọng.`); }
  if(ctx.allergyText){ const hay = norm(d.n + ' ' + d.hc); norm(ctx.allergyText).split(/[,;\n]+/).map(s => s.trim()).filter(s => s.length >= 4).forEach(tok => { if(hay.includes(tok)) push(3, 'Dị ứng', `Bệnh nhân có ghi nhận dị ứng: "${tok}".`); }); }
  if(ctx.egfr != null && d.renal && d.renal.length){ const r = d.renal.filter(x => num(x.lt) && ctx.egfr < num(x.lt)).sort((a, b) => num(a.lt) - num(b.lt))[0]; if(r) push(num(r.lv) || 2, 'Chức năng thận', `eGFR ≈ ${fmtN(ctx.egfr)}${ctx.renal && ctx.renal.crcl ? ` (CrCl ≈ ${fmtN(ctx.renal.crcl)})` : ''}: ${r.m}`); }
  else if(ctx.egfr == null && ctx.conds.has('ckd') && d.renal && d.renal.some(x => x.lv >= 2)) push(1, 'Chức năng thận', 'Bệnh nhân có bệnh thận nhưng chưa có creatinin/eGFR — cần đánh giá để chỉnh liều.');
  if(ctx.conds.has('liver') && d.hep && d.hep.m) push(num(d.hep.lv) || 2, 'Chức năng gan', d.hep.m);
  if(ctx.conds.has('elderly') && d.old && d.old.m) push(num(d.old.lv) || 1, 'Người cao tuổi', d.old.m);
  if(ctx.conds.has('pregnant')) push(d.preg && d.preg.m ? (num(d.preg.lv) || 2) : 1, 'Thai kỳ', d.preg && d.preg.m ? d.preg.m : 'Chưa có thông tin dùng khi mang thai trong danh mục — cần kiểm tra.');
  if(ctx.conds.has('breastfeeding')) push(d.lact && d.lact.m ? (num(d.lact.lv) || 1) : 1, 'Cho con bú', d.lact && d.lact.m ? d.lact.m : 'Chưa có thông tin dùng khi cho con bú trong danh mục — cần kiểm tra.');
  if(ctx.conds.has('child')) push(2, 'Trẻ em', 'Liều trong danh mục là liều người lớn — kiểm tra liều theo tuổi/cân nặng.');
  for(const [k, w] of Object.entries(d.cond || {})) if(ctx.conds.has(k) && w && w.m) out.push({lv: num(w.lv) || 2, kind: 'Bệnh kèm', title: `${d.n} — ${condLabel(k)}`, m: w.m});
  return out;
}

// ---- Quy tắc phòng khám của BS. Toàn cho SSRI/SNRI (bác sĩ đặt 2026-10-24) ----
// KHÔNG cho kê SSRI/SNRI khi: (1) khám tâm thần có rối loạn chức năng tình dục (hoặc chẩn đoán F52.x);
// (2) bệnh sử / lý do khám có buồn nôn, tiêu chảy; (3) thuốc dài hạn có NSAID, kháng đông, chống kết tập tiểu cầu
// (kể cả aspirin), cường giao cảm (kể cả salbutamol).
// Có tiền sử rối loạn lưỡng cực → chỉ CẢNH BÁO (Stahl: thận trọng nếu không kèm thuốc chỉnh khí sắc).
const isSsriSnri = d => !!d && (expandTags(d.tags).has('ssri') || expandTags(d.tags).has('snri') || ['SSRI', 'SNRI'].includes(d.cls));
const LONG_KW = {
  nsaid: ['ibuprofen', 'diclofenac', 'meloxicam', 'celecoxib', 'etoricoxib', 'naproxen', 'piroxicam', 'ketoprofen', 'indomethacin', 'aceclofenac', 'nimesulid'],
  anticoag: ['warfarin', 'acenocoumarol', 'sintrom', 'rivaroxaban', 'apixaban', 'dabigatran', 'edoxaban', 'heparin', 'enoxaparin', 'fondaparinux'],
  antiplatelet: ['aspirin', 'acetylsalicylic', 'clopidogrel', 'ticagrelor', 'prasugrel', 'cilostazol', 'dipyridamol'],
  sympathomimetic: ['pseudoephedrin', 'phenylephrin', 'ephedrin', 'epinephrin', 'adrenalin', 'noradrenalin', 'norepinephrin', 'methylphenidat', 'amphetamin', 'midodrin', 'salbutamol'],
};
const LONG_KW_LABEL = {nsaid: 'NSAID', anticoag: 'thuốc kháng đông', antiplatelet: 'thuốc chống kết tập tiểu cầu (kể cả aspirin)', sympathomimetic: 'thuốc cường giao cảm'};
// Có nhắc tới triệu chứng nhưng KHÔNG đứng sau từ phủ định gần đó ("không buồn nôn", "chưa tiêu chảy")
// Phủ định lan qua liệt kê "hay / hoặc" trong cùng câu, ≤ 6 từ, không qua từ đối lập: "không buồn nôn hay tiêu chảy" = không có tiêu chảy
// (ca giả lập ngày 3, 2026-12-09; PGV-012 — Claude thu hẹp bản sửa của Antigravity: không lan qua dấu phẩy / "và" cho an toàn)
const NEG_NEAR = /\b(khong|ko|chua|het)\b(\s+\w+){0,2}\s*$/, NEG_LIST = /\b(khong|ko|chua|het)(\s+(co|bi|con))?(\s+(?!(?:nhung|tuy|song|co|bi|con|thi|lai|ma)\b)\w+){1,5}\s+(hay|hoac)\s*$/;
// Phủ định ở mục TRƯỚC dấu phẩy không lan sang mục có số, "từ nhỏ", "đang", "đã", "điều trị", "nhiều", "hay lên cơn"…: "Không hút thuốc, động kinh từ nhỏ", "Không sốt, tiêu chảy 3 lần" = CÓ
// (2026-12-17 — trước đây bị đọc là không, có thể bỏ sót chống chỉ định). Liệt kê trần "Không sốt, nôn, tiêu chảy" vẫn là phủ định như cũ.
const POS_ITEM = /^(?!(?: [a-z]+){0,2} trong )(?: [a-z]+){0,2} (?:\d|tu (?:nho|be|khi|nam|thang|luc|hoi|may|lau)\b|dang\b|da\b(?! day| lieu)|dieu tri\b|nhieu\b|hay (?:len con|tai phat|bi|gap|dau|met|kho|co giat|nga)\b)/;
function mentionsSymptom(text, kw){
  return negSentencesC(text).some(t => {
    let i = t.indexOf(' ' + kw + ' ');
    while(i >= 0){
      const raw = t.slice(0, i), b = raw.replace(/ ,/g, ''), c = raw.lastIndexOf(','), near = NEG_NEAR.test(b.slice(-20));
      if(!near && !NEG_LIST.test(b.slice(-60))) return true;
      if(near && c >= 0 && !/\b(khong|ko|chua|het)\b/.test(raw.slice(c)) && POS_ITEM.test(t.slice(i + kw.length + 1).split(',')[0])) return true;
      i = t.indexOf(' ' + kw + ' ', i + 1);
    }
    return false;
  });
}
// Mã ICD của lượt khám: chẩn đoán chính (v.dx.icd) và chẩn đoán phụ (v.dx.icd2)
function dxCodes(v){ const d = (v && v.dx) || {}; return [d.icd, d.icd2].map(x => String(x || '').trim().split(' ')[0]).filter(Boolean); }
function ssriBlockReasons(p, v, ctx){
  ctx = ctx || ctxOf(p, v);
  const out = [], m = (v && v.mental) || {}, sx = m.sx || [];
  const sexItems = (MENTAL_SX.find(g => g.g === 'sex') || {items: []}).items.filter(([k]) => sx.includes(k)).map(([, l]) => l.toLowerCase());
  const icd = dxCodes(v).find(c => /^F52/.test(c)) || '';
  if(sexItems.length) out.push('khám tâm thần có rối loạn chức năng tình dục (' + sexItems.join(', ') + ')');
  else if(/^F52/.test(icd)) out.push('chẩn đoán rối loạn chức năng tình dục (' + icd.split(' ')[0] + ')');
  const gi = ['buon non', 'tieu chay', 'phan long'].filter(k => mentionsSymptom(((v && v.hpi) || '') + ' . ' + ((v && v.reason) || ''), k));
  if(gi.length) out.push('bệnh sử có ' + gi.map(k => ({'buon non': 'buồn nôn', 'tieu chay': 'tiêu chảy', 'phan long': 'phân lỏng'})[k]).join(', '));
  for(const [tag, kws] of Object.entries(LONG_KW)){
    const hit = ctx.longMeds.filter(lm => lm.tags.has(tag) || kws.some(k => norm(lm.name).includes(k))).map(lm => lm.short);
    if(hit.length) out.push(`đang dùng dài hạn ${LONG_KW_LABEL[tag]} (${[...new Set(hit)].join(', ')})`);
  }
  return out;
}
// ---- QTc dài trên điện tim → không kê citalopram / escitalopram (bác sĩ đặt 2026-10-25) ----
const isCitalopram = d => !!d && norm(d.hc || '').includes('citalopram');   // gồm cả escitalopram
// Mô tả điện tim có "QT(c) dài / kéo dài" hoặc "kéo dài (khoảng) QT(c)", trừ câu phủ định "QTc không dài", "không kéo dài QT"
function qtcLongText(text){
  const t = ' ' + norm(text || '').replace(/[^a-z0-9]+/g, ' ') + ' ';
  const pos = /\bqtc?\s+(keo\s+)?dai\b|\bkeo\s+dai\s+(khoang\s+)?qtc?\b/;
  const neg = /\bqtc?\s+(khong|ko|chua)\s+(keo\s+)?dai\b|\b(khong|ko|chua)\s+(co\s+)?keo\s+dai\s+(khoang\s+)?qtc?\b/g;
  return pos.test(t.replace(neg, ' '));
}
// Kết quả điện tim mới nhất (lượt khám hiện tại trước, rồi các lượt cũ theo ngày gần nhất)
function latestEcg(p, v){
  const visits = [v].concat((p.visits || []).filter(x => x !== v).sort((a, b) => String(b.date).localeCompare(String(a.date)))).filter(Boolean);
  for(const x of visits){ const o = (x.orders || []).find(o => o.key === 'ecg' && String(o.value || '').trim()); if(o) return {text: String(o.value) + ' ' + (o.note || ''), date: x.date, current: x === v}; }
  return null;
}
function qtcLong(p, v){ const e = latestEcg(p, v); return e && qtcLongText(e.text) ? e : null; }
// "Block / blốc nhĩ thất", "block AV", "AV block", "BAV (độ I/II/III)" — bỏ câu phủ định "không block nhĩ thất"
function avBlockText(text){
  const t = ' ' + norm(text || '').replace(/[^a-z0-9]+/g, ' ') + ' ';
  const neg = /\b(khong|ko|chua)\s+(co\s+)?(block|bloc|blok)\s+(nhi\s+that|av)\b/g;
  return /\b(block|bloc|blok)\s+(nhi\s+that|av)\b|\bav\s+(block|bloc)\b|\bbav\b/.test(t.replace(neg, ' '));
}
function avBlock(p, v){ const e = latestEcg(p, v); return e && avBlockText(e.text) ? e : null; }
// ---- Agomelatin: không kê khi AST/ALT > 3 lần giới hạn trên, hoặc đơn có ciprofloxacin (bác sĩ đặt 2026-10-25; SmPC) ----
const isAgomelatine = d => !!d && norm(d.hc || '').includes('agomelatin');
const upperRef = (ref, fallback) => { const m = String(ref || '').match(/<\s*([\d.,]+)/); return m ? num(m[1]) : fallback; };
// Kết quả số mới nhất của một xét nghiệm (lượt khám hiện tại trước, rồi các lượt cũ gần nhất)
function latestOrder(p, v, key){
  const visits = [v].concat((p.visits || []).filter(x => x !== v).sort((a, b) => String(b.date).localeCompare(String(a.date)))).filter(Boolean);
  for(const x of visits){ const o = (x.orders || []).find(o => o.key === key && num(o.value) != null && String(o.value).trim() !== ''); if(o) return {o, date: x.date, current: x === v}; }
  return null;
}
// β-hCG mới nhất: {text, date, current, pos} — pos true (> 5 hoặc "dương tính"), false (≤ 5, "< 5", "âm tính"), null (không đọc được)
function bhcgLatest(p, v){
  const visits = [v].concat((p.visits || []).filter(x => x !== v).sort((a, b) => String(b.date).localeCompare(String(a.date)))).filter(Boolean);
  for(const x of visits){
    const o = (x.orders || []).find(o => o.key === 'bhcg' && String(o.value ?? '').trim() !== ''); if(!o) continue;
    const raw = String(o.value), t = norm(raw), n = num(raw);
    const pos = /duong tinh|\(\+\)|^\+$/.test(t) ? true : /am tinh|\(-\)|^-$/.test(t) || /^\s*</.test(raw) ? false : n != null ? n > 5 : null;
    return {text: typeof o.value === 'number' ? fmtN(o.value) + ' mIU/mL' : raw.trim(), date: x.date, current: x === v, pos};
  }
  return null;
}
function transaminaseHigh(p, v){
  const out = [];
  for(const k of ['ast', 'alt']){
    const r = latestOrder(p, v, k); if(!r) continue;
    const lab = LABS.find(l => l[1] === k), uln = upperRef(r.o.ref, upperRef(lab && lab[4], 40)), val = num(r.o.value);
    if(uln && val > 3 * uln) out.push(`${k.toUpperCase()} ${fmtN(val)} U/L (> 3 × ${fmtN(uln)}${r.current ? '' : ', ngày ' + fmtDate(r.date)})`);
  }
  return out;
}
function cyp1a2InhNames(p, v, ctx){
  const kw = ['ciprofloxacin', 'fluvoxamin'], hit = d => d && kw.some(k => norm((d.hc || '') + ' ' + (d.n || '')).includes(k));
  const rx = (v.rx || []).map(l => drugById(l.drugId)).filter(hit).map(d => d.n + ' (trong đơn)');
  const lg = (ctx || ctxOf(p, v)).longMeds.filter(m => hit(m.drug) || kw.some(k => norm(m.name).includes(k))).map(m => m.short + ' (dài hạn)');
  return [...new Set(rx.concat(lg))];
}
// Đang cho con bú: ô bệnh nền "Đang cho con bú", hoặc phần tiền sử ghi "(đang) cho con bú", "nuôi con bằng sữa mẹ" (bỏ câu phủ định)
function breastfeeding(p, v, ctx){
  if(p.sex === 'Nam') return false;
  if((ctx || ctxOf(p, v)).conds.has('breastfeeding')) return true;
  // bỏ "đã / từng / trước đây / ngừng / cai … cho con bú" (sửa 2026-11-02 do chặn nhầm)
  const t = (' ' + norm((p.condNote || '') + ' . ' + ((v && v.hpi) || '')).replace(/[^a-z0-9]+/g, ' ') + ' ')
    .replace(/\b(da|tung|truoc|truoc day|ngung|ngung|thoi|cai sua|da cai sua)( \w+){0,2} (cho con bu|cho bu|nuoi con bang sua me)\b/g, ' ');
  if(/\b(da cai sua|cai sua roi|thoi cho con bu|ngung cho con bu)\b/.test(t)) return false;
  return ['cho con bu', 'dang cho bu', 'nuoi con bang sua me'].some(k => mentionsSymptom(t, k));
}
// Đang mang thai: β-hCG mới nhất dương tính (> 5) trong 280 ngày gần đây, ô bệnh nền "Đang mang thai",
// hoặc tiền sử / bệnh sử ghi "mang thai", "có thai" (bỏ câu phủ định). Trả về mô tả lý do hoặc ''.
// Câu tiền sử / bệnh sử có nói ĐANG mang thai không. Bỏ (sửa 2026-11-02 do chặn nhầm):
// tiền sử sản khoa ("đã / từng / trước / lần … mang thai", "mang thai 2 lần", "PARA"), dự định / phòng tránh ("tránh, dự định, kế hoạch, muốn … mang thai"),
// "sau mang thai", và phủ định (mentionsSymptom bỏ "không / chưa / hết …").
function pregnancyText(p, v){
  let t = ' ' + norm((p.condNote || '') + ' . ' + ((v && v.hpi) || '') + ' . ' + ((v && v.reason) || '')).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const P = '(mang thai|co thai|co bau)';
  t = t.replace(new RegExp(`\\b(da|tung|truoc|lan|sau|tranh|phong tranh|du dinh|ke hoach|muon|chuan bi|neu)( \\w+){0,2} ${P}\\b`, 'g'), ' ')
       .replace(new RegExp(`\\b${P} \\d+ lan\\b`, 'g'), ' ');
  return ['mang thai', 'co thai', 'co bau'].some(k => mentionsSymptom(t, k));
}
// Đã kết thúc thai kỳ (sinh, sảy, phá thai) — để không lấy β-hCG dương tính cũ
function pregnancyEnded(p, v){
  const t = norm((p.condNote || '') + ' . ' + ((v && v.hpi) || '') + ' . ' + ((v && v.reason) || ''));
  return /\b(sau sinh|da sinh|sinh con|vua sinh|hau san|say thai|pha thai|dinh chi thai|nao hut thai|cho con bu|dang cho bu)\b/.test(t);
}
function pregnancyReason(p, v, ctx){
  if(p.sex === 'Nam') return '';
  if((ctx || ctxOf(p, v)).conds.has('pregnant')) return 'hồ sơ nền tích ô đang mang thai (hoặc chẩn đoán thai kỳ)';
  if(pregnancyText(p, v)) return 'tiền sử / bệnh sử ghi đang mang thai';
  const r = bhcgLatest(p, v);
  if(r && r.pos === true && (r.current || (v && v.date && r.date && daysBetween(r.date, v.date) <= 280 && !pregnancyEnded(p, v)))) return `β-hCG ${r.text}${r.current ? '' : ' (ngày ' + fmtDate(r.date) + ')'} > 5 mIU/mL`;
  return '';
}
// Rối loạn / lo ngại rối loạn tình dục: bệnh nền `sexual_dysf` (ô hồ sơ hoặc ICD F52.x), khám tâm thần nhóm `sex_*`,
// hoặc tiền sử / bệnh sử ghi các từ khoá (bỏ câu phủ định). Trả về mô tả lý do hoặc ''.
function sexualConcern(p, v, ctx){
  if((ctx || ctxOf(p, v)).conds.has('sexual_dysf')) return 'hồ sơ ghi rối loạn / lo ngại chức năng tình dục';
  const sx = ((v && v.mental && v.mental.sx) || []).filter(k => k.startsWith('sex_'));
  if(sx.length) return 'khám tâm thần có rối loạn chức năng tình dục';
  const t = (p.condNote || '') + ' . ' + ((v && v.hpi) || '') + ' . ' + ((v && v.reason) || '');
  const kw = ['roi loan tinh duc', 'roi loan chuc nang tinh duc', 'lo ngai tinh duc', 'roi loan cuong', 'xuat tinh som', 'giam ham muon', 'lanh cam', 'dau khi giao hop'];
  return kw.some(k => mentionsSymptom(t, k)) ? 'tiền sử / bệnh sử ghi rối loạn chức năng tình dục' : '';
}
// Fluoxetin (bác sĩ đặt 2026-10-26): buồn nôn, rối loạn tình dục, tiêu chảy, mất ngủ, tiền sử động kinh.
// Buồn nôn / tiêu chảy đã chặn chung SSRI (ssriBlockReasons) — ở đây chỉ thêm phần rộng hơn: lo ngại tình dục (sexualConcern),
// mất ngủ (ICD G47.0 / F51.0, chẩn đoán hoặc bệnh sử / tiền sử ghi "mất ngủ", "khó ngủ"), động kinh theo ICD / chữ (ô tích đã chặn mọi SSRI).
function fluoxBlockReasons(p, v, ctx){
  const C = (ctx || ctxOf(p, v)).conds, out = [];
  const s = sexualConcern(p, v, ctx); if(s) out.push(s);
  const t = ((v && v.hpi) || '') + ' . ' + ((v && v.reason) || '') + ' . ' + (p.condNote || '');
  if(C.has('insomnia') || ['mat ngu', 'kho ngu'].some(k => mentionsSymptom(t, k))) out.push('mất ngủ');
  if(C.has('epilepsy') && !(p.conds || []).includes('epilepsy')) out.push('tiền sử động kinh');
  // Bác sĩ đặt 2026-11-15: chẩn đoán xác định F32 / F33 + bệnh sử lo âu / cơn hoảng sợ (không phủ định); đang dùng statin (đơn hoặc thuốc dài hạn) — mọi chẩn đoán
  if(v && dxCodes(v).some(c => /^F3[23]/i.test(c))){
    const hx = [['lo au', 'lo âu'], ['hoang so', 'cơn hoảng sợ'], ['hoang loan', 'cơn hoảng sợ']].filter(([k]) => saysNotNeg(v.hpi || '', k)).map(x => x[1]);
    if(hx.length) out.push('trầm cảm kèm ' + [...new Set(hx)].join(', '));
  }
  const isSt = x => !!x && (norm(x.hc || '').includes('statin') || expandTags(x.tags || []).has('statin'));
  const st = ((v && v.rx) || []).map(l => drugById(l.drugId)).filter(isSt).map(x => x.n)
    .concat((ctx || ctxOf(p, v)).longMeds.filter(m => m.tags.has('statin') || isSt(m.drug) || norm(m.name || '').includes('statin')).map(m => (m.short || m.name) + ' (dài hạn)'));
  if(st.length) out.push('đang dùng statin (' + st.join(', ') + ')');
  return out;
}
// Đang hút thuốc lá (hồ sơ "Đang hút" hoặc tiền sử ghi "hút thuốc"; "đã bỏ" không tính) / béo phì (BMI ≥ 25, ICD E66, "béo phì")
function smokeObeseReasons(p, v){
  const out = [], r = p.risk || {}, note = norm((p.condNote || '') + ' . ' + (p.social || '')).replace(/\b(da|tung)\s+bo\s+(hut\s+)?thuoc(\s+la)?\b|\bbo\s+thuoc(\s+la)?\b/g, ' ');
  if(r.smoke === 'current' || (r.smoke !== 'former' && ['hut thuoc'].some(k => mentionsSymptom(note, k)))) out.push('đang hút thuốc lá');
  const vt = (v && v.vitals) || {}, b = bmiOf(num(vt.weight) || p.weight, num(vt.height) || p.height);
  const dxT = norm(((v && v.dx && (v.dx.main + ' ' + v.dx.secondary + ' ' + v.dx.icd + ' ' + (v.dx.icd2 || ''))) || '') + ' ' + (p.condNote || ''));
  if(b != null && b >= 25) out.push(`béo phì (BMI ${fmtN(b, 1)})`);
  else if(/\be66\b|beo phi/.test(dxT)) out.push('béo phì (ghi trong chẩn đoán / tiền sử)');
  return out;
}
// IMAO chống trầm cảm (không tính selegilin / rasagilin – ức chế MAO-B điều trị Parkinson)
const isMaoi = d => !!d && (/imao|maoi/.test(norm(d.cls || '')) || ['moclobemid', 'phenelzin', 'tranylcypromin', 'isocarboxazid'].some(k => norm(d.hc || '').includes(k)));
const MAOI_KW = ['imao', 'maoi', 'uc che mao', 'uc che monoamin oxidase', 'moclobemid', 'phenelzin', 'tranylcypromin', 'isocarboxazid'];
// Thuốc chống trầm cảm (SSRI, SNRI, TCA, IMAO, NaSSA, nhóm khác) — không tính ức chế MAO-B điều trị Parkinson
const isAntidep = d => !!d && (/chong tram cam|ssri|snri/.test(norm(d.cls || '')) || isMaoi(d) || isTca(d) || ['bupropion', 'agomelatin', 'vortioxetin', 'tianeptin', 'trazodon', 'mirtazapin', 'nefazodon'].some(k => norm(d.hc || '').includes(k)));
const TYPICAL_AP = ['haloperidol', 'chlorpromazin', 'clorpromazin', 'levomepromazin', 'fluphenazin', 'flufenazin', 'perphenazin', 'flupentixol', 'zuclopenthixol', 'sulpirid', 'thioridazin', 'trifluoperazin', 'pimozid'];
const isTca = d => !!d && (/3 vong|ba vong|tca/.test(norm(d.cls || '')) || ['amitriptylin', 'clomipramin', 'imipramin', 'nortriptylin', 'doxepin'].some(k => norm(d.hc || '').includes(k)));
const TCA_EPI_MAX = 150;   // mg/ngày — ngưỡng "liều cao" của TCA ở bệnh nhân động kinh (bác sĩ có thể đổi)
// Liều mg/ngày của một dòng đơn: (sáng + trưa + chiều + tối) × hàm lượng ghi trong tên thuốc ("… 25 mg")
function dailyMg(d, line){ const m = String(d.n || '').match(/(\d+(?:[.,]\d+)?)\s*mg/i); if(!m) return null; const per = num(m[1]); const n = ['s', 'tr', 'c', 't'].reduce((a, k) => a + (num(line[k]) || 0), 0); return per * n; }
// Mọi lý do chặn kê một thuốc theo quy tắc phòng khám (line: dòng đơn nếu đã có trong đơn — để xét liều)
// Benzodiazepin chỉ kê < 9 ngày (bác sĩ đặt 2026-11-09): tối đa 8 ngày mỗi đơn
const BZD_MAX_DAYS = 9;   // bác sĩ đổi 2026-11-15: không kê quá 9 ngày (trước: dưới 9 ngày, tối đa 8)
const isBzd = d => !!d && (d.cls === 'Benzodiazepin' || expandTags(d.tags).has('bzd'));
// Chặn kê cùng lúc (bác sĩ đặt 2026-11-09): cặp thuốc có quy tắc mức 3 (chống chỉ định / nguy cơ cao) và ít nhất một thuốc thuộc nhóm thần kinh – tâm thần
function pairBlockReasons(p, v, d){
  if(!d || !v) return [];
  const ctx = ctxOf(p, v), tA = expandTags(d.tags), out = [];
  const others = (v.rx || []).map(l => drugById(l.drugId)).filter(Boolean).map(x => ({name: x.n, tags: expandTags(x.tags), drug: x})).concat(ctx.longMeds.map(m => ({name: m.short, tags: m.tags, drug: m.drug})));
  for(const o of others){
    if(o.drug && (o.drug.id === d.id || norm(o.drug.hc) === norm(d.hc))) continue;
    if(d.g !== 'neuro' && !(o.drug && o.drug.g === 'neuro')) continue;
    for(const r of RULES){
      if(r.lv < 3 || (r.cond && !ctx.conds.has(r.cond))) continue;
      if(r.a === r.b ? (tA.has(r.a) && o.tags.has(r.a)) : ((tA.has(r.a) && o.tags.has(r.b)) || (tA.has(r.b) && o.tags.has(r.a)))) out.push(`${o.name}: ${r.m}`);
    }
  }
  return [...new Set(out)];
}
function drugBlockReasons(p, v, d, ctx, line){
  if(!d || !v) return [];
  const out = [];
  // Valproat: bệnh nhân NỮ chưa có kết quả β-hCG (trong 7 ngày gần nhất) hoặc β-hCG > 5 mIU/mL → không kê (bác sĩ đặt 2026-10-25)
  const H = norm(d.hc || '') + ' ' + norm(d.n || ''), C = (ctx || ctxOf(p, v)).conds;
  // Corticoid (toàn thân) + tiền sử viêm gan B, C → không kê (bác sĩ đặt 2026-12-18; arv.js: systemicCorticoid, hbvHistory, hcvHistory)
  if(systemicCorticoid(d)){ const hb = hbvHistory(p, v), hc = hcvHistory(p, v); if(hb || hc) out.push(`corticoid: tiền sử ${[hb && 'viêm gan B', hc && 'viêm gan C'].filter(Boolean).join(', ')} (bác sĩ đặt: không kê corticoid)`); }
  // Bệnh gan mạn / xơ gan → không kê agomelatin, duloxetin, valproat, nefazodon (bác sĩ đặt 2026-10-25; độc gan)
  if(C.has('liver')){ const k = ['agomelatin', 'duloxetin', 'valpro', 'nefazodon'].find(x => H.includes(x)); if(k) out.push('bệnh nền bệnh gan mạn / xơ gan (thuốc có độc tính gan hoặc chống chỉ định khi bệnh gan)'); }
  // Động kinh → không kê bupropion, clomipramin; thuốc chống trầm cảm 3 vòng liều cao (> TCA_EPI_MAX mg/ngày) (bác sĩ đặt 2026-10-25; hạ ngưỡng co giật)
  // Chán ăn tâm thần (ICD F50.0 / F50.1) → không kê TCA, IMAO, bupropion (bác sĩ đặt 2026-10-26; LEC9: TCA độc tính tim ở người suy dinh dưỡng, bupropion chống chỉ định vì tăng co giật)
  if(C.has('anorexia')){
    if(isTca(d)) out.push('chán ăn tâm thần (thuốc chống trầm cảm 3 vòng: độc tính trên tim ở người suy dinh dưỡng)');
    else if(H.includes('bupropion')) out.push('chán ăn tâm thần (bupropion chống chỉ định ở rối loạn ăn uống: tăng nguy cơ co giật)');
    else if(isMaoi(d)) out.push('chán ăn tâm thần (thuốc ức chế MAO – IMAO)');
  }
  // Ăn vô độ tâm thần (ICD F50.2 / F50.3) → không kê bupropion (bác sĩ đặt 2026-10-26; LEC9: chống chỉ định ở rối loạn ăn uống vì tăng co giật)
  if(C.has('bulimia') && H.includes('bupropion')) out.push('ăn vô độ tâm thần (bupropion chống chỉ định ở rối loạn ăn uống: tăng nguy cơ co giật)');
  // Olanzapin (bác sĩ đặt 2026-10-26): QT kéo dài (ô hồ sơ hoặc điện tim mô tả QTc dài) / hạ huyết áp tư thế (I95.1, chẩn đoán hoặc tiền sử / bệnh sử ghi)
  if(H.includes('olanzapin')){
    const r = [];
    if(C.has('qt_long')) r.push('QT kéo dài');
    if(C.has('orthostatic') || mentionsSymptom((p.condNote || '') + ' . ' + ((v && v.hpi) || '') + ' . ' + ((v && v.reason) || ''), 'ha huyet ap tu the')) r.push('hạ huyết áp tư thế');
    if(r.length) out.push('olanzapin: ' + r.join('; ') + ' (olanzapin có thể kéo dài QT, gây hạ huyết áp tư thế)');
  }
  if(H.includes('fluoxetin')){ const r = fluoxBlockReasons(p, v, ctx); if(r.length) out.push('fluoxetin: ' + r.join('; ') + ' (fluoxetin gây kích hoạt, mất ngủ, buồn nôn, rối loạn tình dục; hạ ngưỡng co giật)'); }
  // Tiền sử (ô "Tiền sử bệnh, phẫu thuật, nhập viện") ghi đang dùng rượu → không kê benzodiazepin (bác sĩ đặt 2026-10-27; ức chế hô hấp, lệ thuộc)
  if(d.cls === 'Benzodiazepin' || expandTags(d.tags).has('bzd')){
    const kw = ['dang su dung ruou', 'dang dung ruou', 'dang uong ruou', 'dang nghien ruou'];
    if(kw.some(k => mentionsSymptom(p.condNote || '', k))) out.push('tiền sử ghi đang sử dụng rượu (benzodiazepin + rượu: ức chế hô hấp, an thần quá mức, lệ thuộc)');
    else if(['some', 'heavy'].includes((p.risk || {}).alcohol)) out.push(`hồ sơ ghi có uống rượu bia (${p.risk.alcohol === 'heavy' ? 'thường xuyên, nhiều' : 'thỉnh thoảng'}) (benzodiazepin + rượu: ức chế hô hấp, an thần quá mức, lệ thuộc)`);
  }
  // Hydroxyzin (bác sĩ đặt 2026-11-15): tiền sử động kinh (ô hoặc chữ), QT dài (ô hoặc điện tim QTc dài); mang thai / β-hCG dương tính / cho con bú chặn ở quy tắc chung nhóm thần kinh
  if(norm(d.hc || '').includes('hydroxyzin')){
    const r = [], pcs = p.conds || [];
    if(pcs.includes('epilepsy') || mentionsSymptom(p.condNote || '', 'dong kinh')) r.push('tiền sử động kinh');
    if(pcs.includes('qt_long')) r.push('hồ sơ nền tích QT kéo dài'); else if(qtcLong(p, v)) r.push('điện tim ghi QTc dài');
    if(r.length) out.push('hydroxyzin: ' + r.join('; '));
  }
  // Etifoxin (Stresam; bác sĩ đặt 2026-11-15): tiền sử dị ứng etifoxin, đang dùng thuốc tránh thai hằng ngày (chữ tiền sử / thuốc dài hạn), xơ gan (ô hoặc chữ), eGFR < 60
  if(norm(d.hc || '').includes('etifoxin')){
    const r = [], note = p.condNote || '', say = k => mentionsSymptom(note, k), rn = renalOf(p);
    const alg = norm((p.allergyText || '') + ' . ' + note);
    if(['etifoxin', 'stresam'].some(k => alg.includes(k)) && (/di ung/.test(alg) || norm(p.allergyText || '').trim())) r.push('tiền sử dị ứng etifoxin');
    const OC = ['tranh thai', 'thuoc ngua thai', 'ethinyl', 'levonorgestrel', 'desogestrel', 'drospirenon', 'gestoden', 'norethisteron', 'cyproteron'];
    if(OC.some(say) || (ctx || ctxOf(p, v)).longMeds.some(m => OC.some(k => norm(m.name || '').includes(k)))) r.push('đang dùng thuốc tránh thai hằng ngày');
    if((p.conds || []).includes('liver') || say('xo gan')) r.push('tiền sử xơ gan / bệnh gan mạn');
    if(rn && rn.egfr != null && rn.egfr < 60) r.push(`eGFR ≈ ${fmtN(rn.egfr)} (< 60)`);
    if(r.length) out.push('etifoxin: ' + r.join('; '));
  }
  // Buspiron (bác sĩ đặt 2026-11-15): eGFR < 60; ô bệnh nền xơ gan (liver), rối loạn tiền đình; không kê cùng fluoxetin, fluvoxamin (đơn hoặc thuốc dài hạn, cả hai chiều)
  {
    const isBus = x => x && norm(x.hc || '').includes('buspiron'), isFF = x => x && ['fluoxetin', 'fluvoxamin'].some(k => norm(x.hc || '').includes(k));
    const oth = (v.rx || []).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, d: x, t: norm(x.hc + ' ' + x.n)})).concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: m.short || m.name, d: m.drug, t: norm(m.name || '')})));
    if(isBus(d)){
      const r = [], pcs = p.conds || [], rn = renalOf(p);
      if(rn && rn.egfr != null && rn.egfr < 60) r.push(`eGFR ≈ ${fmtN(rn.egfr)} (< 60)`);
      if(pcs.includes('liver')) r.push('hồ sơ nền tích bệnh gan mạn / xơ gan');
      if(pcs.includes('vestibular')) r.push('hồ sơ nền tích rối loạn tiền đình');
      const ff = oth.find(o => isFF(o.d) || ['fluoxetin', 'fluvoxamin', 'prozac'].some(k => o.t.includes(k))); if(ff) r.push(`đang dùng ${ff.name} (không kê cùng fluoxetin, fluvoxamin)`);
      if(r.length) out.push('buspiron: ' + r.join('; '));
    } else if(isFF(d)){ const b = oth.find(o => isBus(o.d) || o.t.includes('buspiron') || o.t.includes('buspirone')); if(b) out.push(`đang dùng ${b.name} (buspiron không kê cùng fluoxetin, fluvoxamin)`); }
  }
  // Pregabalin (viên chứa lactose): tiền sử ghi không dung nạp galactose / thiếu lactase Lapp / kém hấp thu glucose – galactose → không kê (bác sĩ đặt 2026-10-27)
  if(H.includes('pregabalin')){
    if((p.conds || []).includes('vestibular')) out.push('pregabalin: hồ sơ nền tích rối loạn tiền đình (thuốc gây chóng mặt, mất thăng bằng)');   // bác sĩ đặt 2026-11-15
    const kw = ['khong dung nap galactose', 'thieu lactase lapp', 'thieu lactase', 'kem hap thu glucose galactose'];
    if(kw.some(k => mentionsSymptom(p.condNote || '', k))) out.push('tiền sử ghi không dung nạp galactose / thiếu lactase Lapp / kém hấp thu glucose – galactose (viên pregabalin chứa lactose)');
  }
  // Propranolol (bác sĩ đặt 2026-10-27): bệnh nền hen / COPD, rung nhĩ / rối loạn nhịp, suy tim; tiền sử ghi bệnh mạch ngoại biên nặng → không kê
  if(H.includes('propranolol')){
    const r = [['asthma', 'hen / COPD (co thắt phế quản)'], ['af', 'rối loạn nhịp'], ['heart_failure', 'suy tim']].filter(([k]) => C.has(k)).map(([, t]) => t);
    if(['benh mach ngoai bien nang', 'benh dong mach ngoai bien nang', 'benh mach mau ngoai bien nang'].some(k => mentionsSymptom(p.condNote || '', k))) r.push('bệnh mạch ngoại biên nặng');
    if(r.length) out.push('propranolol: bệnh nền ' + r.join('; '));
  }
  // Methylphenidat (bác sĩ đặt 2026-11-05): tiền sử THA, rối loạn nhịp, động kinh, bệnh mạch ngoại biên, glôcôm góc đóng, tic, chóng mặt (ô tích hoặc ghi trong tiền sử)
  if(H.includes('methylphenidat')){
    const say = k => mentionsSymptom(p.condNote || '', k);
    const r = [['htn', 'tăng huyết áp', ['tang huyet ap']], ['af', 'rối loạn nhịp', ['roi loan nhip', 'rung nhi', 'ngoai tam thu']], ['epilepsy', 'động kinh', ['dong kinh']],
      ['pad', 'bệnh mạch ngoại biên', ['benh mach ngoai bien', 'benh dong mach ngoai bien', 'benh dong mach chi duoi']], ['glaucoma', 'glôcôm góc đóng', ['glocom', 'glaucoma', 'tang nhan ap']],
      ['', 'tic', ['tic', 'tourette']], ['', 'chóng mặt', ['chong mat']]]
      .filter(([k, , kws]) => (k && C.has(k)) || kws.some(say)).map(([, t]) => t);
    if(r.length) out.push('methylphenidat: tiền sử ' + r.join(', '));
  }
  // Ginkgo biloba (bác sĩ đặt 2026-11-07): ô tiền sử ghi đang dùng thuốc chống kết tập tiểu cầu / chống đông (hoặc thuốc dài hạn thuộc 2 nhóm này),
  // tai biến / đột quỵ / nhồi máu cơ tim trong ≤ 1 tháng (chữ có số ngày / tuần / tháng, hoặc mã ICD I21–I22, I60–I64 ở lượt khám ≤ 30 ngày), tâm thần phân liệt (chữ hoặc F20);
  // tích ô động kinh, viêm / loét dạ dày, hen / COPD, rối loạn cương dương
  if(norm(d.hc || '').includes('ginkgo')){
    const note = p.condNote || '', pcs = p.conds || [], r = [];
    const nt = ' ' + norm(note).replace(/[^a-z0-9]+/g, ' ') + ' ';
    const neg = s => /\b(khong|ko|chua|het|ngung|da ngung|da bo|bo)\b(\s+\w+){0,3}\s*$/.test(s);
    const hits = kw => { const o = []; let i = nt.indexOf(' ' + kw + ' '); while(i >= 0){ if(!neg(nt.slice(Math.max(0, i - 30), i))) o.push(i); i = nt.indexOf(' ' + kw + ' ', i + 1); } return o; };
    const ACP = ['chong ket tap tieu cau', 'chong dong', 'khang dong'].concat(LONG_KW.antiplatelet, LONG_KW.anticoag);
    const drugTxt = ACP.filter(k => hits(k).length);
    const longHit = ctxOf(p, v).longMeds.filter(lm => lm.tags.has('antiplatelet') || lm.tags.has('anticoag') || ACP.some(k => norm(lm.name).includes(k))).map(lm => lm.short);
    if(drugTxt.length || longHit.length) r.push('đang dùng thuốc chống kết tập tiểu cầu / chống đông' + (longHit.length ? ' (' + [...new Set(longHit)].join(', ') + ')' : ''));
    const within1m = kw => hits(kw).some(i => { const m = nt.slice(i, i + kw.length + 45).match(/\b(\d+)\s+(ngay|tuan|thang)\b/); return m && Number(m[1]) * {ngay: 1, tuan: 7, thang: 30}[m[2]] <= 30; });
    const ev = [['tai bien', 'tai biến'], ['dot quy', 'tai biến'], ['nhoi mau nao', 'tai biến'], ['xuat huyet nao', 'tai biến'], ['nhoi mau co tim', 'nhồi máu cơ tim']].filter(([k]) => within1m(k)).map(([, l]) => l);
    (p.visits || []).forEach(x => { if(x.date && v.date && daysBetween(x.date, v.date) >= 0 && daysBetween(x.date, v.date) <= 30) dxCodes(x).forEach(c => { if(/^I2[12]/.test(c)) ev.push('nhồi máu cơ tim'); if(/^I6[0-4]/.test(c)) ev.push('tai biến'); }); });
    if(ev.length) r.push([...new Set(ev)].join(', ') + ' trong ≤ 1 tháng');
    if(hits('tam than phan liet').length || dxCodes(v).some(c => /^F20/.test(c))) r.push('tâm thần phân liệt');
    [['epilepsy', 'động kinh'], ['peptic', 'viêm / loét dạ dày'], ['asthma', 'hen / COPD'], ['erectile_dysf', 'rối loạn cương dương']].forEach(([k, l]) => { if(pcs.includes(k)) r.push('tích ' + l); });
    if(r.length) out.push('ginkgo biloba: ' + r.join('; '));
  }
  // Cholin alfoscerat (bác sĩ đặt 2026-11-07): hồ sơ nền tích hen / COPD, rối loạn nhịp, viêm / loét dạ dày, mang thai, cho con bú (chỉ ô tích;
  // mang thai / cho con bú còn được quy tắc chung nhóm thần kinh – tâm thần bắt cả khi ghi chữ)
  if(norm(d.hc || '').includes('alfoscerat')){
    const pcs = p.conds || [];
    const r = [['asthma', 'hen / COPD'], ['af', 'rối loạn nhịp'], ['peptic', 'viêm / loét dạ dày']].filter(([k]) => pcs.includes(k)).map(([, l]) => l);   // mang thai / cho con bú: quy tắc chung nhóm neuro (không lặp)
    if(r.length) out.push('cholin alfoscerat: hồ sơ nền tích ' + r.join(', '));
  }
  // Citicolin (bác sĩ đặt 2026-11-07): tiền sử bệnh thận mạn, xơ gan, động kinh, trầm cảm — ô tích ở hồ sơ nền hoặc ghi trong ô tiền sử
  if(norm(d.hc || '').includes('citicolin')){
    const pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k);
    const r = [['ckd', 'bệnh thận mạn', ['benh than man', 'suy than']], ['liver', 'xơ gan', ['xo gan']], ['epilepsy', 'động kinh', ['dong kinh']], ['depression', 'trầm cảm', ['tram cam']]]
      .filter(([k, , kws]) => pcs.includes(k) || kws.some(say)).map(([, l]) => l);
    if(r.length) out.push('citicolin: tiền sử ' + r.join(', '));
  }
  // Cerebrolysin (bác sĩ đặt 2026-11-07): tích ô động kinh ở hồ sơ nền (chỉ ô tích), MLCT < 60 → không kê
  if(norm(d.hc || '').includes('cerebrolysin')){
    if((p.conds || []).includes('epilepsy')) out.push('cerebrolysin: hồ sơ nền tích động kinh');
    const rn = renalOf(p);
    if(rn && rn.egfr != null && rn.egfr < 60) out.push(`cerebrolysin: MLCT ≈ ${fmtN(rn.egfr)} mL/phút/1,73 m² (< 60)`);
  }
  // Memantin (bác sĩ đặt 2026-11-07): MLCT (eGFR CKD-EPI 2021, creatinin mới nhất hoặc nhập tay) < 60 → không kê
  if(norm(d.hc || '').includes('memantin')){
    const rn = renalOf(p);
    if(rn && rn.egfr != null && rn.egfr < 60) out.push(`memantin: MLCT ≈ ${fmtN(rn.egfr)} mL/phút/1,73 m² (< 60)`);
  }
  // Bảng chống chỉ định / thận trọng thuốc tâm thần (bác sĩ đặt 2026-11-12, ảnh bảng bác sĩ gửi): chỉ xét ô tích ở hồ sơ nền (rối loạn nhịp → ô `af`,
  // nhồi máu cơ tim → ô `cvd`), đơn hiện tại + thuốc dài hạn, và cận lâm sàng β-hCG, AST, ALT, điện tim. Mục không có ô / xét nghiệm (dị ứng, u não, porphyria, HLA-B*1502,
  // POLG, viêm tuỵ, hội chứng an thần kinh ác tính, phát ban do lamotrigin…) chưa tự nhận được.
  {
    const pcs = p.conds || [], r = [], hc = norm(d.hc || '');
    const oth = (v.rx || []).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, drug: x, tags: expandTags(x.tags), t: norm(x.hc + ' ' + x.n)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: m.short || m.name, drug: m.drug, tags: m.tags || new Set(), t: norm(m.name || '')})));
    const maoiLike = o => isMaoi(o.drug) || MAOI_KW.some(k => o.t.includes(k));
    const qtLong = pcs.includes('qt_long') || !!qtcLong(p, v);
    if(isAntidep(d)){
      if(pcs.includes('bipolar')) r.push('hồ sơ nền tích rối loạn cảm xúc lưỡng cực (thuốc chống trầm cảm: nguy cơ chuyển pha hưng cảm)');
      if(!isMaoi(d)){ const m = oth.find(maoiLike); if(m) r.push(`đang dùng thuốc IMAO (${m.name}) — cần khoảng nghỉ ≥ 2 tuần`); }
      else { const m = oth.find(o => !maoiLike(o) && (isAntidep(o.drug) || o.tags.has('serotonergic') || o.tags.has('ssri'))); if(m) r.push(`đang dùng thuốc chống trầm cảm / tăng serotonin (${m.name}) — ≥ 5 tuần sau fluoxetin`); }
    }
    if(hc.includes('citalopram') && pcs.includes('qt_long')) r.push('hồ sơ nền tích QT kéo dài');
    if(isTca(d)){
      if(pcs.includes('cvd')) r.push('hồ sơ nền tích bệnh mạch vành / nhồi máu cơ tim');
      if(pcs.includes('af')) r.push('hồ sơ nền tích rối loạn nhịp');
      if(avBlock(p, v)) r.push('điện tim có block dẫn truyền');
      if(pcs.includes('glaucoma')) r.push('hồ sơ nền tích glôcôm góc đóng');
      if(pcs.includes('bph')) r.push('hồ sơ nền tích phì đại tiền liệt tuyến (bí tiểu)');
      if(pcs.includes('epilepsy')) r.push('hồ sơ nền tích động kinh');
      // Bác sĩ đặt 2026-11-16: tiền sử (ghi chữ ở ô tiền sử, ngoài các ô tích ở trên) QT dài, bệnh mạch vành, rối loạn nhịp, suy tim, động kinh, phì đại tiền liệt tuyến,
      // glôcôm góc đóng, cường giáp, rối loạn điện giải, xơ gan; BMI < 19
      const say = k => mentionsSymptom(p.condNote || '', k), T = [];
      if(!pcs.includes('qt_long') && (qtcLong(p, v) || ['qt dai', 'qt keo dai', 'qtc dai', 'qtc keo dai'].some(say))) T.push('QT dài');
      if(!pcs.includes('cvd') && ['benh mach vanh', 'dau that nguc', 'thieu mau co tim', 'nhoi mau co tim', 'dat stent'].some(say)) T.push('bệnh mạch vành');
      if(!pcs.includes('af') && ['roi loan nhip', 'rung nhi', 'ngoai tam thu', 'nhip nhanh', 'block nhi that'].some(say)) T.push('rối loạn nhịp');
      if(!pcs.includes('heart_failure') && ['suy tim'].some(say)) T.push('suy tim');
      if(!pcs.includes('epilepsy') && ['dong kinh', 'co giat'].some(say)) T.push('động kinh');
      if(!pcs.includes('bph') && ['phi dai tien liet tuyen', 'phi dai tuyen tien liet', 'u xo tien liet tuyen', 'tang sinh lanh tinh tien liet tuyen'].some(say)) T.push('phì đại tiền liệt tuyến');
      if(!pcs.includes('glaucoma') && ['glocom', 'glaucom', 'glaucoma', 'tang nhan ap', 'thien dau thong'].some(say)) T.push('glôcôm góc đóng');
      if(['cuong giap', 'basedow', 'nhiem doc giap', 'graves'].some(say) || dxCodes(v).some(c => /^E05/i.test(c))) T.push('cường giáp');
      if(['roi loan dien giai', 'ha kali', 'ha natri', 'ha magie', 'kali mau thap', 'natri mau thap'].some(say)) T.push('rối loạn điện giải');
      if(!pcs.includes('liver') && ['xo gan', 'benh gan man'].some(say)) T.push('xơ gan');
      else if(pcs.includes('liver')) T.push('xơ gan / bệnh gan mạn (ô tích)');
      if(T.length) r.push('tiền sử ghi ' + T.join(', '));
      const vt = v.vitals || {}, bmi = bmiOf(num(vt.weight) || p.weight, num(vt.height) || p.height);
      if(bmi != null && bmi < 19) r.push(`BMI ${fmtN(bmi, 1)} (< 19)`);
      // Bác sĩ đặt 2026-11-16: tiền sử uống rượu hoặc đang uống rượu (hồ sơ nguy cơ "thỉnh thoảng" / "nhiều", hoặc ghi chữ)
      if((ctx || ctxOf(p, v)).conds.has('alcohol') || ['uong ruou', 'nghien ruou', 'ruou bia', 'lam dung ruou'].some(say)) r.push('tiền sử / đang uống rượu');
    }
    // Amitriptylin không kê cùng fluvoxamin (bác sĩ đặt 2026-11-16) — đơn hoặc thuốc dài hạn, chặn cả hai chiều
    if(hc.includes('amitriptylin')){ const f = oth.filter(o => o.t.includes('fluvoxamin')).map(o => o.name); if(f.length) r.push(`amitriptylin không kê cùng fluvoxamin (${f.join(', ')})`); }
    else if(hc.includes('fluvoxamin')){ const f = oth.filter(o => o.t.includes('amitriptylin')).map(o => o.name); if(f.length) r.push(`đang dùng amitriptylin (${f.join(', ')}) — không kê cùng fluvoxamin`); }
    // TCA không kê cùng (bác sĩ đặt 2026-11-16) — đơn hoặc thuốc dài hạn (nhận cả tên ghi tay), chặn cả hai chiều: pimozid, thioridazin, moxifloxacin;
    // paroxetin, duloxetin (ức chế CYP2D6), cimetidin, phenothiazin, haloperidol, clonidin. Fluoxetin, bupropion × TCA: đã chặn hai chiều ở bảng NO_WITH / BUP_PART
    {
      const PHENO = ['clorpromazin', 'chlorpromazin', 'levomepromazin', 'fluphenazin', 'flufenazin', 'perphenazin', 'trifluoperazin', 'prochlorperazin', 'promethazin', 'alimemazin', 'thioridazin', 'phenothiazin'];
      const TP = [['pimozid', ['pimozid']], ['thioridazin', ['thioridazin']], ['moxifloxacin', ['moxifloxacin']], ['paroxetin (ức chế CYP2D6)', ['paroxetin']], ['duloxetin (ức chế CYP2D6)', ['duloxetin']],
        ['cimetidin', ['cimetidin']], ['phenothiazin', PHENO], ['haloperidol', ['haloperidol']], ['clonidin', ['clonidin']]];
      const partOf = (x, t) => TP.find(([, kws]) => kws.some(k => t.includes(k))) || (x && /phenothiazin/.test(norm(x.cls || '')) ? ['phenothiazin'] : null);
      if(isTca(d)){ const h = oth.map(o => { const q = partOf(o.drug, o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) r.push('thuốc chống trầm cảm 3 vòng không kê cùng: ' + h.join('; ')); }
      else { const q = partOf(d, norm(d.hc + ' ' + d.n)); if(q){ const f = oth.filter(o => isTca(o.drug) || ['amitriptylin', 'nortriptylin', 'imipramin', 'clomipramin', 'doxepin'].some(x => o.t.includes(x))).map(o => o.name); if(f.length) r.push(`đang dùng thuốc chống trầm cảm 3 vòng (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
    }
    // Bất kỳ tiền sử tim mạch nào (ô tích: THA, bệnh mạch vành / đột quỵ, mạch ngoại biên, rối loạn nhịp, suy tim, QT kéo dài) → chặn TCA, citalopram, venlafaxin (bác sĩ đặt 2026-11-12)
    const CV_CONDS = [['htn', 'tăng huyết áp'], ['cvd', 'bệnh mạch vành / đột quỵ'], ['pad', 'bệnh mạch ngoại biên'], ['af', 'rối loạn nhịp'], ['heart_failure', 'suy tim'], ['qt_long', 'QT kéo dài']];
    if(isTca(d) || hc === 'citalopram' || hc.includes('venlafaxin')){ const cv = CV_CONDS.filter(([k]) => pcs.includes(k)).map(([, l]) => l); if(cv.length) r.push('tiền sử tim mạch: ' + cv.join(', ')); }
    if(hc.includes('duloxetin') && pcs.includes('glaucoma')) r.push('hồ sơ nền tích glôcôm góc đóng');
    if(isMaoi(d)){ const m = oth.find(o => o.tags.has('sympathomimetic') || /tramadol|pethidin|meperidin/.test(o.t)); if(m) r.push(`đang dùng ${m.name} (cường giao cảm / pethidin / tramadol)`); }
    if(/tramadol|pethidin|meperidin/.test(hc)){ const m = oth.find(maoiLike); if(m) r.push(`đang dùng thuốc IMAO (${m.name})`); }
    if(hc.includes('lithi')){
      if(pcs.includes('ckd')) r.push('hồ sơ nền tích bệnh thận mạn / suy thận');
      if(pcs.includes('heart_failure')) r.push('hồ sơ nền tích suy tim (bệnh tim nặng)');
      const m = oth.find(o => ['thiazide', 'acei', 'nsaid'].some(k => o.tags.has(k))); if(m) r.push(`đang dùng ${m.name} (lợi tiểu thiazid / ức chế men chuyển / NSAID làm tăng nồng độ lithi)`);
    } else if(['thiazide', 'acei', 'nsaid'].some(k => expandTags(d.tags).has(k))){ const m = oth.find(o => o.t.includes('lithi')); if(m) r.push(`đang dùng lithi (${m.name}) — tăng nồng độ lithi`); }
    if(hc.includes('carbamazepin')){
      if(pcs.includes('af')) r.push('hồ sơ nền tích rối loạn nhịp');
      const m = oth.find(maoiLike); if(m) r.push(`đang dùng thuốc IMAO (${m.name})`);
    }
    if(/chong loan than/.test(norm(d.cls || ''))){
      const age = ageOf(p, v.date);
      if(age != null && age >= 65 && pcs.includes('dementia')) r.push(`người cao tuổi (${age}) có sa sút trí tuệ (tăng tử vong)`);
      if(qtLong && !hc.includes('olanzapin')) r.push(pcs.includes('qt_long') ? 'hồ sơ nền tích QT kéo dài' : 'điện tim ghi QTc dài');
      if(pcs.includes('parkinson') && TYPICAL_AP.some(k => hc.includes(k))) r.push('hồ sơ nền tích Parkinson (thuốc chống loạn thần cổ điển)');
    }
    if(r.length) out.push('chống chỉ định / thận trọng: ' + [...new Set(r)].join('; '));
  }
  // Bupropion (bác sĩ đặt 2026-11-12): tiền sử động kinh (ô tích — đã chặn ở khối động kinh), rối loạn ăn uống (ô tiền sử ghi chữ hoặc mã F50.x);
  // bệnh sử mất ngủ: khó vào giấc (kể cả khó vào giấc lại), ngủ < 6 giờ/ngày, tỉnh giữa giấc > 2 lần, sáng thức sớm
  if(norm(d.hc || '').includes('bupropion')){
    const r = [], say = k => mentionsSymptom(p.condNote || '', k), hpi = v.hpi || '', hs = k => mentionsSymptom(hpi, k);
    if(!C.has('anorexia') && !C.has('bulimia') && (['roi loan an uong', 'chan an tam than', 'an vo do', 'an uong vo do', 'roi loan an'].some(say) || dxCodes(v).some(c => /^F50/i.test(c)))) r.push('tiền sử / chẩn đoán rối loạn ăn uống');
    const hn = ' ' + norm(hpi).replace(/,/g, '.') + ' ';
    const sl = [];
    if(hs('kho vao giac') || hs('kho ngu') && hs('vao giac')) sl.push('khó vào giấc');
    const hr = [...hn.matchAll(/ngu\s*(?:<|duoi|chi|khoang|tam|it hon|~)?\s*(\d+(?:\.\d+)?)\s*(?:h|gio|tieng)\b/g)].map(m => Number(m[1]));
    if(hr.some(x => x < 6) || /ngu\s*(<|duoi|it hon)\s*6\s*(h|gio|tieng)/.test(hn)) sl.push('ngủ < 6 giờ/ngày');
    if(hs('tinh giua giac') || hs('thuc giua giac') || hs('thuc giac giua dem')){
      const n = [...hn.matchAll(/(?:tinh|thuc)(?: giac)? giua (?:giac|dem)\s*(>|tren|hon)?\s*(\d+)\s*lan/g)];
      if(!n.length || n.some(m => m[1] || Number(m[2]) > 2)) sl.push('tỉnh giữa giấc > 2 lần');
    }
    if(hs('thuc som') || hs('thuc giac som') || hs('day som')) sl.push('sáng thức sớm');
    if(!sl.length && ['mat ngu', 'kho ngu'].some(k => saysNotNeg(hpi, k))) sl.push('mất ngủ');   // bác sĩ đặt 2026-11-16: mọi "mất ngủ" ở bệnh sử
    if(sl.length) r.push('bệnh sử mất ngủ: ' + sl.join(', '));
    // Bác sĩ đặt 2026-11-16: tiền sử động kinh (chữ), uống rượu (hồ sơ nguy cơ hoặc chữ), chấn thương sọ não, IMAO (chữ / thuốc dài hạn / đơn)
    if(!(p.conds || []).includes('epilepsy') && ['dong kinh', 'co giat'].some(say)) r.push('tiền sử động kinh');
    if(C.has('alcohol') || ['uong ruou', 'nghien ruou', 'ruou bia', 'lam dung ruou'].some(say)) r.push('tiền sử uống rượu');
    if(['chan thuong so nao', 'chan thuong dau', 'chan thuong so'].some(say)) r.push('tiền sử chấn thương sọ não');
    const mao = MAOI_KW.some(say) || (v.rx || []).map(l => drugById(l.drugId)).filter(Boolean).concat((ctx || ctxOf(p, v)).longMeds.map(m => ({n: m.name, hc: m.drug ? m.drug.hc : ''})))
      .some(x => MAOI_KW.some(k => norm((x.hc || '') + ' ' + (x.n || '')).includes(k)));
    if(mao) r.push('tiền sử / đang dùng IMAO');
    if(r.length) out.push('bupropion: ' + r.join('; '));
  }
  // Bupropion không kê cùng (bác sĩ đặt 2026-11-16) — đơn hoặc thuốc dài hạn (nhận cả tên ghi tay), chặn cả hai chiều:
  //   Wellbutrin (cùng hoạt chất bupropion), thioridazin, TCA (3 vòng), chẹn beta, codein, levodopa, amantadin
  {
    const TCA_KW = ['amitriptylin', 'nortriptylin', 'imipramin', 'clomipramin', 'doxepin', 'desipramin', 'trimipramin', 'dosulepin', 'amoxapin'];
    const BB_KW = ['propranolol', 'metoprolol', 'bisoprolol', 'atenolol', 'carvedilol', 'nebivolol', 'labetalol', 'sotalol'];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isBup = t => t.includes('bupropion') || t.includes('wellbutrin');
    const BUP_PART = [['thioridazin', (x, t) => t.includes('thioridazin')], ['TCA (chống trầm cảm 3 vòng)', (x, t) => (x && /3 vong/.test(norm(x.cls || ''))) || TCA_KW.some(k => t.includes(k))],
      ['chẹn beta', (x, t) => (x && expandTags(x.tags || []).has('beta_blocker')) || BB_KW.some(k => t.includes(k))], ['codein', (x, t) => t.includes('codein')],
      ['levodopa', (x, t) => t.includes('levodopa')], ['amantadin', (x, t) => t.includes('amantadin')]];
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, d: x, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', d: m.drug, t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    if(isBup(dt)){ const h = oth.map(o => { if(isBup(o.t)) return o.name + ' — Wellbutrin / cùng hoạt chất bupropion'; const q = BUP_PART.find(([, f]) => f(o.d, o.t)); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean);
      if(h.length) out.push('bupropion không kê cùng: ' + h.join('; ')); }
    else { const q = BUP_PART.find(([, f]) => f(d, dt)); if(q){ const f = oth.filter(o => isBup(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng bupropion (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
  }
  // Mirtazapin (bác sĩ đặt 2026-11-12): tiền sử rối loạn tiền đình, rối loạn lipid máu (ô tích hoặc ghi chữ ở ô tiền sử); bệnh sử táo bón (bỏ câu phủ định)
  if(norm(d.hc || '').includes('mirtazapin')){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k);
    if(pcs.includes('vestibular') || ['roi loan tien dinh', 'hoi chung tien dinh'].some(say)) r.push('tiền sử rối loạn tiền đình');
    if(pcs.includes('dyslipid') || ['roi loan lipid', 'roi loan mo mau', 'mo mau cao', 'tang mo mau', 'tang cholesterol', 'tang triglycerid'].some(say)) r.push('tiền sử rối loạn lipid máu');
    if(mentionsSymptom(v.hpi || '', 'tao bon')) r.push('bệnh sử táo bón');
    if(r.length) out.push('mirtazapin: ' + r.join('; '));
  }
  // Natri valproat (bác sĩ đặt 2026-11-12, mọi valproat): tiền sử xơ gan (ô `liver` đã chặn ở khối bệnh gan; thêm chữ), dị ứng valproat, rối loạn tiền đình (ô hoặc chữ),
  // đang dùng aspirin / ibuprofen (chữ tiền sử, thuốc dài hạn, đơn); bệnh sử tiêu chảy, nôn, run; < 10 tuổi. Mang thai / cho con bú: quy tắc chung nhóm thần kinh.
  if(norm(d.hc || '').includes('valpro')){
    const r = [], pcs = p.conds || [], note = p.condNote || '', say = k => mentionsSymptom(note, k), hs = k => mentionsSymptom(v.hpi || '', k);
    if(!C.has('liver') && say('xo gan')) r.push('tiền sử xơ gan');
    const VP = ['valproat', 'valproic', 'depakin', 'depakine', 'depakote', 'divalproex'];
    const alg = norm((p.allergyText || '') + ' . ' + note);
    if(VP.some(k => alg.includes(k)) && (/di ung/.test(alg) || norm(p.allergyText || '').trim())) r.push('tiền sử dị ứng valproat');
    if(pcs.includes('vestibular') || ['roi loan tien dinh', 'hoi chung tien dinh'].some(say)) r.push('tiền sử rối loạn tiền đình');
    const AI = ['aspirin', 'acetylsalicylic', 'ibuprofen'];
    const meds = (v.rx || []).map(l => drugById(l.drugId)).filter(Boolean).map(x => norm(x.hc + ' ' + x.n)).concat((ctx || ctxOf(p, v)).longMeds.map(m => norm(m.name || '')));
    const ai = AI.filter(k => say(k) || meds.some(m => m.includes(k)));
    if(ai.length) r.push('đang dùng ' + [...new Set(ai.map(k => k === 'acetylsalicylic' ? 'aspirin' : k))].join(', '));
    const sx = [['tieu chay', 'tiêu chảy'], ['non', 'nôn'], ['buon non', 'nôn'], ['run', 'run']].filter(([k]) => hs(k)).map(([, l]) => l);
    if(sx.length) r.push('bệnh sử ' + [...new Set(sx)].join(', '));
    const age = ageOf(p, v.date); if(age != null && age < 10) r.push(`${age} tuổi (< 10)`);
    if(r.length) out.push('natri valproat: ' + r.join('; '));
  }
  // Valproat không kê cùng (bác sĩ đặt 2026-11-16) — đơn hoặc thuốc dài hạn (nhận cả tên ghi tay), chặn cả hai chiều: carbamazepin, phenytoin, phenobarbital,
  // rifampicin, aspirin, ibuprofen, fluoxetin, fluvoxamin, topiramat, clorpromazin, erythromycin, clonazepam (aspirin / ibuprofen chiều valproat: đã chặn ở khối trên).
  // Lamotrigin: bác sĩ bỏ chặn 2026-11-16 (được kê cùng)
  {
    const VP = ['valpro', 'depakin', 'depakote', 'divalproex'];
    const VPART = [['carbamazepin', ['carbamazepin', 'tegretol']], ['phenytoin', ['phenytoin']], ['phenobarbital', ['phenobarbital', 'gardenal']],
      ['rifampicin', ['rifampicin', 'rifampin']], ['aspirin', ['aspirin', 'acetylsalicylic']], ['ibuprofen', ['ibuprofen']], ['fluoxetin', ['fluoxetin', 'prozac']], ['fluvoxamin', ['fluvoxamin']],
      ['topiramat', ['topiramat']], ['clorpromazin', ['clorpromazin', 'chlorpromazin', 'aminazin']], ['erythromycin', ['erythromycin']], ['clonazepam', ['clonazepam', 'rivotril']]];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isVp = t => VP.some(k => t.includes(k));
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const partOf = t => VPART.find(([, kws]) => kws.some(k => t.includes(k)));
    if(isVp(dt)){ const h = oth.map(o => { const q = partOf(o.t); return q && !['aspirin', 'ibuprofen'].includes(q[0]) ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) out.push('valproat không kê cùng: ' + h.join('; ')); }
    else { const q = partOf(dt); if(q){ const f = oth.filter(o => isVp(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng valproat (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
  }
  // Lamotrigin (bác sĩ đặt 2026-11-16): tiền sử có dị ứng (bất kỳ — ô tích dị ứng, ô ghi dị ứng khác không phủ định, hoặc ô tiền sử ghi "dị ứng")
  if(norm(d.hc || '').includes('lamotrigin')){
    const at = norm(p.allergyText || '').trim(), noneTxt = /^(khong|chua|-)( |$)/.test(at) || at === "";
    const al = (p.allergies || []).map(k => (ALLERGY.find(x => x.k === k) || {}).t || k).concat(at && !noneTxt ? [p.allergyText] : []);
    if(!al.length && saysNotNeg(p.condNote || '', 'di ung')) al.push('ghi ở tiền sử');
    if(al.length) out.push('lamotrigin: tiền sử dị ứng (' + al.join(', ') + ') — nguy cơ phát ban nặng');
  }
  // Carbamazepin, lamotrigin (bác sĩ đặt 2026-11-16): đang dùng thuốc tránh thai hằng ngày (chữ tiền sử / thuốc dài hạn / đơn) — chặn cả hai chiều
  {
    const OC = ['tranh thai', 'thuoc ngua thai', 'ethinyl', 'levonorgestrel', 'desogestrel', 'drospirenon', 'gestoden', 'norethisteron', 'cyproteron'];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d);
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const HOST = [['carbamazepin', ['carbamazepin', 'tegretol'], 'carbamazepin làm giảm tác dụng thuốc tránh thai'], ['lamotrigin', ['lamotrigin', 'lamictal'], 'thuốc tránh thai làm giảm nồng độ lamotrigin']];
    const hd = HOST.find(([, kws]) => kws.some(k => dt.includes(k)));
    if(hd){
      if(OC.some(k => mentionsSymptom(p.condNote || '', k)) || oth.some(o => OC.some(k => o.t.includes(k)))) out.push(`${hd[0]}: đang dùng thuốc tránh thai hằng ngày (${hd[2]})`);
    } else if(OC.some(k => dt.includes(k))){ HOST.forEach(([nm, kws]) => { const f = oth.filter(o => kws.some(k => o.t.includes(k))).map(o => o.name); if(f.length) out.push(`đang dùng ${nm} (${f.join(', ')}) — không kê cùng thuốc tránh thai hằng ngày`); }); }
  }
  // Olanzapin (bác sĩ đặt 2026-11-12): tiền sử glôcôm góc đóng, đái tháo đường, rối loạn lipid, rối loạn tiền đình, động kinh (ô tích hoặc ghi chữ ở ô tiền sử).
  // Béo phì (BMI ≥ 25 / E66 / ghi chữ) đã chặn ở smokeObeseReasons.
  if(norm(d.hc || '').includes('olanzapin')){
    const pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k);
    const L = [['glaucoma', ['glocom', 'glaucoma', 'tang nhan ap'], 'glôcôm góc đóng'], ['diabetes', ['dai thao duong', 'tieu duong'], 'đái tháo đường'],
      ['dyslipid', ['roi loan lipid', 'roi loan mo mau', 'mo mau cao', 'tang mo mau', 'tang cholesterol', 'tang triglycerid'], 'rối loạn lipid máu'],
      ['vestibular', ['roi loan tien dinh', 'hoi chung tien dinh'], 'rối loạn tiền đình'], ['epilepsy', ['dong kinh'], 'động kinh']];
    const r = L.filter(([k, kws]) => pcs.includes(k) || kws.some(say)).map(([, , l]) => l);
    if(r.length) out.push('olanzapin: tiền sử ' + r.join(', '));
  }
  // Olanzapin (bác sĩ đặt 2026-11-16): tiền sử có hút thuốc — kể cả đã bỏ (đang hút đã chặn ở smokeObeseReasons); không kê cùng fluvoxamin (đơn / thuốc dài hạn, hai chiều)
  {
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d);
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    if(dt.includes('olanzapin')){
      const sm = (p.risk || {}).smoke, note = norm((p.condNote || '') + ' . ' + (p.social || ''));
      if(sm !== 'current' && (sm === 'former' || /hut thuoc/.test(note))) out.push('olanzapin: tiền sử hút thuốc' + (sm === 'former' ? ' (đã bỏ)' : ''));
      const f = oth.filter(o => o.t.includes('fluvoxamin')).map(o => o.name); if(f.length) out.push(`olanzapin không kê cùng fluvoxamin (${f.join(', ')})`);
    } else if(dt.includes('fluvoxamin')){ const f = oth.filter(o => o.t.includes('olanzapin')).map(o => o.name); if(f.length) out.push(`đang dùng olanzapin (${f.join(', ')}) — không kê cùng fluvoxamin`); }
  }
  // Quetiapin không kê cùng ketoconazol, erythromycin, fluvoxamin, nefazodon, carbamazepin, phenytoin (bác sĩ đặt 2026-11-16) — đơn / thuốc dài hạn, hai chiều
  {
    const QP = [['ketoconazol', ['ketoconazol']], ['erythromycin', ['erythromycin']], ['fluvoxamin', ['fluvoxamin']], ['nefazodon', ['nefazodon']],
      ['carbamazepin', ['carbamazepin', 'tegretol']], ['phenytoin', ['phenytoin']]];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isQ = t => t.includes('quetiapin') || t.includes('seroquel');
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const partOf = t => QP.find(([, kws]) => kws.some(k => t.includes(k)));
    if(isQ(dt)){ const h = oth.map(o => { const q = partOf(o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) out.push('quetiapin không kê cùng: ' + h.join('; ')); }
    else { const q = partOf(dt); if(q){ const f = oth.filter(o => isQ(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng quetiapin (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
  }
  // Risperidon không kê cùng fluoxetin, paroxetin, carbamazepin (bác sĩ đặt 2026-11-16) — đơn / thuốc dài hạn, hai chiều
  {
    const RP = [['fluoxetin', ['fluoxetin', 'prozac']], ['paroxetin', ['paroxetin']], ['carbamazepin', ['carbamazepin', 'tegretol']]];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isR = t => t.includes('risperidon') || t.includes('risperdal');
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const partOf = t => RP.find(([, kws]) => kws.some(k => t.includes(k)));
    if(isR(dt)){ const h = oth.map(o => { const q = partOf(o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) out.push('risperidon không kê cùng: ' + h.join('; ')); }
    else { const q = partOf(dt); if(q){ const f = oth.filter(o => isR(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng risperidon (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
  }
  // Alprazolam không kê cùng fluvoxamin, nefazodon, kháng nấm nhóm azol, macrolid, carbamazepin (bác sĩ đặt 2026-11-16) — đơn / thuốc dài hạn, hai chiều.
  // Fluoxetin × alprazolam: đã chặn hai chiều ở bảng NO_WITH (không lặp lý do)
  {
    const AZ = ['ketoconazol', 'itraconazol', 'fluconazol', 'voriconazol', 'posaconazol', 'isavuconazol', 'miconazol'];
    const MAC = ['clarithromycin', 'erythromycin', 'azithromycin', 'roxithromycin', 'spiramycin', 'josamycin', 'telithromycin'];
    const AP = [['fluvoxamin', (x, t) => t.includes('fluvoxamin')], ['nefazodon', (x, t) => t.includes('nefazodon')],
      ['kháng nấm nhóm azol', (x, t) => AZ.some(k => t.includes(k))], ['macrolid', (x, t) => (x && expandTags(x.tags || []).has('macrolide')) || MAC.some(k => t.includes(k))],
      ['carbamazepin', (x, t) => t.includes('carbamazepin') || t.includes('tegretol')]];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isA = t => t.includes('alprazolam') || t.includes('xanax');
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, d: x, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', d: m.drug, t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const partOf = (x, t) => AP.find(([, f]) => f(x, t));
    if(isA(dt)){ const h = oth.map(o => { const q = partOf(o.d, o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) out.push('alprazolam không kê cùng: ' + h.join('; ')); }
    else { const q = partOf(d, dt); if(q){ const f = oth.filter(o => isA(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng alprazolam (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
  }
  // Sulpirid (bác sĩ đặt 2026-11-12): < 15 tuổi → không kê
  if(norm(d.hc || '').includes('sulpirid')){ const age = ageOf(p, v.date); if(age != null && age < 15) out.push(`sulpirid: ${age} tuổi (< 15)`); }
  // Sertralin (bác sĩ đặt 2026-11-12): ô "Tiền sử bệnh, phẫu thuật, nhập viện" ghi đang dùng NSAID (tên nhóm hoặc tên thuốc) hoặc rối loạn đông máu;
  // ô bệnh nền tích glôcôm góc đóng; nghề nghiệp lái xe; điện tim mới nhất ghi QTc dài (qtcLong)
  if(norm(d.hc || '').includes('sertralin')){
    const r = [], say = k => mentionsSymptom(p.condNote || '', k);
    if(['nsaid', 'nsaids', 'chong viem khong steroid', 'khang viem khong steroid'].concat(LONG_KW.nsaid).some(say)) r.push('tiền sử ghi đang dùng thuốc nhóm NSAID');
    if(say('roi loan dong mau')) r.push('tiền sử ghi rối loạn đông máu');
    if((p.conds || []).includes('glaucoma')) r.push('hồ sơ nền tích glôcôm góc đóng');
    if(['lai xe', 'tai xe', 'xe om', 'taxi', 'xe tai', 'xe khach', 'giao hang'].some(k => mentionsSymptom(p.job || '', k))) r.push(`nghề nghiệp lái xe (${p.job})`);
    if(qtcLong(p, v)) r.push('điện tim ghi QTc dài');
    // Bác sĩ đặt 2026-11-15: tiền sử hội chứng ruột kích thích (ô tiền sử ghi chữ, hoặc ICD K58 ở chẩn đoán lượt khám)
    if(['hoi chung ruot kich thich', 'ruot kich thich', 'ibs'].some(say) || dxCodes(v).some(c => /^K58/i.test(c))) r.push('tiền sử hội chứng ruột kích thích');
    // Bác sĩ đặt 2026-11-15: chẩn đoán xác định F32 / F33 VÀ bệnh sử có lo âu / lo lắng KÈM mất ngủ / khó ngủ (không phủ định)
    if(dxCodes(v).some(c => /^F3[23]/i.test(c)) && ['lo au', 'lo lang'].some(k => saysNotNeg(v.hpi || '', k)) && ['mat ngu', 'kho ngu'].some(k => saysNotNeg(v.hpi || '', k))) r.push('trầm cảm kèm lo âu và mất ngủ');
    if(r.length) out.push('sertralin: ' + r.join('; '));
  }
  // (lưỡng cực, IMAO, động kinh của Prozac: một phần đã có ở khối "Bảng chống chỉ định" phía trên; giữ lại để lý do ghi rõ tên thuốc)
  // Prozac 10 mg (fluoxetin; bác sĩ đặt 2026-11-12, thay fluoxetin 20 mg): tuổi < 18; ô bệnh nền tích lưỡng cực, động kinh; eGFR < 10;
  // ô "Tiền sử bệnh, phẫu thuật, nhập viện" ghi rối loạn cảm xúc lưỡng cực hoặc đang điều trị IMAO (chữ, hoặc thuốc dài hạn là IMAO)
  if(d.id === 'prozac10'){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k), rn = renalOf(p);
    const age = ageOf(p, v.date); if(age != null && age < 18) r.push(`${age} tuổi (< 18)`);
    if(pcs.includes('bipolar')) r.push('hồ sơ nền tích rối loạn cảm xúc lưỡng cực');
    if(pcs.includes('epilepsy')) r.push('hồ sơ nền tích động kinh');
    if(rn && rn.egfr != null && rn.egfr < 10) r.push(`eGFR ≈ ${fmtN(rn.egfr)} (< 10)`);
    if(say('roi loan cam xuc luong cuc')) r.push('tiền sử ghi rối loạn cảm xúc lưỡng cực');
    if(MAOI_KW.some(say) || ctxOf(p, v).longMeds.some(lm => isMaoi(lm.drug) || MAOI_KW.some(k => norm(lm.name || '').includes(k)))) r.push('đang điều trị thuốc nhóm IMAO (MAOI)');
    if(r.length) out.push('prozac (fluoxetin 10 mg): ' + r.join('; '));
  }
  // Risperidon (bác sĩ đặt 2026-11-07, áp cho mọi risperidon): < 18 tuổi kèm cân nặng < 50 kg; ô tiền sử ghi điều trị paroxetin, furosemid, chẹn alpha giao cảm, levodopa
  // (hoặc thuốc dài hạn có các thuốc này); tích ô động kinh, uống rượu (mục nguy cơ), rối loạn / lo ngại chức năng tình dục, rối loạn cương; Parkinson, sa sút trí tuệ thể Lewy,
  // bệnh mạch ngoại biên (chữ hoặc ô tích). Mang thai / cho con bú: quy tắc chung nhóm neuro. Xơ gan, bệnh thận mạn → cảnh báo giảm liều ở checkAll (risperidonDoseWarn)
  if(norm(d.hc || '').includes('risperidon')){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k), a = ageOf(p, v.date);
    const vt = v.vitals || {}, w = num(vt.weight) || num(p.weight);
    if(a != null && a < 18 && w != null && w < 50) r.push(`${a} tuổi, cân nặng ${fmtN(w)} kg (< 18 tuổi và < 50 kg)`);
    const ALPHA = ['chen alpha', 'doxazosin', 'prazosin', 'terazosin', 'tamsulosin', 'alfuzosin', 'silodosin'];
    const DRUGS = [['paroxetin', ['paroxetin', 'paroxetine']], ['furosemid', ['furosemid', 'furosemide']], ['thuốc chẹn alpha giao cảm', ALPHA], ['levodopa', ['levodopa']]];
    const longN = ctxOf(p, v).longMeds.map(lm => norm(lm.name));
    DRUGS.forEach(([l, kws]) => { if(kws.some(say) || kws.some(k => longN.some(n => n.includes(k)))) r.push('đang điều trị ' + l); });
    if(pcs.includes('epilepsy')) r.push('tích ô động kinh');
    if(['some', 'heavy'].includes((p.risk || {}).alcohol)) r.push('có uống rượu bia');
    if(pcs.includes('sexual_dysf') || pcs.includes('erectile_dysf')) r.push('rối loạn / lo ngại chức năng tình dục');
    if(pcs.includes('parkinson') || say('parkinson')) r.push('Parkinson');
    if(say('lewy') || say('the lewy')) r.push('sa sút trí tuệ thể Lewy');
    if(pcs.includes('pad') || say('benh mach ngoai bien') || say('benh dong mach ngoai bien')) r.push('bệnh mạch ngoại biên');
    if(r.length) out.push('risperidon: ' + r.join('; '));
  }
  // Rivastigmin 1,5 mg (bác sĩ đặt 2026-11-07, chỉ bản 1,5 mg): BMI < 19 (cân nặng / chiều cao lượt khám, thiếu thì lấy hồ sơ) → không kê
  if(d.id === 'riva15' || /rivastigmin\s*1[,.]5\s*mg/i.test(d.n || '')){
    const vt = v.vitals || {}, b = bmiOf(num(vt.weight) || p.weight, num(vt.height) || p.height);
    if(b != null && b < 19) out.push(`rivastigmin: BMI ${fmtN(b, 1)} (< 19)`);
  }
  // Ức chế cholinesterase (bác sĩ đặt 2026-11-07): chỉ xét ô tích ở hồ sơ nền (p.conds) — trầm cảm / lo âu, hen / COPD, rối loạn tiền đình, rối loạn nhịp, loét dạ dày, động kinh
  if((d.tags || []).includes('ache_inh') || d.cls === 'Ức chế cholinesterase'){
    const pcs = p.conds || [];
    const r = [['depression', 'trầm cảm / lo âu'], ['asthma', 'hen / COPD'], ['vestibular', 'rối loạn tiền đình'], ['af', 'rối loạn nhịp'], ['peptic', 'viêm / loét dạ dày – tá tràng'], ['epilepsy', 'động kinh']]
      .filter(([k]) => pcs.includes(k)).map(([, t]) => t);
    if(r.length) out.push('ức chế cholinesterase: hồ sơ nền tích ' + r.join(', '));
  }
  // Atomoxetin (bác sĩ đặt 2026-11-05): tiền sử glôcôm góc đóng, u tuỷ thượng thận, THA, rối loạn nhịp, suy dinh dưỡng, phì đại tiền liệt tuyến, rối loạn tiền đình (ô tích hoặc chữ);
  // mang thai / cho con bú: quy tắc chung nhóm thần kinh – tâm thần (d.g === 'neuro')
  if(H.includes('atomoxetin')){
    const say = k => mentionsSymptom(p.condNote || '', k);
    const r = [['glaucoma', 'glôcôm góc đóng', ['glocom', 'glaucoma', 'tang nhan ap']], ['', 'u tuỷ thượng thận', ['u tuy thuong than', 'pheochromocytoma', 'u te bao uu crom', 'u tuy tuyen thuong than']],
      ['htn', 'tăng huyết áp', ['tang huyet ap']], ['af', 'rối loạn nhịp', ['roi loan nhip', 'rung nhi', 'ngoai tam thu']], ['malnutrition', 'suy dinh dưỡng', ['suy dinh duong']],
      ['bph', 'phì đại tiền liệt tuyến', ['phi dai tien liet tuyen', 'phi dai tuyen tien liet', 'tang san tien liet tuyen']], ['vestibular', 'rối loạn tiền đình', ['roi loan tien dinh']]]
      .filter(([k, , kws]) => (k && C.has(k)) || kws.some(say)).map(([, t]) => t);
    if(r.length) out.push('atomoxetin: tiền sử ' + r.join(', '));
  }
  // Clonidin (bác sĩ đặt 2026-11-05): tiền sử glôcôm góc đóng, u tuỷ thượng thận, THA, rối loạn nhịp, rối loạn tiền đình (ô tích hoặc chữ), xơ gan (chữ);
  // mang thai / cho con bú: quy tắc chung nhóm thần kinh – tâm thần
  if(H.includes('clonidin')){
    const say = k => mentionsSymptom(p.condNote || '', k);
    const r = [['glaucoma', 'glôcôm góc đóng', ['glocom', 'glaucoma', 'tang nhan ap']], ['', 'u tuỷ thượng thận', ['u tuy thuong than', 'pheochromocytoma', 'u te bao uu crom', 'u tuy tuyen thuong than']],
      ['htn', 'tăng huyết áp', ['tang huyet ap']], ['af', 'rối loạn nhịp', ['roi loan nhip', 'rung nhi', 'ngoai tam thu']], ['vestibular', 'rối loạn tiền đình', ['roi loan tien dinh']], ['', 'xơ gan', ['xo gan']]]
      .filter(([k, , kws]) => (k && C.has(k)) || kws.some(say)).map(([, t]) => t);
    if(r.length) out.push('clonidin: tiền sử ' + r.join(', '));
  }
  // Piracetam (bác sĩ đặt 2026-11-05; cập nhật 2026-11-07: thêm MLCT < 20, xuất huyết não chữ hoặc ICD I61–I62): CrCl < 20; tiền sử ghi xơ gan / đột quỵ; đang mang thai; đang cho con bú; rối loạn tiền đình (ô tích hoặc ghi trong tiền sử)
  if(H.includes('piracetam')){
    const r = [], C2 = (ctx || ctxOf(p, v)), say = k => mentionsSymptom(p.condNote || '', k), rn = renalOf(p);
    if(rn && rn.crcl != null && rn.crcl < 20) r.push(`CrCl ≈ ${fmtN(rn.crcl)} mL/phút (< 20)`);
    else if(rn && rn.egfr != null && rn.egfr < 20) r.push(`MLCT ≈ ${fmtN(rn.egfr)} mL/phút/1,73 m² (< 20)`);
    const hx = [];
    if(say('xo gan')) hx.push('xơ gan');
    if(say('xuat huyet nao') || say('chay mau nao') || dxCodes(v).some(c => /^I6[12]/.test(c))) hx.push('xuất huyết não');
    if(['dot quy', 'tai bien mach mau nao', 'nhoi mau nao'].some(say)) hx.push('đột quỵ');
    if(hx.length) r.push('tiền sử ghi ' + hx.join(', '));
    if(d.g !== 'neuro'){ const pr = pregnancyReason(p, v, C2); if(pr) r.push('đang mang thai: ' + pr); if(breastfeeding(p, v, C2)) r.push('đang cho con bú'); }
    if(C2.conds.has('vestibular') || say('roi loan tien dinh')) r.push('rối loạn tiền đình');
    if(r.length) out.push('piracetam: ' + r.join('; '));
  }
  // Sildenafil, tadalafil — nhóm ức chế PDE5 (bác sĩ đặt 2026-11-02; tadalafil cùng quy tắc): đang dùng nitroglycerin / isosorbid (nitrat — LEC6: chống chỉ định); tiền sử nhồi máu cơ tim, đột quỵ,
  // rối loạn nhịp, suy tim, bệnh mạch vành; HA < 90/50 hoặc > 170/100 (sinh hiệu lượt khám này)
  // Tramadol + bất kỳ thuốc điều trị bệnh tâm thần (bác sĩ đặt 2026-11-15): tăng nguy cơ co giật — chặn cả hai chiều (kê tramadol khi đơn / thuốc dài hạn có thuốc tâm thần,
  // và kê thuốc tâm thần khi đã có tramadol). Thuốc tâm thần = nhóm 'neuro' trừ hỗ trợ / tuần hoàn não, peptid, ức chế cholinesterase, NMDA, ergot, MAO-B (Parkinson), thuốc tăng tỉnh táo (ngủ rũ)
  {
    const isTrama = x => !!x && norm(x.hc || '').includes('tramadol');
    const isPsy = x => !!x && x.g === 'neuro' && !/ho tro|peptid|cholinesterase|nmda|ergot|mao typ b|tang tinh tao/.test(norm(x.cls || ''));
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, d: x}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', d: m.drug, t: norm(m.name || '')})));
    if(isTrama(d)){ const h = oth.filter(o => isPsy(o.d)).map(o => o.name); if(h.length) out.push('tramadol: đang dùng thuốc điều trị bệnh tâm thần (' + h.join(', ') + ') — tăng nguy cơ co giật'); }
    else if(isPsy(d)){ const h = oth.filter(o => isTrama(o.d) || (o.t || '').includes('tramadol')).map(o => o.name); if(h.length) out.push('đang dùng tramadol (' + h.join(', ') + ') — tăng nguy cơ co giật'); }
  }
  // Cặp không kê cùng (bác sĩ đặt 2026-11-15) — đơn hoặc thuốc dài hạn (nhận cả theo tên ghi tay), chặn cả hai chiều:
  //   fluoxetin × TCA (3 vòng), thioridazin, pimozid, alprazolam, codein (buspiron: đã có quy tắc riêng, hai chiều); sertralin × pimozid, disulfiram
  {
    const TCA_KW = ['amitriptylin', 'nortriptylin', 'imipramin', 'clomipramin', 'doxepin', 'desipramin', 'trimipramin', 'dosulepin', 'amoxapin'];
    const NO_WITH = [
      {host: 'fluoxetin', kws: ['fluoxetin', 'prozac'], parts: [['TCA (chống trầm cảm 3 vòng)', x => /3 vong/.test(norm(x.cls || '')), TCA_KW], ['thioridazin', null, ['thioridazin']],
        ['pimozid', null, ['pimozid']], ['alprazolam', null, ['alprazolam']], ['codein', null, ['codein']]]},
      {host: 'sertralin', kws: ['sertralin'], parts: [['pimozid', null, ['pimozid']], ['disulfiram', null, ['disulfiram']]]}];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || ''));
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, d: x, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', d: m.drug, t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    const dt = txt(d);
    NO_WITH.forEach(R => {
      const partOf = (x, t) => R.parts.find(([, f, kws]) => (x && f && f(x)) || kws.some(k => t.includes(k)));
      const isHost = t => R.kws.some(k => t.includes(k));
      if(isHost(dt)){ const h = oth.map(o => { const q = partOf(o.d, o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean);
        if(h.length) out.push(`${R.host} không kê cùng: ` + h.join('; ')); }
      else { const q = partOf(d, dt); if(q){ const f = oth.filter(o => isHost(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng ${R.host} (${f.join(', ')}) — không kê cùng ${q[0]}`); } }
    });
  }
  // Milnacipran (Gligca 25 mg; bác sĩ đặt 2026-11-16): bệnh sử táo bón (không phủ định); eGFR / CrCl < 30; không kê cùng digoxin (tăng tác dụng huyết động bất lợi),
  // clonidin (ức chế tác dụng chống tăng huyết áp), clomipramin (hạ huyết áp tư thế) — đơn hoặc thuốc dài hạn, chặn cả hai chiều
  {
    const MIL_PART = [['digoxin', 'tăng tác dụng huyết động bất lợi'], ['clonidin', 'ức chế tác dụng chống tăng huyết áp'], ['clomipramin', 'hạ huyết áp tư thế']];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isMil = t => t.includes('milnacipran') || t.includes('gligca');
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    if(isMil(dt)){
      const r = [], rn = renalOf(p);
      if(saysNotNeg(v.hpi || '', 'tao bon')) r.push('bệnh sử táo bón');
      if(rn && rn.egfr != null && rn.egfr < 30) r.push(`MLCT ≈ ${fmtN(rn.egfr)} mL/phút/1,73 m² (< 30)`);
      else if(rn && rn.crcl != null && rn.crcl < 30) r.push(`CrCl ≈ ${fmtN(rn.crcl)} mL/phút (< 30)`);
      oth.forEach(o => { const q = MIL_PART.find(([k]) => o.t.includes(k)); if(q) r.push(`đang dùng ${o.name} — ${q[1]}`); });
      if(r.length) out.push('milnacipran: ' + r.join('; '));
    } else { const q = MIL_PART.find(([k]) => dt.includes(k)); if(q){ const f = oth.filter(o => isMil(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng milnacipran (${f.join(', ')}) — ${q[1]}`); } }
  }
  // Vareniclin (bác sĩ đặt 2026-11-17): tiền sử động kinh (ô tích hoặc ghi chữ)
  if(norm(d.hc || '').includes('vareniclin') && ((p.conds || []).includes('epilepsy') || ['dong kinh', 'co giat'].some(k => mentionsSymptom(p.condNote || '', k)))) out.push('vareniclin: tiền sử động kinh');
  // Oseltamivir (bác sĩ đặt 2026-11-29): CrCl < 10 mL/phút (chưa có CrCl thì dùng eGFR); tiền sử thận nhân tạo / chạy thận / lọc máu (ô tiền sử ghi chữ)
  if(norm(d.hc || '').includes('oseltamivir')){
    const r = [], rn = renalOf(p);
    if(rn && rn.crcl != null && rn.crcl < 10) r.push(`CrCl ≈ ${fmtN(rn.crcl)} mL/phút (< 10)`);
    else if(rn && rn.crcl == null && rn.egfr != null && rn.egfr < 10) r.push(`MLCT ≈ ${fmtN(rn.egfr)} mL/phút/1,73 m² (< 10; chưa có CrCl)`);
    if(['than nhan tao', 'chay than', 'loc mau', 'loc mau chu ky', 'tham phan'].some(k => mentionsSymptom(p.condNote || '', k))) r.push('tiền sử thận nhân tạo');
    if(r.length) out.push('oseltamivir: ' + r.join('; '));
  }
  // Aciclovir 800 mg (bác sĩ đặt 2026-12-06): < 2 tuổi, mang thai, bệnh thận mạn (ô / chữ tiền sử), eGFR < 60, động kinh (ô / chữ), xơ gan (ô bệnh gan mạn / chữ)
  if(/aciclovir|acyclovir/.test(norm(d.hc || '')) && /800/.test(d.n || '')){
    const r = [], age = ageOf(p, v && v.date), note = p.condNote || '', cs = p.conds || [], say = k => saysNotNeg(note, k), rn = renalOf(p);
    if(age != null && age < 2) r.push(`${age} tuổi (< 2)`);
    const pr = pregnancyReason(p, v, ctx); if(pr) r.push('đang mang thai: ' + pr);
    if(cs.includes('ckd') || say('benh than man') || say('suy than man')) r.push('tiền sử bệnh thận mạn');
    if(rn && rn.egfr != null && rn.egfr < 60) r.push(`eGFR ≈ ${fmtN(rn.egfr)} (< 60)`);
    if(cs.includes('epilepsy') || say('dong kinh')) r.push('tiền sử động kinh');
    if(cs.includes('liver') || say('xo gan')) r.push('tiền sử xơ gan / bệnh gan mạn');
    if(r.length) out.push('aciclovir 800 mg: ' + r.join('; '));
  }
  // Aciclovir không kê cùng zidovudin, theophylin, methotrexat — chặn hai chiều (bác sĩ đặt 2026-12-06; DTQG 3 tr. 133: tăng độc tính thần kinh / tăng AUC theophylin / độc thận)
  {
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), isAc = t => /aciclovir|acyclovir/.test(t);
    const ACPART = [['zidovudin', ['zidovudin', 'azt']], ['theophylin', ['theophylin', 'aminophylin']], ['methotrexat', ['methotrexat']]];
    const partOf = t => ACPART.find(([, k]) => k.some(x => (' ' + t).includes(' ' + x))), dt = txt(d);
    if(isAc(dt) || partOf(dt)){
      const oth = (v ? (v.rx || []) : []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
        .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
      if(isAc(dt)){ const h = oth.map(o => { const q = partOf(o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean); if(h.length) out.push('aciclovir không kê cùng: ' + h.join('; ')); }
      else { const q = partOf(dt), f = oth.filter(o => isAc(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng aciclovir (${f.join(', ')}) — không kê cùng ${q[0]}`); }
    }
  }
  // Vitamin A / retinol (bác sĩ đặt 2026-12-06; DTQG 3 – Retinol, tr. 1412–1414): chống chỉ định — mẫn cảm, đã quá liều vitamin A, hội chứng kém hấp thu
  // (chế phẩm uống liều cao), mang thai; tương tác nghiêm trọng (chặn hai chiều) — retinoid (isotretinoin, tretinoin, acitretin, etretinat: tăng ADR, nguy cơ quá liều),
  // cyclin đường toàn thân (tetracyclin, doxycyclin, minocyclin: vitamin A ≥ 10 000 IU/ngày tăng áp lực nội sọ)
  {
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), isVA = t => /\b(vitamin a|retinol)\b/.test(t) && !/\b(tra mat|nho mat|boi)\b/.test(t);
    const VAPART = [['retinoid (tăng ADR, nguy cơ quá liều vitamin A)', ['isotretinoin', 'tretinoin', 'acitretin', 'etretinat']], ['cyclin (tăng áp lực nội sọ)', ['tetracyclin', 'doxycyclin', 'minocyclin']]];
    const partOf = t => !/\b(tra mat|nho mat|boi)\b/.test(t) && VAPART.find(([, k]) => k.some(x => t.includes(x)));
    const dt = txt(d);
    if(isVA(dt) || partOf(dt)){
      const oth = (v ? (v.rx || []) : []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
        .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
      if(isVA(dt)){
        const r = [], note = p.condNote || '', alg = norm(p.allergyText || '');
        if(/\b(vitamin a|retinol)\b/.test(alg)) r.push('dị ứng vitamin A');
        if(/(qua lieu|ngo doc) (vitamin a|retinol)/.test(norm(note))) r.push('tiền sử quá liều vitamin A');
        if(saysNotNeg(note, 'kem hap thu')) r.push('hội chứng kém hấp thu');
        const pr = pregnancyReason(p, v, ctx); if(pr) r.push('đang mang thai: ' + pr);
        const h = oth.map(o => { const q = partOf(o.t); return q ? `${o.name} — ${q[0]}` : null; }).filter(Boolean);
        if(h.length) r.push('không kê cùng: ' + h.join('; '));
        if(r.length) out.push('vitamin A (DTQG 3): ' + r.join('; '));
      } else {
        const q = partOf(dt), f = oth.filter(o => isVA(o.t)).map(o => o.name);
        if(f.length) out.push(`đang dùng vitamin A (${f.join(', ')}) — không kê cùng ${q[0]} (DTQG 3)`);
      }
    }
  }
  // Sốt xuất huyết Dengue (A90, A91, A97.x — chính / phụ) → không kê aspirin, ibuprofen (bác sĩ đặt 2026-11-30)
  if(v && dxCodes(v).some(c => /^(A90|A91|A97)/i.test(c))){
    const t = norm((d.hc || '') + ' ' + (d.n || ''));
    if((d.tags || []).includes('aspirin') || /aspirin|acetylsalicylic/.test(t)) out.push('aspirin: sốt xuất huyết Dengue (nguy cơ chảy máu)');
    if(/ibuprofen/.test(t)) out.push('ibuprofen: sốt xuất huyết Dengue (nguy cơ chảy máu)');
  }
  // Sởi + < 18 tuổi → không kê aspirin (bác sĩ đặt 2026-11-30)
  if(((d.tags || []).includes('aspirin') || /aspirin|acetylsalicylic/.test(norm((d.hc || '') + ' ' + (d.n || '')))) && v && dxCodes(v).some(c => /^B05/i.test(c))){
    const age = ageOf(p, v.date); if(age != null && age < 18) out.push(`aspirin: sởi ở trẻ ${age} tuổi (< 18)`);
  }
  // Ribavirin (bác sĩ đặt 2026-12-07): bệnh mạch vành, rối loạn nhịp, suy tim, xơ gan (ô / chữ tiền sử / ICD), mang thai, CrCl < 50 (chưa có CrCl thì dùng eGFR),
  // thiếu máu (chữ tiền sử, ICD D50–D64, hemoglobin mới nhất thấp theo ngưỡng WHO). "Thiếu máu cơ tim / não / cục bộ…" không tính là thiếu máu
  // TDF (bác sĩ đặt 2026-12-18): < 12 tuổi hoặc < 25 kg → không kê; không kê cùng adefovir, aciclovir, ganciclovir, valaciclovir, valganciclovir (hai chiều, arv.js: tdfPairBlock)
  if(isTdfDrug(d)){ const a = ageOf(p, v.date || todayISO()), w = num(v.vitals && v.vitals.weight) ?? num(p.weight), r = [a != null && a < 12 && `${a} tuổi (< 12)`, w != null && w < 25 && `${fmtN(w)} kg (< 25)`].filter(Boolean); if(r.length) out.push('TDF: ' + r.join(', ') + ' — bác sĩ đặt: không kê'); }
  out.push(...tdfPairBlock(p, v, d, line));
  // TAF (bác sĩ đặt 2026-12-18): < 6 tuổi, < 25 kg hoặc eGFR < 15 → không kê; eGFR < 15 nhưng đang chạy thận nhân tạo → không chặn (bác sĩ chọn, theo nhãn FDA/EMA)
  if(arvCodes([d.n, d.hc].filter(Boolean).join(' ')).includes('TAF')){ const a = ageOf(p, v.date || todayISO()), w = num(v.vitals && v.vitals.weight) ?? num(p.weight), eg = (ctx || ctxOf(p, v)).egfr;
    const r = [a != null && a < 6 && `${a} tuổi (< 6)`, w != null && w < 25 && `${fmtN(w)} kg (< 25)`, eg != null && eg < 15 && !onDialysis(p, v) && `eGFR ≈ ${fmtN(eg)} (< 15, không chạy thận)`].filter(Boolean); if(r.length) out.push('TAF: ' + r.join(', ') + ' — bác sĩ đặt: không kê'); }
  // Entecavir + mang thai (ô bệnh nền / tiền sử ghi mang thai, hoặc β-hCG) → không kê (bác sĩ đặt 2026-12-18)
  if(norm(d.hc || '').includes('entecavir')){ const pr = pregnancyReason(p, v, ctx); if(pr || pregnantNow(p)) out.push('entecavir: mang thai' + (pr ? ' (' + pr + ')' : '') + ' — bác sĩ đặt: không kê'); }
  if(norm(d.hc || '').includes('ribavirin')){
    const r = [], note = p.condNote || '', cs = (ctx || ctxOf(p, v)).conds, say = k => saysNotNeg(note, k), rn = renalOf(p), pr = pregnancyReason(p, v, ctx);
    if(cs.has('cvd') || ['benh mach vanh', 'dau that nguc', 'thieu mau co tim', 'nhoi mau co tim', 'dat stent'].some(say)) r.push('tiền sử bệnh mạch vành');
    if(cs.has('af') || ['roi loan nhip', 'rung nhi', 'ngoai tam thu'].some(say)) r.push('tiền sử rối loạn nhịp');
    if(cs.has('heart_failure') || say('suy tim')) r.push('tiền sử suy tim');
    if(cs.has('liver') || say('xo gan')) r.push('tiền sử xơ gan / bệnh gan mạn');
    if(pr) r.push('đang mang thai: ' + pr);
    if(rn && rn.crcl != null && rn.crcl < 50) r.push(`CrCl ≈ ${fmtN(rn.crcl)} mL/phút (< 50)`);
    else if(rn && rn.crcl == null && rn.egfr != null && rn.egfr < 50) r.push(`eGFR ≈ ${fmtN(rn.egfr)} (< 50; chưa có CrCl)`);
    const an = norm(note).replace(/thieu mau (cuc bo )?(co tim|nao|cuc bo|mac treo|chi|ruot)/g, ' '), vs = (p.visits || []).filter(x => !v.date || !x.date || x.date <= v.date);
    const hb = vs.concat(vs.includes(v) ? [] : [v]).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).map(x => num(((x.orders || []).find(o => o.key === 'ctm' && num(o.value) != null) || {}).value)).find(x => x != null);
    const age = ageOf(p, v.date), low = age != null && age < 5 ? 110 : age != null && age < 12 ? 115 : age != null && age < 15 ? 120 : p.sex === 'Nam' ? 130 : 120;
    if(['thieu mau', 'thalassemia', 'tan mau bam sinh', 'hong cau hinh liem', 'hong cau liem'].some(k => saysNotNeg(an, k)) || vs.concat([v]).some(x => dxCodes(x).some(c => /^D(5\d|6[0-4])/.test(c)))) r.push('tiền sử thiếu máu');
    else if(hb != null && hb < low) r.push(`thiếu máu: hemoglobin ${fmtN(hb)} g/L (< ${low})`);
    if(r.length) out.push('ribavirin: ' + r.join('; '));
  }
  // Molnupiravir (bác sĩ đặt 2026-11-29): < 18 tuổi, mang thai
  if(norm(d.hc || '').includes('molnupiravir')){
    const r = [], age = ageOf(p, v && v.date), pr = pregnancyReason(p, v, ctx);
    if(age != null && age < 18) r.push(`${age} tuổi (< 18)`);
    if(pr) r.push(`đang mang thai: ${pr}`);
    if(r.length) out.push('molnupiravir: ' + r.join('; '));
  }
  // Naltrexon (bác sĩ đặt 2026-11-17): tiền sử xơ gan, rối loạn tiền đình (ô tích hoặc ghi chữ); AST hoặc ALT mới nhất > 2 lần giới hạn trên
  if(norm(d.hc || '').includes('naltrexon')){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k);
    if(pcs.includes('liver') || ['xo gan', 'benh gan man'].some(say)) r.push('tiền sử xơ gan');
    if(pcs.includes('vestibular') || ['roi loan tien dinh', 'hoi chung tien dinh'].some(say)) r.push('tiền sử rối loạn tiền đình');
    for(const k of ['ast', 'alt']){
      const o = latestOrder(p, v, k); if(!o) continue;
      const lb = LABS.find(l => l[1] === k), uln = upperRef(o.o.ref, upperRef(lb && lb[4], 40)), val = num(o.o.value);
      if(uln && val > 2 * uln) r.push(`${k.toUpperCase()} ${fmtN(val)} U/L (> 2 × ${fmtN(uln)}${o.current ? '' : ', ngày ' + fmtDate(o.date)})`);
    }
    if(r.length) out.push('naltrexon: ' + r.join('; '));
  }
  // Flibanserin (bác sĩ đặt 2026-11-15): tiền sử rối loạn tiền đình, xơ gan, hạ huyết áp (ô / chữ / ICD I95 / HA lượt khám < 90/60); giới nam
  if(norm(d.hc || '').includes('flibanserin')){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k), C3 = (ctx || ctxOf(p, v)).conds;
    if(pcs.includes('vestibular') || ['roi loan tien dinh', 'hoi chung tien dinh'].some(say)) r.push('tiền sử rối loạn tiền đình');
    if(pcs.includes('liver') || ['xo gan', 'suy gan', 'benh gan man'].some(say)) r.push('tiền sử xơ gan / bệnh gan mạn');
    const sb = num((v.vitals || {}).sbp), db = num((v.vitals || {}).dbp);
    if(C3.has('orthostatic') || ['ha huyet ap', 'huyet ap thap'].some(say) || dxCodes(v).some(c => /^I95/.test(c)) || (sb != null && sb < 90) || (db != null && db < 60)) r.push('hạ huyết áp' + (sb != null && sb < 90 || db != null && db < 60 ? ` (HA ${sb ?? '?'}/${db ?? '?'})` : ''));
    if(p.sex === 'Nam') r.push('bệnh nhân nam');
    if(r.length) out.push('flibanserin: ' + r.join('; '));
  }
  // Chẹn alpha giao cảm khi đơn / thuốc dài hạn đã có sildenafil, tadalafil (bác sĩ đặt 2026-11-15)
  if(['doxazosin', 'prazosin', 'terazosin', 'tamsulosin', 'alfuzosin', 'silodosin'].some(k => H.includes(k))){
    const pd = (v.rx || []).map(l => drugById(l.drugId)).filter(x => x && (expandTags(x.tags).has('pde5') || /sildenafil|tadalafil/.test(norm(x.hc || '')))).map(x => x.n)
      .concat((ctx || ctxOf(p, v)).longMeds.filter(m => m.tags.has('pde5') || /sildenafil|tadalafil|viagra|cialis/.test(norm(m.name || ''))).map(m => m.short || m.name));
    if(pd.length) out.push(`đang dùng ${[...new Set(pd)].join(', ')} — không kê cùng thuốc chẹn alpha giao cảm (tụt huyết áp tư thế)`);
  }
  const pde5 = ['sildenafil', 'tadalafil'].find(x => H.includes(x)) || (expandTags(d.tags).has('pde5') ? norm(d.hc || 'pde5') : '');
  if(pde5){
    const r = [], C2 = (ctx || ctxOf(p, v)), say = k => mentionsSymptom((p.condNote || '') + ' . ' + ((v && v.hpi) || ''), k);
    const nitr = C2.longMeds.filter(m => m.tags.has('nitrate') || /nitroglycerin|isosorbid|nitrat|nitromint|imdur/.test(norm(m.name))).map(m => m.short)
      .concat((v.rx || []).map(l => drugById(l.drugId)).filter(x => x && (expandTags(x.tags).has('nitrate') || /nitroglycerin|isosorbid/.test(norm(x.hc || '')))).map(x => x.n));
    if(nitr.length || ['nitroglycerin', 'isosorbid', 'dang dung nitrat'].some(say)) r.push('đang dùng nitrat' + (nitr.length ? ` (${[...new Set(nitr)].join(', ')})` : '') + ' — tụt huyết áp đột ngột, có thể tử vong (LEC6)');
    const hx = [];
    if(['nhoi mau co tim', 'nmct'].some(say) || dxCodes(v).some(c => /^I2[12]/.test(c))) hx.push('nhồi máu cơ tim');
    if(['dot quy', 'tai bien mach mau nao', 'nhoi mau nao', 'xuat huyet nao'].some(say) || dxCodes(v).some(c => /^I6[0-4]/.test(c))) hx.push('đột quỵ');
    if(C2.conds.has('af') || ['roi loan nhip', 'rung nhi', 'ngoai tam thu', 'nhip nhanh'].some(say)) hx.push('rối loạn nhịp');
    if(C2.conds.has('heart_failure') || say('suy tim')) hx.push('suy tim');
    if(C2.conds.has('cvd') || ['benh mach vanh', 'dau that nguc', 'thieu mau co tim', 'dat stent'].some(say)) hx.push('bệnh mạch vành / đột quỵ');
    if(hx.length) r.push('tiền sử ' + [...new Set(hx)].join(', '));
    const s = num((v.vitals || {}).sbp), dd = num((v.vitals || {}).dbp);
    if((s != null && s < 90) || (dd != null && dd < 50)) r.push(`huyết áp thấp ${s ?? '?'}/${dd ?? '?'} (< 90/50)`);
    if((s != null && s > 170) || (dd != null && dd > 100)) r.push(`huyết áp cao ${s ?? '?'}/${dd ?? '?'} (> 170/100)`);
    // Bác sĩ đặt thêm 2026-11-02: giới nữ; eGFR hoặc CrCl < 30
    if(p.sex === 'Nữ') r.push('bệnh nhân nữ');
    if(C2.age != null && C2.age < 18) r.push(`bệnh nhân ${C2.age} tuổi (< 18)`);
    const rn = renalOf(p);
    if(rn && ((rn.egfr != null && rn.egfr < 30) || (rn.crcl != null && rn.crcl < 30))) r.push(`chức năng thận giảm nặng (${[rn.egfr != null ? 'eGFR ≈ ' + fmtN(rn.egfr) : '', rn.crcl != null ? 'CrCl ≈ ' + fmtN(rn.crcl) : ''].filter(Boolean).join(', ')} — < 30)`);
    // Bác sĩ đặt 2026-11-15: không kê cùng thuốc chẹn alpha giao cảm (đơn hoặc thuốc dài hạn) — tụt huyết áp tư thế
    const AB = ['doxazosin', 'prazosin', 'terazosin', 'tamsulosin', 'alfuzosin', 'silodosin', 'chen alpha'];
    const ab = C2.longMeds.filter(m => AB.some(k => norm(m.name || '').includes(k))).map(m => m.short || m.name)
      .concat((v.rx || []).map(l => drugById(l.drugId)).filter(x => x && AB.some(k => norm(x.hc + ' ' + x.n).includes(k))).map(x => x.n));
    if(ab.length || ['chen alpha', 'tamsulosin', 'doxazosin', 'alfuzosin'].some(say)) r.push('đang dùng thuốc chẹn alpha giao cảm' + (ab.length ? ` (${[...new Set(ab)].join(', ')})` : '') + ' — tụt huyết áp tư thế');
    if(r.length) out.push(pde5 + ': ' + r.join('; '));
  }
  // Thuốc tăng huyết áp nhóm A, B, C, D: chống chỉ định theo VNHA 2026 (bác sĩ đặt 2026-10-30)
  out.push(...htnBlockReasons(p, v, d, ctx));
  // Tích ô "Động kinh" ở hồ sơ nền → không kê SSRI (bác sĩ đặt 2026-10-25; chỉ theo ô tích, không theo ICD / chữ)
  if((p.conds || []).includes('epilepsy') && d && (d.cls === 'SSRI' || expandTags(d.tags).has('ssri'))) out.push('hồ sơ nền tích ô động kinh (SSRI có thể hạ ngưỡng co giật)');
  if(C.has('epilepsy')){
    if(H.includes('bupropion')) out.push('bệnh nền động kinh (bupropion hạ ngưỡng co giật rõ)');
    else if(H.includes('clomipramin')) out.push('bệnh nền động kinh (clomipramin hạ ngưỡng co giật mạnh nhất nhóm 3 vòng)');
    else if(isTca(d) && line){ const mg = dailyMg(d, line); if(mg != null && mg > TCA_EPI_MAX) out.push(`bệnh nền động kinh: thuốc chống trầm cảm 3 vòng liều cao ${fmtN(mg)} mg/ngày (> ${TCA_EPI_MAX} mg/ngày) — hạ ngưỡng co giật`); }
  }
  // Rối loạn / lo ngại rối loạn chức năng tình dục → không kê paroxetin (bác sĩ đặt 2026-10-25; paroxetin gây rối loạn tình dục nhiều nhất nhóm SSRI)
  if(H.includes('paroxetin')){ const s = sexualConcern(p, v, ctx); if(s) out.push(s + ' (paroxetin gây rối loạn chức năng tình dục nhiều nhất nhóm SSRI)'); }
  // Hút thuốc lá HOẶC béo phì (BMI ≥ 25) → không kê mirtazapin, paroxetin, olanzapin (bác sĩ đặt 2026-10-25; tăng cân, rối loạn chuyển hoá)
  if(['mirtazapin', 'paroxetin', 'olanzapin'].some(x => H.includes(x))){ const r = smokeObeseReasons(p, v); if(r.length) out.push(r.join('; ') + ' (thuốc gây tăng cân, rối loạn chuyển hoá)'); }
  // Mirtazapin: nghề nghiệp lái xe → không kê (bác sĩ đặt 2026-11-02; an thần, buồn ngủ ban ngày)
  if(H.includes('mirtazapin') && ['lai xe', 'tai xe', 'xe om', 'taxi', 'xe tai', 'xe khach', 'giao hang'].some(k => mentionsSymptom(p.job || '', k))) out.push(`nghề nghiệp lái xe (${p.job}) — mirtazapin gây an thần, buồn ngủ ban ngày`);
  // Venlafaxin: bệnh nền tăng huyết áp → không kê (bác sĩ đặt 2026-10-25; venlafaxin làm tăng huyết áp phụ thuộc liều)
  if(norm(d.hc || '').includes('venlafaxin') && (ctx || ctxOf(p, v)).conds.has('htn')) out.push('bệnh nền tăng huyết áp (venlafaxin làm tăng huyết áp phụ thuộc liều)');
  // Amitriptylin, imipramin (bác sĩ đặt 2026-11-02): tiền sử bệnh mạch vành, rối loạn nhịp, phì đại tiền liệt tuyến (ô tích hoặc ghi chữ) → không kê
  const tcaAI = ['amitriptylin', 'imipramin'].find(x => H.includes(x));
  if(tcaAI){
    const say = k => mentionsSymptom(p.condNote || '', k), r = [];
    if((C.has('cvd') && !(p.conds || []).includes('cvd')) || ['benh mach vanh', 'dau that nguc', 'thieu mau co tim', 'nhoi mau co tim', 'dat stent'].some(say)) r.push('bệnh mạch vành');
    if((C.has('af') && !(p.conds || []).includes('af')) || ['roi loan nhip', 'rung nhi', 'ngoai tam thu', 'nhip nhanh'].some(say)) r.push('rối loạn nhịp');
    if((C.has('bph') && !(p.conds || []).includes('bph')) || ['phi dai tien liet tuyen', 'phi dai tuyen tien liet', 'tang san tien liet tuyen'].some(say)) r.push('phì đại tiền liệt tuyến (bí tiểu)');
    if(r.length) out.push(tcaAI + ': tiền sử ' + r.join('; '));
  }
  // Alprazolam (bác sĩ đặt 2026-11-09): hồ sơ nền tích xơ gan, glôcôm góc đóng, hen / COPD, rối loạn tình dục; nghề nghiệp lái xe
  if(H.includes('alprazolam')){
    const pcs = p.conds || [];
    const r = [[['liver'], 'bệnh gan mạn / xơ gan'], [['glaucoma'], 'glôcôm góc đóng'], [['asthma'], 'hen / COPD'], [['sexual_dysf', 'erectile_dysf'], 'rối loạn chức năng tình dục']].filter(([ks]) => ks.some(k => pcs.includes(k))).map(([, l]) => l);
    if(r.length) out.push('alprazolam: hồ sơ nền tích ' + r.join(', '));
    if(['lai xe', 'tai xe', 'xe om', 'taxi', 'xe tai', 'xe khach', 'giao hang'].some(k => mentionsSymptom(p.job || '', k))) out.push(`nghề nghiệp lái xe (${p.job}) — alprazolam gây an thần, giảm tập trung`);
  }
  // Amitriptylin (bác sĩ đặt 2026-11-09): hồ sơ nền tích rối loạn tình dục, suy tim, xơ gan, lưỡng cực, động kinh; nghề nghiệp lái xe (rối loạn nhịp, mạch vành, phì đại TLT: khối trên;
  // mang thai / cho con bú: quy tắc chung nhóm neuro; < 12 tuổi nằm trong quy tắc TCA < 18 tuổi bên dưới)
  if(H.includes('amitriptylin')){
    const pcs = p.conds || [];
    const r = [[['sexual_dysf', 'erectile_dysf'], 'rối loạn chức năng tình dục'], [['heart_failure'], 'suy tim'], [['liver'], 'bệnh gan mạn / xơ gan'], ].filter(([ks]) => ks.some(k => pcs.includes(k))).map(([, l]) => l);
    if(r.length) out.push('amitriptylin: hồ sơ nền tích ' + r.join(', '));
    if(['lai xe', 'tai xe', 'xe om', 'taxi', 'xe tai', 'xe khach', 'giao hang'].some(k => mentionsSymptom(p.job || '', k))) out.push(`nghề nghiệp lái xe (${p.job}) — amitriptylin gây an thần, buồn ngủ`);
  }
  // Tuổi > 65 hoặc < 18 → không kê thuốc chống trầm cảm 3 vòng (TCA) và paroxetin (bác sĩ đặt 2026-10-25)
  //  > 65: kháng cholinergic mạnh — tiêu chí Beers; < 18: TCA độc tim, nguy hiểm khi quá liều; paroxetin tăng ý tưởng tự sát ở vị thành niên
  const ageNow = (ctx || ctxOf(p, v)).age;
  if(ageNow != null && (ageNow > 65 || ageNow < 18)){
    const tca = isTca(d);
    const old = ageNow > 65, who = `bệnh nhân ${ageNow} tuổi (${old ? '> 65' : '< 18'})`;
    if(tca) out.push(old ? `${who}: thuốc chống trầm cảm 3 vòng kháng cholinergic mạnh — lú lẫn, bí tiểu, té ngã, loạn nhịp (Beers)` : `${who}: thuốc chống trầm cảm 3 vòng độc tim, rất nguy hiểm khi quá liều ở trẻ em`);
    else if(d.cls === 'Benzodiazepin' || expandTags(d.tags).has('bzd')) out.push(old ? `${who}: benzodiazepin — té ngã, lú lẫn, suy giảm nhận thức (Beers)` : `${who}: benzodiazepin — quy tắc phòng khám không kê cho người dưới 18 tuổi`);
    else if(norm(d.hc || '').includes('paroxetin')) out.push(old ? `${who}: paroxetin kháng cholinergic, an thần, hạ huyết áp tư thế (Beers)` : `${who}: paroxetin không khuyến cáo ở trẻ em / vị thành niên (tăng ý tưởng tự sát, hiệu quả chưa chứng minh)`);
  }
  // Mang thai → không kê valproat, carbamazepin, paroxetin (bác sĩ đặt 2026-10-25; nguy cơ dị tật thai)
  const hc = norm(d.hc || ''), teratogen = ['valpro', 'carbamazepin', 'paroxetin'].find(k => hc.includes(k));
  const preg = teratogen ? pregnancyReason(p, v, ctx) : '';
  if(preg) out.push(`đang mang thai: ${preg} (${{valpro: 'valproat gây dị tật ống thần kinh, chậm phát triển', carbamazepin: 'carbamazepin gây dị tật ống thần kinh', paroxetin: 'paroxetin tăng nguy cơ dị tật tim thai'}[teratogen]})`);
  // Mang thai → không kê mọi thuốc nhóm thần kinh – tâm thần (g 'neuro'; bác sĩ đặt 2026-10-27, chọn cả gabapentin, ức chế cholinesterase)
  if(d.g === 'neuro' && !teratogen){ const pr = pregnancyReason(p, v, ctx); if(pr) out.push(`đang mang thai: ${pr} (quy tắc phòng khám: không kê thuốc nhóm thần kinh – tâm thần khi mang thai)`); }
  if(norm(d.hc || '').includes('valpro') && p.sex === 'Nữ' && !preg){
    const r = bhcgLatest(p, v), recent = r && (r.current || (v.date && r.date && daysBetween(r.date, v.date) <= 7));
    if(!recent) out.push('bệnh nhân nữ chưa có kết quả β-hCG' + (r ? ` gần đây (lần cuối ${fmtDate(r.date)})` : '') + ' — làm β-hCG trước khi kê valproat');
    else if(r.pos === true) out.push(`β-hCG ${r.text} (> 5 mIU/mL) — có thể đang mang thai, valproat gây dị tật thai`);
    else if(r.pos == null) out.push(`chưa đọc được kết quả β-hCG "${r.text}" — ghi số (mIU/mL) hoặc "âm tính"`);
  }
  // Fluoxetin: tiền sử ghi đang cho con bú (ô "Đang cho con bú" hoặc ghi trong "Tiền sử bệnh…") → không kê (bác sĩ đặt 2026-10-25;
  // fluoxetin và chất chuyển hoá có thời gian bán thải dài, tích luỹ ở trẻ bú mẹ)
  if(norm(d.hc || '').includes('fluoxetin') && breastfeeding(p, v, ctx)) out.push('tiền sử ghi đang cho con bú (fluoxetin bán thải dài, tích luỹ ở trẻ bú mẹ)');
  // Đang cho con bú → không kê mọi thuốc nhóm thần kinh – tâm thần (bác sĩ đặt 2026-10-27, cùng quy tắc mang thai)
  // Sertralin, paroxetin: được kê khi cho con bú (bác sĩ đặt 2026-11-12)
  else if(d.g === 'neuro' && !['sertralin', 'paroxetin'].some(k => norm(d.hc || '').includes(k)) && breastfeeding(p, v, ctx)) out.push('đang cho con bú (quy tắc phòng khám: không kê thuốc nhóm thần kinh – tâm thần khi cho con bú)');
  // Carbamazepin: điện tim có block nhĩ thất → không kê (bác sĩ đặt 2026-10-25; carbamazepin làm chậm dẫn truyền nhĩ thất)
  if(norm(d.hc || '').includes('carbamazepin')){
    const e = avBlock(p, v); if(e) out.push(`điện tim ${e.current ? 'lần khám này' : 'ngày ' + fmtDate(e.date)} có block nhĩ thất (carbamazepin làm chậm dẫn truyền nhĩ thất)`);
  }
  // Duloxetin: không kê khi AST/ALT > 3 lần giới hạn trên hoặc CrCl < 30 mL/phút (bác sĩ đặt 2026-10-25).
  // Chưa có cân nặng để tính CrCl thì dùng eGFR < 30 thay thế (ghi rõ trong lý do).
  if(norm(d.hc || '').includes('duloxetin')){
    const tx = transaminaseHigh(p, v); if(tx.length) out.push('men gan tăng > 3 lần: ' + tx.join(', '));
    const r = renalOf(p);
    if(r && r.crcl != null && r.crcl < 30) out.push(`CrCl ≈ ${fmtN(r.crcl)} mL/phút (< 30; ${r.src})`);
    else if(r && r.crcl == null && r.egfr != null && r.egfr < 30) out.push(`eGFR ≈ ${fmtN(r.egfr)} (< 30; chưa có cân nặng để tính CrCl; ${r.src})`);
    else if(r && r.egfr != null && r.egfr < 30) out.push(`eGFR ≈ ${fmtN(r.egfr)} (< 30; ${r.src})`);   // bác sĩ đặt 2026-11-14: eGFR < 30 (trước: < 15)
    // Bác sĩ đặt 2026-10-27: hồ sơ nền phì đại tiền liệt tuyến (ô tích hoặc tiền sử ghi) → chặn (duloxetin gây bí tiểu);
    // bệnh gan mạn / suy gan ghi bằng chữ ở tiền sử (ô tích "liver" đã chặn ở quy tắc bệnh gan phía trên)
    const note = p.condNote || '';
    if(C.has('bph') || ['phi dai tien liet tuyen', 'phi dai tuyen tien liet', 'tang san tien liet tuyen'].some(k => mentionsSymptom(note, k))) out.push('hồ sơ nền phì đại tiền liệt tuyến (duloxetin có thể gây bí tiểu)');
    if(!C.has('liver') && ['benh gan man', 'suy gan', 'xo gan', 'viem gan man'].some(k => mentionsSymptom(note, k))) out.push('tiền sử ghi bệnh gan mạn / suy gan (duloxetin chống chỉ định khi bệnh gan)');
    // Bác sĩ đặt 2026-11-14: uống rượu (mục nguy cơ "Rượu bia" chọn thỉnh thoảng / thường xuyên, hoặc tiền sử ghi uống rượu, nghiện rượu); glôcôm góc đóng chặn ở khối "chống chỉ định / thận trọng"
    if(['some', 'heavy'].includes((p.risk || {}).alcohol) || ['uong ruou', 'nghien ruou', 'su dung ruou', 'dung ruou', 'uong bia'].some(k => mentionsSymptom(note, k))) out.push('tiền sử uống rượu (duloxetin tăng nguy cơ tổn thương gan)');
  }
  // Zolpidem (bác sĩ đặt 2026-11-02): tiền sử hoặc bệnh sử ghi chóng mặt; tiền sử ghi suy gan, nhược cơ, ngưng thở khi ngủ (hoặc ICD G47.3) → không kê
  // Zolpidem (bác sĩ đặt thêm 2026-11-15): ô hen / COPD, ô xơ gan (hoặc chữ); mang thai / cho con bú chặn ở quy tắc chung nhóm thần kinh
  if(norm(d.hc || '').includes('zolpidem')){ const pcs = p.conds || [], r = []; if(pcs.includes('asthma')) r.push('hen / COPD'); if(pcs.includes('liver') || mentionsSymptom(p.condNote || '', 'xo gan')) r.push('xơ gan / bệnh gan mạn'); if(r.length) out.push('zolpidem: tiền sử ' + r.join(', ')); }
  if(norm(d.hc || '').includes('zolpidem')){
    const note = p.condNote || '', hx = note + ' . ' + ((v && v.hpi) || ''), r = [];
    if(['chong mat'].some(k => mentionsSymptom(hx, k))) r.push('tiền sử / bệnh sử ghi chóng mặt (nguy cơ té ngã)');
    if(['suy gan'].some(k => mentionsSymptom(note, k))) r.push('suy gan');
    if(['nhuoc co'].some(k => mentionsSymptom(note, k))) r.push('nhược cơ');
    // bác sĩ đặt thêm 2026-12-16: cả khi bệnh sử ghi hoặc tích ô ngáy / buồn ngủ ngày, giống benzodiazepin (Dược thư QG 2022 tr. 1725: chống chỉ định "chứng ngừng thở khi ngủ")
    if(osaKnownOrSuspected(p, v)) r.push('ngưng thở khi ngủ hoặc nghi ngưng thở khi ngủ (ức chế hô hấp; chống chỉ định — Dược thư QG 2022)');
    if(r.length) out.push('zolpidem: ' + r.join('; '));
  }
  // Benzodiazepin + ngưng thở khi ngủ (đã chẩn đoán hoặc nghi: tích ngáy / buồn ngủ ngày) → không kê — SmPC diazepam, lorazepam, clonazepam, alprazolam mục 4.3;
  // FDA Valium "sleep apnea syndrome" (2026-12-13, ca giả lập tuần 2 ngày 2, PGV-034)
  if(isBzd(d) && osaKnownOrSuspected(p, v)) out.push('benzodiazepin: ngưng thở khi ngủ hoặc nghi ngưng thở khi ngủ (chống chỉ định — SmPC diazepam, lorazepam, clonazepam, alprazolam mục 4.3)');
  // Ý tưởng / hành vi tự sát, tự hại → không kê thuốc chống trầm cảm 3 vòng (bác sĩ đặt 2026-12-14; độc tính tim, tử vong cao khi quá liều).
  // Nhận theo ô bảng kiểm dep_suicide hoặc bệnh sử ghi tự sát / tự tử / tự hại / muốn chết (không phủ định — saysNotNeg)
  if(isTca(d) && v){
    const hs = ((v.hpi || '') + ' . ' + (v.reason || ''));
    if((((v.mental || {}).sx) || []).includes('dep_suicide') || ['tu sat', 'tu tu', 'tu hai', 'muon chet', 'y nghi chet', 'tu gay thuong tich'].some(k => saysNotNeg(hs, k)))
      out.push('có ý tưởng / hành vi tự sát, tự hại — thuốc chống trầm cảm 3 vòng độc tính tim cao khi quá liều (quy tắc phòng khám)');
  }
  // Người lái xe (nghề nghiệp) → không kê thuốc ngủ nhóm Z, benzodiazepin (bác sĩ đặt 2026-12-14; an thần tồn dư, giảm phản xạ khi lái xe)
  if((d.cls === 'Thuốc ngủ nhóm Z' || isBzd(d)) && ['lai xe', 'tai xe', 'xe om', 'taxi', 'xe tai', 'xe khach', 'giao hang'].some(k => mentionsSymptom(p.job || '', k)))
    out.push(`nghề nghiệp lái xe (${p.job}) — ${isBzd(d) ? 'benzodiazepin' : 'thuốc ngủ nhóm Z'} gây an thần tồn dư, giảm phản xạ (quy tắc phòng khám)`);
  // Tuyến giáp (2026-12-14, PGV-120): levothyroxin × nhiễm độc giáp (SmPC Eltroxin 4.3); methylphenidat × cường giáp / nhiễm độc giáp (SmPC Ritalin, Concerta 4.3);
  // amiodaron × bằng chứng / tiền sử rối loạn chức năng tuyến giáp (SmPC amiodaron 4.3)
  { const hc = norm(d.hc || '');
    if(['levothyroxin', 'methylphenidat', 'amiodaron'].some(k => hc.includes(k))){
      const th = thyroidState(p, v);
      if(th.hyper && hc.includes('levothyroxin')) out.push(`levothyroxin: cường giáp / nhiễm độc giáp (${th.why}) — chống chỉ định (SmPC mục 4.3)`);
      if(th.hyper && hc.includes('methylphenidat')) out.push(`methylphenidat: cường giáp / nhiễm độc giáp (${th.why}) — chống chỉ định (SmPC Ritalin, Concerta mục 4.3)`);
      if(th.any && hc.includes('amiodaron')) out.push(`amiodaron: rối loạn chức năng tuyến giáp (${th.why}) — chống chỉ định (SmPC mục 4.3)`);
    } }
  // Zopiclon (bác sĩ đặt 2026-11-02): tiền sử hoặc bệnh sử ghi chóng mặt → không kê
  // Doxepin (bác sĩ đặt 2026-11-15, mọi doxepin): tiền sử phì đại tiền liệt tuyến, glôcôm góc đóng, rối loạn lưỡng cực, xơ gan (ô tích hoặc ghi chữ);
  // mang thai / cho con bú chặn ở quy tắc chung nhóm thần kinh; ô phì đại TLT, glôcôm, lưỡng cực cũng đã chặn ở khối "chống chỉ định" của TCA
  if(norm(d.hc || '').includes('doxepin')){
    const pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k);
    const L = [['bph', ['phi dai tien liet tuyen', 'phi dai tuyen tien liet', 'tang san tien liet tuyen'], 'phì đại tiền liệt tuyến'], ['glaucoma', ['glocom', 'glaucoma', 'tang nhan ap'], 'glôcôm góc đóng'],
      ['bipolar', ['roi loan cam xuc luong cuc', 'luong cuc'], 'rối loạn cảm xúc lưỡng cực'], ['liver', ['xo gan', 'benh gan man', 'suy gan'], 'xơ gan / bệnh gan mạn']];
    const r = L.filter(([k, kws]) => pcs.includes(k) || kws.some(say)).map(([, , l]) => l);
    if(r.length) out.push('doxepin: tiền sử ' + r.join(', '));
  }
  // Modafinil (bác sĩ đặt 2026-11-15): đang dùng thuốc tránh thai hằng ngày (chữ tiền sử / thuốc dài hạn); mang thai / cho con bú chặn ở quy tắc chung nhóm thần kinh
  if(norm(d.hc || '').includes('modafinil')){
    const OC = ['tranh thai', 'thuoc ngua thai', 'ethinyl', 'levonorgestrel', 'desogestrel', 'drospirenon', 'gestoden', 'norethisteron', 'cyproteron'];
    if(OC.some(k => mentionsSymptom(p.condNote || '', k)) || (ctx || ctxOf(p, v)).longMeds.some(m => OC.some(k => norm(m.name || '').includes(k)))) out.push('modafinil: đang dùng thuốc tránh thai hằng ngày (modafinil làm giảm hiệu quả tránh thai)');
  }
  // Melatonin (bác sĩ đặt 2026-11-15): > 65 hoặc < 18 tuổi; xơ gan (ô hoặc chữ); bệnh thận mạn (ô hoặc chữ); mang thai / cho con bú chặn ở quy tắc chung nhóm thần kinh
  if(norm(d.hc || '').includes('melatonin')){
    const r = [], pcs = p.conds || [], say = k => mentionsSymptom(p.condNote || '', k), age = ageOf(p, v.date);
    if(age != null && (age > 65 || age < 18)) r.push(`${age} tuổi (${age > 65 ? '> 65' : '< 18'})`);
    if(pcs.includes('liver') || say('xo gan')) r.push('tiền sử xơ gan / bệnh gan mạn');
    if(pcs.includes('ckd') || ['benh than man', 'suy than man', 'suy than'].some(say)) r.push('tiền sử bệnh thận mạn');
    if(r.length) out.push('melatonin: ' + r.join('; '));
  }
  // Zopiclon (bác sĩ đặt 2026-11-15): ô bệnh nền rối loạn tiền đình, hen / COPD
  if(norm(d.hc || '').includes('zopiclon')){ const pcs = p.conds || [], r = [['vestibular', 'rối loạn tiền đình'], ['asthma', 'hen / COPD']].filter(([k]) => pcs.includes(k)).map(([, l]) => l); if(r.length) out.push('zopiclon: hồ sơ nền tích ' + r.join(', ')); }
  if(norm(d.hc || '').includes('zopiclon') && mentionsSymptom((p.condNote || '') + ' . ' + ((v && v.hpi) || ''), 'chong mat')) out.push('zopiclon: tiền sử / bệnh sử ghi chóng mặt (nguy cơ té ngã)');
  // Zopiclon, eszopiclon + ngưng thở khi ngủ NẶNG → không kê (SmPC Zimovane, Sanofi, sửa 11/02/2026; SmPC Lunivia, emc 02/2026 — mục 4.3); có / nghi mà chưa rõ mức → chỉ cảnh báo ở checkAll (2026-12-16, PGV-129)
  if(norm(d.hc || '').includes('zopiclon') && osaSevere(p, v)) out.push('zopiclon / eszopiclon: ngưng thở khi ngủ mức độ nặng (chống chỉ định — SmPC mục 4.3)');
  // Zaleplon (bác sĩ đặt 2026-11-02): tiền sử ghi suy gan → không kê
  if(norm(d.hc || '').includes('zaleplon') && mentionsSymptom(p.condNote || '', 'suy gan')) out.push('zaleplon: tiền sử suy gan');
  // Zaleplon (bác sĩ đặt thêm 2026-11-15): xơ gan (ô tích hoặc ghi chữ)
  if(norm(d.hc || '').includes('zaleplon') && ((p.conds || []).includes('liver') || mentionsSymptom(p.condNote || '', 'xo gan'))) out.push('zaleplon: tiền sử xơ gan / bệnh gan mạn');
  // Trazodon (bác sĩ đặt 2026-11-02): tiền sử bệnh mạch vành, rối loạn nhịp, suy gan; tuổi < 18 hoặc > 65 → không kê
  if(norm(d.hc || '').includes('trazodon')){
    const note = p.condNote || '', say = k => mentionsSymptom(note, k), r = [], a = ageOf(p, v.date);
    if(C.has('cvd') || ['benh mach vanh', 'dau that nguc', 'thieu mau co tim', 'nhoi mau co tim', 'dat stent'].some(say)) r.push('tiền sử bệnh mạch vành');
    if(C.has('af') || ['roi loan nhip', 'rung nhi', 'ngoai tam thu', 'nhip nhanh'].some(say)) r.push('tiền sử rối loạn nhịp');
    if(say('suy gan')) r.push('suy gan');
    // Bác sĩ đặt thêm 2026-11-16: xơ gan, rối loạn chức năng tình dục, ngất, rối loạn tiền đình (ô tích hoặc ghi chữ)
    const pcs = p.conds || [];
    if(pcs.includes('liver') || ['xo gan', 'benh gan man'].some(say)) r.push('tiền sử xơ gan');
    if(pcs.includes('sexual_dysf') || ['roi loan tinh duc', 'roi loan chuc nang tinh duc', 'roi loan cuong', 'liet duong', 'xuat tinh som', 'giam ham muon'].some(say)) r.push('tiền sử rối loạn tình dục');
    if(['ngat', 'ngat xiu', 'xiu'].some(say)) r.push('tiền sử ngất');
    if(pcs.includes('vestibular') || ['roi loan tien dinh', 'hoi chung tien dinh'].some(say)) r.push('tiền sử rối loạn tiền đình');
    if(a != null && a < 18) r.push(`${a} tuổi (< 18)`);
    if(a != null && a > 65) r.push(`${a} tuổi (> 65)`);
    if(r.length) out.push('trazodon: ' + r.join('; '));
  }
  // Trazodon không kê cùng digoxin, phenytoin, clonidin (bác sĩ đặt 2026-11-16) — đơn hoặc thuốc dài hạn, chặn cả hai chiều
  {
    const TZ_PART = ['digoxin', 'phenytoin', 'clonidin'];
    const txt = x => norm((x.hc || '') + ' ' + (x.n || '')), dt = txt(d), isTz = t => t.includes('trazodon');
    const oth = (v.rx || []).filter(l => !line || l.id !== line.id).map(l => drugById(l.drugId)).filter(x => x && x.id !== d.id).map(x => ({name: x.n, t: txt(x)}))
      .concat((ctx || ctxOf(p, v)).longMeds.map(m => ({name: (m.short || m.name) + ' (dài hạn)', t: norm(m.name || '') + ' ' + (m.drug ? txt(m.drug) : '')})));
    if(isTz(dt)){ const h = oth.map(o => { const k = TZ_PART.find(k => o.t.includes(k)); return k ? `${o.name} — ${k}` : null; }).filter(Boolean); if(h.length) out.push('trazodon không kê cùng: ' + h.join('; ')); }
    else { const k = TZ_PART.find(k => dt.includes(k)); if(k){ const f = oth.filter(o => isTz(o.t)).map(o => o.name); if(f.length) out.push(`đang dùng trazodon (${f.join(', ')}) — không kê cùng ${k}`); } }
  }
  if(isAgomelatine(d)){
    const tx = transaminaseHigh(p, v); if(tx.length) out.push('men gan tăng > 3 lần: ' + tx.join(', '));
    const ci = cyp1a2InhNames(p, v, ctx); if(ci.length) out.push('đang dùng thuốc ức chế mạnh CYP1A2: ' + ci.join(', '));
  }
  if(isSsriSnri(d)){ const r = ssriBlockReasons(p, v, ctx); if(r.length) out.push('nhóm SSRI/SNRI: ' + r.join('; ')); }
  if(isCitalopram(d)){ const e = qtcLong(p, v); if(e) out.push(`điện tim ${e.current ? 'lần khám này' : 'ngày ' + fmtDate(e.date)} mô tả QTc dài (citalopram/escitalopram kéo dài QT)`); }
  return out;
}
function bipolarHistory(p, v, ctx){
  ctx = ctx || ctxOf(p, v);
  const h = ((v && v.mental && v.mental.hist) || []);
  return ctx.conds.has('bipolar') || h.includes('mania') || h.includes('hypomania') || h.includes('mixed');
}

// entries: [{line:{id}, drug}] — mặc định lấy đơn thuốc của lượt khám
// Sertralin, fluvoxamin — cảnh báo giảm ½ liều (bác sĩ đặt 2026-10-27): chẩn đoán ICD trầm cảm (F32.x, F33.x, F34 / F34.1, F41.2,
// lưỡng cực giai đoạn trầm cảm F31.3–F31.5) VÀ (bệnh gan mạn / xơ gan HOẶC 6–12 tuổi). Chỉ cảnh báo, không chặn.
const DEP_ICD = /^(F32|F33|F34(\.1)?$|F41\.2|F31\.[345])/;
function halfDoseReasons(p, v, d, ctx){
  if(!d || !v || !['sertralin', 'fluvoxamin'].some(k => norm(d.hc || '').includes(k))) return [];
  if(!dxCodes(v).some(c => DEP_ICD.test(c))) return [];
  const out = [], a = ageOf(p, v.date);
  if((ctx || ctxOf(p, v)).conds.has('liver')) out.push('bệnh gan mạn / xơ gan');
  if(a != null && a >= 6 && a <= 12) out.push(`trẻ ${a} tuổi (6–12 tuổi)`);
  return out;
}
// Zolpidem — lưu ý khởi đầu 5 mg (bác sĩ đặt 2026-11-02): > 65 tuổi hoặc BMI < 19. Chỉ cảnh báo, không chặn.
function zolpidemLowStart(p, v, d){
  if(!d || !v || !norm(d.hc || '').includes('zolpidem')) return [];
  const out = [], a = ageOf(p, v.date), vt = v.vitals || {}, b = bmiOf(num(vt.weight) || p.weight, num(vt.height) || p.height);
  if(a != null && a > 65) out.push(`${a} tuổi (> 65)`);
  if(b != null && b < 19) out.push(`BMI ${fmtN(b, 1)} (< 19)`);
  return out;
}
// Ngưng thở khi ngủ đã chẩn đoán hoặc nghi (chữ ở tiền sử / bệnh sử, G47.3, tích ngáy / buồn ngủ ngày) — dùng chung cho benzodiazepin, zolpidem, zopiclon (PGV-129)
function osaKnownOrSuspected(p, v){
  const t = ((p && p.condNote) || '') + ' . ' + ((v && v.hpi) || ''), sx = ((v && v.mental) || {}).sx || [];
  return ['ngung tho khi ngu', 'ngung tho luc ngu'].some(k => mentionsSymptom(t, k)) || dxCodes(v).some(c => /^G47\.3/.test(c)) || sx.includes('osa_snore') || sx.includes('osa_day');
}
// Ngưng thở khi ngủ nặng: AHI > 30 (LEC2, cùng ngưỡng psyDx) hoặc tiền sử / bệnh sử ghi mức độ nặng, không phủ định
function osaSevere(p, v){
  const ahi = v ? orderNum(v, 'ahi') : null, t = ((p && p.condNote) || '') + ' . ' + ((v && v.hpi) || '');
  return (ahi != null && ahi > 30) || ['khi', 'luc'].some(w => ['nang', 'muc do nang'].some(m => mentionsSymptom(t, `ngung tho ${w} ngu ${m}`)));
}
// Zopiclon — giảm ½ liều (bác sĩ đặt 2026-11-02): người cao tuổi (> 65 tuổi) hoặc suy gan (ô bệnh gan / tiền sử ghi suy gan). Chỉ cảnh báo.
function zopicloneHalf(p, v, d, ctx){
  if(!d || !v || !norm(d.hc || '').includes('zopiclon')) return [];
  const out = [], a = ageOf(p, v.date);
  if(a != null && a > 65) out.push(`người cao tuổi (${a} tuổi)`);
  if((ctx || ctxOf(p, v)).conds.has('liver') || mentionsSymptom(p.condNote || '', 'suy gan')) out.push('suy gan');
  return out;
}
// Kết luận tổng điểm trắc nghiệm theo SCALE_BANDS; null nếu không có bảng hoặc chưa nhập / ngoài khoảng
function scaleResult(key, value, p, v){
  const alt = SCALE_BANDS_ALT[key], b = alt && p && alt.when(p, v) ? alt.bands : SCALE_BANDS[key], n = num(value); if(!b || n == null || n < 0) return null;
  const r = b.find(x => n <= x[0]); return r ? {t: r[1], lv: r[2]} : null;
}
// ---- Thuốc tăng huyết áp nhóm A (ức chế men chuyển / chẹn thụ thể), B (chẹn beta), C (chẹn kênh canxi), D (lợi tiểu thiazid / giống thiazid)
// Chống chỉ định → chặn kê (bác sĩ đặt 2026-10-30); thận trọng → cảnh báo. Nguồn: Khuyến cáo VSH/VNHA 2026, Bảng 10.5 và mục 10.3, 15 (thai kỳ).
function htnGroup(d){
  if(!d) return ''; const tg = expandTags(d.tags), h = norm(d.hc || '');
  if(tg.has('acei') || tg.has('arb')) return 'A';
  if(tg.has('beta_blocker')) return 'B';
  if(tg.has('ccb') || /dipin|diltiazem|verapamil/.test(h)) return 'C';
  if(tg.has('thiazide') || /indapamid|thiazid|chlortalidon/.test(h)) return 'D';
  return '';
}
const HTN_GNAME = {A: 'nhóm A (ức chế men chuyển / chẹn thụ thể angiotensin)', B: 'nhóm B (chẹn beta)', C: 'nhóm C (chẹn kênh canxi)', D: 'nhóm D (lợi tiểu thiazid / giống thiazid)'};
function latestPulse(p, v){ const vs = [v].concat((p.visits || []).filter(x => x !== v).sort((a, b) => String(b.date).localeCompare(String(a.date)))).filter(Boolean); for(const x of vs){ const n = num((x.vitals || {}).pulse); if(n != null) return {n, current: x === v}; } return null; }
function htnText(p, v){ return (p.condNote || '') + ' . ' + (p.allergyText || '') + ' . ' + ((v && v.hpi) || ''); }
function htnBlockReasons(p, v, d, ctx){
  const g = htnGroup(d); if(!g || !v) return [];
  const C = (ctx || ctxOf(p, v)).conds, h = norm(d.hc || ''), t = htnText(p, v), out = [], say = k => mentionsSymptom(t, k);
  const preg = pregnancyReason(p, v, ctx) || (['du dinh mang thai', 'ke hoach mang thai', 'muon co thai'].some(say) ? 'dự định mang thai' : '');
  if(g === 'A'){
    if(preg) out.push(`đang / dự định mang thai: ${preg} (ức chế men chuyển, chẹn thụ thể độc với thai)`);
    if(['hep dong mach than 2 ben', 'hep dong mach than hai ben', 'than doc nhat', 'mot than', 'chi con mot than'].some(say)) out.push('hẹp động mạch thận 2 bên hoặc chỉ có 1 thận');
    if(expandTags(d.tags).has('acei')){
      if(['phu mach', 'phu quincke'].some(say)) out.push('tiền sử phù mạch (ức chế men chuyển)');
      if(['loc huyet tuong', 'loc mau qua mang dac biet', 'mang an69'].some(say)) out.push('lọc huyết tương / lọc máu qua màng đặc biệt (ức chế men chuyển)');
    }
  }
  if(g === 'B'){
    if(C.has('asthma') && /propranolol|carvedilol|labetalol|nadolol/.test(h)) out.push('hen phế quản / COPD (chẹn beta không chọn lọc, chẹn alpha-beta)');
    const pu = latestPulse(p, v);
    if((pu && pu.n < 50) || ['nhip cham nang', 'block nhi that do 2', 'block nhi that do 3', 'block nhi that cap 2', 'block nhi that cap 3', 'hoi chung nut xoang'].some(say)) out.push('nhịp chậm nặng' + (pu && pu.n < 50 ? ` (mạch ${fmtN(pu.n)} l/ph)` : ''));
    if(['u tuy thuong than', 'u te bao ua crom', 'pheochromocytoma'].some(say)) out.push('u tuỷ thượng thận chưa điều trị (không dùng chẹn beta đơn độc)');
  }
  if(g === 'C' && /diltiazem|verapamil/.test(h) && C.has('heart_failure')) out.push('suy tim (chẹn kênh canxi không DHP chống chỉ định trong suy tim phân suất tống máu giảm)');
  if(g === 'D'){
    if(preg) out.push(`đang / dự định mang thai: ${preg} (VNHA 2026: lợi tiểu chống chỉ định)`);
    const na = latestOrder(p, v, 'na'), k = latestOrder(p, v, 'k');
    if((na && num(na.o.value) < 130) || ['ha natri mau'].some(say)) out.push('hạ natri máu rõ rệt' + (na && num(na.o.value) < 130 ? ` (Na ${fmtN(num(na.o.value), 1)})` : ''));
    if((k && num(k.o.value) < 3) || ['ha kali mau'].some(say)) out.push('hạ kali máu rõ rệt' + (k && num(k.o.value) < 3 ? ` (K ${fmtN(num(k.o.value), 1)})` : ''));
  }
  return out.length ? [`${HTN_GNAME[g]} chống chỉ định khi ${out.join('; ')} (VNHA 2026)`] : [];
}
function htnCautions(p, v, d, ctx){
  const g = htnGroup(d); if(!g || !v) return [];
  const C = (ctx || ctxOf(p, v)).conds, h = norm(d.hc || ''), t = htnText(p, v), out = [], say = k => mentionsSymptom(t, k);
  if(g === 'A'){
    if(say('hep dong mach than') && !['hep dong mach than 2 ben', 'hep dong mach than hai ben'].some(say)) out.push('hẹp động mạch thận');
    const k = latestOrder(p, v, 'k'); if(k && num(k.o.value) > 5) out.push(`tăng kali máu (K ${fmtN(num(k.o.value), 1)})`);
    if(expandTags(d.tags).has('acei') && ['loc mau', 'chay than nhan tao'].some(say)) out.push('đang lọc máu — kiểm tra loại màng lọc (chống chỉ định với màng đặc biệt)');
  }
  if(g === 'B'){
    if(C.has('asthma') && !/propranolol|carvedilol|labetalol|nadolol/.test(h)) out.push('hen phế quản / COPD (chẹn beta chọn lọc β1: thận trọng)');
    if(C.has('diabetes')) out.push('rối loạn dung nạp glucose / đái tháo đường');
    const pu = latestPulse(p, v); if(pu && pu.n >= 50 && pu.n < 60) out.push(`mạch chậm ${fmtN(pu.n)} l/ph`);
  }
  if(g === 'C' && !/diltiazem|verapamil/.test(h)){
    if(C.has('heart_failure')) out.push('suy tim (thận trọng khi suy tim mất bù)');
    if(say('hep van dong mach chu')) out.push('hẹp van động mạch chủ nặng');
  }
  if(g === 'D'){
    if(C.has('gout')) out.push('bệnh gút');
    if(C.has('diabetes')) out.push('rối loạn dung nạp glucose / đái tháo đường');
  }
  return out;
}
// ---- Nguy cơ tim mạch (Khuyến cáo VSH/VNHA 2026, Phần VII) ----
// 1) Bảng kiểm phân tầng VNHA 2026 (Hình 7.2): mức HA (tiền THA / độ 1 / độ 2) × yếu tố nguy cơ (Bảng 7.1), tổn thương cơ quan đích,
//    hội chứng tim – thận – chuyển hoá (CKM). 2) SCORE2-Asia Pacific (Hình PL1): tra bảng % nguy cơ 10 năm, 40–69 tuổi.
function labVal(p, v, k){ const r = latestOrder(p, v, k); return r ? num(r.o.value) : null; }
function cvRisk(p, v){
  const ctx = ctxOf(p, v), C = ctx.conds, a = ctx.age, male = p.sex === 'Nam', vt = v.vitals || {};
  const s = num(vt.sbp), d = num(vt.dbp);
  const ldl = labVal(p, v, 'ldl'), hdl = labVal(p, v, 'hdl'), tc = labVal(p, v, 'chol'), tg = labVal(p, v, 'tg'), glu = labVal(p, v, 'glu'), a1c = labVal(p, v, 'hba1c'), acr = labVal(p, v, 'acr');
  const rn = renalOf(p), egfr = rn ? rn.egfr : null;
  const smoke = (p.risk || {}).smoke === 'current';
  const famT = norm(p.famNote || '');
  const famCvd = /nhoi mau co tim|benh mach vanh|dot quy|tai bien mach mau nao|dot tu|dat stent|bac cau/.test(famT);
  const rf = [];
  if(a != null && (male ? a >= 60 : a >= 65)) rf.push(`Tuổi cao (${a})`);
  if(male) rf.push('Giới nam');
  if(smoke) rf.push('Hút thuốc lá');
  if(ldl != null && ldl >= 3.4) rf.push(`LDL-C ${fmtN(ldl, 1)} mmol/L (≥ 3,4)`);
  if(hdl != null && hdl < 1.0) rf.push(`HDL-C ${fmtN(hdl, 1)} mmol/L (< 1,0)`);
  if(famCvd) rf.push('Tiền sử gia đình bệnh tim mạch (đối chiếu: nam < 55, nữ < 65 tuổi)');
  const hmod = [];
  const ecg = latestEcg ? latestEcg(p, v) : null, ecgT = norm((ecg && (ecg.text || '')) || '');
  if(/day that trai|phi dai that trai|lvh/.test(ecgT)) hmod.push('Phì đại thất trái trên điện tim');
  if(acr != null && acr >= 3 && acr <= 30) hmod.push(`Vi albumin niệu (ACR ${fmtN(acr, 1)} mg/mmol)`);
  if(egfr != null && egfr >= 30 && egfr < 60) hmod.push(`eGFR ${fmtN(egfr)} (30–59)`);
  const ckm12 = [], ckm3 = [];
  const bmi = ctx.bmi, waist = num(vt.waist) ?? num(p.waist);
  if((bmi != null && bmi >= 23) || (waist != null && waist >= (male ? 90 : 80))) ckm12.push('Thừa cân / béo phì hoặc béo trung tâm');
  if((glu != null && glu >= 5.6 && glu < 7) || (a1c != null && a1c >= 5.7 && a1c < 6.5)) ckm12.push('Rối loạn dung nạp glucose / tiền đái tháo đường');
  if(tg != null && tg >= 1.5) ckm12.push(`Triglycerid ${fmtN(tg, 1)} mmol/L (≥ 1,5)`);
  if(egfr != null && egfr < 30) ckm3.push(`Bệnh thận mạn nguy cơ rất cao (eGFR ${fmtN(egfr)} < 30)`);
  const est = ['cvd', 'heart_failure', 'af'].filter(k => C.has(k)).map(condLabel);
  const dm = C.has('diabetes');
  const bp = s && d ? (s >= 160 || d >= 100 ? 2 : s >= 140 || d >= 90 ? 1 : s >= 130 || d >= 80 ? 0 : -1) : null;
  const high = rf.length >= 3 || hmod.length || ckm3.length || dm || est.length;
  const mid = rf.length >= 1 || ckm12.length;
  let level = null;
  if(bp === 2) level = 'Cao'; else if(bp === 1) level = high ? 'Cao' : 'Trung bình'; else if(bp === 0) level = high ? 'Cao' : mid ? 'Trung bình' : 'Thấp';
  // SCORE2-AP
  let score = null, scoreNote = '';
  if(est.length || dm || (egfr != null && egfr < 60) || (acr != null && acr >= 3)) scoreNote = 'Đã có bệnh tim mạch / đái tháo đường / bệnh thận mạn (eGFR < 60 hoặc ACR ≥ 3 mg/mmol) → xếp ngay nguy cơ cao / rất cao, không cần tính SCORE2.';
  else if(a == null || a < 40 || a > 69) scoreNote = 'SCORE2-AP chỉ áp dụng 40–69 tuổi' + (a != null && a >= 70 ? ' (≥ 70 tuổi dùng SCORE2-OP — nút MDCalc bên dưới; chọn vùng nguy cơ cao).' : '.');
  else if(!s) scoreNote = 'Cần HA tâm thu.';
  else if(tc == null || hdl == null) scoreNote = 'Cần cholesterol toàn phần và HDL-C để tính non-HDL.';
  else {
    const nh = tc - hdl, ai = Math.min(5, Math.floor((a - 40) / 5)), si = s < 120 ? 0 : s < 140 ? 1 : s < 160 ? 2 : 3, ni = nh < 4 ? 0 : nh < 5 ? 1 : nh < 6 ? 2 : 3;
    score = SCORE2_AP[male ? 'M' : 'F'][smoke ? 1 : 0][ai][si][ni];
    if(s >= 180 || s < 100 || nh < 3 || nh >= 7) scoreNote = 'Giá trị ngoài khoảng của bảng — đã lấy ô gần nhất.';
    scoreNote = `non-HDL ${fmtN(nh, 1)} mmol/L. ` + scoreNote;
  }
  // Chỉ số để nhập PREVENT-CVD (30–79 tuổi): cholesterol, HDL đổi sang mg/dL
  const lm = ctx.longMeds || [], onTag = tg => lm.some(m => m.tags && m.tags.has(tg));
  const prevent = {age: a, sex: p.sex, sbp: s, tcMg: tc != null ? Math.round(tc * 38.67) : null, hdlMg: hdl != null ? Math.round(hdl * 38.67) : null, egfr, bmi: bmi != null ? Math.round(bmi * 10) / 10 : null,
    dm, smoke, statin: onTag('statin'), bpMed: lm.some(m => htnGroup(m.drug) || (m.tags && ['acei','arb','beta_blocker','ccb','diuretic','thiazide'].some(x => m.tags.has(x)))), acrMgG: acr != null ? Math.round(acr * 8.84) : null, a1c};
  const band = score == null ? '' : score < 5 ? '< 5%' : score < 10 ? '5–10%' : score < 20 ? '10–20%' : score < 30 ? '20–30%' : '≥ 30%';
  return {level, bp, rf, hmod, ckm12, ckm3, est, dm, score, band, scoreNote, prevent};
}
// Liều oseltamivir theo tuổi, cân nặng — bảng BYT 2025 (bác sĩ cung cấp 2026-11-29): người lớn 75 mg × 2; trẻ 1–12 tuổi ≤ 15 kg 30 mg, 15–23 kg 45 mg,
// 23–40 kg 60 mg, > 40 kg 75 mg (× 2 lần/ngày); 9–11 tháng 3,5 mg/kg/lần × 2; 0–8 tháng 3 mg/kg/lần × 2; sinh non < 38 tuần 1 mg/kg/lần × 2; 38–40 và > 40 tuần 1,5 mg/kg/lần × 2
function oseltamivirDose(p, v){
  const date = (v && v.date) || todayISO(), age = ageOf(p, date);
  if(age == null) return 'Bảng liều BYT 2025: chưa có tuổi — nhập tuổi / ngày sinh để tính liều.';
  const vt = (v && v.vitals) || {}, kg = num(vt.weight) || num(p.weight), kgTxt = kg ? `${fmtN(kg, 1)} kg` : 'chưa có cân nặng';
  const mon = p.dob ? Math.floor(daysBetween(p.dob, date) / 30.44) : null;
  const perKg = r => kg ? ` → ${fmtN(Math.round(r * kg * 10) / 10, 1)} mg/lần × 2 lần/ngày` : ' (cần cân nặng để tính mg)';
  if(age >= 13) return `BYT 2025 — người lớn: 75 mg × 2 lần/ngày.`;
  if(age >= 1){
    if(!kg) return `BYT 2025 — trẻ 1–12 tuổi: liều theo cân nặng (≤ 15 kg 30 mg; 15–23 kg 45 mg; 23–40 kg 60 mg; > 40 kg 75 mg; × 2 lần/ngày) — chưa có cân nặng.`;
    const mg = kg <= 15 ? 30 : kg <= 23 ? 45 : kg <= 40 ? 60 : 75;
    return `BYT 2025 — trẻ 1–12 tuổi, ${kgTxt}: ${mg} mg × 2 lần/ngày.` + (mg !== 75 ? ' Viên 75 mg không chia được liều này — dùng dạng hỗn dịch / viên hàm lượng phù hợp.' : '');
  }
  const pre = ' Sơ sinh non tháng: < 38 tuần 1 mg/kg/lần × 2; 38–40 tuần và > 40 tuần 1,5 mg/kg/lần × 2.';
  if(mon == null) return `BYT 2025 — trẻ < 1 tuổi (${kgTxt}; chưa có ngày sinh để tính tháng tuổi): 9–11 tháng 3,5 mg/kg/lần × 2; 0–8 tháng 3 mg/kg/lần × 2.` + pre;
  if(mon >= 9) return `BYT 2025 — trẻ 9–11 tháng (${mon} tháng, ${kgTxt}): 3,5 mg/kg/lần × 2` + perKg(3.5) + '.';
  return `BYT 2025 — trẻ 0–8 tháng (${mon} tháng, ${kgTxt}): 3 mg/kg/lần × 2` + perKg(3) + '.' + pre;
}
function checkAll(p, v, entries){
  const ctx = ctxOf(p, v);
  entries = entries || (v.rx || []).map(l => ({line: l, drug: drugById(l.drugId)}));
  const ents = entries.filter(x => x.drug).map(x => ({src: 'rx', id: x.line.id, line: x.line, name: x.drug.n, tags: expandTags(x.drug.tags), drug: x.drug, cls: x.drug.cls}))
    .concat(ctx.longMeds.map((m, i) => ({src: 'long', id: 'L' + i, name: m.short + ' (đang dùng)', tags: m.tags, drug: m.drug, cls: m.cls})));
  const items = [];
  for(const e of ents) if(e.src === 'rx') drugChecks(e.drug, ctx).forEach(w => items.push({...w, lines: [e.id]}));
  if(v){
    const bip = bipolarHistory(p, v, ctx);
    // Chẩn đoán cúm (J09, J10.x, J11.x — chính hoặc phụ) + đang dùng aspirin (đơn hoặc thuốc dài hạn) → lưu ý dừng aspirin (bác sĩ đặt 2026-11-29)
    const fluDx = dxCodes(v).find(c => /^J(09|1[01])/i.test(c));
    if(fluDx) for(const e of ents) if(e.tags.has('aspirin') || /aspirin|acetylsalicylic/.test(norm(((e.drug && e.drug.hc) || '') + ' ' + e.name)))
      items.push({lv: 2, kind: 'Quy tắc phòng khám', title: `${e.name} — dừng aspirin`, m: `Chẩn đoán cúm (${fluDx}): dừng aspirin.`, lines: e.src === 'rx' ? [e.id] : []});
    for(const e of ents) if(e.src === 'rx'){
      const block = drugBlockReasons(p, v, e.drug, ctx, e.line);
      if(block.length) items.push({lv: 3, kind: 'Quy tắc phòng khám', title: e.name, m: 'Không kê thuốc này vì ' + block.join('; ') + '. Chọn thuốc khác.', lines: [e.id]});
      const half = halfDoseReasons(p, v, e.drug, ctx);
      if(e.drug.dnote) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — chỉnh liều`, m: e.drug.dnote, lines: [e.id]});
      // Đau ngực chưa loại trừ hội chứng vành cấp + NSAID (không phải aspirin) → thận trọng (ESC 2022: NSAID không khuyến cáo làm giảm đau hàng đầu khi có / nguy cơ cao bệnh tim mạch, III-B; PGV-034)
      // Thuốc ngủ nhóm Z × miên hành / hành vi phức tạp khi ngủ → mức 3 (FDA 2019 cảnh báo đóng khung; chống chỉ định nếu đã từng có hành vi này sau khi dùng thuốc nhóm Z) — PGV-120
      if(e.drug.cls === 'Thuốc ngủ nhóm Z' && (dxCodes(v).some(c => /^F51\.3/.test(c)) || (((v.mental || {}).sx) || []).includes('sw_walk') || ['mien hanh', 'di trong luc ngu', 'di khi ngu'].some(k => saysNotNeg((p.condNote || '') + ' . ' + (v.hpi || ''), k))))
        items.push({lv: 3, kind: 'Cảnh báo (FDA 2019)', title: `${e.name} — miên hành`, m: 'Hành vi phức tạp khi ngủ (miên hành, lái xe khi ngủ) có thể gây chấn thương nặng, tử vong (cảnh báo đóng khung FDA 2019). Chống chỉ định nếu đã từng có hành vi này sau khi dùng thuốc nhóm Z.', lines: [e.id]});
      // Benzodiazepin × ám ảnh nghi thức (F42), hoảng sợ (F41.0, F40.01), PTSD (F43.1) → mức 2 (bác sĩ đặt 2026-12-14; NICE CG113 hoảng sợ: không kê benzodiazepin;
      // VA/DoD 2023 PTSD: khuyến cáo mạnh không dùng). Nhận theo mã ICD chính / phụ hoặc ô bảng kiểm ocd_*, pan_*, ptsd_*
      if(isBzd(e.drug)){
        const cs = dxCodes(v), sxb = ((v.mental || {}).sx) || [];
        const what = [cs.some(c => /^F42/.test(c)) || sxb.some(k => /^ocd_/.test(k)) ? 'ám ảnh nghi thức' : '', cs.some(c => /^F41\.0|^F40\.01/.test(c)) || sxb.some(k => /^pan_/.test(k)) ? 'rối loạn hoảng sợ' : '', cs.some(c => /^F43\.1/.test(c)) || sxb.some(k => /^ptsd_/.test(k)) ? 'PTSD' : ''].filter(Boolean);
        if(what.length) items.push({lv: 2, kind: 'Quy tắc phòng khám', title: `${e.name} — ${what.join(', ')}`, m: `Benzodiazepin không khuyến cáo trong ${what.join(', ')} (NICE CG113; VA/DoD 2023 PTSD): kết cục dài hạn kém, lệ thuộc, giảm hiệu quả trị liệu tâm lý. Ưu tiên SSRI / SNRI và liệu pháp tâm lý.`, lines: [e.id]});
      }
      // Hội chứng chân không yên × kháng histamin an thần, thuốc serotonergic, đối kháng dopamin → mức 2 (AASM 2024: yếu tố làm nặng cần xử lý trước) — PGV-120
      if((dxCodes(v).some(c => /^G25\.8/.test(c)) || (((v.mental || {}).sx) || []).some(k => /^rls_/.test(k))) && (e.drug.cls === 'Kháng histamin H1 an thần' || /chống loạn thần|benzamid/i.test(e.drug.cls || '') || e.tags.has('serotonergic') || /metoclopramid|domperidon/.test(norm(e.drug.hc || ''))))
        items.push({lv: 2, kind: 'Thận trọng (AASM 2024)', title: `${e.name} — chân không yên`, m: 'Thuốc kháng histamin, serotonergic, đối kháng dopamin làm nặng hội chứng chân không yên — cân nhắc thuốc khác (AASM 2024).', lines: [e.id]});
      if(chestPain(v) && e.tags.has('nsaid') && !e.tags.has('aspirin')) items.push({lv: 2, kind: 'Thận trọng (ESC)', title: `${e.name} — đau ngực`, m: 'Đau ngực chưa loại trừ hội chứng vành cấp: tránh NSAID làm thuốc giảm đau hàng đầu (ESC 2022, III-B).', lines: [e.id]});
      if(norm(e.drug.hc || '').includes('oseltamivir')){ const od = oseltamivirDose(p, v); if(od) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — liều theo tuổi, cân nặng`, m: od, lines: [e.id]}); }
      // Carbamazepin mới kê → nhắc HLA-B*1502 (BYT 2020 Bài 18–19, mục 3.3.4); đã dùng dài hạn thì không nhắc (PGV-010, 2026-12-08)
      if(norm(e.drug.hc || '').includes('carbamazepin') && !ents.some(x => x.src !== 'rx' && /carbamazepin|tegretol/.test(norm(((x.drug && x.drug.hc) || '') + ' ' + (x.name || '')))))
        items.push({lv: 2, kind: 'Thận trọng (BYT 2020)', title: `${e.name} — xét nghiệm HLA-B*1502`, m: 'Xét nghiệm gen HLA-B*1502 trước khi dùng carbamazepin vì nguy cơ dị ứng thuốc nặng (BYT 2020, Bài 18–19).', lines: [e.id]});
      if(isBzd(e.drug) && v.kind !== 'old' && num(e.line && e.line.days) > BZD_MAX_DAYS) items.push({lv: 3, kind: 'Quy tắc phòng khám', title: `${e.name} — số ngày`, m: `Benzodiazepin không kê quá ${BZD_MAX_DAYS} ngày (đang ${fmtN(num(e.line.days))} ngày).`, lines: [e.id]});
      if(norm(e.drug.hc || '').includes('risperidon')){   // bác sĩ đặt 2026-11-07: xơ gan, bệnh thận mạn → cảnh báo giảm liều
        const pc = p.conds || [], sy = k => mentionsSymptom(p.condNote || '', k), why = [];
        if(pc.includes('liver') || sy('xo gan')) why.push('xơ gan'); if(pc.includes('ckd') || sy('benh than man') || sy('suy than')) why.push('bệnh thận mạn');
        if(why.length) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — giảm liều`, m: `Tiền sử ${why.join(', ')}: giảm liều (khởi đầu 0,5 mg × 2 lần/ngày, tăng chậm).`, lines: [e.id]});
      }
      const htnC = htnCautions(p, v, e.drug, ctx);
      if(htnC.length) items.push({lv: 2, kind: 'Thận trọng (VNHA 2026)', title: `${e.name} — ${HTN_GNAME[htnGroup(e.drug)]}`, m: 'Thận trọng: ' + htnC.join('; ') + '.', lines: [e.id]});
      // Ức chế cholinesterase × nhịp chậm (mạch < 60 ở lượt khám, hoặc điện tim mới nhất ghi nhịp chậm / block nhĩ thất) → thận trọng mức 2: Dược thư QG 2022 tr. 628
      // "nhịp tim chậm được coi là một chống chỉ định tương đối" (2026-12-18, ca giả lập T3N3-5). Ô rung nhĩ / rối loạn nhịp vẫn chặn theo quy tắc bác sĩ.
      if((e.drug.tags || []).includes('ache_inh') || e.drug.cls === 'Ức chế cholinesterase'){
        const mach = num((v.vitals || {}).pulse), ecgC = latestEcg(p, v), r = [];
        if(mach != null && mach < 60) r.push(`mạch ${fmtN(mach)} lần/phút`);
        if(ecgC && (avBlockText(ecgC.text) || mentionsSymptom(ecgC.text, 'nhip cham') || mentionsSymptom(ecgC.text, 'suy nut xoang'))) r.push('điện tim ghi nhịp chậm / block');
        if(r.length) items.push({lv: 2, kind: 'Thận trọng (Dược thư)', title: `${e.name} — nhịp chậm`, m: `${r.join(', ')}: nhịp tim chậm là chống chỉ định tương đối của thuốc ức chế cholinesterase (Dược thư QG 2022 tr. 628). Làm điện tim, cân nhắc thuốc khác.`, lines: [e.id]});
      }
      // Rivastigmin × cân nặng < 50 kg → thận trọng mức 2 (EMA SmPC Exelon mục 4.2, 4.4; nhãn FDA Exelon: dò liều thận trọng, theo dõi độc tính) — 2026-12-19, ca giả lập T3N6-3.
      // Không thay quy tắc bác sĩ chặn rivastigmin 1,5 mg khi BMI < 19.
      if(/rivastigmin/i.test(e.drug.hc || e.drug.n || '')){
        const kg = num((v.vitals || {}).weight) ?? num(p.weight);
        if(kg != null && kg < 50) items.push({lv: 2, kind: 'Thận trọng (SmPC, FDA)', title: `${e.name} — cân nặng thấp`, m: `Cân nặng ${fmtN(kg)} kg (< 50 kg): dễ gặp tác dụng không mong muốn (buồn nôn, nôn, sụt cân) và phải ngừng thuốc hơn. Tăng liều chậm, theo dõi cân nặng (EMA SmPC Exelon mục 4.4; nhãn FDA Exelon).`, lines: [e.id]});
      }
      const zl = zolpidemLowStart(p, v, e.drug);
      if(zl.length) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — khởi đầu 5 mg`, m: `${zl.join(', ')}: khởi đầu zolpidem 5 mg trước khi ngủ.`, lines: [e.id]});
      const zh = zopicloneHalf(p, v, e.drug, ctx);
      // Eszopiclon có liều riêng (bác sĩ đặt 2026-12-16; nhãn Lunesta, FDA 7/2023): khởi đầu 1 mg, tối đa 2 mg — không dùng câu 3,75 mg của zopiclon
      const esz = norm(e.drug.hc || '').includes('eszopiclon');
      if(zh.length) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — ${esz ? 'giảm liều' : 'giảm ½ liều'}`, m: `${zh.join(' và ')}: ` + (esz ? 'khởi đầu eszopiclon 1 mg trước khi ngủ, tối đa 2 mg.' : 'giảm ½ liều zopiclon (khởi đầu 3,75 mg trước khi ngủ).'), lines: [e.id]});
      // Zaleplon + có / nghi ngưng thở khi ngủ → cảnh báo, không chặn (bác sĩ đặt 2026-12-17): nguồn trái nhau — SmPC Sonata (EMA, rút phép 2015) mục 4.3 chống chỉ định, nhãn Mỹ chỉ ghi thận trọng khi suy giảm hô hấp
      if(norm(e.drug.hc || '').includes('zaleplon') && osaKnownOrSuspected(p, v))
        items.push({lv: 2, kind: 'Thận trọng (SmPC)', title: `${e.name} — ngưng thở khi ngủ`, m: 'Nhãn châu Âu (SmPC Sonata mục 4.3) chống chỉ định zaleplon khi ngưng thở khi ngủ; nhãn Mỹ ghi thận trọng khi suy giảm hô hấp. Cân nhắc thuốc khác; chưa có AHI thì đo đa ký giấc ngủ trước.', lines: [e.id]});
      if(norm(e.drug.hc || '').includes('zopiclon') && osaKnownOrSuspected(p, v) && !osaSevere(p, v))
        items.push({lv: 2, kind: 'Thận trọng (SmPC)', title: `${e.name} — ngưng thở khi ngủ`, m: 'Zopiclon, eszopiclon chống chỉ định khi ngưng thở khi ngủ nặng (SmPC mục 4.3). Chưa có AHI thì đo đa ký giấc ngủ trước khi dùng.', lines: [e.id]});
      // Thuốc chống trầm cảm (mọi nhóm) ở người < 25 tuổi → lưu ý nguy cơ tự sát, không chặn (bác sĩ đặt 2026-12-17; SmPC Lustral, emc 01/2026, mục 4.4: "less than 25 years old"; nhãn Zoloft, FDA 8/2023, mục 5.1)
      const tre = ageOf(p, v.date);
      if(tre != null && tre < 25 && isAntidep(e.drug)) items.push({lv: 2, kind: 'Thận trọng (FDA, SmPC)', title: `${e.name} — dưới 25 tuổi`, m: `Bệnh nhân ${tre} tuổi: thuốc chống trầm cảm làm tăng nguy cơ ý nghĩ, hành vi tự sát ở người dưới 25 tuổi (cảnh báo đóng khung FDA; SmPC mục 4.4). Hỏi ý nghĩ tự sát trước khi kê; theo dõi sát, nhất là vài tháng đầu và khi đổi liều; dặn người nhà báo ngay khi thấy thay đổi hành vi.`, lines: [e.id]});
      if(half.length) items.push({lv: 2, kind: 'Liều (quy tắc phòng khám)', title: `${e.name} — giảm ½ liều`, m: `Chẩn đoán trầm cảm kèm ${half.join(' và ')}: dùng ½ liều thông thường.`, lines: [e.id]});
      if(!isSsriSnri(e.drug)) continue;
      if(bip && !(e.drug.cond && e.drug.cond.bipolar && ctx.conds.has('bipolar'))) items.push({lv: 2, kind: 'Bệnh kèm', title: `${e.name} — Rối loạn cảm xúc lưỡng cực`, m: 'Tiền sử rối loạn lưỡng cực / hưng cảm: SSRI/SNRI có thể gây chuyển pha hưng cảm — chỉ dùng kèm thuốc chỉnh khí sắc, theo dõi sát (Stahl).', lines: [e.id]});
    }
  }
  for(let i = 0; i < ents.length; i++) for(let j = i + 1; j < ents.length; j++){
    const A = ents[i], B = ents[j]; if(A.src === 'long' && B.src === 'long') continue;
    const lines = [A, B].filter(x => x.src === 'rx').map(x => x.id);
    const pairName = `${A.name} + ${B.name}`;
    if(A.drug && B.drug && (A.drug.id === B.drug.id || norm(A.drug.hc) === norm(B.drug.hc))){
      items.push({lv: 2, kind: 'Trùng thuốc', title: pairName, m: (A.src === 'long' || B.src === 'long') ? 'Bệnh nhân đang dùng thuốc này (cùng hoạt chất) dài hạn.' : 'Hai dòng cùng hoạt chất trong đơn.', lines});
      continue;
    }
    let matched = false;
    for(const r of RULES){
      if(r.cond && !ctx.conds.has(r.cond)) continue;
      const hit = r.a === r.b ? (A.tags.has(r.a) && B.tags.has(r.a)) : ((A.tags.has(r.a) && B.tags.has(r.b)) || (A.tags.has(r.b) && B.tags.has(r.a)));
      if(hit){ matched = true; items.push({lv: r.lv, kind: 'Tương tác', title: pairName, m: r.m, lines}); }
    }
    if(!matched && A.cls && A.cls === B.cls && A.cls !== 'Chống kết tập tiểu cầu') items.push({lv: 2, kind: 'Trùng nhóm', title: pairName, m: `Cùng nhóm ${A.cls}.`, lines});
  }
  if(v) items.push(...arvChecks(p, v, ents));   // tương tác với thuốc kháng HIV, viêm gan B (arv.js, bác sĩ yêu cầu 2026-12-16)
  const has = t => ents.filter(e => e.tags.has(t));
  const r1 = has('raas'), r2 = has('diuretic'), r3 = has('nsaid');
  if(r1.length && r2.length && r3.length){ const grp = [...r1, ...r2, ...r3]; if(grp.some(e => e.src === 'rx')) items.push({lv: 3, kind: 'Tương tác', title: 'Ức chế RAA + lợi tiểu + NSAID', m: '"Bộ ba" gây suy thận cấp: tránh phối hợp, nhất là ở người cao tuổi hoặc suy thận.', lines: grp.filter(e => e.src === 'rx').map(e => e.id)}); }
  const seen = new Set();
  const uniq = items.filter(x => { const k = x.kind + '|' + x.title + '|' + x.m + '|' + x.lines.join(','); if(seen.has(k)) return false; seen.add(k); return true; });
  uniq.sort((a, b) => b.lv - a.lv);
  return {items: uniq, ctx};
}

function rxQty(l){ const per = (num(l.s) || 0) + (num(l.tr) || 0) + (num(l.c) || 0) + (num(l.t) || 0); const days = num(l.days) || 0; return {per, days, total: per * days, give: Math.ceil(per * days)}; }
function rxCost(l){ const d = drugById(l.drugId); return d ? rxQty(l).give * (num(d.p) || 0) : 0; }

// ================= DINH DƯỠNG =================
const ACT_LV = {sedentary:{t:'Ít vận động (ít đi lại, ngồi nhiều)', f:1.2}, light:{t:'Nhẹ (đi bộ/tập nhẹ 1–3 buổi/tuần)', f:1.375}, moderate:{t:'Vừa (tập 3–5 buổi/tuần)', f:1.55}, active:{t:'Nhiều (lao động chân tay, tập 6–7 buổi/tuần)', f:1.725}};
const MEALS = [['Sáng',0.25],['Phụ sáng',0.10],['Trưa',0.30],['Phụ chiều',0.10],['Tối',0.25]];
// Dinh dưỡng (bác sĩ đặt 2026-11-14) — nguồn chính BYT 2022 (QĐ 2892/QĐ-BYT): phân loại BMI người châu Á (Bảng 4.1), vòng bụng (4.2),
// mục tiêu giảm 5–15% cân nặng trong 6 tháng, 2–3 kg/tháng (6.1.1, 6.2.1), nhu cầu năng lượng theo lao động (Bảng 6.2), ăn giảm cân = cân nặng lý tưởng
// (22 × cao²) × 20–35 kcal/kg, tỷ lệ chất (Bảng 6.1: béo < 30%, đạm 15–< 20%, bột 50–55%, muối < 5 g, xơ 20–30 g), 3 bữa, kiêng rượu.
// Bổ sung: mức tối thiểu 1.200 (nữ) / 1.500 (nam) kcal và thâm hụt 500–750 kcal (AHA/ACC/TOS 2013); đạm 0,8 g/kg khi eGFR < 60 (KDIGO 2024);
// ≥ 65 tuổi bảo đảm đạm ≥ 1,0 g/kg (khuyến nghị cho người cao tuổi); Mifflin-St Jeor chỉ để tham khảo.
function nutriCalc(p, v){
  const n = (v && v.nutrition) || {};
  const w = num(n.weight) ?? num(v && v.vitals && v.vitals.weight) ?? num(p.weight);
  const h = num(n.height) ?? num(v && v.vitals && v.vitals.height) ?? num(p.height);
  const a = ageOf(p, v ? v.date : null);
  if(!w || !h || !p.sex) return null;
  const fem = p.sex === 'Nữ', m2 = Math.pow(h / 100, 2), bmi = w / m2, ibw = 22 * m2;
  const waist = num(v && v.vitals && v.vitals.waist) ?? num(p.waist), central = waist != null && waist >= (fem ? 80 : 90);
  const labK = BYT_LABOR[n.labor] ? n.labor : (ACT_TO_LABOR[n.activity || p.activity] || 'light'), L = BYT_LABOR[labK], kgK = fem ? L.f : L.m;
  const maint = w * kgK;                                                         // năng lượng duy trì theo cân nặng hiện tại (Bảng 6.2)
  const actK = n.activity || p.activity || 'sedentary', fac = (ACT_LV[actK] || ACT_LV.sedentary).f;
  const bmr = a != null ? 10 * w + 6.25 * h - 5 * a + (fem ? -161 : 5) : null, tdee = bmr != null ? bmr * fac : null;
  const autoGoal = bmi >= 23 ? 'lose' : bmi < 18.5 ? 'gain' : 'keep', goal = n.goal || autoGoal;
  const tBmi = num(n.targetBmi) ?? (goal === 'lose' ? 22 : goal === 'gain' ? 18.5 : Math.round(bmi * 10) / 10);
  const tW = tBmi * m2, notes = [];
  // Mục tiêu 6 tháng: giảm 10% (BMI ≥ 35: 15%) — trong khoảng 5–15% của BYT 2022; không thấp hơn cân nặng mục tiêu
  const pct6 = bmi >= 35 ? 15 : 10, w6 = goal === 'lose' ? Math.max(tW, w * (1 - pct6 / 100)) : null;
  const toLose = goal === 'lose' ? Math.max(0, w - tW) : 0, months = toLose > 0 ? [toLose / 3, toLose / 2] : null;
  let lo = null, hi = null, target;
  if(goal === 'lose'){ lo = ibw * L.lose[0]; hi = ibw * L.lose[1]; target = (lo + hi) / 2; }
  else if(goal === 'gain'){ target = Math.max(maint, ibw * kgK); notes.push(`Tăng cân: năng lượng theo cân nặng lý tưởng ${fmtN(ibw, 1)} kg × ${kgK} kcal/kg (Bảng 6.2), tăng dần.`); }
  else target = maint;
  const floor = fem ? 1200 : 1500;
  if(goal === 'lose' && target < floor){ notes.push(`Mức tính theo cân nặng lý tưởng thấp hơn mức tối thiểu khi ăn giảm cân không giám sát chặt (${fmtN(floor)} kcal/ngày, AHA/ACC/TOS 2013) — đã lấy ${fmtN(floor)} kcal.`); target = floor; }
  if(num(n.kcal)){ target = num(n.kcal); notes.push('Năng lượng do bác sĩ đặt.'); }
  const deficit = goal === 'lose' ? Math.max(0, maint - target) : 0;
  if(goal === 'lose' && deficit > 1000) notes.push(`Thâm hụt ≈ ${fmtN(deficit)} kcal/ngày so với nhu cầu duy trì ở cân nặng hiện tại — cao hơn mức 500–750 kcal thường dùng; có thể bắt đầu ở mức cao của khoảng khuyến nghị rồi giảm dần.`);
  // Đạm
  const renal = renalOf(p), ckd = renal && renal.egfr != null && renal.egfr < 60;
  const wP = bmi >= 25 ? ibw + 0.25 * (w - ibw) : w;
  let protPct = num(n.protPct) ?? 18, protG = target * protPct / 100 / 4;
  if(num(n.proteinGkg) != null){ protG = num(n.proteinGkg) * wP; notes.push(`Đạm do bác sĩ đặt ${fmtN(num(n.proteinGkg), 2)} g/kg.`); }
  else if(ckd){ const c = 0.8 * wP; if(protG > c){ protG = c; notes.push(`eGFR ≈ ${fmtN(renal.egfr)}: đạm 0,8 g/kg/ngày (KDIGO 2024, bệnh thận mạn G3–G5 chưa lọc máu).`); } }
  else if(a != null && a >= 65 && protG < 1.0 * wP){ protG = 1.0 * wP; notes.push('≥ 65 tuổi: bảo đảm đạm ≥ 1,0 g/kg/ngày để hạn chế mất cơ khi giảm cân.'); }
  if(bmi >= 25 && (ckd || num(n.proteinGkg) != null || (a != null && a >= 65))) notes.push(`Đạm theo g/kg tính trên cân nặng hiệu chỉnh ${fmtN(wP, 1)} kg (béo phì).`);
  protPct = protG * 4 / target * 100;
  const fatPct = num(n.fatPct) ?? 25, fatG = target * fatPct / 100 / 9;
  const carbKcal = Math.max(0, target - protG * 4 - fatG * 9), carbG = carbKcal / 4, carbPct = carbKcal / target * 100;
  if(goal === 'lose') notes.push('Ăn 3 bữa chính là đủ; hạn chế đường hấp thu nhanh, chất béo bão hoà; kiêng rượu (BYT 2022).');
  if(central) notes.push(`Vòng bụng ${fmtN(waist)} cm (≥ ${fem ? 80 : 90}): béo phì dạng nam (béo bụng) — nguy cơ chuyển hoá cao (BYT 2022).`);
  const meals = goal === 'lose' ? [['Sáng', 0.3], ['Trưa', 0.4], ['Tối', 0.3]] : MEALS;
  return {w, h, a, bmi, bmiCls: bmiClass(bmi), ibw, wP, waist, central, labK, kgK, maint, bmr, tdee, fac, actK, goal, autoGoal, tBmi, tW, pct6, w6, toLose, months,
    lo, hi, target, deficit, protG, protPct, gkg: protG / wP, fatG, fatPct, carbG, carbPct, meals, notes, salt: '< 5 g muối/ngày', fiber: '20–30 g chất xơ/ngày'};
}
// Kế hoạch môn tập (bác sĩ đặt 2026-11-14): kcal theo BYT 2022 Bảng 6.3 (nội suy theo cân nặng); thời gian khuyến khích theo WHO 2020
// (150–300 phút/tuần mức vừa hoặc 75–150 phút/tuần mức nặng; tăng cơ ≥ 2 ngày/tuần; ≥ 65 tuổi thêm thăng bằng – sức mạnh ≥ 3 ngày/tuần)
// và BYT 2022 (30–40 phút/ngày, ≥ 5 ngày/tuần; tập đề kháng 2–4 lần/tuần; nhịp tim (220 − tuổi) × 50–70%)
function sportKcal30(sp, w){
  const k = sp[2], W = [50, 60, 70, 80, 90, 100];
  if(w <= 50) return k[0] * w / 50; if(w >= 100) return k[5] * w / 100;
  const i = Math.min(4, Math.floor((w - 50) / 10)); return k[i] + (k[i + 1] - k[i]) * (w - W[i]) / 10;
}
function sportPlan(p, v){
  const keys = (v && v.activity && v.activity.sports) || [];
  const w = num(v && v.vitals && v.vitals.weight) ?? num(p.weight) ?? 60, a = ageOf(p, v ? v.date : null);
  const rows = keys.map(k => SPORTS.find(s => s[0] === k)).filter(Boolean).map(sp => {
    const met = sp[2][2] * 2 / 70, int = sp[3] === 'low' || met < 3 ? 'Nhẹ' : met >= 6 ? 'Nặng' : 'Vừa', k30 = sportKcal30(sp, w);
    let time, perWeek;
    if(sp[3] === 'res'){ time = '20–30 phút/buổi, 2–4 buổi/tuần (các nhóm cơ lớn)'; perWeek = [2 * 20, 4 * 30]; }
    else if(int === 'Nặng'){ time = '15–30 phút/buổi, 3–5 buổi/tuần (75–150 phút/tuần)'; perWeek = [75, 150]; }
    else if(int === 'Vừa'){ time = '30–40 phút/buổi, ≥ 5 buổi/tuần (150–300 phút/tuần)'; perWeek = [150, 300]; }
    else { time = 'Tuỳ ý — kết hợp thêm môn mức vừa để đạt ≥ 150 phút/tuần'; perWeek = null; }
    return {key: sp[0], name: sp[1], kind: sp[3], met, int, k30, time, perWeek, kW: perWeek ? perWeek.map(m => k30 * m / 30) : null, note: SPORT_NOTE[sp[0]] || ''};
  });
  const hr = a != null ? [(220 - a) * 0.5, (220 - a) * 0.7] : null;
  const tips = [];
  if(rows.length && !rows.some(r => r.kind === 'res')) tips.push('Thêm bài tập tăng cơ (tạ, dây kháng lực, chống đẩy) ≥ 2 ngày/tuần (WHO 2020; BYT 2022: 2–4 lần/tuần).');
  if(a != null && a >= 65) tips.push('≥ 65 tuổi: thêm bài tập thăng bằng và sức mạnh ≥ 3 ngày/tuần để phòng ngã (WHO 2020); thăm dò tim mạch trước khi bắt đầu (BYT 2022).');
  if(rows.some(r => r.int === 'Nặng')) tips.push('Môn cường độ nặng: 1 phút mức nặng tương đương 2 phút mức vừa khi cộng thời gian tuần (WHO 2020).');
  return {w, a, rows, hr, tips};
}

// ================= TRẮC NGHIỆM TỰ CHỌN KHI TÁI KHÁM THEO TIỀN SỬ (bác sĩ đặt 2026-11-15) =================
// Tiền sử = lượt khám trước có mã chẩn đoán (chính / phụ) thuộc nhóm, hoặc ô tiền sử ghi mã / tên bệnh (không phủ định), hoặc ô bệnh nền tương ứng
//   F33 trầm cảm tái diễn → MADRS, PSQI, Beck (BDI); F31 rối loạn cảm xúc lưỡng cực → MADRS, YMRS, PHQ-9, PSQI
const HIST_TESTS = [
  {code: 'F33', re: /^F33/i, kw: ['tram cam tai dien', 'roi loan tram cam tai dien'], cond: null, keys: ['madrs', 'psqi', 'bdi'], t: 'trầm cảm tái diễn (F33)'},
  {code: 'F31', re: /^F31/i, kw: ['roi loan cam xuc luong cuc', 'luong cuc'], cond: 'bipolar', keys: ['madrs', 'ymrs', 'phq9', 'psqi'], t: 'rối loạn cảm xúc lưỡng cực (F31)'}];
const F33_TESTS = HIST_TESTS[0].keys;
function histHas(p, v, h){
  if((p.visits || []).some(x => x !== v && dxCodes(x).some(c => h.re.test(c)))) return true;
  if(h.cond && (p.conds || []).includes(h.cond)) return true;
  const note = p.condNote || '';
  return new RegExp('\\b' + h.code, 'i').test(note) || h.kw.some(k => saysNotNeg(note, k));
}
function f33History(p, v){ return histHas(p, v, HIST_TESTS[0]); }
function histTestPlan(p, v){ const hs = HIST_TESTS.filter(h => histHas(p, v, h)); return {keys: [...new Set(hs.flatMap(h => h.keys))], why: hs.map(h => h.t)}; }

// ================= TRẮC NGHIỆM TÂM LÝ TỰ CHỌN (bác sĩ đặt 2026-11-15) =================
// Tín hiệu lấy từ bệnh sử (bỏ câu phủ định, saysNotNeg) HOẶC bảng kiểm khám tâm thần:
//   trầm cảm (mệt mỏi, buồn chán, chán nản, mất quan tâm / hứng thú / thích thú | nhóm dep_core, dep_common, dep_som), lo âu (lo âu, lo lắng | nhóm anx),
//   mất ngủ (mất ngủ, khó ngủ, ngủ kém | nhóm slp), hưng cảm (cáu gắt, hưng phấn, giảm nhu cầu ngủ | nhóm man_a, man_b, mix), tự sát (tự sát, tự tử | dep_suicide)
// Quy tắc: trầm cảm + lo âu + mất ngủ → HAM-D, DASS-21 ×3, HCL-32, PSQI; trầm cảm + mất ngủ, không lo âu → MADRS, DASS-21 ×3, HCL-32, PSQI;
//   trầm cảm + lo âu, không mất ngủ → HAM-D, DASS-21 ×3, HCL-32, SAS; hưng cảm (bệnh sử) hoặc hưng cảm + lo âu / trầm cảm / giấc ngủ (bảng kiểm) → DASS-21 ×3, HCL-32, PSQI;
//   tự sát → C-SSRS
function psyAutoPlan(v, p){
  if(!v) return {keys: [], why: []};
  const h = v.hpi || '', say = k => saysNotNeg(h, k), sx = new Set(((v.mental || {}).sx) || []);
  const grp = gs => MENTAL_SX.filter(g => gs.includes(g.g)).some(g => g.items.some(([k]) => sx.has(k)));
  const hDep = ['met moi', 'buon chan', 'chan nan', 'mat quan tam', 'mat hung thu', 'mat thich thu', 'khong con hung thu'].some(say), mDep = grp(['dep_core', 'dep_common', 'dep_som']);
  const hAnx = ['lo au', 'lo lang'].some(say), mAnx = grp(['anx']);
  const hSlp = ['mat ngu', 'kho ngu', 'ngu kem'].some(say), mSlp = grp(['slp']);
  const hMan = ['cau gat', 'hung phan', 'giam nhu cau ngu'].some(say), mMan = grp(['man_a', 'man_b', 'mix']);
  const dep = hDep || mDep, anx = hAnx || mAnx, slp = hSlp || mSlp;
  const keys = [], why = [], addK = (ks, w) => { ks.forEach(k => { if(!keys.includes(k)) keys.push(k); }); why.push(w); };
  const DASS = ['dass_d', 'dass_a', 'dass_s'];
  if(dep && anx && slp) addK(['hamd'].concat(DASS, ['hcl32', 'psqi']), 'trầm cảm kèm lo âu và mất ngủ');
  else if(dep && slp) addK(['madrs'].concat(DASS, ['hcl32', 'psqi']), 'trầm cảm kèm mất ngủ, không lo âu');
  else if(dep && anx) addK(['hamd'].concat(DASS, ['hcl32', 'zung_a']), 'trầm cảm kèm lo âu, không mất ngủ');
  // Bác sĩ đặt 2026-11-16: khám tâm thần CHỈ tích các ô nhóm lo âu lan toả (≥ 1 ô, không ô nhóm khác) VÀ bệnh sử có lo âu / lo lắng, không mất quan tâm thích thú,
  // không mệt mỏi → DASS-21 (trầm cảm, lo âu, stress), SAS (Zung lo âu), HAM-A; thêm PSQI nếu bệnh sử có mất ngủ
  const anxKeys = new Set(MENTAL_SX.filter(g => g.g === 'anx').flatMap(g => g.items.map(([k]) => k)));
  const onlyGad = sx.size > 0 && [...sx].every(k => anxKeys.has(k));
  const anhed = ['mat quan tam', 'mat moi quan tam', 'mat hung thu', 'mat thich thu', 'mat moi quan tam thich thu', 'khong con hung thu'].some(say), fatig = ['met moi', 'giam nang luong'].some(say);
  if(onlyGad && hAnx && !anhed && !fatig) addK(DASS.concat(['zung_a', 'hama'], hSlp ? ['psqi'] : []), 'lo âu lan toả' + (hSlp ? ' kèm mất ngủ' : ''));
  // Bác sĩ đặt 2026-11-16: khám tâm thần tích ≥ 1 ô thuộc mã F43 (nhóm `ptsd`: F43.0, F43.1, F43.8; nhóm `adj`: F43.2) → PSS-10, PC-PTSD-5, ADNM-20, DASS-21
  if(grp(['ptsd', 'adj'])) addK(['pss', 'pcptsd5', 'adnm20'].concat(DASS), 'rối loạn liên quan stress (F43)');
  // Bác sĩ đặt 2026-11-16: khám tâm thần tích ≥ 1 ô nhóm rối loạn giấc ngủ (`slp`: F51, G47, G25.8) → DASS-21 (trầm cảm, lo âu, stress), Epworth, PSQI, ISI
  if(mSlp) addK(DASS.concat(['ess', 'psqi', 'isi']), 'rối loạn giấc ngủ (khám tâm thần)');   // ISI: bác sĩ thêm 2026-11-16
  // Bác sĩ đặt 2026-11-16: khám tâm thần tích ≥ 1 ô nhóm nghiện rượu / thuốc lá (`sud`) → CIWA-Ar, DASS-21 (trầm cảm, lo âu, stress), AUDIT, Fagerström
  if(grp(['sud'])) addK(['ciwa'].concat(DASS, ['audit', 'fager']), 'nghiện rượu / thuốc lá (khám tâm thần)');
  if(hMan || (mMan && (mAnx || mDep || mSlp))) addK(DASS.concat(['hcl32', 'psqi', 'ymrs']), 'triệu chứng hưng cảm');   // YMRS: bác sĩ thêm 2026-11-15
  if(['tu sat', 'tu tu'].some(say) || sx.has('dep_suicide')) addK(['cssrs'], 'ý tưởng / hành vi tự sát');
  // Tuổi > 65 có trầm cảm (bệnh sử hoặc khám tâm thần) → thêm GDS-15 (bác sĩ đặt 2026-12-09; thay quy tắc 2026-11-17 chỉ thêm khi đủ HCL-32, HAM-D, PSQI, DASS-21)
  const age = p ? ageOf(p, v.date || todayISO()) : null;
  if(age != null && age > 65 && dep) addK(['gds'], `người cao tuổi có trầm cảm (${age} tuổi)`);
  return {keys, why};
}

// ================= CẬN LÂM SÀNG TỰ CHỌN — TIỀN SỬ RỐI LOẠN NHẬN THỨC (bác sĩ đặt 2026-11-07) =================
// Tiền sử rối loạn nhận thức: ô bệnh nền "Sa sút trí tuệ"; ô tiền sử ghi sa sút trí tuệ / Alzheimer / rối loạn – suy giảm nhận thức;
// hoặc lượt khám trước có mã ICD gắn cond cog_dis (F00–F05, F06.7x)
const COG_BASE = ['ctm', 'glu', 'na', 'k', 'cl', 'ast', 'alt', 'ure', 'creat'];      // mỗi lần khám
const COG_3M = ['ldl', 'hdl', 'chol', 'tg', 'ecg'];                                 // 3 tháng / lần
const COG_TESTS = ['adl', 'iadl', 'gds', 'psqi'];                                    // trắc nghiệm tâm lý
function cogHistory(p, v){
  if((p.conds || []).includes('dementia')) return true;
  if(['sa sut tri tue', 'alzheimer', 'roi loan nhan thuc', 'suy giam nhan thuc', 'mat tri'].some(k => mentionsSymptom(p.condNote || '', k))) return true;
  return (p.visits || []).some(x => x !== v && dxCodes(x).some(c => { const it = ICD.find(r => r[0] === c); return it && it[2].includes('cog_dis'); }));
}
// Khoá cận lâm sàng nên tự chọn cho lượt khám v: nhóm 3 tháng chỉ chọn khi chưa có kết quả trong 90 ngày trước
function cogAutoOrderKeys(p, v){
  if(!cogHistory(p, v)) return [];
  const d = v.date || todayISO();
  const recent = k => (p.visits || []).some(x => x !== v && x.date && x.date <= d && daysBetween(x.date, d) < 90 && (x.orders || []).some(o => o.key === k && o.value != null && String(o.value).trim()));
  return COG_BASE.concat(COG_3M.filter(k => !recent(k)), COG_TESTS);
}

// ================= SÀNG LỌC & LỊCH HẸN =================
const ORDER_TO_SCREEN = {ns_dd:'gastric', ns_dt:'crc', hbsag:'hep', antihcv:'hep', glu:'dm', hba1c:['dm','a1c'], chol:'lipid', ldl:'lipid', creat:'kidney', acr:'kidney', inr:'inr', mmse:'cog', moca:'cog', minicog:'cog', clock:'cog', ecg:null};
function screenCtx(p){
  const ctx = ctxOf(p, null), r = p.risk || {};
  // Sàng lọc nhận thức: than phiền trí nhớ / đột quỵ ghi trong tiền sử, bệnh sử, lý do khám hoặc mã ICD đột quỵ (I60–I64, I69) ở các lượt khám
  const txt = [p.condNote || ''].concat((p.visits || []).map(v => (v.hpi || '') + ' . ' + (v.reason || ''))).join(' . ');
  const say = k => mentionsSymptom(txt, k);
  const memory = ['giam tri nho', 'suy giam tri nho', 'hay quen', 'mau quen', 'kem tri nho', 'quen nhieu', 'quen truoc quen sau'].some(say);
  const stroke = ['dot quy', 'tai bien mach mau nao', 'nhoi mau nao', 'xuat huyet nao', 'chay mau nao'].some(say)
    || (p.visits || []).some(v => { try { return dxCodes(v).some(c => /^I6[0-4]|^I69/.test(c)); } catch(e){ return false; } });
  // Trầm cảm: ô bệnh nền hoặc mã ICD trầm cảm (DEP_ICD) ở bất kỳ lượt khám nào — nhắc vắc xin COVID-19 (bác sĩ đặt 2026-12-07)
  const dep = ctx.conds.has('depression') || (p.visits || []).some(v => { try { return dxCodes(v).some(c => DEP_ICD.test(c)); } catch(e){ return false; } });
  return {memory, stroke, dep, age: ctx.age ?? 0, sex: p.sex, bmi: ctx.bmi ?? 0, has: k => ctx.conds.has(k), fam: k => (p.fam || []).includes(k), smoke: r.smoke || 'never', packYears: num(r.packYears) || 0, quitYears: num(r.quitYear) ? (new Date().getFullYear() - num(r.quitYear)) : 0, menopause: !!r.menopause, longTag: t => ctx.longTags.has(t)};
}
function autoScreenDates(p){
  const out = {};
  for(const v of p.visits || []) for(const o of v.orders || []){
    if(!(num(o.value) != null || (o.value && String(o.value).trim()))) continue;
    let ids = ORDER_TO_SCREEN[o.key]; if(!ids) continue; if(!Array.isArray(ids)) ids = [ids];
    ids.forEach(id => { if(!out[id] || out[id] < v.date) out[id] = v.date; });
  }
  return out;
}
function screenList(p){
  if(ageOf(p) == null) return [];
  const c = screenCtx(p), auto = autoScreenDates(p), t = todayISO();
  return SCREEN.filter(r => { try { return r.when(c); } catch(e){ return false; } }).map(r => {
    const rec = (p.screen || {})[r.id] || {};
    const def = r.everyFn ? r.everyFn(c) : r.every;
    const every = num(rec.every) ?? def;
    let last = rec.last || '', src = 'tay';
    if(auto[r.id] && auto[r.id] > last){ last = auto[r.id]; src = 'auto'; }
    let due = null, st = 'never';
    if(last){ if(every > 0){ due = addMonths(last, every); st = due <= t ? 'due' : 'ok'; } else st = 'done'; }
    return {r, rec, every, def, last, src, due, st};
  });
}
function apptList(){
  const out = [];
  for(const p of S.patients){
    const vs = (p.visits || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const last = vs[vs.length - 1];
    if(last && last.plan && last.plan.followDate) out.push({p, date: last.plan.followDate, kind: 'Tái khám', note: last.plan.followReason || (last.dx && last.dx.main) || '', vid: last.id});
    for(const r of p.recalls || []) if(!r.done && r.due) out.push({p, date: r.due, kind: 'Nhắc hẹn', note: r.title});
    for(const s of screenList(p)) if(s.st === 'due') out.push({p, date: s.due, kind: 'Sàng lọc', note: s.r.t});
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}
function nextAppt(p){ const t = todayISO(); return apptList().filter(a => a.p === p && a.kind !== 'Sàng lọc').sort((a, b) => a.date.localeCompare(b.date))[0]; }

// ================= GỢI Ý CHẨN ĐOÁN TÂM THẦN =================
// Theo BYT 2020 (QĐ 2058/QĐ-BYT), Bài 18–23. Chỉ là gợi ý: liệt kê tiêu chuẩn đã thỏa / còn thiếu, bác sĩ quyết định.
const icdName = c => (ICD.find(x => x[0] === c) || [c, c])[1];
function hasMental(v){ const m = v && v.mental; return !!(m && ((m.sx || []).length || (m.hist || []).length || m.weeks != null || m.text || m.premorbid || m.trauma)); }
function orderNum(v, key){ const o = (v.orders || []).find(x => x.key === key); return o ? num(o.value) : null; }
function psyCounts(v){
  const sx = new Set(((v.mental || {}).sx) || []), n = g => MENTAL_SX.find(x => x.g === g).items.filter(([k]) => sx.has(k)).length;
  return {sx, core: n('dep_core'), common: n('dep_common'), som: n('dep_som'), manA: sx.has('man_mood'), manB: n('man_b'), psy: n('psy') > 0, mix: sx.has('mix_now')};
}
function psyDx(p, v){
  const m = v.mental || {}, c = psyCounts(v), sx = c.sx, hist = new Set(m.hist || []), excl = new Set(m.excl || []);
  const wk = num(m.weeks), imp = m.impair || '', out = [], alerts = [], todo = [];
  const exclOrg = excl.has('organic') ? ['Có bệnh cơ thể / thực tổn → xem xét rối loạn tâm thần thực tổn (F00–F09)'] : [];
  const exclMiss = [...(excl.has('subst') ? ['Có liên quan sử dụng chất tác động tâm thần → xem xét rối loạn do chất (F10–F19)'] : []), ...exclOrg];
  // Mã F10–F19 chính là rối loạn do chất nên không gắn dòng loại trừ subst (ca giả lập 2026-12-15, PGV-127; ICD-10 F1x G1)
  const add = (code, src, met, miss, note) => out.push({code, name: icdName(code), src, met, miss: miss.concat(String(code || '').startsWith('F1') ? exclOrg : exclMiss), note});
  // Mức độ theo thang trắc nghiệm đã nhập ở bước 2 (bác sĩ yêu cầu rà mức độ 2026-11-15): ghi vào ghi chú của gợi ý tương ứng
  const SCALE_FOR = [[/^F3[23]|^F41\.2|^F43\.2[012]/, ['phq9', 'hamd', 'madrs', 'bdi', 'zung_d', 'dass_d', 'hads_d', 'gds', 'epds']], [/^F41\.1|^F41\.2|^F43\.2[23]/, ['gad7', 'hama', 'zung_a', 'dass_a', 'hads_a']],
    [/^F41\.0|^F40/, ['hama']], [/^F30|^F31/, ['ymrs']], [/^F51\.0|^G47\.0/, ['isi', 'psqi']], [/^G47\.[14]|^F51\.1/, ['ess']], [/^F10/, ['audit', 'ciwa']], [/^F17/, ['fager']], [/^F43\.[18]/, ['pcl5']], [/^F0[0-3]|^F06\.7/, ['mmse', 'moca']], [/^F2/, ['panss']]];
  const scaleSev = code => { const ks = [...new Set(SCALE_FOR.filter(([re]) => re.test(code)).flatMap(([, k]) => k))];
    return ks.map(k => { const val = orderNum(v, k); if(val == null) return ''; const r = scaleResult(k, val, p, v), l = LABS.find(x => x[1] === k); return `${l ? l[2].split(' (')[0] : k} = ${fmtN(val)}${r ? ' → ' + r.t : ''}`; }).filter(Boolean).join('; '); };
  const i11x = {};   // ghi chú ICD-11 tính từ bảng kiểm, theo mã ICD-10 gợi ý (gộp vào s.i11 ở cuối hàm)
  const durTxt = wk == null ? 'Chưa nhập thời gian kéo dài' : `Thời gian kéo dài ${fmtN(wk)} tuần`;
  // --- Giai đoạn trầm cảm hiện tại (Bài 20) ---
  // Trầm cảm nặng (F32.2): 3/3 chính + ≥ 4 phổ biến VÀ "một số phải đặc biệt nặng" — bác sĩ xác nhận bằng ô m.severe
  // (có loạn thần thì đã là nặng – F32.3). Đủ số lượng mà chưa xác nhận → xếp mức vừa, kèm nhắc.
  const sevCount = c.core >= 3 && c.common >= 4, sevOk = sevCount && (!!m.severe || c.psy);
  const depLv = sevOk ? 'severe' : c.core >= 2 && c.common >= 3 ? 'mod' : c.core >= 2 && c.common >= 2 ? 'mild' : '';
  const depOk = depLv && wk != null && wk >= 2;
  const depCode = {mild: '0', mod: '1', severe: c.psy ? '3' : '2'}[depLv];
  const depMet = [`${c.core}/3 triệu chứng chính`, `${c.common}/7 triệu chứng phổ biến`].concat(wk != null && wk >= 2 ? [durTxt + ' (≥ 2 tuần)'] : []).concat(c.psy && depLv === 'severe' ? ['Có triệu chứng loạn thần'] : []).concat(m.severe && depLv === 'severe' ? ['Bác sĩ xác nhận một số triệu chứng đặc biệt nặng'] : []);
  const depMiss = (wk == null || wk < 2 ? [durTxt + ' — cần ≥ 2 tuần'] : []).concat(c.psy && depLv && depLv !== 'severe' ? ['Có loạn thần nhưng chưa đủ trầm cảm nặng theo BYT 2020 (3/3 chính + ≥ 4 phổ biến): đánh giá lại' + (c.core >= 3 ? ' — theo tiêu chuẩn nghiên cứu ICD-10 (bản VN tr. 104), F32.3 chỉ cần đủ 3 triệu chứng điển hình, miễn tiêu chuẩn tổng số triệu chứng' : '')] : []);
  const somNote = c.som >= 4 ? `Có hội chứng cơ thể (${c.som}/8 triệu chứng cơ thể)` : '';
  const sevNote = (sevCount && !sevOk ? 'Đủ số lượng triệu chứng của trầm cảm NẶNG (3/3 chính + ≥ 4 phổ biến) nhưng đang xếp mức VỪA vì chưa xác nhận "một số triệu chứng đặc biệt nặng" (BYT 2020 Bài 20). Nếu đúng, đánh dấu ô này ở mục Khám tâm thần (bước 1).' : '')
    // Rà lại 2026-11-17 (BYT 2020 Bài 20; ICD-10 bản VN tr. 104 — lưu ý F32.2): kích động / chậm chạp rõ nét khiến bệnh nhân không mô tả được nhiều triệu chứng → vẫn có thể xếp nặng (bác sĩ đánh giá, app không tự xếp)
    + (!sevOk && m.severe && sx.has('som_psychomotor') && c.core >= 2 ? ' Có kích động / chậm chạp tâm thần vận động rõ và bác sĩ đã xác nhận triệu chứng đặc biệt nặng: theo lưu ý F32.2, nếu bệnh nhân không muốn / không thể mô tả chi tiết triệu chứng thì vẫn có thể xếp giai đoạn trầm cảm NẶNG dù chưa đủ số lượng — bác sĩ cân nhắc chọn F32.2 / F33.2.' : '')
    + (m.severe && !sevCount && !(sx.has('som_psychomotor') && c.core >= 2) ? ' Đã tích "triệu chứng đặc biệt nặng" nhưng chưa đủ số lượng của trầm cảm nặng (3/3 chính + ≥ 4 phổ biến) nên chưa xếp mức nặng.' : '');
  // Đối chiếu tiêu chuẩn nghiên cứu ICD-10 (bản VN tr. 102–104): nhẹ ≥ 2 chính + tổng ≥ 4; vừa ≥ 2 chính + tổng ≥ 6; nặng 3 chính + tổng ≥ 8
  // (danh sách bổ sung C: tự tin, bị tội, tự sát, tập trung, tâm thần vận động, giấc ngủ, ăn uống). BYT 2020 (mô tả lâm sàng) dùng ngưỡng thấp hơn — app xếp mức theo BYT 2020.
  const dcrTot = ['dep_mood', 'dep_anhed', 'dep_energy', 'dep_esteem', 'dep_guilt', 'dep_suicide', 'dep_conc', 'som_psychomotor', 'dep_sleep', 'dep_appetite'].filter(k => sx.has(k)).length;
  const dcrLv = c.core >= 3 && dcrTot >= 8 ? 'severe' : c.core >= 2 && dcrTot >= 6 ? 'mod' : c.core >= 2 && dcrTot >= 4 ? 'mild' : '';
  const LVN = {mild: 'nhẹ', mod: 'vừa', severe: 'nặng', '': 'chưa đủ'};
  const dcrNote = depLv && dcrLv !== depLv ? `Theo tiêu chuẩn nghiên cứu ICD-10 (bản VN tr. 102–104): tổng ${dcrTot} triệu chứng → mức ${LVN[dcrLv]} (BYT 2020 xếp mức ${LVN[depLv]}).` : '';
  // ICD-11 (6A70): ≥ 5/10 triệu chứng, ≥ 1 thuộc nhóm cảm xúc; tự ti HOẶC bị tội tính là 1
  const i11Dep = ['dep_mood', 'dep_anhed', 'dep_conc', 'dep_pessim', 'dep_suicide', 'dep_sleep', 'dep_appetite', 'som_psychomotor', 'dep_energy'].filter(k => sx.has(k)).length + (sx.has('dep_esteem') || sx.has('dep_guilt') ? 1 : 0);
  const i11DepOk = i11Dep >= 5 && (sx.has('dep_mood') || sx.has('dep_anhed')) && wk != null && wk >= 2;
  const i11DepTxt = `Bảng kiểm: ${i11Dep}/10 triệu chứng → ${i11DepOk ? 'đủ' : 'CHƯA đủ'} giai đoạn trầm cảm theo ICD-11${i11DepOk ? '' : ' (cần ≥ 5, có khí sắc trầm hoặc mất hứng thú, ≥ 2 tuần)'}.`;
  const depNote = [somNote, sevNote, dcrNote].filter(Boolean).join(' ');
  // --- Giai đoạn hưng cảm hiện tại (Bài 18) ---
  const manSx = c.manA && c.manB >= 3;
  const manFull = manSx && wk != null && wk >= 1 && (imp === 'marked' || imp === 'hosp');
  const hypo = manSx && !manFull && imp === 'none';
  const manMet = ['Khí sắc tăng / dễ cáu bất thường', `${c.manB}/9 triệu chứng tiêu chuẩn B`].concat(manFull ? [durTxt + ' (≥ 1 tuần)', MENTAL_IMPAIR.find(x => x[0] === imp)[1]] : []);
  const pastAny = hist.has('mania') || hist.has('hypomania') || hist.has('mixed') || hist.has('dep') || hist.has('dep2');
  const pastMan = hist.has('mania') || hist.has('hypomania') || hist.has('mixed');
  const mood = manSx || c.mix || depLv;
  if(manSx){
    const cur = manFull ? (c.psy ? '2' : '1') : hypo ? '0' : null;
    const mMiss = manFull || hypo ? [] : ['Chưa xác định: kéo dài ≥ 1 tuần và suy giảm chức năng rõ rệt (hưng cảm) hay không suy giảm rõ rệt (hưng cảm nhẹ)'];
    // ICD-10 bản VN tr. 97: hưng cảm nhẹ kéo dài ≥ 4 ngày liên tiếp; hưng cảm cần ≥ 4 triệu chứng B nếu khí sắc chỉ dễ cáu
    if(hypo && (wk == null || wk < 4 / 7)) mMiss.push(durTxt + ' — hưng cảm nhẹ cần ≥ 4 ngày liên tiếp');
    const irrNote = c.manB === 3 && !hypo ? ' Nếu khí sắc chỉ dễ cáu kỉnh (không hưng phấn): ICD-10 cần ≥ 4 triệu chứng tiêu chuẩn B.' : '';
    const curCode = pastAny ? 'F31.' + (cur || '1') : 'F30.' + (cur || '1');
    i11x[curCode] = sx.has('man_act') ? '' : 'Bảng kiểm chưa có "Tăng hoạt động" — ICD-11 bắt buộc tăng hoạt động / năng lượng cùng với thay đổi khí sắc.';
    const hypoNote = cur === '0' ? 'Hưng cảm nhẹ (ICD-10 bản VN tr. 97): ≥ 4 ngày liên tiếp, ≥ 3/7 dấu hiệu (tăng hoạt động, nói nhiều, khó tập trung, giảm nhu cầu ngủ, tăng tình dục, tiêu pha / liều lĩnh, tăng giao tiếp), có ảnh hưởng hoạt động hằng ngày.' : '';
    if(pastAny) add(curCode, 'Bài 19', manMet.concat(['Tiền sử có giai đoạn rối loạn cảm xúc']), mMiss, hypoNote + irrNote);
    else add(curCode, 'Bài 18', manMet, mMiss, hypoNote + irrNote + (cur === '0' ? ' ' : '') + 'Giai đoạn hưng cảm đã loại trừ thực tổn và do chất được coi là giai đoạn đầu của rối loạn lưỡng cực.');
  } else if(c.manA && c.manB) add('F30.1', 'Bài 18', ['Khí sắc tăng / dễ cáu bất thường'], [`Mới có ${c.manB}/9 triệu chứng tiêu chuẩn B — cần ≥ 3`], '');
  if(c.mix && !manSx){
    // ICD-10 bản VN tr. 101: B — cả triệu chứng hưng và trầm nổi trội phần lớn thời gian ≥ 2 tuần; C — trước đây có ≥ 1 giai đoạn hưng cảm / hưng cảm nhẹ, trầm cảm hoặc hỗn hợp
    const mixMiss = (wk == null || wk < 2 ? [durTxt + ' — cần ≥ 2 tuần (ICD-10 F31.6 B)'] : []).concat(pastAny ? [] : ['Cần tiền sử ≥ 1 giai đoạn rối loạn cảm xúc (hưng cảm / hưng cảm nhẹ, trầm cảm hoặc hỗn hợp)']);
    add('F31.6', 'Bài 19; ICD-10 (bản VN) tr. 101', ['Pha trộn / thay đổi nhanh triệu chứng hưng – trầm'].concat(pastAny ? ['Tiền sử có giai đoạn rối loạn cảm xúc'] : []), mixMiss, '');
  }
  if(depLv && !manSx && !c.mix){
    if(pastMan){
      const code = depLv === 'severe' ? (c.psy ? 'F31.5' : 'F31.4') : 'F31.3';
      add(code, 'Bài 19', depMet.concat(['Tiền sử có giai đoạn hưng cảm / hưng cảm nhẹ']), depMiss, depNote);
    } else if(hist.has('dep') || hist.has('dep2')){
      add('F33.' + depCode, 'Bài 21', depMet.concat(['Tiền sử có giai đoạn trầm cảm, cách nhiều tháng ổn định']), depMiss, [depNote, 'Không có tiền sử giai đoạn hưng cảm / hưng cảm nhẹ độc lập.'].filter(Boolean).join(' '));
    } else {
      add('F32.' + depCode, 'Bài 20', depMet, depMiss, depNote);
    }
  } else if(!depLv && c.core >= 1 && !c.manA){
    add('F32.0', 'Bài 20', [`${c.core}/3 triệu chứng chính`, `${c.common}/7 triệu chứng phổ biến`], [`Chưa đủ: trầm cảm nhẹ cần ≥ 2/3 triệu chứng chính và ≥ 2/7 phổ biến`].concat(wk == null || wk < 2 ? [durTxt + ' — cần ≥ 2 tuần'] : []), '');
  }
  // --- Thuyên giảm ---
  if(!mood){
    // ICD-10 bản VN tr. 101: F31.7 B — ≥ 1 giai đoạn hưng cảm / hưng cảm nhẹ VÀ thêm ≥ 1 giai đoạn khác
    if(pastMan) add('F31.7', 'Bài 19; ICD-10 (bản VN) tr. 101', ['Hiện không có rối loạn cảm xúc đáng kể', 'Tiền sử có giai đoạn hưng cảm / hưng cảm nhẹ'],
      ['mania', 'hypomania', 'mixed', 'dep', 'dep2'].filter(k => hist.has(k)).length >= 2 || hist.has('dep2') ? [] : ['Cần thêm ≥ 1 giai đoạn rối loạn cảm xúc khác trong tiền sử (hưng cảm / hưng cảm nhẹ, trầm cảm, hỗn hợp)'], '');
    else if(hist.has('dep2')) add('F33.4', 'Bài 21', ['Hiện không đủ tiêu chuẩn giai đoạn trầm cảm', 'Trước đây đã đủ tiêu chuẩn trầm cảm tái diễn'], [], '');
  }
  // --- Lo âu lan toả F41.1: ICD-10 (bản VN) tr. 115–117 (nhóm gad_*); hồ sơ cũ chỉ có 4 mục BYT 2020 Bài 22 (anx_*) vẫn tính theo cách cũ ---
  const anxSx = ['anx_fear', 'anx_motor', 'anx_auto', 'anx_primary'].filter(k => sx.has(k));
  const GAD = Array.from({length: 22}, (_, i) => 'gad_' + (i + 1)), gadSx = GAD.filter(k => sx.has(k)), gadAuto = gadSx.filter(k => ['gad_1', 'gad_2', 'gad_3', 'gad_4'].includes(k));
  const gadAny = gadSx.length > 0 || sx.has('gad_a') || sx.has('gad_excl');
  const GL = k => MENTAL_SX.find(x => x.g === 'anx').items.find(i => i[0] === k)[1].split(/[—:;(]/)[0].trim();
  const autoSx = sx.has('anx_auto') || gadAuto.length > 0;
  let gadFull = false;
  if(gadAny){
    const dur6 = sx.has('gad_a') || (wk != null && wk >= 26);
    const met = (dur6 ? ['A. Căng thẳng, lo lắng ≥ 6 tháng' + (sx.has('gad_a') ? '' : ` (${fmtN(wk)} tuần)`)] : []).concat(gadSx.length ? [`B. ${gadSx.length}/22 triệu chứng (${gadAuto.length} thực vật): ${gadSx.map(GL).join(', ')}`] : [], sx.has('gad_excl') ? ['D. Đã loại trừ bệnh cơ thể, thực tổn, do chất'] : []);
    const miss = [];
    if(!dur6) miss.push('Chưa có: A. Ít nhất 6 tháng căng thẳng, lo lắng' + (wk != null ? ` (hiện ${fmtN(wk)} tuần)` : ''));
    if(gadSx.length < 4 || !gadAuto.length) miss.push(`B. Cần ≥ 4 triệu chứng, trong đó ≥ 1 thuộc nhóm thực vật (1)–(4) — hiện ${gadSx.length} triệu chứng, ${gadAuto.length} thực vật`);
    const cOther = [['pan_attacks', 'rối loạn hoảng sợ F41.0'], ['phob_agora', 'ám ảnh sợ F40'], ['phob_social', 'ám ảnh sợ F40'], ['phob_specific', 'ám ảnh sợ F40'], ['ocd_obs', 'ám ảnh nghi thức F42'], ['ocd_comp', 'ám ảnh nghi thức F42'], ['hyp_a1', 'nghi bệnh F45.2']].filter(([k]) => sx.has(k)).map(([, l]) => l);
    if(cOther.length) miss.push('C. Không được đáp ứng tiêu chuẩn ' + [...new Set(cOther)].join(', ') + ' — đang có dấu hiệu, xem lại');
    if(!sx.has('gad_excl')) miss.push('Chưa có: D. Loại trừ bệnh cơ thể (cường giáp), rối loạn thực tổn, do chất (amphetamin, cai benzodiazepin)');
    const age = ageOf(p, v.date); gadFull = !miss.length;
    add('F41.1', 'ICD-10 (bản VN) tr. 115–117', met, miss, (depOk ? 'Đang đủ tiêu chuẩn giai đoạn trầm cảm — cân nhắc trầm cảm là chẩn đoán chính. ' : '') + (age != null && age < 18 ? 'Trẻ em, thanh thiếu niên: có thể dùng tiêu chuẩn lo âu lan toả ở trẻ em F93.80.' : ''));
  } else if(anxSx.length){
    const gadMiss = ['anx_fear', 'anx_motor', 'anx_auto', 'anx_primary'].filter(k => !sx.has(k)).map(k => 'Chưa có: ' + ({anx_fear: 'Sợ hãi', anx_motor: 'Căng thẳng vận động', anx_auto: 'Triệu chứng thần kinh tự trị', anx_primary: 'Lo âu – sợ hãi là biểu hiện chính, nguyên phát'})[k]);
    if(wk == null || wk < 26) gadMiss.push(durTxt + ' — thường kéo dài nhiều tuần, nhiều tháng (thường 6 tháng)');
    gadMiss.push('Hồ sơ dùng bảng kiểm cũ (BYT 2020 Bài 22) — tích lại theo ICD-10 để đối chiếu đủ tiêu chuẩn');
    if(!depOk || gadMiss.length <= 2) add('F41.1', 'Bài 22', anxSx.map(k => ({anx_fear: 'Sợ hãi', anx_motor: 'Căng thẳng vận động', anx_auto: 'Triệu chứng thần kinh tự trị', anx_primary: 'Lo âu – sợ hãi là biểu hiện chính, nguyên phát'})[k]), gadMiss, 'Loại trừ cường giáp, rối loạn thực tổn, do chất (amphetamin, cai benzodiazepin).');
  }
  // --- Hỗn hợp lo âu và trầm cảm F41.2 (BYT 2020 Bài 23; ICD-10 bản VN tr. 117: không có tiêu chuẩn nghiên cứu riêng, theo mô tả lâm sàng; ICD-11 6A73) ---
  // Rà lại 2026-11-16: thêm loại trừ khi lo âu đã đủ F41.1 / có dấu hiệu hoảng sợ, ám ảnh sợ (Bài 23: lo âu nặng hơn trầm cảm → rối loạn lo âu khác),
  // tiền sử hưng cảm / hưng cảm nhẹ / hỗn hợp (Bài 23 chẩn đoán phân biệt; ICD-11 6A73 bắt buộc); ghi chú yêu cầu ICD-11 (≥ 2 tuần, khó chịu / suy giảm chức năng)
  if((gadAny || anxSx.length) && (sx.has('dep_mood') || sx.has('dep_anhed')) && !depOk){
    const mm = []; if(!autoSx) mm.push('Cần có triệu chứng thần kinh tự trị (run, đánh trống ngực, khô miệng, sôi bụng…) — chỉ lo lắng quá mức mà không có thì loại trừ');
    if(excl.has('stress')) mm.push('Liên quan chặt chẽ sự kiện stress → chuyển sang rối loạn sự thích ứng');
    if(gadFull) mm.push('Lo âu đã đủ tiêu chuẩn lo âu lan toả F41.1 (lo âu nặng hơn trầm cảm) → chẩn đoán F41.1');
    const oth = [['pan_attacks', 'hoảng sợ'], ['phob_agora', 'ám ảnh sợ'], ['phob_social', 'ám ảnh sợ'], ['phob_specific', 'ám ảnh sợ']].filter(([k]) => sx.has(k)).map(x => x[1]);
    if(oth.length) mm.push('Có dấu hiệu ' + [...new Set(oth)].join(', ') + ' — nếu đủ tiêu chuẩn thì chẩn đoán rối loạn lo âu / ám ảnh sợ tương ứng');
    if(pastMan || (p.conds || []).includes('bipolar')) mm.push('Tiền sử có giai đoạn hưng cảm / hưng cảm nhẹ / hỗn hợp → rối loạn cảm xúc lưỡng cực, không chẩn đoán F41.2');
    add('F41.2', 'Bài 23; ICD-10 (bản VN) tr. 117; ICD-11 6A73', ['Có khí sắc giảm / mất hứng thú', 'Có biểu hiện lo âu', 'Chưa đủ nặng để chẩn đoán riêng trầm cảm'].concat(autoSx ? ['Có triệu chứng thần kinh tự trị'] : []), mm,
      'Nếu cả trầm cảm và lo âu đều đủ nặng thì ưu tiên chẩn đoán trầm cảm. ICD-10 không có tiêu chuẩn nghiên cứu riêng cho F41.2. ICD-11 (6A73) yêu cầu thêm: triệu chứng trầm cảm và lo âu có mặt phần lớn thời gian ≥ 2 tuần' + (wk != null && wk < 2 ? ` (hiện ${fmtN(wk)} tuần)` : '') + '; gây khó chịu hoặc suy giảm chức năng đáng kể; không do bệnh cơ thể (cường / suy giáp) hay chất / thuốc.');
  }
  // --- Rối loạn hoảng sợ, ám ảnh sợ, ám ảnh nghi thức, stress cấp / PTSD (ICD-10 WHO — BYT 2020 không có bài riêng) ---
  const has = k => sx.has(k), lab = (g, k) => MENTAL_SX.find(x => x.g === g).items.find(i => i[0] === k)[1].split(/[:;(]/)[0].trim();
  const need = (g, ks) => ks.filter(k => !has(k)).map(k => 'Chưa có: ' + lab(g, k));
  const phobAny = has('phob_agora') || has('phob_social') || has('phob_specific');
  if(has('pan_attacks')){
    const miss = need('panic', ['pan_sx', 'pan_excl']);
    if(phobAny) miss.push('Cơn hoảng sợ gắn với tình huống ám ảnh sợ → xem ám ảnh sợ khoảng trống có rối loạn hoảng sợ (F40.01)');
    if(depOk) miss.push('Đang đủ tiêu chuẩn trầm cảm — loại trừ cơn hoảng sợ do rối loạn khí sắc (F30–F39)');
    add(has('pan_f2') ? 'F41.01' : has('pan_f1') ? 'F41.00' : 'F41.0', 'ICD-10 (bản VN) tr. 114–115', ['Cơn hoảng sợ tái diễn, tự phát, không dự đoán trước'].concat(['pan_sx', 'pan_excl', 'pan_f1', 'pan_f2'].filter(has).map(k => lab('panic', k))), miss, 'Mức độ: F41.00 trung bình — ≥ 4 cơn trong 4 tuần; F41.01 nặng — ≥ 4 cơn mỗi tuần trong 4 tuần. Loại trừ bệnh tim mạch, cường giáp, hạ đường huyết, do chất (cà phê, amphetamin, cai rượu / benzodiazepin).');
  }
  if(phobAny){
    const pk = ['phob_sx', 'phob_avoid', 'phob_insight', 'phob_excl'], base = need('phob', pk), pmet = pk.filter(has).map(k => lab('phob', k));
    if(has('phob_agora')) add(has('pan_attacks') ? 'F40.01' : 'F40.00', 'ICD-10 (bản VN) tr. 111–112', ['Sợ / né tránh ≥ 2 tình huống: đám đông, nơi công cộng, đi một mình, đi xa nhà'].concat(pmet), base, has('pan_attacks') ? 'Có kèm cơn hoảng sợ → F40.01 (có rối loạn hoảng sợ).' : 'Không có cơn hoảng sợ → F40.00.');
    if(has('phob_social')) add('F40.1', 'ICD-10 (bản VN)', ['Sợ / né tránh trở thành trung tâm chú ý, sợ bị sỉ nhục'].concat(pmet), base, '');
    if(has('phob_specific')) add('F40.2', 'ICD-10 (bản VN)', ['Sợ / né tránh đồ vật, tình huống cụ thể'].concat(pmet), base, 'Dưới nhóm: loài vật, hiện tượng thiên nhiên, tiêm – máu – bị thương, tình huống (thang máy, đường hầm), loại khác.');
  }
  if(has('ocd_obs') || has('ocd_comp')){
    const code = has('ocd_obs') && has('ocd_comp') ? 'F42.2' : has('ocd_obs') ? 'F42.0' : 'F42.1';
    const miss = need('ocd', ['ocd_2wk', 'ocd_own', 'ocd_impair']);
    if(depOk) miss.push('Đang đủ tiêu chuẩn trầm cảm — loại trừ ám ảnh / nghi thức là hậu quả của rối loạn khí sắc (F30–F39)');
    if(c.psy) miss.push('Có triệu chứng loạn thần — loại trừ tâm thần phân liệt và rối loạn liên quan (F20–F29)');
    add(code, 'ICD-10 (bản VN)', ['ocd_obs', 'ocd_comp', 'ocd_2wk', 'ocd_own', 'ocd_impair'].filter(has).map(k => lab('ocd', k)), miss, '');
  }
  // --- Rối loạn liên quan stress (ICD-10 bản VN tr. 118–121; ICD-11 6B40–6B42) — rà lại 2026-11-15 ---
  const AST2 = ['ast_c2a', 'ast_c2b', 'ast_c2c', 'ast_c2d', 'ast_c2e', 'ast_c2f', 'ast_c2g'], PD2 = ['ptsd_d1', 'ptsd_d2', 'ptsd_d3', 'ptsd_d4', 'ptsd_d5'];
  const gadOk1 = has('ast_gad') || (GAD.filter(has).length >= 4 && ['gad_1', 'gad_2', 'gad_3', 'gad_4'].some(has));
  if(has('ptsd_event') && (has('ast_acute') || has('ast_gad') || AST2.some(has) || has('ast_stupor'))){
    const n2 = AST2.filter(has).length, stu = has('ast_stupor');
    const code = !gadOk1 && !stu ? 'F43.0' : stu || n2 >= 4 ? 'F43.02' : n2 >= 2 ? 'F43.01' : 'F43.00';
    const miss = need('ptsd', ['ast_acute', 'ast_excl']);
    if(!gadOk1 && !stu) miss.push('Chưa có: C1 — triệu chứng lo âu lan toả (≥ 4 triệu chứng, ≥ 1 thực vật) để xếp mức độ');
    add(code, 'ICD-10 (bản VN) tr. 118–119', ['A. Tác nhân stress đặc biệt về tâm thần / cơ thể'].concat(has('ast_acute') ? [lab('ptsd', 'ast_acute')] : [], gadOk1 ? ['C1. Có triệu chứng lo âu lan toả'] : [], n2 ? [`C2. ${n2}/7 triệu chứng: ${AST2.filter(has).map(k => lab('ptsd', k).replace(/^[a-g]\. /, '')).join(', ')}`] : [], stu ? ['Sững sờ phân ly'] : [], has('ast_excl') ? [lab('ptsd', 'ast_excl')] : []), miss,
      'Mức độ: F43.00 nhẹ — chỉ C1; F43.01 trung bình — C1 + ≥ 2 mục C2; F43.02 nặng — C1 + ≥ 4 mục C2 hoặc sững sờ phân ly. Triệu chứng kéo dài > 48 giờ – vài ngày → xem PTSD (F43.1) hoặc rối loạn sự thích ứng (F43.2).');
  }
  const dAmn = has('ptsd_amn'), dN = PD2.filter(has).length, dOk = dAmn || dN >= 2 || has('ptsd_arousal');   // ptsd_arousal: khoá cũ (D gộp)
  const ptsdAny = has('ptsd_event') && (['ptsd_reexp', 'ptsd_avoid', 'ptsd_amn', 'ptsd_arousal'].some(has) || dN > 0);
  const ptsdFull = ptsdAny && has('ptsd_reexp') && has('ptsd_avoid') && dOk && has('ptsd_6m');
  if(ptsdAny){
    const miss = need('ptsd', ['ptsd_reexp', 'ptsd_avoid']);
    if(!dOk) miss.push(`Chưa có: D — quên một phần sự kiện, hoặc ≥ 2 dấu hiệu tăng nhạy cảm (hiện ${dN})`);
    miss.push(...need('ptsd', ['ptsd_6m']));
    const pcl = orderNum(v, 'pcl5');
    add('F43.1', 'ICD-10 (bản VN) tr. 119–120; LEC4', ['A. Sự kiện đe doạ / thảm hoạ đặc biệt'].concat(['ptsd_reexp', 'ptsd_avoid'].filter(has).map(k => lab('ptsd', k)), dAmn ? [lab('ptsd', 'ptsd_amn')] : [], dN ? [`D2. ${dN}/5 dấu hiệu tăng nhạy cảm`] : [], has('ptsd_arousal') ? ['D. Quên / tăng nhạy cảm (bảng kiểm cũ)'] : [], has('ptsd_6m') ? [lab('ptsd', 'ptsd_6m')] : []), miss,
      (pcl != null ? `PCL-5 = ${fmtN(pcl)}/80${pcl >= 31 ? ' (≥ 31–33: phù hợp PTSD)' : ''}. ` : 'ICD-10 không phân mức độ PTSD — đánh giá mức độ bằng PCL-5 / CAPS-5 ở cận lâm sàng. ') + 'Khởi phát muộn hơn 6 tháng có thể vẫn xếp F43.1 nhưng cần ghi rõ.');
    i11x['F43.1'] = 'ICD-11 6B40: cần đủ 3 — tái trải nghiệm ở hiện tại (hồi tưởng, ác mộng; không chỉ là nhớ lại), né tránh có chủ đích, cảm nhận đe doạ hiện tại tăng (cảnh giác, giật mình), kéo dài ≥ vài tuần, suy giảm chức năng.' + (['cptsd_affect', 'cptsd_self', 'cptsd_rel'].every(has) ? ' Có đủ 3 rối loạn tự tổ chức → PTSD phức tạp 6B41.' : '');
  }
  // F43.8 — PTSD phức tạp (ICD-11 6B41), rối loạn tang chế kéo dài (ICD-11 6B42): ICD-10 không có mục riêng
  const DSO = ['cptsd_affect', 'cptsd_self', 'cptsd_rel'];
  if(DSO.some(has)){
    const miss = ptsdFull ? [] : ['Cần đủ tiêu chuẩn PTSD trước (A, B, C, D, E)'];
    miss.push(...need('ptsd', DSO));
    add('F43.8', 'ICD-11 6B41 tr. 345–348', ['PTSD phức tạp'].concat(DSO.filter(has).map(k => lab('ptsd', k))), miss, 'ICD-10 chưa có mục PTSD phức tạp: ghi F43.1 (hoặc F43.8) kèm mô tả; ICD-11 6B41. Phân biệt rối loạn nhân cách ranh giới (sợ bị bỏ rơi, hình ảnh bản thân không ổn định).');
  }
  const PGD = ['pgd_loss', 'pgd_long', 'pgd_6m', 'pgd_impair'];
  if(PGD.some(has)){
    const miss = need('ptsd', PGD);
    if(wk != null && wk < 26 && !has('pgd_6m')) miss.push(durTxt + ' — cần ≥ 6 tháng sau mất mát');
    add('F43.8', 'ICD-11 6B42 tr. 348–349', ['Rối loạn tang chế kéo dài'].concat(PGD.filter(has).map(k => lab('ptsd', k))), miss, 'ICD-10 không có mục riêng; tang chế bình thường (Z63.4) không chẩn đoán; phản ứng tang chế kéo dài < 6 tháng, kèm triệu chứng cảm xúc → xem rối loạn sự thích ứng (F43.2). Hỏi ý tưởng tự sát, sử dụng rượu / chất.');
  }
  // --- Chán ăn / ăn vô độ / cuồng ăn tâm thần (ICD-10 bản VN tr. 132–133; BYT 2020 Bài 26; LEC9; ICD-11 6B80–6B82) — rà lại 2026-11-15 ---
  const vw = num(((v.vitals || {}).weight)) ?? num(p.weight), vh = num(((v.vitals || {}).height)) ?? num(p.height), bmiNow = bmiOf(vw, vh);
  const anW = has('an_weight') || (bmiNow != null && bmiNow <= 17.5);
  const anKeys = ['an_self', 'an_body', 'an_endo'], anCnt = anKeys.filter(has).length + (anW ? 1 : 0);
  const bnAB = has('bn_binge') && has('bn_crave');   // F50.0 E: không đủ tiêu chuẩn A và B của ăn vô độ tâm thần
  const anOk = anCnt === 4 && !bnAB;
  const edSev = has('ed_f4') ? 'trầm trọng (≥ 14 đợt / tuần)' : has('ed_f3') ? 'nặng (8–13 đợt / tuần)' : has('ed_f2') ? 'trung bình (4–7 đợt / tuần)' : has('ed_f1') ? 'nhẹ (1–3 đợt / tuần)' : '';
  if(anCnt >= 2 && (has('an_self') || has('an_body'))){
    const met = (anW ? [bmiNow != null && bmiNow <= 17.5 && !has('an_weight') ? `BMI ${fmtN(bmiNow, 1)} (≤ 17,5)` : 'Cân nặng thấp ≥ 15% so với phải có'] : []).concat(anKeys.filter(has).map(k => lab('ed', k)));
    const miss = (anW ? [] : ['Chưa có: cân nặng thấp ≥ 15% (BMI ≤ 17,5)' + (bmiNow != null ? ` — BMI hiện ${fmtN(bmiNow, 1)}` : '')]).concat(need('ed', anKeys), bnAB ? ['E. Đang đủ tiêu chuẩn A và B của ăn vô độ tâm thần (F50.2) — không chẩn đoán chán ăn tâm thần điển hình'] : []);
    const sev = bmiNow != null && bmiNow < 17.5 ? (bmiNow < 15 ? 'trầm trọng' : bmiNow < 16 ? 'nặng' : bmiNow < 17 ? 'trung bình' : 'nhẹ') : '';
    const anType = has('bn_binge') || has('bn_comp') ? 'Kiểu cuồng ăn – thanh thải (có cơn cuồng ăn hoặc hành vi thải trừ). ' : 'Kiểu hạn chế (không có cuồng ăn / thải trừ trong 3 tháng). ';
    add(anOk ? 'F50.0' : 'F50.1', 'ICD-10 (bản VN) tr. 132; BYT 2020 Bài 26', met, anOk ? [] : miss, (anOk ? '' : 'Thiếu một hoặc vài đặc điểm chính → chán ăn tâm thần không điển hình (F50.1). ') + (sev ? `Mức độ theo BMI (LEC9, DSM-5): ${sev} (nhẹ ≥ 17; trung bình 16–16,99; nặng 15–15,99; trầm trọng < 15). ` : 'Mức độ theo BMI: nhập cân nặng, chiều cao ở sinh hiệu. ') + anType + 'Phân biệt: sút cân do bệnh cơ thể (Crohn, kém hấp thu, u não, ung thư), trầm cảm (không có ý tưởng méo mó về cơ thể).');
    if(bmiNow != null) i11x[anOk ? 'F50.0' : 'F50.1'] = `ICD-11 6B80: ${bmiNow < 14 ? '6B80.1 cân nặng thấp nguy hiểm (BMI < 14)' : bmiNow < 18.5 ? '6B80.0 cân nặng thấp rõ (BMI 14–18,5)' : 'BMI ≥ 18,5 — chưa đủ cân nặng thấp theo ICD-11'}; ghi kèm kiểu hạn chế / cuồng ăn – thanh thải.`;
  }
  const bnKeys = ['bn_binge', 'bn_crave', 'bn_comp', 'bn_fat'], bnCnt = bnKeys.filter(has).length;
  if(has('bn_binge') && bnCnt >= 2){
    const miss = need('ed', bnKeys);
    if(anOk) miss.push('Đang đủ tiêu chuẩn chán ăn tâm thần → ưu tiên F50.0');
    add(bnCnt === 4 && !anOk ? 'F50.2' : 'F50.3', 'ICD-10 (bản VN) tr. 133; LEC9', bnKeys.filter(has).map(k => lab('ed', k)), bnCnt === 4 && !anOk ? [] : miss, (bnCnt === 4 && !anOk ? '' : 'Thiếu đặc điểm chính → ăn vô độ tâm thần không điển hình (F50.3). ') + (edSev ? `Mức độ theo số đợt hành vi bù trừ (DSM-5, LEC9): ${edSev}. ` : 'Mức độ (DSM-5): đánh dấu số đợt hành vi bù trừ / tuần. ') + 'Kiểm tra kali máu, ECG khi có tự gây nôn / dùng thuốc tẩy, lợi tiểu.');
  }
  // Cuồng ăn tâm thần — rối loạn ăn uống vô độ (ICD-11 6B82; DSM-5): ICD-10 không có mục riêng → F50.8
  const BED = ['bed_binge', 'bed_feat', 'bed_nocomp', 'bed_distress', 'bed_excl'];
  if(has('bed_binge')){
    const miss = need('ed', BED);
    if(has('bn_comp')) miss.push('Có hành vi bù trừ → xem ăn vô độ tâm thần (F50.2)');
    if(anOk) miss.push('Đang đủ tiêu chuẩn chán ăn tâm thần → ưu tiên F50.0');
    add('F50.8', 'ICD-11 6B82 tr. 425; DSM-5', ['Cuồng ăn tâm thần (rối loạn ăn uống vô độ)'].concat(BED.filter(has).map(k => lab('ed', k))), miss, (edSev ? `Mức độ theo số cơn cuồng ăn (DSM-5): ${edSev}. ` : 'Mức độ (DSM-5): đánh dấu số cơn cuồng ăn / tuần. ') + 'ICD-10 không có mục riêng — ghi F50.8 kèm tên bệnh. Thường kèm thừa cân / béo phì: đánh giá BMI, đường huyết, lipid máu, huyết áp; sàng lọc trầm cảm.');
  }
  const scoffN = [...sx].filter(k => k.startsWith('scoff_')).length;
  if(scoffN >= 2 && anCnt < 2 && !has('bn_binge')) todo.push(`SCOFF = ${scoffN}/5: đánh giá mục "Chán ăn / ăn vô độ tâm thần" để định hướng F50.`);
  // --- Rối loạn chức năng tình dục F52 (LEC6: tiêu chuẩn chung a–d + nguyên tắc chỉ đạo từng thể) ---
  const SEX_CODES = [['sex_libido', 'F52.0', ''], ['sex_aversion', 'F52.10', 'Sự ghét sợ không phải hậu quả của lo âu do thất bại tình dục trước đó.'],
    ['sex_nopleasure', 'F52.11', 'Không có sợ hãi / lo âu dai dẳng khi hoạt động tình dục.'], ['sex_ed', 'F52.2', 'Nam: không cương đủ để giao hợp; nữ: không làm trơn âm đạo.'],
    ['sex_orgasm', 'F52.3', ''], ['sex_pe', 'F52.4', 'Phóng tinh trước hoặc trong vòng 15 giây từ khi bắt đầu giao hợp; không do lâu không hoạt động tình dục.'],
    ['sex_vaginismus', 'F52.5', ''], ['sex_pain', 'F52.6', 'Không do co thắt / khô âm đạo; đau có nguồn gốc thực tổn phân loại theo nguyên nhân.']];
  const sexGen = ['sxg_unable', 'sxg_freq', 'sxg_6m', 'sxg_excl'], sexMet = sexGen.filter(has).map(k => lab('sexdx', k)), sexMiss = need('sexdx', sexGen);
  const sexWarn = [];
  if(depLv) sexWarn.push('Có triệu chứng trầm cảm → rối loạn tình dục có thể là biểu hiện của trầm cảm (chẩn đoán phân biệt F32 — LEC6)');
  if(anxSx.length) sexWarn.push('Có lo âu → phân biệt F41 (LEC6)');
  const onDrug = ctxOf(p, v).longMeds.filter(lm => lm.tags.has('ssri') || lm.tags.has('snri')).map(lm => lm.short);
  if(onDrug.length) sexWarn.push('Đang dùng ' + onDrug.join(', ') + ' — có thể do thuốc (tiêu chuẩn d)');
  SEX_CODES.filter(([k]) => has(k)).forEach(([k, code, note]) => add(code, 'LEC6', [lab('sex', k)].concat(sexMet), sexMiss.concat(sexWarn), note));
  if(has('sxg_hyper')) add('F52.7', 'LEC6', ['Ham muốn tình dục tăng quá mức, cấp thiết'], manSx || c.mix ? ['Đang có triệu chứng hưng cảm / hỗn hợp → tăng tình dục là triệu chứng của rối loạn cảm xúc'] : [], 'Thường gặp trong rối loạn cảm xúc (trầm cảm, hưng cảm, hỗn hợp) — LEC6.');
  // ===== Nhóm bổ sung 2026-10-30: nhận thức, giấc ngủ, nghiện, hành vi, trẻ em, phân ly / cơ thể hoá =====
  // Nguồn: BYT 2020 (Bài 1, 2, 4, 7, 24, 25, 27–31) và ICD-10 bản tiếng Việt "tiêu chuẩn chẩn đoán dành cho nghiên cứu" (thư mục Tâm thần)
  const age = ageOf(p, v.date);
  // Sa sút trí tuệ — ICD-10 bản VN tr. 47–56 (G1–G4 chung; F00 A–B + F00.0 / F00.1; F01 G1–G4 + thể; F02.0–F02.8; F03); BYT 2020 Bài 1–3
  const pc = ctxOf(p, v).conds, dems = has('dem_mem') && has('dem_cog');
  if(dems){
    const miss = need('dem', ['dem_clear', 'dem_emo', 'dem_6m']);
    if(!has('dem_func')) miss.push('Chưa ảnh hưởng hoạt động hằng ngày → cân nhắc rối loạn nhận thức nhẹ (F06.7)');
    const met = ['dem_mem', 'dem_cog', 'dem_func', 'dem_clear', 'dem_emo', 'dem_6m'].filter(has).map(k => lab('dem', k));
    const notes = [];
    let code = 'F03', lewy = false;
    const LBD = ['dem_lbd_vh', 'dem_lbd_fl', 'dem_lbd_rbd', 'dem_lbd_pk'], nL = LBD.filter(has).length;
    const f02x = need('dem', ['dem_f02_excl']);
    if(has('dem_cjd')){ code = 'F02.1'; met.push(lab('dem', 'dem_cjd')); miss.push(...need('dem', ['dem_cjd_neuro'])); notes.push('Bộ 3: sa sút nặng tiến triển nhanh, rối loạn tháp – ngoại tháp, rung giật cơ. Điện não đồ sóng 3 pha (phức hợp nhọn chu kỳ); dịch não tuỷ protein tau > 1200 pg/mL, enolase tăng (BYT 2020 Bài 3); xác định bằng giải phẫu bệnh.'); }
    else if(has('dem_hd')){ code = 'F02.2'; met.push(lab('dem', 'dem_hd')); miss.push(...need('dem', ['dem_hd_fam'])); notes.push('Thường khởi phát 30–40 tuổi; múa giật xuất hiện trước giảm trí nhớ, sớm có trầm cảm, lo âu, hoang tưởng (BYT 2020 Bài 3).'); }
    else if(has('dem_hiv')){ code = 'F02.4'; met.push(lab('dem', 'dem_hiv')); miss.push(...f02x); notes.push('Tiến triển nhanh trong nhiều tuần – tháng; khám: run, mất điều hoà, tăng phản xạ, dấu giải phóng thuỳ trán (BYT 2020 Bài 3).'); }
    else if((has('dem_pd') || pc.has('parkinson')) && (has('dem_pd_1y') || nL < 2)){ code = 'F02.3'; met.push(has('dem_pd') ? lab('dem', 'dem_pd') : 'Bệnh nền Parkinson'); if(has('dem_pd_1y')) met.push(lab('dem', 'dem_pd_1y')); if(!has('dem_pd')) miss.push('Chưa xác nhận suy giảm nhận thức không do thuốc kháng Parkinson'); miss.push(...f02x); if(!has('dem_pd_1y')) notes.push('BYT 2020 Bài 3: suy giảm nhận thức thường xuất hiện ≥ 1 năm sau chẩn đoán Parkinson; nếu xuất hiện trước hoặc cùng lúc với triệu chứng vận động → nghĩ thể Lewy.'); notes.push('Nếu cũng đủ tiêu chuẩn Alzheimer khởi phát muộn → dùng F00.1 kèm G20.'); }
    else if(nL >= 2){ code = 'F02.8'; lewy = true; met.push(...LBD.filter(has).map(k => lab('dem', k))); if(has('dem_pd') || pc.has('parkinson')) miss.push('Có Parkinson nhưng nhận thức suy giảm chưa đủ 1 năm sau chẩn đoán → nghĩ thể Lewy; đánh dấu "≥ 1 năm" nếu là F02.3'); miss.push(...f02x); notes.push('Sa sút trí tuệ thể Lewy: ICD-10 F02.8 kèm G31.8; ICD-11 6D82 (cần ≥ 2: ảo thị tái diễn, lú lẫn từng đợt, rối loạn hành vi giấc ngủ REM, dấu parkinson). Rất nhạy cảm thuốc an thần kinh — tránh haloperidol.'); }
    else if(has('dem_front')){ code = 'F02.0'; met.push(lab('dem', 'dem_front')); miss.push(...need('dem', ['dem_front_mem'])); notes.push('Thường khởi phát 45–60 tuổi; biến đổi nhân cách, hành vi xã hội đi trước giảm trí nhớ (BYT 2020 Bài 3). ICD-11 ghi kèm 8A23.'); }
    else if(has('dem_vasc')){
      met.push(lab('dem', 'dem_vasc')); miss.push(...need('dem', ['dem_uneven', 'dem_focal']));
      ['dem_vasc_img', 'dem_vasc_3m'].filter(has).forEach(k => met.push(lab('dem', k)));
      if(!has('dem_vasc_img')) notes.push('BYT 2020 Bài 2: bệnh mạch máu não phải được khẳng định bằng CT / MRI.');
      if(has('dem_mixad')) code = 'F00.2';
      else if(has('dem_step')){ code = 'F01.0'; if(!has('dem_vasc_3m')) notes.push('Xác nhận khởi phát trong 3 tháng sau đột quỵ, không có sa sút trí tuệ trước đột quỵ (BYT 2020 Bài 2).'); }
      else if(has('dem_multi')) code = 'F01.1';
      else if(has('dem_subcort')){ code = 'F01.2'; if(!pc.has('htn')) miss.push('F01.2 cần tiền sử tăng huyết áp'); }
      else if(has('dem_mixcs')) code = 'F01.3';
      else { code = 'F01.9'; notes.push('Đánh dấu thể F01.0–F01.3 nếu xác định được.'); }
    }
    else if(has('dem_other')){ code = 'F02.8'; met.push(lab('dem', 'dem_other')); notes.push('Ghi thêm mã ICD-10 của bệnh gây ra.'); }
    else if(['dem_ad_excl', 'dem_early', 'dem_fast', 'dem_cortical', 'dem_slow', 'dem_mempred', 'dem_mixad'].some(has)){
      miss.push(...need('dem', ['dem_ad_excl']));
      if(has('dem_mixad')) code = 'F00.2';
      else if(has('dem_early')){ if(has('dem_fast') || has('dem_cortical')) code = 'F00.0'; else { code = 'F00.9'; notes.push('F00.0 cần thêm: khởi phát / tiến triển nhanh, hoặc vong ngôn, vong ký, vong đọc, vong tính, vong hành.'); } }
      else if(has('dem_slow') || has('dem_mempred')) code = 'F00.1';
      else { code = 'F00.9'; notes.push('F00.1 (≥ 65 tuổi) cần thêm: khởi phát từ từ, tiến triển rất chậm, hoặc ưu thế suy giảm trí nhớ.'); }
      met.push(...['dem_ad_excl', 'dem_early', 'dem_fast', 'dem_cortical', 'dem_slow', 'dem_mempred', 'dem_mixad'].filter(has).map(k => lab('dem', k)));
    }
    else { notes.push('Chưa xác định nguyên nhân → F03; đánh dấu đặc điểm Alzheimer, mạch máu hoặc bệnh khác để xếp thể. Do rượu → F10.73 (ICD-11 6D84.0); do thuốc an thần, gây ngủ → F13.73 (6D84.1).'); if(nL === 1) notes.push('Có 1 đặc điểm thể Lewy — cần ≥ 2 để nghĩ F02.8 thể Lewy.'); }
    if(code === 'F00.0' && age != null && age >= 75) notes.push(`Hiện ${age} tuổi — xem lại tuổi khởi phát.`);
    const x5 = ['dem_x1', 'dem_x2', 'dem_x3'].filter(has), d5 = x5.length > 1 ? 4 : x5.length ? Number(x5[0].slice(-1)) : 0;
    const d6 = has('dem_sev3') ? 2 : has('dem_sev2') ? 1 : has('dem_sev1') ? 0 : null;
    notes.push(`Chữ số thứ 5: ${d5} (${['không có triệu chứng phụ', 'chủ yếu hoang tưởng', 'chủ yếu ảo giác', 'chủ yếu trầm cảm', 'hỗn hợp'][d5]})` + (d6 != null ? `; chữ số thứ 6: ${d6} (${['nhẹ', 'trung bình', 'nặng'][d6]})` : '; đánh dấu mức độ để có chữ số thứ 6') + '.');
    const mm = orderNum(v, 'mmse'), mo = orderNum(v, 'moca');
    if(mm != null || mo != null) notes.push('Trắc nghiệm: ' + [mm != null ? `MMSE ${fmtN(mm)}/30` : '', mo != null ? `MoCA ${fmtN(mo)}/30` : ''].filter(Boolean).join(', ') + '.');
    else notes.push('Làm MMSE / MoCA.');
    notes.push('Phân biệt: trầm cảm (giả sa sút — làm GDS), sảng, hội chứng quên thực tổn, ngộ độc / thuốc (kháng cholin, an thần) (BYT 2020 Bài 1–3; LEC1).');
    notes.push('Cận lâm sàng (BYT 2020 Bài 1): công thức máu, máu lắng, chức năng gan thận, điện giải, glucose / HbA1c, canxi, phosphat, B12, folat, hormon tuyến giáp, mỡ máu, nước tiểu; CT / MRI sọ não; điện não đồ, điện tim; giang mai, HIV khi nghi ngờ.');
    add(code, 'ICD-10 (bản VN) tr. 47–56; BYT 2020 Bài 1–3', met, miss, notes.join(' '));
    const bpsd = [has('dem_x1') || has('dem_x2') ? '6D86.0 loạn thần' : '', has('dem_x3') ? '6D86.1 khí sắc' : ''].filter(Boolean);
    const SEV11 = ['XS5W', 'XS0T', 'XS25'], base11 = lewy ? '6D82' : ((icd11Of(code) || [])[1] || '6D8Z');
    const sev11 = d6 != null ? `; mức độ ${['nhẹ', 'trung bình', 'nặng'][d6]} → ${base11}&${SEV11[d6]}` : '; ghi mức độ: nhẹ XS5W / trung bình XS0T / nặng XS25 (nối sau mã bằng &)';
    i11x[code] = 'ICD-11: suy giảm rõ ≥ 2 lĩnh vực nhận thức so với trước (trí nhớ không bắt buộc), có test chuẩn hoá hoặc đánh giá định lượng, ảnh hưởng rõ tự lập' + (lewy ? '; thể Lewy → 6D82' : '') + sev11 + (bpsd.length ? '; ghi kèm rối loạn hành vi – tâm lý: ' + bpsd.join(', ') : '') + '.';
  } else if(has('dem_mem') || has('dem_cog')) todo.push('Có suy giảm nhận thức: đánh giá đủ mục "Sa sút trí tuệ" và làm MMSE / MoCA.');
  // Hội chứng quên thực tổn F04 — ICD-10 bản VN tr. 56–57
  if(['amn_recent', 'amn_past'].some(has)){
    const miss = need('amn', ['amn_recent', 'amn_past', 'amn_noimm', 'amn_clear', 'amn_noglobal', 'amn_cause']);
    if(dems) miss.push('Đã có tiêu chuẩn mất trí — hội chứng quên cần không suy giảm trí tuệ toàn thể');
    add('F04', 'ICD-10 (bản VN) tr. 56–57', ['amn_recent', 'amn_past', 'amn_noimm', 'amn_clear', 'amn_noglobal', 'amn_cause'].filter(has).map(k => lab('amn', k)), miss,
      'Do rượu → F10.6 (hội chứng Korsakoff). Bịa chuyện, vô cảm, thiếu sáng kiến, thiếu hiểu biết bệnh gợi ý chẩn đoán. Làm MRI sọ não, vitamin B1.');
  }
  // Rối loạn nhận thức nhẹ F06.7 — ICD-10 bản VN tr. 58, 61–62 (tạm thời); ICD-11 6D71
  const MCI_D = ['mci_mem', 'mci_att', 'mci_think', 'mci_lang', 'mci_vis'];
  if(['mci_f06', 'mci_2w', 'mci_test'].concat(MCI_D).some(has)){
    const mm = orderNum(v, 'mmse'), mo = orderNum(v, 'moca'), testLow = (mm != null && mm < 24) || (mo != null && mo < 26);
    const miss = need('mci', ['mci_f06', 'mci_2w']);
    if(!MCI_D.some(has)) miss.push('Cần ≥ 1 lĩnh vực suy giảm (trí nhớ, chú ý, suy nghĩ, ngôn ngữ, thị giác – không gian)');
    if(!has('mci_test') && !testLow) miss.push('Chưa có: ' + lab('mci', 'mci_test'));
    miss.push(...need('mci', ['mci_excl']));
    if(dems && has('dem_func')) miss.push('Đã ảnh hưởng hoạt động hằng ngày — xem xét sa sút trí tuệ (F00–F03)');
    const code = has('mci_sys') ? 'F06.71' : 'F06.70';
    add(code, 'ICD-10 (bản VN) tr. 61–62', ['mci_f06', 'mci_2w'].concat(MCI_D, ['mci_test', 'mci_excl', 'mci_sys']).filter(has).map(k => lab('mci', k))
      .concat(testLow ? [[mm != null && mm < 24 ? `MMSE ${fmtN(mm)} < 24` : '', mo != null && mo < 26 ? `MoCA ${fmtN(mo)} < 26` : ''].filter(Boolean).join(', ')] : []), miss,
      'Tiêu chuẩn ICD-10 cho mục này là tạm thời. Theo dõi định kỳ (MMSE / MoCA) vì có thể tiến triển thành sa sút trí tuệ.');
    i11x[code] = `ICD-11 6D71 không bắt buộc có bệnh thực tổn${has('mci_f06') ? '' : ' — nếu chưa có bằng chứng bệnh não vẫn có thể chẩn đoán theo ICD-11'}; cần bằng chứng khách quan và không ảnh hưởng đáng kể sinh hoạt.`;
  }
  // Sảng: A–D đủ + khởi phát nhanh
  if(['del_cons', 'del_cog', 'del_psymo', 'del_sleep'].some(has)){
    const miss = need('del', ['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute', 'del_cause']);
    add(dems || pc.has('dementia') ? 'F05.1' : 'F05.0', 'ICD-10 (bản VN) tr. 57–58; BYT 2020 Bài 4', ['del_cons', 'del_cog', 'del_psymo', 'del_sleep', 'del_acute', 'del_cause'].filter(has).map(k => lab('del', k)), miss, 'Sảng là cấp cứu: tìm nguyên nhân (nhiễm trùng, rối loạn điện giải, hạ đường huyết, thuốc kháng cholinergic, cai rượu / benzodiazepin). Sảng do rượu / chất → F10–F19.');
    if(has('del_cons')) alerts.push({lv: 3, t: 'Nghi sảng', m: 'Ý thức u ám, khởi phát cấp: đánh giá nguyên nhân thực tổn ngay (dấu sinh tồn, đường máu, điện giải, nhiễm trùng, thuốc); cân nhắc chuyển viện.'});
  }
  // Mất ngủ / ngủ nhiều không thực tổn
  if(has('ins_compl')){
    const miss = need('slp', ['ins_freq', 'slp_impair', 'slp_excl']);
    if(depLv || anxSx.length) miss.push('Có triệu chứng trầm cảm / lo âu: mất ngủ có thể là triệu chứng — chẩn đoán rối loạn chính trước');
    const durN = wk == null ? '' : wk >= 13 ? `Thời gian ${fmtN(wk)} tuần (≥ 3 tháng): mất ngủ mạn tính theo DSM-5 / ICD-11 (7A00). ` : wk >= 4 ? `Thời gian ${fmtN(wk)} tuần (1–3 tháng): đủ ICD-10, nhưng là mất ngủ ngắn hạn theo DSM-5 / ICD-11 (7A01). ` : '';
    add('F51.0', 'BYT 2020 Bài 27; ICD-10 (bản VN) tr. 134; DCR-10 tr. 114', ['Khó vào giấc / khó duy trì / ngủ không ngon'].concat(['ins_freq', 'slp_impair', 'slp_excl'].filter(has).map(k => lab('slp', k))), miss, durN + 'Đánh giá thêm PSQI, ISI; hỏi ngáy, ngưng thở (G47.3), chân không yên (G25.8).');
  }
  if(has('cir_mismatch')) add('F51.2', 'ICD-10 (bản VN) tr. 135', [lab('slp', 'cir_mismatch')].concat(['slp_impair', 'slp_excl'].filter(has).map(k => lab('slp', k))), need('slp', ['slp_impair', 'slp_excl']), 'Phân biệt rối loạn nhịp thức – ngủ thực tổn (G47.2): làm việc theo ca, lệch múi giờ, bệnh thần kinh.');
  if(has('sw_walk')) add('F51.3', 'ICD-10 (bản VN) tr. 135', [lab('slp', 'sw_walk')].concat(has('slp_excl') ? [lab('slp', 'slp_excl')] : []), need('slp', ['slp_excl']), 'Loại trừ rối loạn tâm thần thực tổn (mất trí), động kinh. Sau cơn không có rối loạn hoạt động tâm thần, có thể lú lẫn ngắn. Mục đích nghiên cứu (ICD-10 bản VN tr. 134): có thể lấy ≥ 4 cơn trong 1 năm làm tiêu chuẩn.');
  if(has('nt_terror')) add('F51.4', 'ICD-10 (bản VN) tr. 135–136', [lab('slp', 'nt_terror')].concat(has('slp_excl') ? [lab('slp', 'slp_excl')] : []), need('slp', ['slp_excl']), 'Phân biệt ác mộng (F51.5: tỉnh táo, nhớ rõ giấc mơ) và động kinh về đêm. Mục đích nghiên cứu (ICD-10 bản VN tr. 134): có thể lấy ≥ 4 cơn trong 1 năm làm tiêu chuẩn.');
  if(has('nm_dream')){
    const miss = need('slp', ['slp_impair', 'slp_excl']);
    if(has('ptsd_event')) miss.push('Có sự kiện sang chấn → ác mộng có thể là triệu chứng của rối loạn stress sau sang chấn (F43.1)');
    add('F51.5', 'ICD-10 (bản VN) tr. 136', [lab('slp', 'nm_dream')].concat(['slp_impair', 'slp_excl'].filter(has).map(k => lab('slp', k))), miss, 'Mục đích nghiên cứu (ICD-10 bản VN tr. 134): có thể lấy ≥ 4 cơn trong 1 năm làm tiêu chuẩn.');
  }
  if(has('osa_snore') || has('osa_day')){
    const ahi = orderNum(v, 'ahi'), sym = has('osa_snore') || has('osa_day');
    const ok = ahi != null && (ahi >= 15 || (ahi >= 5 && sym));
    const sev = ahi == null ? '' : ahi < 15 ? 'nhẹ' : ahi <= 30 ? 'trung bình' : 'nặng';
    add('G47.3', 'LEC2 (DSM-5)', ['osa_snore', 'osa_day'].filter(has).map(k => lab('slp', k)).concat(ahi != null ? [`AHI ${fmtN(ahi, 1)} lần/giờ`] : []), ok ? [] : [ahi == null ? 'Cần đa ký giấc ngủ: AHI ≥ 5 kèm triệu chứng, hoặc AHI ≥ 15' : `AHI ${fmtN(ahi, 1)} < 5 — chưa đủ tiêu chuẩn`], (sev ? `Mức độ theo AHI: ${sev}. ` : '') + 'Sàng lọc STOP-BANG, đánh giá thang Epworth; ngưng thở trung ương cần ≥ 5 cơn trung ương / giờ trên đa ký.');
  }
  if(has('nar_attack')) add('G47.4', 'LEC2 (DSM-5)', [lab('slp', 'nar_attack')].concat(has('nar_cata') ? [lab('slp', 'nar_cata')] : []), has('nar_cata') ? [] : ['Cần có cơn mất trương lực đột ngột (cataplexy), hoặc thiếu hypocretin-1 trong dịch não tuỷ, hoặc đa ký giấc ngủ / MSLT điển hình'], 'Phân biệt ngủ nhiều không thực tổn (F51.1), ngưng thở khi ngủ (G47.3).');
  if(has('hyp_day')) add('F51.1', 'ICD-10 (bản VN) tr. 134–135; DCR-10 tr. 114–115', ['Buồn ngủ quá mức ban ngày'].concat(['hyp_nonarco', 'slp_impair', 'slp_excl'].filter(has).map(k => lab('slp', k))), need('slp', ['hyp_nonarco', 'slp_impair', 'slp_excl']), 'Có cơn ngủ rũ / mất trương lực đột ngột → G47.4; ngưng thở khi ngủ → G47.3. DSM-5 (LEC2): ngủ nhiều ≥ 3 lần/tuần, ≥ 3 tháng.');
  // Hội chứng chân không yên G25.8 (bổ sung 2026-11-16): LEC2 chỉ liệt kê trong nhóm rối loạn vận động liên quan giấc ngủ, không ghi tiêu chuẩn →
  // tiêu chuẩn đồng thuận IRLSSG 2014 (Allen RP và cs., Sleep Med 2014;15:860–873): đủ 5 tiêu chuẩn bắt buộc; DSM-5 thêm ≥ 3 lần/tuần, ≥ 3 tháng, gây khó chịu / suy giảm
  const RLS = ['rls_urge', 'rls_rest', 'rls_move', 'rls_night', 'rls_excl'];
  if(RLS.concat(['rls_freq']).some(has)){
    add('G25.8', 'IRLSSG 2014; LEC2 (DSM-5)', RLS.concat(['rls_freq']).filter(has).map(k => lab('slp', k)), need('slp', RLS),
      (has('rls_freq') ? '' : 'Chưa ghi ý nghĩa lâm sàng (≥ 3 lần/tuần, ≥ 3 tháng, gây khó chịu) — DSM-5 cần có. ') + 'Tìm nguyên nhân thứ phát: thiếu sắt (ferritin), bệnh thận mạn, thai kỳ, bệnh thần kinh ngoại biên; thuốc làm nặng: SSRI / SNRI, mirtazapin, chống loạn thần, kháng histamin an thần. Phân biệt bồn chồn do thuốc (akathisia), chuột rút về đêm.');
  }
  // Hội chứng cai F1x.3 / cai có sảng F1x.4 (bổ sung 2026-11-16; ICD-10 bản VN tr. 77–81 — tiêu chuẩn chung G1–G3 + tiêu chuẩn riêng từng chất; ICD-11 tr. 497)
  const WD = [
    {k: 'wd_alc', c: '10', nm: 'rượu', sx: Array.from({length: 10}, (_, i) => 'wa_' + (i + 1)), n: 3},
    {k: 'wd_opi', c: '11', nm: 'thuốc phiện', sx: Array.from({length: 12}, (_, i) => 'wo_' + (i + 1)), n: 3},
    {k: 'wd_can', c: '12', nm: 'cần sa', sx: ['wc_1'], n: 1, noCrit: true},
    {k: 'wd_sed', c: '13', nm: 'thuốc an dịu, thuốc ngủ', sx: Array.from({length: 11}, (_, i) => 'ws_' + (i + 1)), n: 3},
    {k: 'wd_coc', c: '14', nm: 'cocain', sx: Array.from({length: 6}, (_, i) => 'wk_' + (i + 1)), n: 2, mood: true},
    {k: 'wd_sti', c: '15', nm: 'chất kích thích', sx: Array.from({length: 6}, (_, i) => 'wk_' + (i + 1)), n: 2, mood: true},
    {k: 'wd_tob', c: '17', nm: 'thuốc lá', sx: Array.from({length: 10}, (_, i) => 'wt_' + (i + 1)), n: 2},
    {k: 'wd_multi', c: '19', nm: 'nhiều loại ma tuý', sx: [], n: 0}];
  const wdAny = MENTAL_SX.find(x => x.g === 'wd') && MENTAL_SX.find(x => x.g === 'wd').items.some(([k]) => has(k));
  if(wdAny){
    let subs = WD.filter(s => has(s.k));
    if(!subs.length && has('sud_alc')) subs = [WD[0]];
    if(!subs.length && has('sud_tob')) subs = [WD[6]];
    if(!subs.length){ const guess = WD.filter(s => s.sx.some(has)); if(guess.length === 1) subs = guess; }
    if(!subs.length) todo.push('Có biểu hiện cai: chọn chất đã ngừng / giảm ở mục "Hội chứng cai".');
    subs.forEach(s => {
      const got = s.sx.filter(has), delir = has('wd_delir'), seiz = has('wd_seiz') || has('wa_10') || has('ws_11');
      const code = 'F' + s.c + (delir ? '.4' : '.3') + (s.c === '12' ? '' : seiz ? '1' : '0');
      const met = ['G1', 'G3'].map(g => 'wd_' + g.toLowerCase()).filter(has).map(k => lab('wd', k)).concat(got.length ? [`${got.length} triệu chứng cai ${s.nm}: ` + got.map(k => lab('wd', k)).join(', ')] : [], s.mood && has('wk_mood') ? ['Rối loạn khí sắc'] : [], seiz ? ['Có co giật'] : [], delir ? ['Có sảng'] : []);
      const miss = need('wd', ['wd_g1', 'wd_g3']);
      if(s.noCrit) miss.push('ICD-10 chưa có tiêu chuẩn nghiên cứu xác định cho cai cần sa (hội chứng định nghĩa kém) — chẩn đoán theo lâm sàng');
      else if(s.c === '19') miss.push('Ghi thêm mã cai của từng chất nếu xác định được (F19 chỉ dùng khi không xác định được chất chủ yếu)');
      else if(got.length < s.n) miss.push(`G2. Cần ≥ ${s.n} triệu chứng cai ${s.nm} — hiện ${got.length}`);
      if(s.mood && !has('wk_mood')) miss.push('Chưa có: B. Rối loạn khí sắc (buồn hoặc mất khoái cảm)');
      if(delir && !['del_cons', 'del_cog', 'del_psymo', 'del_sleep'].every(has)) miss.push('F1x.4: cần đủ tiêu chuẩn sảng F05 (A–D ở mục "Sảng")');
      const note = (s.c === '10' ? 'Đánh giá mức độ cai bằng CIWA-Ar; bổ sung thiamin. ' : s.c === '13' ? 'Giảm liều benzodiazepin từ từ, không ngừng đột ngột. ' : '') +
        (s.c === '15' ? 'Cafein được xếp vào F15. ' : '') + 'Chữ số thứ 5: ' + (delir ? 'F1x.40 không co giật / F1x.41 có co giật.' : 'F1x.30 không biến chứng / F1x.31 có co giật.');
      add(code, 'ICD-10 (bản VN) tr. 77–81', met, miss, note);
      if(s.c === '10' || s.c === '13') alerts.push({lv: delir || seiz ? 3 : 2, t: `Hội chứng cai ${s.nm}`, m: delir ? 'Cai có sảng là cấp cứu: theo dõi sinh hiệu, bù dịch, điện giải, thiamin; cân nhắc nhập viện.' : 'Nguy cơ co giật, sảng: theo dõi sinh hiệu, CIWA-Ar' + (s.c === '13' ? ', giảm liều chậm' : '') + '; ' + (seiz ? 'đã có co giật — cân nhắc nhập viện.' : 'cân nhắc nhập viện nếu nặng.')});
      // Cai rượu: nhắc thang đánh giá và cận lâm sàng (ASAM 2020 — khuyến cáo II.16, VII.7, V.9, V.10; PGV-127)
      if(s.c === '10'){
        const wdAlcTodo = 'Hội chứng cai rượu: đánh giá mức độ cai bằng CIWA-Ar, sàng lọc rối loạn sử dụng rượu bằng AUDIT; xét nghiệm công thức máu, men gan (AST, ALT), điện giải, magie, phospho máu (ASAM 2020), glucose, ure, creatinin máu (BYT 2020 Bài 7) — không trì hoãn điều trị khi chờ kết quả.';
        if(!todo.includes(wdAlcTodo)) todo.push(wdAlcTodo);
      }
    });
  }
  // Nghiện rượu / thuốc lá: hội chứng nghiện F1x.2 (≥ 3/6 trong 12 tháng); sử dụng gây hại F1x.1
  // Rối loạn do rượu / thuốc lá (bổ sung 2026-11-17; ICD-10 bản VN tr. 68–83): F1x.0 nhiễm độc cấp, F1x.1 sử dụng gây hại (A–D), F1x.2 nghiện, F10.5 loạn thần, F10.6 hội chứng quên
  const sudCore = ['sud_crave', 'sud_control', 'sud_withdraw', 'sud_toler', 'sud_neglect', 'sud_harm'], sudN = sudCore.filter(has).length;
  const risk = p.risk || {};
  const sudSubs = [has('sud_alc') || (!has('sud_tob') && ['some', 'heavy'].includes(risk.alcohol)) ? 'F10' : null, has('sud_tob') || (!has('sud_alc') && risk.smoke === 'current') ? 'F17' : null].filter(Boolean);
  if(sudN || has('hu_b') || has('hu_c')){
    if(!sudSubs.length) todo.push('Có biểu hiện nghiện / sử dụng gây hại: chọn chất (rượu bia / thuốc lá) ở mục "Rối loạn do rượu / thuốc lá".');
    sudSubs.forEach(s => {
      const nm = s === 'F10' ? 'rượu' : 'thuốc lá';
      const met = [`${sudN}/6 tiêu chuẩn hội chứng nghiện (cần ≥ 3)`].concat(sudCore.filter(has).map(k => lab('sud', k)));
      if(sudN >= 3) add(s + '.2', 'ICD-10 (bản VN) tr. 76–77; LEC8', met, has('sud_12m') ? [] : ['Cần các biểu hiện cùng có ≥ 1 tháng hoặc lặp lại trong 12 tháng'], s === 'F10' ? 'Đánh giá AUDIT; có hội chứng cai → F10.3 (theo dõi CIWA-Ar), cai có sảng → F10.4 (cấp cứu). Bổ sung thiamin.' : 'Đánh giá mức độ lệ thuộc nicotin (Fagerström); tư vấn cai, liệu pháp thay thế nicotin, vareniclin.');
      else if(has('sud_harm') || has('hu_b') || has('hu_c')){
        const miss = [];
        if(!has('sud_harm')) miss.push('Chưa có: A. Bằng chứng rõ việc dùng ' + nm + ' gây tổn hại tâm thần / cơ thể');
        if(!has('hu_b')) miss.push('Chưa có: ' + lab('sud', 'hu_b'));
        if(!has('hu_c') && !has('sud_12m')) miss.push('Chưa có: ' + lab('sud', 'hu_c'));
        add(s + '.1', 'ICD-10 (bản VN) tr. 75–76', ['Sử dụng ' + nm + ' gây tổn hại'].concat(['hu_b', 'hu_c'].filter(has).map(k => lab('sud', k)), [`D. Chưa đủ hội chứng nghiện (${sudN}/6, cần ≥ 3)`]), miss,
          'Sử dụng gây hại: tổn hại rõ (kể cả rối loạn xét đoán, hành vi chức năng, hậu quả quan hệ cá nhân); không đủ tiêu chuẩn rối loạn khác do cùng chất trong cùng thời gian (trừ nhiễm độc cấp).');
      }
    });
  }
  // Nhiễm độc cấp F10.0 / F17.0 (tr. 68–69, 74): G1 + G3 + B ≥ 1 + C ≥ 1; chữ số thứ 5 = biến chứng (.00 không biến chứng … .06 co giật; .07 nhiễm độc bệnh lý chỉ rượu)
  const IXC = [['ix_01', '1', 'chấn thương'], ['ix_02', '2', 'biến chứng nội khoa'], ['ix_03', '3', 'mê sảng'], ['ix_04', '4', 'rối loạn tri giác'], ['ix_05', '5', 'hôn mê'], ['ix_06', '6', 'co giật']];
  [['F10', 'ia', 7, 7, 'rượu'], ['F17', 'it', 5, 4, 'nicotin']].forEach(([s, pf, nb, nc, nm]) => {
    const B = Array.from({length: nb}, (_, i) => `${pf}_b${i + 1}`), C = Array.from({length: nc}, (_, i) => `${pf}_c${i + 1}`);
    const path = s === 'F10' && has('ia_path');
    if(!B.concat(C).some(has) && !path) return;
    const cx = IXC.find(([k]) => has(k)), digit = path ? '7' : cx ? cx[1] : '0';
    const code = s === 'F17' && digit !== '0' ? 'F17.0' : s + '.0' + digit;
    const miss = need('sud', ['ix_g1', 'ix_g3']);
    if(!path){ if(!B.some(has)) miss.push(`Chưa có: B. ≥ 1 ${s === 'F10' ? 'rối loạn hành vi' : 'rối loạn hành vi / tri giác'}`); if(!C.some(has)) miss.push('Chưa có: C. ≥ 1 dấu hiệu thực thể'); }
    add(code, 'ICD-10 (bản VN) tr. ' + (s === 'F10' ? '68–69' : '74'), ['ix_g1', 'ix_g3'].concat(B, C, path ? ['ia_path'] : [], cx ? [cx[0]] : []).filter(has).map(k => lab('sud', k)), miss,
      `Nhiễm độc ${nm} cấp. Chữ số thứ 5: .00 không biến chứng, .01 chấn thương, .02 biến chứng nội khoa, .03 mê sảng, .04 rối loạn tri giác, .05 hôn mê, .06 co giật` + (s === 'F10' ? ', .07 nhiễm độc bệnh lý. Nặng có thể hạ huyết áp, hạ thân nhiệt, giảm phản xạ nôn; có thể ghi thêm nồng độ rượu máu bằng mã Y90.' : '.') +
      (cx && cx[0] === 'ix_05' ? ' Hôn mê — cấp cứu.' : ''));
    if(s === 'F10' && (has('ia_c5') || has('ix_05') || has('ix_06') || has('ix_02'))) alerts.push({lv: 3, t: 'Nhiễm độc rượu cấp có biến chứng', m: 'Giảm ý thức / hôn mê / co giật / hít sặc: đánh giá cấp cứu (đường thở, đường máu, chấn thương sọ não), cân nhắc chuyển viện.'});
  });
  // Loạn thần do rượu F10.5 (tr. 81): A–C + thể (chữ số thứ 5)
  const PST = ['ps_t0', 'ps_t1', 'ps_t2', 'ps_t3', 'ps_t4', 'ps_t5', 'ps_t6'];
  if(['ps_onset', 'ps_48h', 'ps_6m'].concat(PST).some(has)){
    const t = PST.findIndex(has), miss = need('sud', ['ps_onset', 'ps_48h', 'ps_6m']);
    if(t < 0) miss.push('Chọn thể loạn thần (chữ số thứ 5)');
    if(!(has('sud_alc') || ['some', 'heavy'].includes(risk.alcohol))) miss.push('Chưa xác định chất là rượu — tích "Chất: rượu bia"');
    add(t < 0 ? 'F10.5' : 'F10.5' + t, 'ICD-10 (bản VN) tr. 81', ['ps_onset', 'ps_48h', 'ps_6m'].concat(t >= 0 ? [PST[t]] : []).filter(has).map(k => lab('sud', k)), miss,
      'Đột ngột: khởi phát trong 48 giờ; cấp tính: > 48 giờ nhưng < 2 tuần. Phân biệt loạn thần trong nhiễm độc cấp / cai có sảng (F10.03 / F10.4), tâm thần phân liệt; khởi phát sau dùng rượu 2–6 tuần → F10.75 loạn thần khởi phát muộn.');
  }
  // Hội chứng quên do rượu – Korsakoff F10.6 (tr. 81–82): A1 + A2, B1–B3, C
  const AM = ['am_recent', 'am_remote', 'am_noimm', 'am_clear', 'am_nodem', 'am_nobrain'];
  if(AM.some(has)){
    const miss = need('sud', AM);
    if(!(has('sud_alc') || ['some', 'heavy'].includes(risk.alcohol))) miss.push('Chưa xác định chất là rượu — tích "Chất: rượu bia"');
    add('F10.6', 'ICD-10 (bản VN) tr. 81–82', AM.filter(has).map(k => lab('sud', k)), miss, 'Hội chứng quên Korsakoff: bổ sung thiamin liều cao; phân biệt sa sút trí tuệ (F10.73), sảng, hội chứng quên thực tổn F04 (bệnh não khác).');
  }
  // Nghiện hành vi
  // Rối loạn thói quen và xung động F63 (rà lại 2026-11-16: ICD-10 bản VN tr. 152–154; ICD-11 6C50, 6C51, 6C70, 6C71, 6B25.0)
  const f63Excl = mood && (has('man_mood') || has('man_a')) ? 'Đang có triệu chứng hưng cảm — hành vi có thể do giai đoạn hưng cảm' : null;
  const F63 = [
    ['F63.0', ['gam_2ep', 'gam_cont', 'gam_urge', 'gam_preocc'], 'Đánh bạc bệnh lý. Loại trừ đánh bạc trong giai đoạn hưng cảm, rối loạn nhân cách chống đối xã hội, đánh bạc vì xã hội / nghề nghiệp. ICD-11 6C50: đủ 3 biểu hiện — mất kiểm soát, ưu tiên đánh bạc, tiếp tục dù có hại; thường ≥ 12 tháng; ghi thể chủ yếu trực tuyến / trực tiếp.'],
    ['F63.1', ['pyr_2', 'pyr_urge', 'pyr_preocc'], 'Gây cháy bệnh lý. Loại trừ đốt có động cơ (tiền bạc, trả thù, chính trị), rối loạn hành vi, nhân cách chống đối xã hội, loạn thần, nhiễm độc rượu, chậm phát triển trí tuệ.'],
    ['F63.2', ['klep_2', 'klep_urge'], 'Ăn cắp bệnh lý. Loại trừ trộm có động cơ, rối loạn hành vi / nhân cách chống đối xã hội, trộm khi trầm cảm hoặc do bệnh thực tổn (mất trí). Thường lén lút một mình; đồ lấy được hay bỏ đi, cho, cất giấu.'],
    ['F63.3', ['tri_loss', 'tri_urge', 'tri_excl'], 'Nhổ tóc bệnh lý. Loại trừ rối loạn định hình vận động, nhổ tóc do hoang tưởng / ảo giác, bệnh da. ICD-11 xếp vào nhóm rối loạn hành vi lặp lại tập trung vào cơ thể 6B25.0.']];
  F63.forEach(([code, ks, note]) => {
    if(!ks.some(has)) return;
    const miss = need('gam', ks);
    if(!has('f63_excl')) miss.push('Chưa xác nhận: ' + lab('gam', 'f63_excl'));
    if(f63Excl) miss.push(f63Excl);
    add(code, 'ICD-10 (bản VN) tr. 152–153', ks.filter(has).map(k => lab('gam', k)), miss, note);
  });
  const GM = ['gm_ctrl', 'gm_prio', 'gm_cont', 'gm_12m', 'gm_impair'];
  if(GM.some(has) || has('game_net')){
    const miss = has('game_net') && !GM.some(has) ? ['Hồ sơ dùng mục cũ — tích lại theo các tiêu chuẩn ICD-11 6C51 để đối chiếu'] : need('gam', GM);
    if(!has('f63_excl')) miss.push('Chưa xác nhận: ' + lab('gam', 'f63_excl'));
    if(f63Excl) miss.push(f63Excl);
    add('F63.8', 'ICD-11 6C51; ICD-10 (bản VN) tr. 153–154', GM.filter(has).map(k => lab('gam', k)).concat(has('game_net') ? [lab('gam', 'game_net')] : []), miss,
      'ICD-10 không có mục riêng: xếp vào F63.8 "rối loạn thói quen và xung động khác" (hành vi kém thích nghi tái diễn, thất bại trong cưỡng lại xung động, căng thẳng trước và nhẹ nhõm khi thực hiện). Tiêu chuẩn theo ICD-11 6C51; ghi thể chủ yếu trực tuyến / ngoại tuyến. Loại trừ hưng cảm, ADHD, trầm cảm đi kèm.');
  }
  // Rối loạn hành vi (F91) / thách thức chống đối (F91.3) — ICD-10 bản VN tr. 177–181 (cập nhật 2026-11-07); khoá cũ cd_pattern / cd_aggr… vẫn tính
  const CDO = ['cd1', 'cd2', 'cd3', 'cd4', 'cd5', 'cd6', 'cd7', 'cd8'], CDC = Array.from({length: 15}, (_, i) => 'cd' + (i + 9));
  const cdSerious = ['cd_aggr', 'cd_destr', 'cd_theft', 'cd_rules'].filter(has);
  const cdO = CDO.filter(has).length + (has('cd_odd') ? 4 : 0), cdC = (has('cd_pattern') && cdSerious.length) ? Math.max(3, CDC.filter(has).length + cdSerious.length) : CDC.filter(has).length + cdSerious.length;   // khoá cũ: mô hình ≥ 6 tháng + hành vi nghiêm trọng = đủ nhóm 9–23
  const cdDur = has('cd_6m') || has('cd_pattern') || (wk != null && wk >= 26);
  const cdLab = k => lab('cond', k);
  const CD_OLD = {cd_pattern: 'Mô hình hành vi vi phạm kéo dài ≥ 6 tháng', cd_aggr: 'Gây hấn: đánh nhau, bắt nạt, vũ khí, tàn bạo', cd_destr: 'Phá hoại tài sản, châm lửa', cd_theft: 'Nói dối trục lợi, trộm cắp, đột nhập', cd_rules: 'Vi phạm nghiêm trọng quy tắc', cd_odd: 'Thách thức chống đối'};   // khoá cũ (bảng kiểm trước 2026-11-07)
  const cdMet = CDO.concat(CDC).filter(has).map(cdLab).concat(Object.keys(CD_OLD).filter(has).map(k => CD_OLD[k]));
  const cdFull = cdC >= 3 && (cdDur || has('cd_pattern'));
  if(cdC >= 3){
    const code = has('cd_family') ? 'F91.0' : has('cd_peer') ? 'F91.1' : has('cd_social') ? 'F91.2' : 'F91.9';
    const miss = [];
    if(code === 'F91.9') miss.push('Chưa xác định thể: tích F91.0 (giới hạn gia đình), F91.1 (kém thích ứng xã hội) hoặc F91.2 (còn thích ứng xã hội) — chưa xếp được thì dùng F91.9');
    if(!cdDur) miss.push('C. ≥ 1 triệu chứng nhóm 9–23 kéo dài ≥ 6 tháng');
    miss.push(...need('cond', ['cd_excl']));
    if(age != null && age >= 18) miss.push('Bệnh nhân ≥ 18 tuổi → đánh giá rối loạn nhân cách chống đối xã hội (F60.2)');
    if(depLv) miss.push('Có triệu chứng trầm cảm đủ tiêu chuẩn → rối loạn hành vi trầm cảm (F92.0), xem gợi ý F92');
    const early = has('cd_onset10') || (age != null && age < 10);
    add(code, 'ICD-10 (bản VN) tr. 177–181; DCR-10 tr. 157–160; LEC11', [`Nhóm 9–23: ${cdC} triệu chứng (cần ≥ 3)`].concat(cdMet).concat(['cd_6m', 'cd_excl', 'cd_family', 'cd_peer', 'cd_social'].filter(has).map(cdLab)), miss,
      (early ? 'Loại khởi phát ở trẻ em (trước 10 tuổi). ' : 'Ghi loại khởi phát (trước / sau 10 tuổi). ') + '' +
      (has('cd_sev3') ? 'Mức độ: nặng. ' : has('cd_sev2') ? 'Mức độ: trung bình. ' : has('cd_sev1') ? 'Mức độ: nhẹ. ' : 'Đánh dấu mức độ nhẹ / trung bình / nặng. ') + 'Có cả tăng động → F90.1.');
    i11x[code] = `ICD-11 6C91 rối loạn hành vi – chống đối xã hội: ${early ? '6C91.0 khởi phát thời thơ ấu' : '6C91.1 khởi phát tuổi vị thành niên'}; ghi kèm có / không cảm xúc hướng xã hội hạn chế.`;
    // Rối loạn hỗn hợp hành vi và cảm xúc F92 (ICD-10 bản VN tr. 181–182): đủ F91 + đủ rối loạn khí sắc (F92.0) hoặc rối loạn tâm căn F40–F48 / cảm xúc trẻ em F93 (F92.8)
    if(cdFull){
      if(depLv) add('F92.0', 'ICD-10 (bản VN) tr. 181', ['A. Đủ tiêu chuẩn chung rối loạn hành vi F91', 'B. Có giai đoạn trầm cảm theo bảng kiểm'], depOk ? [] : ['B. Giai đoạn trầm cảm cần kéo dài ≥ 2 tuần'], 'Dùng thay cho F91.x khi cả hai cùng đủ tiêu chuẩn (G2 của F91).');
      const emo = out.filter(s => /^(F4[0-8]|F93)/.test(s.code) && !s.miss.length);
      if(emo.length) add('F92.8', 'ICD-10 (bản VN) tr. 182', ['A. Đủ tiêu chuẩn chung rối loạn hành vi F91', 'B. Đủ tiêu chuẩn ' + emo.map(s => s.code).join(', ')], [], 'Dùng thay cho F91.x khi cùng đủ tiêu chuẩn rối loạn tâm căn F40–F48 hoặc rối loạn cảm xúc trẻ em F93.');
    }
  } else if(cdO + cdC >= 4 && cdO >= 1){
    const miss = need('cond', ['cd_odd_c']);
    if(!cdDur) miss.push('D. ≥ 4 triệu chứng kéo dài ≥ 6 tháng');
    miss.push(...need('cond', ['cd_excl']));
    add('F91.3', 'ICD-10 (bản VN) tr. 181; LEC11', [`${cdO + cdC} triệu chứng (cần ≥ 4), nhóm 9–23: ${cdC} (tối đa 2)`].concat(cdMet).concat(['cd_6m', 'cd_odd_c', 'cd_excl'].filter(has).map(cdLab)), miss,
      (has('odd_sev3') ? 'Mức độ: nặng (≥ 3 bối cảnh). ' : has('odd_sev2') ? 'Mức độ: trung bình (≥ 2 bối cảnh). ' : has('odd_sev1') ? 'Mức độ: nhẹ (1 bối cảnh). ' : 'Đánh dấu mức độ theo số bối cảnh (nhà, trường, nơi làm việc, bạn bè). ') + 'Thường gặp kèm ADHD; ≥ 3 triệu chứng nhóm 9–23 → F91.0–F91.2.');
    i11x['F91.3'] = 'ICD-11 6C90: ghi 6C90.0 nếu có cáu giận – dễ kích thích mạn tính, 6C90.1 nếu không; ' + (has('cd1') || has('cd6') || has('cd7') ? 'bảng kiểm có cáu giận / dễ tự ái → nghĩ 6C90.0.' : 'chưa đánh dấu cáu giận → nghĩ 6C90.1.');
  } else if(CDO.concat(CDC).some(has)) todo.push(`Rối loạn hành vi: ${cdO} triệu chứng nhóm 1–8, ${cdC} nhóm 9–23 — F91.3 cần ≥ 4 (≤ 2 thuộc 9–23), F91.0–F91.2 cần ≥ 3 thuộc 9–23.`);
  // Rối loạn bùng nổ từng giai đoạn — ICD-10 xếp F63.8 (không có tiêu chuẩn riêng); tiêu chuẩn theo ICD-11 6C73 (bác sĩ yêu cầu 2026-11-07)
  if(['ied_ep', 'ied_dispro', 'ied_3m', 'ied_imp'].some(has)){
    const miss = need('cond', ['ied_ep', 'ied_dispro', 'ied_3m', 'ied_imp', 'ied_excl', 'ied_impair']);
    if(age != null && age < 6) miss.push('Dưới 6 tuổi — chưa chẩn đoán');
    if(cdFull) miss.push('Đã đủ rối loạn hành vi F91 — bùng nổ cần không do rối loạn khác');
    add('F63.8', 'ICD-11 6C73; ICD-10 F63.8; LEC11', ['ied_ep', 'ied_dispro', 'ied_3m', 'ied_imp', 'ied_excl', 'ied_impair'].filter(has).map(cdLab), miss,
      (has('ied_sev2') ? 'Mức độ: A2 gây thiệt hại, thương tích. ' : has('ied_sev1') ? 'Mức độ: A1 không gây thương tích. ' : 'Đánh dấu mức độ A1 / A2. ') + 'Rối loạn bùng nổ từng giai đoạn: ICD-10 không có tiêu chuẩn riêng, xếp vào F63.8 "rối loạn thói quen và xung động khác"; tiêu chuẩn lấy theo ICD-11 6C73.');
    i11x['F63.8'] = 'ICD-11 6C73 rối loạn bùng nổ từng giai đoạn.' + (has('game_net') ? ' (Nghiện trò chơi điện tử: 6C51.)' : '');
  }
  // Cờ đỏ Alzheimer (bác sĩ đặt 2026-11-06): có bất kỳ dấu hiệu nào → cảnh báo cần đánh giá nhận thức
  const ADRF = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => 'ad_rf' + i).filter(has);
  if(ADRF.length) alerts.push({lv: 3, t: 'Cờ đỏ Alzheimer', m: ADRF.map(k => lab('dem', k).replace(/^⚑ Cờ đỏ: /, '')).join('; ') + ' — cần đánh giá nhận thức: làm MMSE / MoCA, đánh giá đủ tiêu chuẩn chung G1–G4 (mục "Sa sút trí tuệ"), loại trừ nguyên nhân có thể điều trị (suy giáp, thiếu B12, trầm cảm, thuốc).'});
  // Cờ đỏ tự kỷ (bác sĩ đặt 2026-11-04): có bất kỳ dấu hiệu nào → cảnh báo cần đánh giá phát triển ngay
  const RF = ['rf_babble', 'rf_gesture', 'rf_word', 'rf_phrase', 'rf_loss'].filter(has);
  if(RF.length) alerts.push({lv: 3, t: 'Cờ đỏ tự kỷ', m: RF.map(k => lab('asd', k).replace(/^⚑ Cờ đỏ: /, '')).join('; ') + ' — cần đánh giá phát triển ngay: sàng lọc M-CHAT-R (16–30 tháng), đo thính lực, đánh giá đủ tiêu chuẩn tự kỷ (mục "Tự kỷ"), chuyển khám chuyên khoa tâm thần nhi / phát triển.'});
  // Tự kỷ: đếm triệu chứng tiêu chuẩn B của F84.0 (ICD-10 bản VN tr. 167–168; BYT 2020 Bài 29) theo 3 nhóm.
  // Khoá cũ asd_social / asd_comm / asd_rrb (hồ sơ trước 2026-11-04) tính là 1 triệu chứng của nhóm đó.
  const asdCnt = (ks, oldK) => ks.filter(has).length || (has(oldK) ? 1 : 0);
  const ASD_S = ['asd_s1', 'asd_s2', 'asd_s3', 'asd_s4'], ASD_C = ['asd_c1', 'asd_c2', 'asd_c3', 'asd_c4'], ASD_R = ['asd_r1', 'asd_r2', 'asd_r3', 'asd_r4'];
  const nS = asdCnt(ASD_S, 'asd_social'), nC = asdCnt(ASD_C, 'asd_comm'), nR = asdCnt(ASD_R, 'asd_rrb'), asdAny = nS + nC + nR > 0;
  // Trẻ em: ADHD (G1–G6), tự kỷ, chậm phát triển tâm thần (IQ), đái dầm, ỉa bậy
  // ADHD — BYT 2020 Bài 30 (tiêu chuẩn ICD-10): giảm chú ý ≥ 6/9, tăng động ≥ 3/5, xung động ≥ 1/4; ≥ 6 tháng; trước 7 tuổi; nhiều hoàn cảnh; suy giảm chức năng; loại trừ
  // khoá cũ adhd_inatt / adhd_hyper / adhd_imp (hồ sơ trước 2026-11-04) = đã đủ ngưỡng nhóm
  const ADHD_I = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => 'adhd_i' + i), ADHD_H = [1, 2, 3, 4, 5].map(i => 'adhd_h' + i), ADHD_M = [1, 2, 3, 4].map(i => 'adhd_m' + i);
  const adOld = has('adhd_inatt') || has('adhd_hyper') || has('adhd_imp');
  const nAI = ADHD_I.filter(has).length || (has('adhd_inatt') ? 6 : 0), nAH = ADHD_H.filter(has).length || (has('adhd_hyper') ? 3 : 0), nAM = ADHD_M.filter(has).length || (has('adhd_imp') ? 1 : 0);
  const iqW = orderNum(v, 'wechsler');
  if(nAI + nAH + nAM > 0){
    const miss = [];
    if(nAI < 6) miss.push(`Giảm chú ý ${nAI}/9 — cần ≥ 6`);
    if(nAH < 3) miss.push(`Tăng động ${nAH}/5 — cần ≥ 3`);
    if(nAM < 1) miss.push('Xung động 0/4 — cần ≥ 1');
    if(wk != null && wk < 26) miss.push(durTxt + ' — cần ≥ 6 tháng');
    else if(!has('adhd_6m') && !adOld && wk == null) miss.push('Chưa có: ' + lab('adhd', 'adhd_6m'));
    miss.push(...need('adhd', ['adhd_7y', 'adhd_perv', 'adhd_impair', 'adhd_excl']));
    if(asdAny) miss.push('Có biểu hiện tự kỷ → ICD-10 không chẩn đoán tăng động khi có rối loạn phát triển lan toả (F84)');
    const met = ADHD_I.concat(ADHD_H, ADHD_M).filter(has).map(k => lab('adhd', k))
      .concat(['adhd_inatt', 'adhd_hyper', 'adhd_imp'].filter(has).map(k => ({adhd_inatt: 'Giảm chú ý ≥ 6/9', adhd_hyper: 'Tăng động ≥ 3/5', adhd_imp: 'Xung động ≥ 1/4'})[k]))
      .concat([`Giảm chú ý ${nAI}/9, tăng động ${nAH}/5, xung động ${nAM}/4`])
      .concat(['adhd_6m', 'adhd_7y', 'adhd_perv', 'adhd_impair', 'adhd_excl'].filter(has).map(k => lab('adhd', k)));
    const vb = (v.orders || []).find(x => x.key === 'vanderbilt');
    const f901 = cdFull;
    add(f901 ? 'F90.1' : 'F90.0', 'BYT 2020 Bài 30; ICD-10 F90', met, miss,
      (f901 ? 'Kèm rối loạn hành vi (F91) → F90.1. ' : '') +
      (vb && vb.value ? `Vanderbilt: ${vb.value}. ` : 'Trắc nghiệm hỗ trợ: Vanderbilt (cha mẹ và giáo viên). ') +
      (iqW != null && iqW < 70 ? `IQ = ${fmtN(iqW)} < 70 — chỉ chẩn đoán khi triệu chứng vượt mức so với trình độ trí tuệ. ` : 'Đánh giá IQ (Wechsler, Raven) để loại trừ chậm phát triển tâm thần. ') +
      (age != null && age >= 18 ? 'Người lớn: cần bằng chứng triệu chứng từ thơ ấu (hỏi gia đình, học bạ). ' : '') +
      'Phân biệt: rối loạn lưỡng cực, tâm thần phân liệt, tic, rối loạn hành vi chống đối. Điện tim trước khi dùng methylphenidat.');
    const aI = nAI >= 6, aHI = nAH + nAM >= 4;
    const pres = aI && aHI ? 'kết hợp (6A05.2)' : aI ? 'giảm chú ý ưu thế (6A05.0)' : aHI ? 'tăng động – xung động ưu thế (6A05.1)' : 'chưa rõ thể';
    i11x['F90.0'] = i11x['F90.1'] = `Bảng kiểm: giảm chú ý ${nAI}/9, tăng động – xung động ${nAH + nAM}/9 → thể ${pres} (lấy ngưỡng ICD-10 tham khảo; ICD-11 chỉ cần MỘT trong hai nhóm).` +
      (has('adhd_7y') || has('adhd_12y') ? '' : ' Cần khởi phát trước 12 tuổi.');
  }
  // Rett (F84.2), phân rã khác (F84.3), Asperger (F84.5) — ICD-10 bản VN tr. 170–173
  if(has('rett')) add('F84.2', 'ICD-10 (bản VN) tr. 170–171', [lab('asd', 'rett')], p.sex === 'Nam' ? ['Hội chứng Rett gần như chỉ gặp ở trẻ gái — xem lại chẩn đoán'] : [], 'Thường khởi phát 7–24 tháng tuổi. Làm xét nghiệm gen MECP2 nếu có điều kiện.');
  if(has('cdd')) add('F84.3', 'ICD-10 (bản VN) tr. 171', [lab('asd', 'cdd')].concat(ASD_S.concat(ASD_C, ASD_R).filter(has).map(k => lab('asd', k))), [nS, nC, nR].filter(n => n > 0).length >= 2 ? [] : ['Cần bất thường ở ≥ 2 lĩnh vực: tương tác xã hội, giao tiếp, hành vi thu hẹp – định hình'], '');
  if(asdAny && !has('rett') && !has('cdd')){
    // Tiêu chuẩn B của F84.0: tổng ≥ 6, trong đó xã hội ≥ 2, giao tiếp ≥ 1, hành vi ≥ 1
    const asdTot = nS + nC + nR, asdB = asdTot >= 6 && nS >= 2 && nC >= 1 && nR >= 1, asdA = has('asd_before3');
    const asdMet = ['asd_before3'].concat(ASD_S, ASD_C, ASD_R).filter(has).map(k => lab('asd', k))
      .concat([`Tổng ${asdTot} triệu chứng: xã hội ${nS}/4, giao tiếp ${nC}/4, hành vi ${nR}/4`]);
    const mc = orderNum(v, 'mchat'), cars = orderNum(v, 'cars');
    const asdId = iqW != null ? iqW < 70 : null, asdLang = has('asd_c1');
    const asd11 = asdId == null ? 'cần IQ để chọn mã' : asdId ? (asdLang ? '6A02.3 (6A02.5 nếu gần như không có ngôn ngữ chức năng)' : '6A02.1') : (asdLang ? '6A02.2' : '6A02.0');
    const asdIdTxt = asdId ? ` IQ = ${fmtN(iqW)} → chẩn đoán kèm chậm phát triển tâm thần (F70–F79).` : '';
    const testTxt = [mc != null ? `M-CHAT-R = ${fmtN(mc)} (${mc >= 8 ? 'nguy cơ cao' : mc >= 3 ? 'nguy cơ trung bình — làm phỏng vấn tiếp' : 'nguy cơ thấp'})` : '', cars != null ? `CARS = ${fmtN(cars)} (${cars >= 37 ? 'tự kỷ nặng' : cars >= 30 ? 'tự kỷ nhẹ – vừa' : 'không tự kỷ'})` : ''].filter(Boolean);
    const testNote = (testTxt.length ? 'Trắc nghiệm: ' + testTxt.join('; ') + '. ' : 'Trắc nghiệm hỗ trợ: M-CHAT-R (16–30 tháng), CARS, ADOS. ') + 'Khám thính lực; đánh giá IQ (chậm phát triển tâm thần thường đi kèm).' + asdIdTxt;
    const exM = need('asd', ['asd_excl']);
    if(has('asd_nodelay') && nS >= 2 && nR >= 1) add('F84.5', 'ICD-10 (bản VN) tr. 173', [lab('asd', 'asd_nodelay')].concat(asdMet), exM.concat(has('asd_c1') ? ['Đã đánh dấu chậm / không có ngôn ngữ nói — Asperger không chậm ngôn ngữ; nếu đúng có chậm nói → tự kỷ (F84.0)'] : []), testNote);
    else if(asdA && asdB) add('F84.0', 'BYT 2020 Bài 29; ICD-10 (bản VN) tr. 167–169', asdMet, exM, testNote);
    else {
      const bMiss = asdB ? '' : `Chưa đủ tiêu chuẩn B của tự kỷ điển hình: tổng ${asdTot}/6, xã hội ${nS}/2, giao tiếp ${nC}/1, hành vi ${nR}/1`;
      const sub = !asdA && asdB ? 'F84.10 — không điển hình về tuổi khởi phát (biểu hiện rõ từ 3 tuổi trở đi)' : asdA && !asdB ? 'F84.11 — không điển hình về triệu chứng' : 'F84.12 — không điển hình cả tuổi khởi phát và triệu chứng';
      add('F84.1', 'BYT 2020 Bài 29; ICD-10 (bản VN) tr. 169–170', asdMet, exM, `Mã chi tiết ${sub}. ${bMiss ? bMiss + ' (nếu bổ sung đủ → F84.0). ' : ''}${!asdA ? 'Chưa đánh dấu phát triển bất thường trước 3 tuổi. ' : ''}` + testNote);
    }
    i11x['F84.0'] = i11x['F84.1'] = i11x['F84.5'] = `Bảng kiểm: ${nS + nC >= 1 && nR >= 1 ? 'đủ' : 'CHƯA đủ'} 2 nhóm bắt buộc của ICD-11 (khiếm khuyết giao tiếp – tương tác xã hội VÀ hành vi, sở thích thu hẹp, lặp lại). Mã chi tiết theo trí tuệ × ngôn ngữ chức năng: ${asd11}.`;
  }
  // Rối loạn phát triển đặc hiệu lời nói / học tập / vận động (F80–F83) — ICD-10 bản VN tr. 162–167
  const devSp = has('dev_lk') ? 'F80.3' : has('dev_recep') ? 'F80.2' : has('dev_expr') ? 'F80.1' : has('dev_artic') ? 'F80.0' : '';
  const devSc = has('dev_math') && (has('dev_read') || has('dev_spell')) ? 'F81.3' : has('dev_read') ? 'F81.0' : has('dev_spell') ? 'F81.1' : has('dev_math') ? 'F81.2' : '';
  const devMo = has('dev_motor') ? 'F82' : '', iqV = orderNum(v, 'wechsler');
  if(devSp || devSc || devMo){
    const devMiss = k => {
      const r = need('dev', k === 'F80.3' ? [] : ['dev_iq', 'dev_excl'].concat(/^F8[12]/.test(k) ? ['dev_impair'] : []));
      if(iqV != null && iqV < 70) r.push(`IQ (Wechsler) = ${fmtN(iqV)} < 70 → xem chậm phát triển tâm thần (F70–F79)`);
      if(asdAny) r.push('Có biểu hiện tự kỷ — loại trừ rối loạn phát triển lan toả (F84)');
      return r;
    };
    const devKeys = {'F80.0': ['dev_artic'], 'F80.1': ['dev_expr'], 'F80.2': ['dev_recep'], 'F80.3': ['dev_lk'], 'F81.0': ['dev_read'], 'F81.1': ['dev_spell'], 'F81.2': ['dev_math'], 'F81.3': ['dev_math', 'dev_read', 'dev_spell'], 'F82': ['dev_motor']};
    const devNote = {'F80.2': 'Thường kèm rối loạn ngôn ngữ biểu hiện (rối loạn hỗn hợp tiếp nhận – biểu hiện).', 'F80.3': 'Cần điện não đồ; theo dõi động kinh. Phân biệt mất ngôn ngữ do tổn thương não, tự kỷ.', 'F81.3': 'Rối loạn cả tính toán và đọc / chính tả.', 'F82': 'Phân biệt bại não, bệnh thần kinh cơ.'};
    [devSp, devSc, devMo].filter(Boolean).forEach(k => add(k, 'ICD-10 (bản VN) tr. 162–167', devKeys[k].filter(has).map(x => lab('dev', x)).concat(['dev_iq', 'dev_impair', 'dev_excl'].filter(has).map(x => lab('dev', x))), devMiss(k), (devNote[k] ? devNote[k] + ' ' : '') + 'Cần trắc nghiệm chuẩn hoá (ngôn ngữ, học tập, vận động) và IQ; khám thính lực, thị lực.'));
    if([devSp, devSc, devMo].filter(Boolean).length >= 2) add('F83', 'ICD-10 (bản VN) tr. 167', ['Đáp ứng ≥ 2 nhóm rối loạn phát triển đặc hiệu (lời nói F80, học tập F81, vận động F82)'], devMiss('F83'), 'Chỉ dùng khi các rối loạn chồng lấp nhiều, không nhóm nào nổi trội.');
  }
  // Rối loạn cảm xúc khởi phát ở trẻ em (F93) và hoạt động xã hội (F94) — ICD-10 bản VN tr. 182–187
  const kemoEx = need('kemo', ['emo_excl']);
  if(has('sep_anx')) add('F93.0', 'ICD-10 (bản VN) tr. 182–183', [lab('kemo', 'sep_anx')].concat(['sep_6y', 'emo_4wk', 'emo_excl'].filter(has).map(k => lab('kemo', k))), need('kemo', ['sep_6y', 'emo_4wk']).concat(kemoEx, has('ch_gad') ? ['Có lo âu lan toả ở trẻ (F93.80) — F93.0 cần KHÔNG đủ tiêu chuẩn lo âu lan toả'] : []), 'Khởi phát sau 6 tuổi hoặc ở người lớn → xem rối loạn lo âu khác (F41).');
  if(has('ch_phob')) add('F93.1', 'ICD-10 (bản VN) tr. 183', [lab('kemo', 'ch_phob')].concat(['emo_4wk', 'emo_excl'].filter(has).map(k => lab('kemo', k))), need('kemo', ['emo_4wk']).concat(kemoEx), 'Sợ không đặc thù theo giai đoạn phát triển (vd. sợ khoảng trống) → ám ảnh sợ F40.');
  if(has('ch_social')) add('F93.2', 'ICD-10 (bản VN) tr. 184', [lab('kemo', 'ch_social')].concat(['emo_4wk', 'emo_excl'].filter(has).map(k => lab('kemo', k))), need('kemo', ['emo_4wk']).concat(kemoEx), 'Khởi phát muộn (vị thành niên) → ám ảnh sợ xã hội F40.1.');
  if(has('sib_riv')) add('F93.3', 'ICD-10 (bản VN) tr. 184–185', [lab('kemo', 'sib_riv')].concat(has('emo_4wk') ? [lab('kemo', 'emo_4wk')] : []), need('kemo', ['emo_4wk']), '');
  if(has('ch_gad')) add('F93.8', 'ICD-10 (bản VN) tr. 185–186 (F93.80)', [lab('kemo', 'ch_gad')].concat(has('emo_excl') ? [lab('kemo', 'emo_excl')] : []), kemoEx, 'Mã chi tiết F93.80 — rối loạn lo âu lan toả ở trẻ em. Loại trừ cường giáp, do thuốc / chất.');
  if(has('mut_sel')) add('F94.0', 'ICD-10 (bản VN) tr. 186', [lab('kemo', 'mut_sel')], asdAny ? ['Có biểu hiện tự kỷ — không chẩn đoán F94.0 khi có rối loạn lan toả sự phát triển (F84)'] : [], 'Loại trừ thiếu kiến thức ngôn ngữ nói ở môi trường đó (vd. trẻ mới chuyển vùng / ngôn ngữ).');
  if(has('rad')) add('F94.1', 'ICD-10 (bản VN) tr. 186–187', [lab('kemo', 'rad')], asdAny ? ['Có biểu hiện tự kỷ — loại trừ rối loạn lan toả sự phát triển (F84)'] : [], 'Thường liên quan bỏ bê, ngược đãi hoặc thay đổi người chăm sóc nhiều lần — đánh giá bảo vệ trẻ.');
  if(has('dis_att')) add('F94.2', 'ICD-10 (bản VN) tr. 187', [lab('kemo', 'dis_att')], [], 'Thường gặp ở trẻ nuôi trong cơ sở tập trung, thay đổi người chăm sóc nhiều lần. Phân biệt tăng động (F90).');
  // Tic (F95) — ICD-10 bản VN tr. 187–188
  if(has('tic_motor') || has('tic_vocal')){
    const both = has('tic_motor') && has('tic_vocal'), chronic = has('tic_12m');
    const code = chronic ? (both ? 'F95.2' : 'F95.1') : 'F95.0';
    add(code, 'ICD-10 (bản VN) tr. 187–188', ['tic_motor', 'tic_vocal', 'tic_daily', 'tic_12m', 'tic_18', 'tic_excl'].filter(has).map(k => lab('tic', k)), need('tic', ['tic_daily', 'tic_18', 'tic_excl']),
      code === 'F95.0' ? 'Tic nhất thời: kéo dài ≥ 4 tuần và ≤ 12 tháng. Có cả tic vận động và lời nói kéo dài > 1 năm → Tourette (F95.2).' : code === 'F95.1' ? 'Tic mạn tính chỉ một loại (vận động HOẶC lời nói), > 12 tháng.' : 'Tourette: nhiều loại tic vận động và ≥ 1 tic lời nói (không cần đồng thời). Hay kèm tăng động giảm chú ý, ám ảnh nghi thức.');
  }
  // Ăn uống ở trẻ, ăn bậy, động tác định hình, nói lắp, nói lúng búng (F98.2–F98.6) — BYT 2020 Bài 33–34; ICD-10 bản VN tr. 190–191
  const k2Ex = need('kid2', ['f98_excl']);
  if(has('feed_child')) add('F98.2', 'ICD-10 (bản VN) tr. 190', [lab('kid2', 'feed_child')], k2Ex.concat(age != null && age >= 6 ? [`Hiện ${age} tuổi — tiêu chuẩn cần khởi phát trước 6 tuổi`] : []), 'Loại trừ bệnh thực thể, chán ăn tâm thần (F50).');
  if(has('pica')) add('F98.3', 'ICD-10 (bản VN) tr. 190', [lab('kid2', 'pica')], k2Ex.concat(age != null && age < 2 ? [`Hiện ${age} tuổi — cần ≥ 2 tuổi`] : []), 'Xét nghiệm thiếu sắt (ferritin), chì máu, giun sán.');
  if(has('stereo')) add('F98.4', 'BYT 2020 Bài 33; ICD-10 (bản VN) tr. 190–191', [lab('kid2', 'stereo')].concat(has('stereo_self') ? [lab('kid2', 'stereo_self')] : []), k2Ex, (has('stereo_self') ? 'Mã chi tiết F98.41 — có tự làm tổn thương. ' : 'Mã chi tiết F98.40 — không tự làm tổn thương. ') + 'Hay gặp ở trẻ chậm phát triển tâm thần, tự kỷ.');
  if(has('stutter')) add('F98.5', 'BYT 2020 Bài 34; ICD-10 (bản VN) tr. 191', [lab('kid2', 'stutter')], [], 'Thường khởi phát 18 tháng – 9 tuổi. Loại trừ tic, rối loạn thần kinh.');
  if(has('clutter')) add('F98.6', 'ICD-10 (bản VN) tr. 191', [lab('kid2', 'clutter')], [], 'Phân biệt nói lắp (F98.5: có lặp lại, ngập ngừng).');
  // Chậm phát triển tâm thần — BYT 2020 Bài 28; ICD-10 F70–F79; ICD-11 6A00 (trí tuệ VÀ hành vi thích ứng)
  const ID_A = ['id_concept', 'id_social', 'id_practical', 'id_adapt'], ID_L = ['id_l1', 'id_l2', 'id_l3', 'id_l4'];
  const idKeys = ID_A.concat(ID_L, ['id_onset', 'id_behav', 'id_sensory', 'id_excl']);
  if((iqW != null && iqW < 70) || idKeys.some(has)){
    const lvIq = iqW == null || iqW >= 70 ? null : iqW >= 50 ? 'F70' : iqW >= 35 ? 'F71' : iqW >= 20 ? 'F72' : 'F73';
    const lvCl = ['F73', 'F72', 'F71', 'F70'][[3, 2, 1, 0].findIndex(i => has(ID_L[i]))] || null;
    const code = lvIq || (has('id_sensory') ? 'F78' : lvCl || 'F79');
    const adapt = ID_A.some(has), raven = (v.orders || []).find(x => x.key === 'raven'), denver = (v.orders || []).find(x => x.key === 'denver');
    const met = (iqW != null ? [`IQ (Wechsler) = ${fmtN(iqW)}`] : []).concat(raven && raven.value ? [`Raven: ${raven.value}`] : [], denver && denver.value ? [`Denver II: ${denver.value}`] : [])
      .concat(idKeys.filter(has).map(k => lab('id', k)));
    const miss = [];
    if(iqW != null && iqW >= 70) miss.push(`IQ = ${fmtN(iqW)} ≥ 70 — không phù hợp chậm phát triển tâm thần (70–79: ranh giới)`);
    if(iqW == null && !has('id_sensory')) miss.push('Chưa có trắc nghiệm trí tuệ chuẩn hoá — nhập IQ Wechsler (hoặc Raven, Denver) ở phần cận lâm sàng');
    if(!adapt) miss.push('Chưa đánh giá giảm hành vi thích ứng (khái niệm, xã hội, thực hành)');
    miss.push(...need('id', ['id_onset', 'id_excl']));
    const lvName = {F70: 'nhẹ', F71: 'trung bình', F72: 'nặng', F73: 'trầm trọng'};
    add(code, 'BYT 2020 Bài 28; ICD-10 F70–F79', met, miss,
      (lvIq && lvCl && lvIq !== lvCl ? `Mức theo IQ (${lvName[lvIq]}) khác mức theo lâm sàng (${lvName[lvCl]}) — xét cả trí tuệ và hành vi thích ứng. ` : '') +
      (code === 'F78' ? 'F78: khi khiếm khuyết giác quan / cơ thể / hành vi nặng làm không đánh giá được mức độ. ' : code === 'F79' ? 'F79: có bằng chứng nhưng chưa đủ thông tin xếp mức độ. ' : '') +
      `Ký tự thứ 4: ${code}.${has('id_behav') ? '1 — có suy giảm hành vi đáng kể cần chăm sóc / điều trị' : '0 nếu không / ít suy giảm hành vi; .1 nếu suy giảm hành vi đáng kể'}. ` +
      'Bảng ICD-10: nhẹ IQ 50–69 (tuổi tâm thần 9–< 12), trung bình 35–49 (6–< 9), nặng 20–34 (3–< 6), trầm trọng < 20 (< 3 tuổi). ' +
      'Cận lâm sàng (BYT): điện não đồ, CT / MRI sọ não; xét nghiệm chuyển hoá, di truyền khi nghi ngờ; đo thính lực, thị lực; sàng lọc rối loạn đi kèm (ADHD, tự kỷ, trầm cảm).');
    const prov = (age != null && age < 4) || has('id_sensory');
    i11x[code] = `Bảng kiểm: trí tuệ ${iqW != null ? (iqW < 70 ? 'thấp rõ' : 'không thấp') : 'chưa đo'}; hành vi thích ứng ${adapt ? 'giảm' : 'CHƯA đánh giá'} — ICD-11 bắt buộc CẢ HAI (≈ ≥ 2 độ lệch chuẩn dưới trung bình).` +
      (prov ? ` ${age != null && age < 4 ? `Trẻ ${age} tuổi (< 4)` : 'Không đánh giá được do khiếm khuyết'} → ICD-11 ghi chẩn đoán tạm thời 6A00.4.` : '');
  }
  // Đái dầm F98.0, ỉa bậy F98.1 — ICD-10 bản VN tr. 189–190 (BYT 2020 Bài 31 trích nguyên tiêu chuẩn này); khoá cũ elim_excl = loại trừ thực tổn cả hai
  const ENU = ['enu_age', 'enu_wet', 'enu_excl', 'enu_nopsy', 'enu_3m', 'enu_night', 'enu_day'], ENC = ['enc_soil', 'enc_age', 'enc_freq', 'enc_6m', 'enc_excl', 'enc_ctrl', 'enc_place', 'enc_overflow'];
  const elimOld = has('elim_excl') ? ['Không do bệnh thực thể (ghi nhận cũ)'] : [];
  const ageMiss = (min, k, g) => age != null && age < min ? [`Hiện ${age} tuổi — cần tuổi đời ≥ ${min}`] : has(k) ? [] : need(g, [k]);
  if(ENU.some(has)){
    const miss = need('kid', ['enu_wet']).concat(ageMiss(5, 'enu_age', 'kid'));
    if(!has('enu_excl') && !has('elim_excl')) miss.push('Chưa có: ' + lab('kid', 'enu_excl'));
    miss.push(...need('kid', ['enu_nopsy']));
    if(wk != null && wk < 13) miss.push(durTxt + ' — cần ≥ 3 tháng');
    else if(!has('enu_3m') && wk == null) miss.push('Chưa có: ' + lab('kid', 'enu_3m'));
    const sub = has('enu_night') && has('enu_day') ? 'F98.02 — cả ban đêm và ban ngày' : has('enu_day') ? 'F98.01 — chỉ ban ngày' : has('enu_night') ? 'F98.00 — chỉ ban đêm' : '';
    add('F98.0', 'ICD-10 (bản VN) tr. 189; BYT 2020 Bài 31', ENU.filter(has).map(k => lab('kid', k)).concat(elimOld), miss,
      (sub ? `Mã chi tiết ${sub}. ` : 'Đánh dấu ban đêm / ban ngày để chọn mã F98.00 / F98.01 / F98.02. ') +
      (iqW != null && iqW < 70 ? `IQ = ${fmtN(iqW)} — cần tuổi tâm thần ≥ 5. ` : '') +
      'Cận lâm sàng (BYT): tổng phân tích nước tiểu, đường máu, siêu âm hệ tiết niệu; điện não đồ khi nghi động kinh. Phân biệt: nhiễm khuẩn, tắc nghẽn, dị dạng tiết niệu, tật nứt đốt sống; đái tháo đường, đái tháo nhạt; mộng du; động kinh, nhiễm độc; tác dụng phụ thuốc chống loạn thần. Hay kèm ADHD, chậm phát triển tâm thần, ỉa bậy.');
    i11x['F98.0'] = 'ICD-11 chặt hơn về tần suất (vd. vài lần mỗi tuần trong nhiều tháng)' + (sub ? ` → ${has('enu_night') && has('enu_day') ? '6C00.2' : has('enu_day') ? '6C00.1' : '6C00.0'}.` : '.');
  }
  if(ENC.some(has)){
    const miss = need('kid', ['enc_soil']).concat(ageMiss(4, 'enc_age', 'kid'), need('kid', ['enc_freq']));
    if(wk != null && wk < 26) miss.push(durTxt + ' — cần ≥ 6 tháng');
    else if(!has('enc_6m') && wk == null) miss.push('Chưa có: ' + lab('kid', 'enc_6m'));
    if(!has('enc_excl') && !has('elim_excl')) miss.push('Chưa có: ' + lab('kid', 'enc_excl'));
    const sub = has('enc_overflow') ? 'F98.12 — ỉa bẩn kèm phân nhiều nước do táo bón' : has('enc_ctrl') ? 'F98.10 — không đạt kiểm soát sinh lý ruột' : has('enc_place') ? 'F98.11 — kiểm soát ruột bình thường, đi sai chỗ' : '';
    add('F98.1', 'ICD-10 (bản VN) tr. 189–190', ENC.filter(has).map(k => lab('kid', k)).concat(elimOld), miss,
      (sub ? `Mã chi tiết ${sub}. ` : 'Đánh dấu biệt định để chọn mã F98.10 / F98.11 / F98.12. ') +
      'Khám bụng, thăm trực tràng tìm u phân; hỏi tình trạng táo bón, né tránh đi vệ sinh. Hay kèm đái dầm.');
    i11x['F98.1'] = has('enc_overflow') ? 'Có táo bón kèm són phân tràn → 6C01.0.' : (has('enc_ctrl') || has('enc_place')) ? 'Không có táo bón kèm són phân tràn → 6C01.1.' : 'Ghi có / không táo bón kèm són phân tràn (6C01.0 / 6C01.1).';
  }
  // Phân ly (F44)
  if(has('dis_sx')) add('F44', 'BYT 2020 Bài 24; ICD-10 F44', [lab('diss', 'dis_sx')].concat(['dis_noorg', 'dis_time'].filter(has).map(k => lab('diss', k))), need('diss', ['dis_noorg', 'dis_time']), 'Chọn mã con theo biểu hiện: quên F44.0, trốn nhà F44.1, sững sờ F44.2, vận động F44.4, co giật F44.5, mất cảm giác F44.6, hỗn hợp F44.7.');
  // Rối loạn dạng cơ thể F45 — ICD-10 bản VN tr. 125–129; BYT 2020 Bài 25 (F45.0 theo ICD-10); ICD-11 6C20 / 6B23 / 6B21 (bác sĩ yêu cầu 2026-11-07)
  {
    const SL = k => lab('som', k), dur2y = has('som_2y') || (wk != null && wk >= 104), dur6m = dur2y || has('som_6m') || (wk != null && wk >= 26);
    // Tiêu chuẩn D F45.0: 14 triệu chứng, 4 nhóm; khoá cũ som_6sx (bảng kiểm trước 2026-11-09) = đã đủ D
    const SOMD = [[1, 2, 3, 4, 5, 6], [7, 8], [9, 10, 11], [12, 13, 14]].map(g => g.map(n => 'som_d' + n)), nD = SOMD.flat().filter(has).length, gD = SOMD.filter(g => g.some(has)).length, somD = has('som_6sx') || (nD >= 6 && gD >= 2);
    if(['som_2y', 'som_6m', 'som_visits', 'som_refuse', 'som_6sx'].concat(SOMD.flat()).some(has)){
      const met = ['som_2y', 'som_6m', 'som_visits', 'som_refuse'].filter(has).map(SL).concat(has('som_6sx') ? ['≥ 6 triệu chứng cơ thể thuộc ≥ 2 nhóm'] : nD ? [`D. ${nD} triệu chứng, ${gD} nhóm`] : []).concat(has('som_excl') ? [SL('som_excl')] : []);
      if(dur2y && has('som_visits') && somD) add('F45.0', 'ICD-10 (bản VN) tr. 125–126; BYT 2020 Bài 25', met, need('som', ['som_refuse', 'som_excl']), 'Loại trừ trầm cảm, lo âu, hoảng sợ; ghi mức độ suy giảm hoạt động xã hội, gia đình.');
      else {
        const miss = need('som', ['som_refuse', 'som_excl']);
        if(!dur6m) miss.push('Thời gian tồn tại ≥ 6 tháng');
        add('F45.1', 'ICD-10 (bản VN) tr. 126', met, miss, `F45.1: đủ A (≥ 6 tháng), C, E của F45.0 nhưng B và / hoặc D không đầy đủ (D hiện ${nD} triệu chứng, ${gD} nhóm). Đủ ≥ 2 năm + B + D → F45.0.`);
      }
      i11x['F45.0'] = i11x['F45.1'] = 'ICD-11 6C20: cần chú ý quá mức tới triệu chứng (bận tâm hoặc đi khám nhiều) dai dẳng dù đã được khám, trấn an; thường ≥ vài tháng; ghi mức nhẹ / vừa / nặng.';
    }
    if(['hyp_a1', 'hyp_a2', 'hyp_b', 'hyp_c'].some(has)){
      const miss = need('som', ['hyp_b', 'hyp_c', 'hyp_excl']);
      if(!has('hyp_a1') && !has('hyp_a2')) miss.unshift('A. Tin tưởng có bệnh cơ thể nặng (A1) hoặc bận tâm biến dạng cơ thể (A2)');
      add('F45.2', 'ICD-10 (bản VN) tr. 126–127', ['hyp_a1', 'hyp_a2', 'hyp_b', 'hyp_c', 'hyp_excl'].filter(has).map(SL), miss, has('hyp_a2') ? 'Biến dạng cơ thể (dị dạng cơ thể) — ICD-10 vẫn xếp F45.2.' : '');
      i11x['F45.2'] = has('hyp_a2') && !has('hyp_a1') ? 'ICD-11 6B21 rối loạn dị dạng cơ thể: bận tâm khiếm khuyết ngoại hình + hành vi lặp lại (soi gương, so sánh), che giấu hoặc né tránh.' : 'ICD-11 6B23 nghi bệnh: bận tâm khả năng mắc bệnh nặng + hành vi lặp lại (kiểm tra, tìm trấn an) hoặc né tránh.';
    }
    const ORG = [['aut_cv', 'F45.30'], ['aut_ugi', 'F45.31'], ['aut_lgi', 'F45.32'], ['aut_resp', 'F45.33'], ['aut_gu', 'F45.34'], ['aut_other', 'F45.38']], org = ORG.filter(([k]) => has(k));
    // F45.3 B ≥ 2 / 5, C ≥ 1 / 7; khoá cũ aut_b, aut_c (trước 2026-11-09) = đã đủ
    const AB = [1, 2, 3, 4, 5].map(n => 'aut_b' + n), AC = [1, 2, 3, 4, 5, 6, 7].map(n => 'aut_c' + n), nAB = AB.filter(has).length, nAC = AC.filter(has).length, autB = has('aut_b') || nAB >= 2, autC = has('aut_c') || nAC >= 1;
    if(['aut_a', 'aut_b', 'aut_c'].concat(AB, AC).some(has) || org.length){
      const code = org.length === 1 ? org[0][1] : 'F45.3';
      add(code, 'ICD-10 (bản VN) tr. 127–128', ['aut_a', 'aut_d', 'aut_excl'].filter(has).map(SL).concat(has('aut_b') || nAB ? [`B. ${has('aut_b') ? '≥ 2' : nAB} triệu chứng thần kinh tự trị`] : [], has('aut_c') || nAC ? [`C. ${has('aut_c') ? '≥ 1' : nAC} triệu chứng`] : [], org.map(([k]) => SL(k))), need('som', ['aut_a']).concat(autB ? [] : [`B. ≥ 2 triệu chứng thần kinh tự trị (hiện ${nAB})`], autC ? [] : ['C. ≥ 1 triệu chứng'], need('som', ['aut_d', 'aut_excl'])),
        org.length > 1 ? 'Nhiều cơ quan — chọn cơ quan bệnh nhân coi là nguồn gốc chính cho chữ số thứ 5 (F45.30–F45.38).' : org.length ? '' : 'Đánh dấu cơ quan bệnh nhân cho là nguồn gốc để có chữ số thứ 5.');
      i11x[code] = 'ICD-11 gộp vào rối loạn đau khổ cơ thể 6C20.';
    }
    if(has('pain_a')){
      const miss = need('som', ['pain_excl']);
      if(wk != null && wk < 26) miss.push('Thời gian < 6 tháng');
      add('F45.4', 'ICD-10 (bản VN) tr. 128–129', ['pain_a', 'pain_excl'].filter(has).map(SL), miss, 'Đau là trung tâm chú ý; loại trừ nguyên nhân thực tổn.');
      i11x['F45.4'] = 'ICD-11: 6C20 (đau là trọng tâm) hoặc đau mạn tính nguyên phát MG30.0 (chương 21).';
    }
    if(['so8_local', 'so8_stress', 'so8_noles'].some(has)) add('F45.8', 'ICD-10 (bản VN) tr. 129', ['so8_local', 'so8_noles', 'so8_stress'].filter(has).map(SL), need('som', ['so8_local', 'so8_noles']), 'Khác F45.0 / F45.1 ở chỗ triệu chứng không đa dạng, không thay đổi nguồn gốc. Tổn thương mô không xếp vào mục này.');
    if(has('so9')) add('F45.9', 'ICD-10 (bản VN) tr. 129', [SL('so9')], [], 'Chỉ dùng khi không xếp được vào F45.0–F45.8.');
  }
  // --- Suy nhược thần kinh F48.0 (ICD-10 bản VN tr. 129–130): A (1) hoặc (2); B ≥ 1/6; C không hồi phục khi nghỉ; D ≥ 3 tháng (hoặc ô thời gian ≥ 13 tuần); E loại trừ ---
  {
    const NB = ['neu_b1', 'neu_b2', 'neu_b3', 'neu_b4', 'neu_b5', 'neu_b6'], NL = k => lab('neur', k);
    if(['neu_a1', 'neu_a2', 'neu_c', 'neu_d', 'neu_excl'].concat(NB).some(has)){
      const nA = ['neu_a1', 'neu_a2'].filter(has), nB = NB.filter(has), d3 = has('neu_d') || (wk != null && wk >= 13);
      const met = nA.map(NL).concat(nB.length ? [`B. ${nB.length} triệu chứng: ${nB.map(NL).join(', ')}`] : [], has('neu_c') ? [NL('neu_c')] : [], d3 ? ['D. Kéo dài ≥ 3 tháng' + (has('neu_d') ? '' : ` (${fmtN(wk)} tuần)`)] : [], has('neu_excl') ? [NL('neu_excl')] : []);
      const miss = (nA.length ? [] : ['Chưa có: A — suy kiệt sau gắng sức tâm thần nhỏ, hoặc mệt mỏi, suy yếu sau gắng sức cơ thể nhỏ']).concat(nB.length ? [] : ['Chưa có: B — ít nhất 1 triệu chứng']);
      if(!has('neu_c')) miss.push('Chưa có: ' + NL('neu_c'));
      if(!d3) miss.push('Chưa có: D. Rối loạn kéo dài ít nhất 3 tháng' + (wk != null ? ` (hiện ${fmtN(wk)} tuần)` : ''));
      if(!has('neu_excl')) miss.push('Chưa có: ' + NL('neu_excl'));
      add('F48.0', 'ICD-10 (bản VN) tr. 129–130', met, miss, 'Không chẩn đoán khi có rối loạn khí sắc (F30–F39), hoảng sợ, lo âu lan toả, hoặc khi bệnh cảnh do bệnh thực tổn (F06.6, F07.1, F07.2).');
    }
  }
  // --- Rối loạn sự thích ứng F43.2 (ICD-10 bản VN tr. 120–121, tiêu chuẩn nghiên cứu A–C; LEC4 chỉ dẫn chẩn đoán theo ICD-10; ICD-11 6B43) ---
  // Rà lại 2026-11-16: B — không đủ tiêu chuẩn một rối loạn riêng (thêm lo âu lan toả F41.1 đủ, triệu chứng loạn thần); C — "6 tháng" tính từ khi ngừng stress / hậu quả;
  // thêm thể F43.28 (adj_other); sự kiện thảm hoạ → nghĩ PTSD / stress cấp
  const adjStress = sx.has('adj_stressor') || excl.has('stress');
  const aDep = sx.has('adj_dep'), aAnx = sx.has('adj_anx'), aEmo = sx.has('adj_emo'), aBeh = sx.has('adj_behav'), aOth = sx.has('adj_other');
  if(adjStress && (aDep || aAnx || aEmo || aBeh || aOth)){
    const emo = aDep || aAnx || aEmo;
    const code = aBeh && emo ? 'F43.25' : aBeh ? 'F43.24' : aDep && aAnx ? 'F43.22' : aDep && !aEmo ? (wk != null && wk > 4 ? 'F43.21' : 'F43.20') : (aAnx || aEmo) ? 'F43.23' : 'F43.28';
    const prev = [aDep && 'trầm cảm', aAnx && 'lo âu', aEmo && 'cảm xúc khác', aBeh && 'hành vi', aOth && 'triệu chứng biệt định khác'].filter(Boolean);
    const met = ['A. Có sự kiện / biến đổi lớn gây stress (không phải thảm hoạ)'].concat(sx.has('adj_onset') ? ['A. Khởi phát trong vòng 1 tháng sau sự kiện'] : [], sx.has('adj_impair') ? ['Đau khổ chủ quan, cản trở hoạt động xã hội / công việc'] : [],
      prev.length ? ['Ưu thế: ' + prev.join(', ')] : []);
    const miss = [];
    if(!sx.has('adj_onset')) miss.push('Chưa có: A. Khởi phát trong vòng 1 tháng sau sự kiện stress');
    if(!sx.has('adj_impair')) miss.push('Chưa có: đau khổ chủ quan / cản trở hoạt động xã hội, công việc (ICD-10 mô tả lâm sàng; ICD-11 bắt buộc)');
    if(depOk) miss.push('B. Đã đủ tiêu chuẩn giai đoạn trầm cảm (F32) — chẩn đoán trầm cảm, không chẩn đoán F43.2');
    if(gadFull) miss.push('B. Đã đủ tiêu chuẩn lo âu lan toả (F41.1) — chẩn đoán F41.1, không chẩn đoán F43.2');
    if(['psy_delus', 'psy_halluc'].some(k => sx.has(k))) miss.push('B. Có hoang tưởng / ảo giác — không thuộc rối loạn sự thích ứng');
    if(sx.has('ptsd_event')) miss.push('Sự kiện mang tính thảm hoạ / đe doạ đặc biệt — xem xét stress cấp (F43.0) hoặc PTSD (F43.1) trước');
    if(code === 'F43.21' && wk > 104) miss.push(durTxt + ' — phản ứng trầm cảm kéo dài không quá 2 năm');
    else if(code !== 'F43.21' && wk != null && wk > 26) miss.push(durTxt + ' — C. Triệu chứng không kéo dài quá 6 tháng sau khi ngừng stress hoặc hết hậu quả của nó: nếu stress / hậu quả đã chấm dứt > 6 tháng → xem lại chẩn đoán');
    const note = code === 'F43.20' ? 'Phản ứng trầm cảm ngắn: trầm cảm nhẹ nhất thời, không quá 1 tháng.' : code === 'F43.21' ? 'Phản ứng trầm cảm kéo dài: trầm cảm nhẹ do tiếp xúc kéo dài với stress, không quá 2 năm.'
      : code === 'F43.22' ? 'Trầm cảm và lo âu nổi trội nhưng không cao hơn mức của F41.2 / F41.3.' : 'Không đủ tiêu chuẩn một rối loạn cảm xúc / lo âu / hành vi riêng biệt (B).';
    add(code, 'ICD-10 (bản VN) tr. 120–121', met, miss, note + ' Có thể chẩn đoán tạm thời khi chưa đủ thời gian theo dõi (C). Trắc nghiệm hỗ trợ (LEC4): ADNM-20, PSS-10, DASS-21.');
  } else if(adjStress && !mood && !anxSx.length) todo.push('Có sự kiện gây stress: đánh giá biểu hiện ưu thế (trầm cảm / lo âu / cảm xúc khác / hành vi) ở mục "Rối loạn sự thích ứng" để định hướng F43.2.');
  // Lo âu (F40–F41) và mất ngủ không thực tổn (F51.0) không kèm giai đoạn khí sắc: xét nghiệm máu, điện tim, TSH (lo âu), thang lo âu / trầm cảm / giấc ngủ
  // — BYT 2020 Bài 22–23 mục 3.1.2, Bài 27 mục 3.1.2 (ca giả lập tuần 2 ngày 1, 2026-12-12). Chỉ nhắc.
  // 2026-12-14 (tuần 2 ngày 3–4): mở sang ám ảnh nghi thức F42 (tham khảo Bài 22–23), mọi rối loạn giấc ngủ F51 / G47 / G25.8 theo LEC2 slide 35
  // (chức năng tuyến giáp, gan, thận, đường máu, ferritin, điện não đồ); lo âu thêm PSQI (Bài 22 mục 3.1.2 có liệt kê).
  if(!mood && out.some(s => /^F4[0-2]|^F51|^G47|^G25\.8/.test(s.code))){
    const anxC = out.some(s => /^F4[0-2]/.test(s.code)), slpC = out.some(s => /^F51|^G47|^G25\.8/.test(s.code)), insC = out.some(s => /^F51\.0/.test(s.code));
    const ordK = new Set((v.orders || []).map(x => x.key)), dd = v.date || todayISO();
    const has90 = k => ordK.has(k) || ((p && p.visits) || []).some(x => x !== v && x.date && x.date <= dd && daysBetween(x.date, dd) < 90 && (x.orders || []).some(o => o.key === k && o.value != null && String(o.value).trim()));
    const want = (anxC || insC ? [[['ctm'], 'công thức máu']] : []).concat([[['glu'], 'glucose'], [['ast', 'alt'], 'men gan'], [['creat'], 'creatinin']], anxC || insC ? [[['ecg'], 'điện tim']] : []);
    const labs = want.filter(([ks]) => !ks.some(has90)).map(([, l]) => l);
    const src = [anxC ? 'BYT 2020 Bài 22–23' : '', insC ? 'BYT 2020 Bài 27' : '', slpC ? 'LEC2' : ''].filter(Boolean).join('; ');
    if(labs.length && !todo.some(t => /^Xét nghiệm (còn thiếu|theo dõi)/.test(t))) todo.push(`Xét nghiệm, điện tim còn thiếu: ${labs.join(', ')} (${src}).`);
    if((anxC || slpC) && !has90('tsh') && !todo.some(t => t.includes('TSH'))) todo.push(`Xét nghiệm hormon tuyến giáp (TSH, FT4) để loại trừ suy giáp / cường giáp (${src}).`);
    if(out.some(s => /^G25\.8/.test(s.code))) todo.push('Hội chứng chân không yên: xét nghiệm ferritin, sắt huyết thanh (LEC2).');
    if(anxC && !['hama', 'zung_a', 'gad7', 'dass_a', 'hads_a'].some(has90)) todo.push('Làm thang đánh giá lo âu (Zung, HAM-A) (BYT 2020, Bài 22–23).');
    if(anxC && !['bdi', 'hamd', 'phq9', 'madrs', 'dass_d', 'hads_d'].some(has90)) todo.push('Làm thang đánh giá trầm cảm phối hợp (Beck, HAM-D) (BYT 2020, Bài 22–23).');
    if((anxC || insC) && !['psqi', 'isi'].some(has90)) todo.push(`Làm thang đánh giá giấc ngủ (PSQI) (BYT 2020, ${insC ? 'Bài 27' : 'Bài 22–23'}).`);
    // Miên hành / hoảng sợ ban đêm / ác mộng, ngủ rũ → đa ký giấc ngủ (có video), điện não đồ; ngủ rũ thêm MSLT / hypocretin (LEC2 slide 25, 33–35)
    const para = out.some(s => /^F51\.[345]/.test(s.code)), narco = out.some(s => /^G47\.4/.test(s.code));
    if((para || narco) && orderNum(v, 'ahi') == null && !ordK.has('ahi')) todo.push(`Đo đa ký giấc ngủ (có video)${narco ? ' + MSLT (đo tiềm thời giấc ngủ nhiều lần) hoặc hypocretin-1 dịch não tuỷ' : ''} (LEC2).`);
    if((para || narco) && !has90('eeg')) todo.push('Điện não đồ (loại trừ động kinh khi ngủ) (LEC2).');
  }
  // Rối loạn lo âu thực tổn F06.4 (2026-12-14; ICD-10 bản VN tr. 58–61: tiêu chuẩn chung F06 + tiêu chuẩn F41.0 hoặc F41.1) — ô loại trừ "do bệnh cơ thể"
  if(excl.has('organic')){
    const cand = out.filter(s => /^F41\.(0|00|01|1)$/.test(s.code)).map(s => ({s, miss: s.miss.filter(m => !/Loại trừ bệnh cơ thể|xem xét rối loạn tâm thần thực tổn/.test(m))}));
    if(cand.length){
      const best = cand.sort((a, b) => a.miss.length - b.miss.length)[0];
      out.push({code: 'F06.4', name: icdName('F06.4'), src: 'ICD-10 (bản VN) tr. 58–61', met: ['G1. Có bệnh cơ thể / tổn thương não gây rối loạn chức năng não (ô loại trừ "do bệnh cơ thể")', `B. Theo tiêu chuẩn ${best.s.code}`], miss: best.miss,
        note: 'Chẩn đoán tạm thời khi đủ G1, G2 (khởi phát / nặng lên cùng bệnh cơ thể), G4; chắc chắn khi có G3 (cải thiện rõ sau điều trị nguyên nhân). Ghi kèm mã bệnh cơ thể (vd. cường giáp E05.x).'});
    }
  }
  // Đau ngực → cảnh báo đỏ + điện tim, troponin hs, X-quang ngực (ESC 2023 ACS; PGV-034)
  if(chestPain(v)){
    alerts.push({lv: 3, t: 'Đau ngực — loại trừ hội chứng vành cấp trước', m: 'Điện tim 12 chuyển đạo ngay (< 10 phút), troponin hs; nghi hội chứng vành cấp → gọi cấp cứu / chuyển viện. Chưa kết luận rối loạn lo âu / hoảng sợ khi chưa loại trừ (ESC 2023).'});
    const ok4 = new Set((v.orders || []).map(x => x.key)), need = [['ecg', 'điện tim 12 chuyển đạo'], ['tnths', 'troponin T-hs'], ['xq_nguc', 'X-quang ngực']].filter(([k]) => !ok4.has(k)).map(([, l]) => l);
    if(need.length) todo.unshift(`Đau ngực: ${need.join(', ')} ngay (ESC 2023).`);
  }
  // Nghi ngưng thở khi ngủ (tích ngáy / buồn ngủ ngày) chưa có AHI → nhắc đa ký giấc ngủ, STOP-BANG (LEC2 slide 27: chẩn đoán cần đa ký giấc ngủ; ca giả lập tuần 2 ngày 2)
  if((sx.has('osa_snore') || sx.has('osa_day')) && orderNum(v, 'ahi') == null){
    const ok3 = new Set((v.orders || []).map(x => x.key));
    todo.push('Nghi ngưng thở khi ngủ: đo đa ký giấc ngủ (AHI)' + (ok3.has('stopbang') ? '' : ', sàng lọc STOP-BANG') + ' (LEC2).');
  }
  // Rối loạn khí sắc thực tổn F06.3x (bác sĩ đặt 2026-12-12; ICD-10 bản VN tr. 58–61): tích loại trừ "do bệnh cơ thể / tổn thương não" (F06 G1)
  // + đủ tiêu chuẩn một rối loạn cảm xúc F30–F32 (F06.3 B). G1, G2, G4 → chẩn đoán tạm thời; G3 (cải thiện khi điều trị nguyên nhân) → chắc chắn.
  if(excl.has('organic') && mood){
    const pDep = hist.has('dep') || hist.has('dep2');
    const code = c.mix ? 'F06.33' : manSx ? (pDep || hist.has('mixed') ? 'F06.31' : 'F06.30') : (pastMan ? 'F06.31' : 'F06.32');
    const tshO = (v.orders || []).find(x => x.key === 'tsh'), tshV = tshO ? num(tshO.value) : null;
    const met = ['G1. Có bệnh cơ thể / tổn thương não được biết gây rối loạn chức năng não (ô loại trừ "do bệnh cơ thể")', 'B. Đủ triệu chứng ' + (c.mix ? 'giai đoạn hỗn hợp' : manSx ? 'hưng cảm' : 'giai đoạn trầm cảm')]
      .concat(tshV != null && (tshV < 0.4 || tshV > 4) ? [`TSH ${fmtN(tshV)} (ngoài 0,4–4)`] : []);
    const miss = (wk == null ? [durTxt] : depLv && !manSx && !c.mix && wk < 2 ? [durTxt + ' — giai đoạn trầm cảm cần ≥ 2 tuần (F06.3 B)'] : manSx && wk < 1 ? [durTxt + ' — hưng cảm cần ≥ 1 tuần (F06.3 B)'] : [])
      .concat(excl.has('subst') ? ['Có liên quan sử dụng chất tác động tâm thần → xem xét rối loạn do chất (F10–F19)'] : []);
    out.push({code, name: icdName(code), src: 'ICD-10 (bản VN) tr. 58–61', met, miss,
      note: 'Chẩn đoán tạm thời khi đủ G1, G2 (triệu chứng khởi phát / nặng lên cùng bệnh cơ thể), G4 (không có nguyên nhân khác); chắc chắn khi có G3 (cải thiện rõ sau điều trị nguyên nhân). Ghi kèm mã bệnh cơ thể (vd. suy giáp E03.x).'});
  }
  // --- Cảnh báo, việc cần làm ---
  if(sx.has('dep_suicide')) alerts.push({lv: 3, t: 'Có ý tưởng / hành vi tự sát', m: 'Đánh giá nguy cơ tự sát ngay trong buổi khám (C-SSRS); cân nhắc nhập viện hoặc chuyển chuyên khoa tâm thần, không để bệnh nhân một mình, báo người nhà.'});
  if(depLv && !manSx && !hist.size) todo.push('Hỏi tiền sử hưng cảm / hưng cảm nhẹ (MDQ, HCL-32) trước khi kết luận trầm cảm đơn cực.');
  const mdq = orderNum(v, 'mdq'), hcl = orderNum(v, 'hcl32');
  if((mdq != null && mdq >= 7) || (hcl != null && hcl >= 14)) alerts.push({lv: 2, t: 'Sàng lọc lưỡng cực dương tính', m: `${mdq != null && mdq >= 7 ? `MDQ = ${fmtN(mdq)} ` : ''}${hcl != null && hcl >= 14 ? `HCL-32 = ${fmtN(hcl)}` : ''} — khai thác kỹ tiền sử hưng cảm / hưng cảm nhẹ.`});
  const tsh = (v.orders || []).find(x => x.key === 'tsh'), tv = tsh ? num(tsh.value) : null;
  if(mood || anxSx.length || gadAny){   // gadAny: bảng kiểm lo âu lan toả ICD-10 (gad_*) — PGV-014
    if(!tsh) todo.push('Xét nghiệm hormon tuyến giáp (TSH, FT4) để loại trừ suy giáp / cường giáp.');
    else if((tv != null && (tv < 0.4 || tv > 4)) || ['Cao', 'Thấp', 'BTh'].includes(tsh.flag)) alerts.push({lv: 2, t: 'TSH bất thường', m: 'Cần loại trừ rối loạn khí sắc / lo âu do bệnh tuyến giáp trước khi kết luận.'});
    if(manSx || c.psy) todo.push('Xét nghiệm nước tiểu tìm ma túy (loại trừ rối loạn do chất).');
  }
  // Việc BYT 2020 liệt kê mà lượt khám chưa có — chỉ nhắc, không tự chọn (ca giả lập tuần 1 ngày 1, 2026-12-07; Antigravity soạn, Claude duyệt)
  if(mood){
    const ordKeys = new Set((v.orders || []).map(x => x.key));
    const d = v.date || todayISO();
    const recent = k => ((p && p.visits) || []).some(x => x !== v && x.date && x.date <= d && daysBetween(x.date, d) < 90 && (x.orders || []).some(o => o.key === k && o.value != null && String(o.value).trim()));
    const missingLab = [
      ['ctm', 'công thức máu'],
      ['glu', 'glucose'],
      ['chol', 'mỡ máu'],
      ['ast', 'men gan'],
      ['creat', 'creatinin'],
      ['ecg', 'điện tim'],
      ['hbsag', 'viêm gan B']
    ].filter(([k]) => !ordKeys.has(k) && !recent(k)).map(([, lbl]) => lbl);
    if(missingLab.length) todo.push(`Xét nghiệm thường quy còn thiếu: ${missingLab.join(', ')} (BYT 2020, Bài 18–21).`);
    const depScales = ['phq9', 'hamd', 'madrs', 'bdi', 'zung_d', 'dass_d', 'hads_d', 'gds', 'epds'];
    if(depLv && !depScales.some(k => ordKeys.has(k))) todo.push('Làm một thang đánh giá trầm cảm (Beck, PHQ-9, HAM-D) (BYT 2020, Bài 19–21).');
    // Lưỡng cực (tiền sử hưng cảm / hưng cảm nhẹ / hỗn hợp, hoặc gợi ý F31) cũng nhắc YMRS — BYT 2020 Bài 19 mục 3.3.3 (PGV-012, 2026-12-09)
    const bpYmrs = hist.has('mania') || hist.has('hypomania') || hist.has('mixed') || out.some(s => String(s.code || '').startsWith('F31'));
    if((manSx || bpYmrs) && !ordKeys.has('ymrs')) todo.push(`Làm thang đánh giá hưng cảm Young (YMRS) (BYT 2020, ${manSx ? 'Bài 18–19' : 'Bài 19'}).`);
    if(depLv && !ordKeys.has('cssrs') && !sx.has('dep_suicide')) todo.push('Đánh giá nguy cơ tự sát (hỏi trực tiếp, C-SSRS) (BYT 2020, Bài 19–21).');
    // Nữ 15–49 tuổi, thể bệnh app chọn valproat, chưa thử β-hCG → nhắc (quy tắc valproat bác sĩ đặt 2026-10-25; ca giả lập ngày 2, PGV-010)
    const age = p && p.sex === 'Nữ' ? ageOf(p, d) : null;
    if(age != null && age >= 15 && age <= 49 && (manSx || c.mix || out.some(s => /^F31\.[345]/.test(s.code || ''))) && !ordKeys.has('bhcg') && !pregnancyReason(p, v)){
      const r = bhcgLatest(p, v), bhcgRecent = r && (r.current || (v.date && r.date && daysBetween(r.date, v.date) <= 7));
      if(!bhcgRecent) todo.push('Thử β-hCG trước khi dùng valproat, carbamazepin (quy tắc phòng khám).');
    }
  }
  // Không có giai đoạn hiện tại (thuyên giảm) mà đang dùng thuốc chống trầm cảm / chỉnh khí sắc / chống loạn thần → xét nghiệm theo dõi điều trị
  // (BYT 2020 Bài 19 mục 3.3.4, Bài 20 mục 3.1.6, Bài 21 mục 3.1.5); F41.2 → công thức máu, điện tim (Bài 23 mục 3.1.2). Ca giả lập ngày 4, PGV-014 (2026-12-10)
  if(!mood){
    const ordKeys = new Set((v.orders || []).map(x => x.key)), d = v.date || todayISO();
    const recent = (k, days) => ((p && p.visits) || []).some(x => x !== v && x.date && x.date <= d && daysBetween(x.date, d) < days && (x.orders || []).some(o => o.key === k && o.value != null && String(o.value).trim()));
    const hasLab = (keys, days) => keys.some(k => ordKeys.has(k) || recent(k, days));
    const hasPsyMed = ctxOf(p, v).longMeds.some(m => { const cls = String(m.cls || (m.drug && m.drug.cls) || ''); return isAntidep(m.drug) || cls.startsWith('Chỉnh khí sắc') || cls.includes('Chống loạn thần'); });
    if(hasPsyMed){
      const miss90 = [[['ast', 'alt'], 'men gan'], [['creat'], 'creatinin'], [['ecg'], 'điện tim'], [['glu'], 'glucose'], [['chol'], 'mỡ máu']].filter(([ks]) => !hasLab(ks, 90)).map(([, l]) => l);
      const parts = (hasLab(['ctm'], 30) ? [] : ['công thức máu (1 tháng/lần)']).concat(miss90.length ? [`${miss90.join(', ')} (3 tháng/lần)`] : []);
      if(parts.length) todo.push(`Xét nghiệm theo dõi điều trị còn thiếu: ${parts.join('; ')} (BYT 2020, Bài 19–21, theo dõi điều trị).`);
    }
    if(out.some(s => s.code === 'F41.2')){
      const f412 = [['ctm', 'công thức máu'], ['ecg', 'điện tim']].filter(([k]) => !hasLab([k], 90)).map(([, l]) => l);
      if(f412.length) todo.push(`Xét nghiệm còn thiếu: ${f412.join(', ')} (BYT 2020, Bài 23).`);
    }
  }
  // Sa sút trí tuệ, hội chứng quên, nhận thức nhẹ, sảng (F00–F05, F06.7): nhắc cận lâm sàng CÒN THIẾU — BYT 2020 Bài 1–5 mục cận lâm sàng (ca giả lập tuần 3 ngày 1–2, 2026-12-17). Chỉ nhắc.
  const cogDem = out.some(s => /^F0[0-4]|^F06\.7/.test(s.code)), cogDel = out.some(s => /^F05/.test(s.code));
  if(cogDem || cogDel){
    const ordC = new Set((v.orders || []).map(x => x.key)), dC = v.date || todayISO();
    // chỉ định gõ tay ở ô "Chỉ định khác" (trước khi có mục riêng) cũng tính là đã có
    const TAY = {b12: /b12/, folate: /folat|folic/, ct_so: /(\bct\b|cat lop|clvt).*(so nao|nao)/, mri_so: /(mri|cong huong tu).*(so nao|nao)/}, tay = (v.orders || []).filter(x => x.key === 'custom').map(x => norm(x.name || ''));
    const daCo = ks => ks.some(k => ordC.has(k) || (TAY[k] && tay.some(n => TAY[k].test(n))) || ((p && p.visits) || []).some(x => x !== v && x.date && x.date <= dC && daysBetween(x.date, dC) < 90 && (x.orders || []).some(o => o.key === k && o.value != null && String(o.value).trim())));
    const want = [[['ctm'], 'công thức máu'], [['glu', 'hba1c'], 'glucose'], [['na', 'k'], 'điện giải'], [['ast', 'alt'], 'men gan'], [['creat', 'ure'], 'creatinin'], [['tsh', 'ft4'], 'TSH']]
      .concat(cogDem ? [[['ca'], 'canxi'], [['chol', 'ldl'], 'mỡ máu'], [['b12'], 'vitamin B12'], [['folate'], 'folat']] : [], cogDel ? [[['tptnt'], 'nước tiểu'], [['xq_nguc'], 'X-quang ngực']] : [], [[['ecg'], 'điện tim']], cogDem ? [[['ct_so', 'mri_so'], 'CT hoặc MRI sọ não']] : []);
    const thieu = want.filter(([ks]) => !daCo(ks)).map(([, l]) => l), srcC = cogDem && cogDel ? 'Bài 1–5' : cogDel ? 'Bài 4' : out.some(s => /^F0[0-3]/.test(s.code)) ? 'Bài 1–3' : 'Bài 5';
    if(thieu.length && !todo.some(t => /^Xét nghiệm thường quy còn thiếu/.test(t))) todo.push(`Cận lâm sàng còn thiếu để tìm nguyên nhân: ${thieu.join(', ')} (BYT 2020 ${srcC}).`);
    if(cogDem && !daCo(['mmse', 'moca', 'minicog', 'gpcog', 'clock', 'adascog'])) todo.push('Làm một trắc nghiệm nhận thức: MMSE, MoCA hoặc Mini-Cog (BYT 2020 Bài 1–3).');
    if(cogDem && !mood && !daCo(['gds', 'bdi', 'hamd', 'phq9', 'madrs', 'dass_d', 'zung_d', 'hads_d'])) todo.push('Làm một thang trầm cảm để phân biệt giả sa sút trí tuệ: GDS-15 (người cao tuổi), Beck hoặc HAM-D (BYT 2020 Bài 1–3).');
  }
  // --- Đối chiếu ICD-11 (ICD11_MAP + ghi chú tính từ bảng kiểm) ---
  const vw2 = num(((v.vitals || {}).weight)) ?? num(p.weight), vh2 = num(((v.vitals || {}).height)) ?? num(p.height), bmi2 = bmiOf(vw2, vh2);
  out.forEach(s => {
    let x = i11x[s.code] || '';
    if(!x && depLv && /^(F32\.[0-3]|F33\.[0-3]|F31\.[345])/.test(s.code)) x = i11DepTxt;
    if(/^F43\.2/.test(s.code)) x = sx.has('adj_preocc') ? 'Có bận tâm về sự kiện (yêu cầu bắt buộc của ICD-11).' : 'Chưa đánh dấu "Bận tâm về sự kiện / hậu quả" — ICD-11 bắt buộc.';
    if(/^F50\.[01]/.test(s.code)){
      const lowW = (bmi2 != null && bmi2 < 18.5) || has('an_weight');
      const ok11 = lowW && has('an_self') && has('an_body');
      x = `${ok11 ? 'Đủ' : 'CHƯA đủ'} tiêu chuẩn ICD-11 (cân nặng thấp${bmi2 != null ? ` — BMI ${fmtN(bmi2, 1)}` : ''}, hành vi giảm cân, bận tâm cân nặng / hình thể; không cần rối loạn nội tiết)` + (ok11 && bmi2 != null ? ` → ${bmi2 < 14 ? '6B80.1 (BMI < 14)' : '6B80.0'}.` : '.');
    }
    if(/^F50\.[23]/.test(s.code) && has('bn_binge') && !has('bn_comp')) x = 'Không có hành vi bù trừ → ICD-11 xếp rối loạn ăn uống vô độ (6B82).';
    if(/^F1[07]\.[12]/.test(s.code)){
      const g = [has('sud_crave') || has('sud_control'), has('sud_neglect') || has('sud_harm'), has('sud_withdraw') || has('sud_toler')].filter(Boolean).length;
      x = `Bảng kiểm: ${g}/3 nhóm (kiểm soát; ưu tiên sử dụng; sinh lý) → ${g >= 2 ? 'đủ' : 'chưa đủ'} tiêu chuẩn nghiện ICD-11 (cần ≥ 2).`;
    }
    const m = icd11Of(s.code);
    s.i11 = m ? (m[1] !== '—' ? m[1] + ': ' : '') + m[2] + (x ? ' ' + x : '') : x;
  });
  // Mức độ: điểm thang đã nhập + mức độ ICD-11 của rối loạn đau khổ cơ thể (6C20)
  out.forEach(s => {
    const ss = scaleSev(s.code); if(ss) s.note = (s.note ? s.note + ' ' : '') + 'Thang đã làm: ' + ss + '.';
    if(/^F45\.[01]/.test(s.code)){ const sv = has('som_sev3') ? '6C20.2 nặng' : has('som_sev2') ? '6C20.1 vừa' : has('som_sev1') ? '6C20.0 nhẹ' : ''; s.note = (s.note ? s.note + ' ' : '') + (sv ? `Mức độ (ICD-11): ${sv}.` : 'Mức độ (ICD-11 6C20.0 / .1 / .2): đánh dấu ở bảng kiểm.'); }
  });
  out.forEach(s => { s.ok = !s.miss.length; });
  todo.splice(0, todo.length, ...new Set(todo));   // bỏ dòng nhắc trùng (2026-12-14)
  out.sort((a, b) => b.ok - a.ok);
  // QTc dài: nhắc kiểm tra, điều chỉnh điện giải trước khi dùng thuốc kéo dài QT (AHA/ACCF 2010 — Drew, Circulation; ESC 2022 loạn nhịp thất; PGV-127)
  if(((p && p.conds) || []).includes('qt_long') || qtcLong(p, v)){
    const qtTodo = 'QTc dài: xét nghiệm kali, magie (và calci) máu, điều chỉnh điện giải trước khi dùng thuốc kéo dài QT (AHA/ACCF 2010; ESC 2022).';
    if(!todo.includes(qtTodo)) todo.push(qtTodo);
  }
  return {sugs: out, alerts, todo, c};
}
// Mục ICD11_MAP khớp tiền tố dài nhất với mã ICD-10
function icd11Of(code){
  return ICD11_MAP.filter(r => code.startsWith(r[0])).sort((a, b) => b[0].length - a[0].length)[0] || null;
}

// ================= MẪU =================
function tplMatches(t, ctx, rxTags){ return (t.tags || []).some(tag => tag.startsWith('tag:') ? (ctx.longTags.has(tag.slice(4)) || (rxTags && rxTags.has(tag.slice(4)))) : ctx.conds.has(tag)); }
