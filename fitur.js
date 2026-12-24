import { getApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore, collection, doc, onSnapshot, writeBatch, deleteDoc, getDoc, query, orderBy, limit }
    from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const db = getFirestore(getApp()), S = window.appState, $ = id => document.getElementById(id);
const bersih = v => String(v ?? '').replace(/[<>"'`\\]/g, '’');
const rp = n => 'Rp ' + Math.round(n || 0).toLocaleString('id-ID');
const ref = (k, id) => id ? doc(db, k, id) : doc(collection(db, k));
const BTN = 'aksi';
const INP = 'w-full border border-stone-300 rounded-lg p-2';
let anggota = [];

// Semua perubahan lewat sini: data + riwayat ditulis sekaligus (tidak menunggu server agar jalan offline)
async function simpan(ops, ringkas) {
    if (!S.isAuthenticated) return window.openPasswordModal();
    const b = writeBatch(db);
    ops.forEach(([jenis, r, data]) => jenis === 'hapus' ? b.delete(r) : jenis === 'ubah' ? b.update(r, data) : b.set(r, data));
    const gagal = e => alert(e.code === 'permission-denied'
        ? 'Ditolak database. Buka Kelola > Salin aturan Firestore, tempel di Firebase Console > Firestore > Rules, lalu Publish.'
        : 'Gagal menyimpan: ' + e.message);
    const kirim = b.commit().then(() => {
        const h = writeBatch(db);
        h.set(ref('riwayat'), { waktu: new Date().toISOString(), ringkas });
        h.commit().catch(e => console.warn('Riwayat ditolak', e.code));
    });
    if (!navigator.onLine) return void kirim.catch(gagal);
    document.body.classList.add('sibuk');
    try { await kirim; } catch (e) { gagal(e); throw e; }
    finally { document.body.classList.remove('sibuk'); }
}
const cari = (k, id) => S[k].find(x => x.id === id);
const info = (k, x) => k === 'patungan' ? `patungan ${x.nama} ${x.bulan} ${rp(x.nominal)}` : `belanja ${x.tanggal} ${x.keterangan} ${rp(x.totalPengeluaran)}`;

// Foto nota: dikecilkan lalu disimpan di Firestore
async function kompres(file) {
    const img = await createImageBitmap(file), s = Math.min(1, 1000 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * s, height: img.height * s });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.6);
    if (url.length > 900000) throw new Error('Foto terlalu besar');
    return url;
}
const fotoOps = async (file, id) => file ? [['set', ref('nota', id), { foto: await kompres(file) }]] : [];

window.dbSimpanPatungan = d => {
    const ada = S.patungan.some(p => p.nama.toLowerCase() === d.nama.trim().toLowerCase() && p.bulan === d.bulan);
    if (ada && !confirm(`${d.nama} sudah tercatat di bulan ${d.bulan}. Tetap tambah?`)) return Promise.reject(new Error('dibatalkan'));
    return simpan([['set', ref('patungan'), d]], 'Tambah ' + info('patungan', d));
};
window.dbSimpanPengeluaran = async d => {
    const r = ref('pengeluaran'), input = $('fotoNota');
    let foto = [];
    try { foto = await fotoOps(input.files[0], r.id); } catch (e) { alert('Foto dilewati: ' + e.message); }
    await simpan([['set', r, { ...d, punyaNota: foto.length > 0 }], ...foto], 'Tambah ' + info('pengeluaran', d));
    input.value = '';
};
window.dbTogglePatunganStatus = async (id, st) => {
    const x = cari('patungan', id), status = st === 'Lunas' ? 'Belum' : 'Lunas';
    simpan([['ubah', ref('patungan', id), { status }]], `Status ${info('patungan', x)}: ${status}`);
};
window.dbHapusPatungan = async id => {
    if (confirm('Hapus data patungan ini?')) simpan([['hapus', ref('patungan', id)]], 'Hapus ' + info('patungan', cari('patungan', id)));
};
window.dbHapusPengeluaran = async id => {
    if (confirm('Hapus transaksi ini?')) simpan([['hapus', ref('pengeluaran', id)], ...(cari('pengeluaran', id).punyaNota ? [['hapus', ref('nota', id)]] : [])], 'Hapus ' + info('pengeluaran', cari('pengeluaran', id)));
};

// Dialog ubah & lihat nota
const dlg = document.body.appendChild(document.createElement('dialog'));
dlg.className = 'rounded-2xl p-4 w-[92vw] max-w-md text-sm';
const field = (label, name, val, type = 'text') =>
    `<label class="block mb-2">${label}<input class="${INP}" name="${name}" type="${type}" value="${bersih(val)}" ${type === 'number' ? 'step="any" min="0"' : ''} ${type === 'file' ? 'accept="image/*"' : 'required'}></label>`;

const barisItem = (it = {}, i = -1) => `<fieldset class="item border rounded-lg p-2 mb-2" data-i="${i}">
    ${field('Bahan', 'bahan', it.namaBahan || '')}
    <div class="grid grid-cols-2 gap-2">${field('Jumlah', 'qty', it.qty ?? 1, 'number')}${field('Satuan', 'satuan', it.satuan || 'Pcs')}</div>
    ${field('Harga satuan', 'harga', it.hargaSatuan ?? '', 'number')}
    <button type="button" class="aksi bahaya" data-buang>Hapus item</button></fieldset>`;

window.ubahData = (k, id) => {
    const x = cari(k, id);
    const isi = k === 'patungan'
        ? field('Nama', 'nama', x.nama) + field('Nominal', 'nominal', x.nominal, 'number') + field('Bulan', 'bulan', x.bulan, 'month') +
          `<label class="block mb-2">Status<select name="status" class="${INP}">${['Lunas', 'Belum'].map(v => `<option ${x.status === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`
        : field('Tanggal', 'tanggal', x.tanggal, 'date') + field('Keterangan', 'keterangan', x.keterangan) +
          `<div data-items>${x.items.map(barisItem).join('')}</div><button type="button" class="aksi mb-2" data-tambah>+ Tambah item</button>
          <label class="block mb-2">Ganti/tambah foto nota<input type="file" name="foto" accept="image/*" class="${INP}"></label>`;
    dlg.innerHTML = `<form>${isi}<div class="flex gap-2 justify-end"><button type="button" class="${BTN}" data-tutup>Batal</button><button class="${BTN}">Simpan</button></div></form>`;
    const form = dlg.querySelector('form');
    form.onclick = e => {
        if (e.target.closest('[data-tutup]')) dlg.close();
        if (e.target.closest('[data-tambah]')) form.querySelector('[data-items]').insertAdjacentHTML('beforeend', barisItem());
        if (e.target.closest('[data-buang]')) e.target.closest('.item').remove();
    };
    form.onsubmit = async e => {
        e.preventDefault();
        const f = new FormData(form);
        let data, foto = [];
        if (k === 'patungan') data = { nama: f.get('nama').trim(), nominal: +f.get('nominal'), bulan: f.get('bulan'), status: f.get('status') };
        else {
            const items = [...form.querySelectorAll('.item')].map(el => {
                const v = n => el.querySelector(`[name=${n}]`).value;
                return { ...x.items[el.dataset.i], namaBahan: v('bahan').trim(), qty: +v('qty'), satuan: v('satuan').trim(), hargaSatuan: +v('harga'), total: v('qty') * v('harga') };
            });
            if (!items.length) return alert('Minimal satu item. Untuk membuang transaksi, pakai tombol hapus.');
            data = { tanggal: f.get('tanggal'), keterangan: f.get('keterangan').trim(), items, totalPengeluaran: items.reduce((a, t) => a + t.total, 0) };
            try { foto = await fotoOps(f.get('foto').size ? f.get('foto') : null, id); } catch (err) { return alert(err.message); }
            if (foto.length) data.punyaNota = true;
        }
        await simpan([['ubah', ref(k, id), data], ...foto], `Ubah ${info(k, x)} menjadi ${info(k, { ...x, ...data })}`);
        dlg.close();
    };
    dlg.showModal();
};
window.lihatNota = async id => {
    try {
        const d = await getDoc(ref('nota', id)), foto = d.data()?.foto;
        if (!foto?.startsWith('data:image/jpeg;base64,')) return alert('Foto nota tidak ada.');
        dlg.innerHTML = `<img alt="Foto nota" class="w-full"><button class="${BTN} mt-3">Tutup</button>`;
        dlg.querySelector('img').src = foto;
        dlg.querySelector('button').onclick = () => dlg.close();
        dlg.showModal();
    } catch { alert('Foto belum tersimpan di HP ini. Coba lagi saat online.'); }
};

// Tampilan tambahan
$('formPengeluaran').lastElementChild.insertAdjacentHTML('beforebegin', `<label class="block text-sm">Foto nota (opsional)<input type="file" id="fotoNota" accept="image/*" class="${INP}"></label>`);
const main = document.querySelector('main');
main.children[5].insertAdjacentHTML('beforeend', `<div class="bg-white p-4 rounded-2xl border border-stone-200 mt-4 text-sm">
  <h3 class="font-bold mb-2">Anggota dan tunggakan</h3><div id="daftarAnggota"></div>
  <form id="formAnggota" class="grid sm:grid-cols-4 gap-2 mt-3">
    <input name="nama" placeholder="Nama (sama dengan di patungan)" required class="${INP}">
    <input name="iuran" type="number" min="1" placeholder="Iuran per bulan" required class="${INP}">
    <input name="mulai" type="month" aria-label="Mulai bulan" required class="${INP}">
    <button class="${BTN}">Simpan anggota</button></form></div>`);
$('extra').insertAdjacentHTML('beforeend', `<details><summary class="font-bold py-2">Riwayat perubahan</summary><ul id="daftarRiwayat" class="text-xs space-y-1"></ul></details>`);

$('formAnggota').onsubmit = async e => {
    e.preventDefault();
    const form = e.target, f = new FormData(form), nama = bersih(f.get('nama').trim()), id = form.dataset.id;
    if (anggota.some(a => a.id !== id && a.nama.toLowerCase() === nama.toLowerCase())) return alert('Nama anggota sudah ada.');
    const lama = anggota.find(a => a.id === id);
    const ops = [['set', ref('anggota', id), { nama, iuran: +f.get('iuran'), mulai: f.get('mulai') }]];
    if (lama && lama.nama !== nama) {
        const catatan = S.patungan.filter(p => p.nama.toLowerCase() === lama.nama.toLowerCase());
        if (catatan.length && confirm(`Ganti juga nama di ${catatan.length} catatan patungan?`))
            catatan.forEach(p => ops.push(['ubah', ref('patungan', p.id), { nama }]));
    }
    await simpan(ops, `${lama ? 'Ubah' : 'Tambah'} anggota ${nama}: iuran ${rp(+f.get('iuran'))}`);
    batalAnggota();
};
function batalAnggota() { const f = $('formAnggota'); f.reset(); delete f.dataset.id; }
$('formAnggota').insertAdjacentHTML('beforeend', `<button type="button" class="aksi" id="batalAnggota">Batal</button>`);
$('batalAnggota').onclick = batalAnggota;
window.ubahAnggota = id => {
    const a = anggota.find(x => x.id === id), f = $('formAnggota');
    f.dataset.id = id;
    for (const n of ['nama', 'iuran', 'mulai']) f.elements[n].value = a[n];
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

function tunggakan(a) {
    const akhir = new Date().toLocaleDateString('en-CA').slice(0, 7), bulan = [];
    let total = 0, [y, m] = a.mulai.split('-').map(Number);
    for (let b = a.mulai; b <= akhir; m === 12 ? (y++, m = 1) : m++, b = `${y}-${String(m).padStart(2, '0')}`) {
        const bayar = S.patungan.filter(p => p.status === 'Lunas' && p.bulan === b && p.nama.toLowerCase() === a.nama.toLowerCase()).reduce((t, p) => t + p.nominal, 0);
        if (bayar < a.iuran) { total += a.iuran - bayar; bulan.push(b); }
    }
    return { total, bulan };
}
function gambarAnggota() {
    $('formAnggota').hidden = !S.isAuthenticated;
    $('daftarAnggota').innerHTML = anggota.map(a => {
        const t = tunggakan(a);
        return `<div class="flex flex-wrap items-center gap-2 py-2 border-b"><span class="flex-1"><b>${a.nama}</b><br>${t.total ? `Tunggakan ${rp(t.total)} (${t.bulan.length} bulan)` : 'Lunas'}</span>
          ${S.isAuthenticated ? `${t.total ? `<button class="${BTN}" onclick="tagih('${a.id}')">Tagih WA</button>` : ''}<button class="${BTN}" onclick="ubahAnggota('${a.id}')">Ubah</button><button class="aksi bahaya" onclick="hapusAnggota('${a.id}')">Hapus</button>` : ''}</div>`;
    }).join('') || 'Belum ada anggota.';
}
window.tagih = id => {
    const a = anggota.find(x => x.id === id), t = tunggakan(a);
    const pesan = `Halo ${a.nama}, pengingat patungan kopi: ${rp(t.total)} untuk bulan ${t.bulan.join(', ')}. Terima kasih!\n${location.href.split('#')[0]}`;
    window.open('https://wa.me/?text=' + encodeURIComponent(pesan), '_blank');
};
window.hapusAnggota = id => {
    const a = anggota.find(x => x.id === id);
    if (confirm(`Hapus anggota ${a.nama}?`)) simpan([['hapus', ref('anggota', id)]], 'Hapus anggota ' + a.nama);
};

const asli = window.renderAll;
window.renderAll = () => { asli(); gambarAnggota(); };
onSnapshot(collection(db, 'anggota'), s => {
    anggota = s.docs.map(d => ({ id: d.id, nama: bersih(d.data().nama), iuran: +d.data().iuran || 0, mulai: bersih(d.data().mulai) }));
    gambarAnggota();
});
onSnapshot(query(collection(db, 'riwayat'), orderBy('waktu', 'desc'), limit(30)), s => {
    $('daftarRiwayat').innerHTML = s.docs.map(d => `<li>${new Date(d.data().waktu).toLocaleString('id-ID')}: ${bersih(d.data().ringkas)}</li>`).join('') || '<li>Belum ada.</li>';
});
window.renderAll();

// Aturan Firestore otomatis terisi UID akun yang sedang login
$('panelFormInput').insertAdjacentHTML('afterbegin', `<div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm"><b>Aturan database</b>
  <p class="break-all my-1">UID Anda: <span id="uidSaya">-</span></p><button type="button" id="salinRules" class="aksi">Salin aturan Firestore</button></div>`);
let uid = '';
onAuthStateChanged(getAuth(getApp()), u => { uid = u?.uid || ''; $('uidSaya').textContent = uid || '-'; });
$('salinRules').insertAdjacentHTML('afterend', ' <button type="button" id="tesIzin" class="aksi">Tes izin database</button>');
$('tesIzin').onclick = async () => {
    const hasil = [];
    for (const n of ['patungan', 'pengeluaran', 'presets', 'anggota', 'nota']) {
        try {
            // hapus dokumen yang tidak ada: tidak mengubah data, tetapi tetap diperiksa rules
            await deleteDoc(doc(db, n, 'tes-izin'));
            hasil.push(n + ': boleh');
        } catch (e) { hasil.push(n + ': ' + (e.code === 'permission-denied' ? 'DITOLAK' : e.code)); }
    }
    alert(hasil.join('\n') + '\n\nUID login: ' + uid);
};
$('salinRules').onclick = async () => {
    const tulis = ['patungan', 'pengeluaran', 'presets', 'anggota', 'nota']
        .map(n => `    match /${n}/{id} { allow read: if true; allow write: if admin(); }`).join('\n');
    const rules = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function admin() { return request.auth != null && request.auth.uid == '${uid}'; }
${tulis}
    match /riwayat/{id} { allow read: if true; allow create: if admin(); }
  }
}
`;
    try { await navigator.clipboard.writeText(rules); window.toast('Aturan disalin'); }
    catch { prompt('Salin aturan ini:', rules); }
};

// Cari + halaman (10 data per halaman) untuk tabel belanja dan patungan
const halaman = ['tabelPengeluaranBody', 'tabelPatunganBody'].map(id => {
    const body = $(id), table = body.closest('table'), per = 10;
    let hal = 1, kunci = '';
    const cariEl = Object.assign(document.createElement('input'), { type: 'search', className: INP + ' mb-2' });
    cariEl.placeholder = id === 'tabelPatunganBody' ? 'Cari nama atau bulan' : 'Cari bahan, toko, atau tanggal';
    cariEl.setAttribute('aria-label', cariEl.placeholder);
    const nav = document.createElement('div');
    nav.className = 'flex items-center justify-between gap-2 mt-2 text-xs';
    nav.innerHTML = `<button type="button" class="aksi">Sebelumnya</button><span></span><button type="button" class="aksi">Berikutnya</button>`;
    table.parentElement.before(cariEl);
    table.parentElement.after(nav);
    const [prev, teks, next] = nav.children;
    function atur() {
        const q = cariEl.value.trim().toLowerCase(), periode = $('filterBulan')?.value + $('filterTahun').value;
        if (periode + q !== kunci) { kunci = periode + q; hal = 1; }
        const rows = [...body.rows], cocok = rows.filter(r => r.textContent.toLowerCase().includes(q));
        const total = Math.max(1, Math.ceil(cocok.length / per));
        hal = Math.min(hal, total);
        rows.forEach(r => r.hidden = true);
        cocok.slice((hal - 1) * per, hal * per).forEach(r => r.hidden = false);
        teks.textContent = cocok.length ? `Hal ${hal}/${total} · ${cocok.length} data` : 'Tidak ditemukan';
        prev.disabled = hal === 1; next.disabled = hal === total;
        prev.style.opacity = prev.disabled ? .4 : 1; next.style.opacity = next.disabled ? .4 : 1;
    }
    prev.onclick = () => { hal--; atur(); };
    next.onclick = () => { hal++; atur(); };
    cariEl.oninput = atur;
    new MutationObserver(atur).observe(body, { childList: true });
    atur();
    return atur;
});

// Diagnosa login: cek apakah server login Google bisa dijangkau (tanpa mengirim password)
window.tesServerLogin = async () => {
    try {
        const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + getApp().options.apiKey,
            { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        const j = await r.json().catch(() => ({}));
        return `Tes server: terjangkau, HTTP ${r.status} ${j.error?.message || ''}`;
    } catch (e) { return 'Tes server: diblokir sebelum sampai (' + e.message + ')'; }
};
