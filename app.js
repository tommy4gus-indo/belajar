import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Config Firebase proyek kamu
const firebaseConfig = {
  apiKey: "AIzaSyBSlVP7L6Mh6mGr5GrZALO7bta0rzj84ig",
  authDomain: "tommy-ki.firebaseapp.com",
  projectId: "tommy-ki",
  storageBucket: "tommy-ki.firebasestorage.app",
  messagingSenderId: "767490230447",
  appId: "1:767490230447:web:ab2268c80d3e6212b8ec5a",
  measurementId: "G-Y87NKHYRE6"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Ambil elemen-elemen di halaman
const $ = (id) => document.getElementById(id);
const halamanLogin = $("halaman-login");
const halamanApp = $("halaman-app");
const memuat = $("memuat");
const formAuth = $("form-auth");
const errorEl = $("error");
const statusProfil = $("status-profil");

let modeDaftar = false;   // false = masuk, true = daftar
let namaSaya = "";        // nama dari profil (dipakai sebagai nama di chat)
let hentiChat = null;     // fungsi untuk berhenti mendengarkan chat

// Terjemahan pesan error supaya mudah dimengerti
function pesanError(kode) {
  const daftar = {
    "auth/invalid-email": "Format email tidak benar.",
    "auth/missing-password": "Password belum diisi.",
    "auth/weak-password": "Password terlalu pendek, minimal 6 karakter.",
    "auth/email-already-in-use": "Email ini sudah terdaftar. Coba masuk saja.",
    "auth/invalid-credential": "Email atau password salah.",
    "auth/user-not-found": "Akun tidak ditemukan.",
    "auth/wrong-password": "Password salah.",
    "auth/too-many-requests": "Terlalu banyak percobaan. Coba lagi beberapa menit lagi.",
    "auth/network-request-failed": "Tidak ada koneksi internet.",
    "auth/operation-not-allowed": "Login Email/Password belum diaktifkan di Firebase.",
    "permission-denied": "Tidak punya izin. Cek Rules di Firestore.",
    "unavailable": "Tidak ada koneksi internet."
  };
  return daftar[kode] || "Terjadi kesalahan: " + kode;
}

// ---------- LOGIN / DAFTAR ----------

function aturMode() {
  $("judul-form").textContent = modeDaftar ? "Daftar" : "Masuk";
  $("tombol-kirim").textContent = modeDaftar ? "Daftar" : "Masuk";
  $("teks-ganti").textContent = modeDaftar ? "Sudah punya akun?" : "Belum punya akun?";
  $("link-ganti").textContent = modeDaftar ? "Masuk" : "Daftar";
  $("password").autocomplete = modeDaftar ? "new-password" : "current-password";
  errorEl.textContent = "";
}

$("link-ganti").addEventListener("click", (e) => {
  e.preventDefault();
  modeDaftar = !modeDaftar;
  aturMode();
});

formAuth.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  const tombol = $("tombol-kirim");
  tombol.disabled = true;

  const email = $("email").value.trim();
  const password = $("password").value;

  try {
    catatHariLogin();  
    if (modeDaftar) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    formAuth.reset();
  } catch (err) {
    errorEl.textContent = pesanError(err.code);
  } finally {
    tombol.disabled = false;
  }
});

$("tombol-keluar").addEventListener("click", () => signOut(auth));

// ---------- TAB CHAT / PROFIL ----------

//function bukaTab(nama) {
//  const chat = nama === "chat";
//  $("bagian-chat").hidden = !chat;
//  $("bagian-profil").hidden = chat;
//  $("tab-chat").classList.toggle("aktif", chat);
//  $("tab-profil").classList.toggle("aktif", !chat);
//  if (chat) gulirKeBawah();
//}
//$("tab-chat").addEventListener("click", () => bukaTab("chat"));
//$("tab-profil").addEventListener("click", () => bukaTab("profil"));

function bukaTab(nama) {
    for (const n of ["chat", "item", "kasir", "laporan", "pembelian", "profil"]) {
    $("bagian-" + n).hidden = n !== nama;
    $("tab-" + n).classList.toggle("aktif", n === nama);
  }
  if (nama === "chat") gulirKeBawah();
  if (nama === "item") muatItem();
     if (nama === "kasir") {
    muatMeja();
    mulaiPemantauMeja();
  } else {
    hentikanPemantauMeja();
  }
  if (nama === "laporan") muatLaporan();
  if (nama === "pembelian") muatPembelian();
}
$("tab-chat").addEventListener("click", () => bukaTab("chat"));
$("tab-item").addEventListener("click", () => bukaTab("item"));
$("tab-kasir").addEventListener("click", () => bukaTab("kasir"));
$("tab-laporan").addEventListener("click", () => bukaTab("laporan"));
$("tab-pembelian").addEventListener("click", () => bukaTab("pembelian"));
$("tab-profil").addEventListener("click", () => bukaTab("profil"));

// ---------- ITEM (dari PostgreSQL lewat API Python) ----------

const API = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:5000"
  : "https://main-api-rosy.vercel.app";
  
// ---------- MODE LIHAT / EDIT PROFIL ----------

let profilSudahAda = false;           // true kalau profil sudah pernah disimpan
let dataProfil = { nama: "", hp: "" }; // salinan yang tersimpan (untuk tombol Batal)

// mode: "memuat" (terkunci), "lihat" (terkunci + tombol Edit), "edit" (terbuka)
function aturModeProfil(mode) {
  const edit = mode === "edit";
  $("profil-nama").readOnly = !edit;
  $("profil-hp").readOnly = !edit;
  $("tombol-edit").hidden = mode !== "lihat";
  $("tombol-simpan").hidden = !edit;
  $("tombol-batal").hidden = !(edit && profilSudahAda);
}

$("tombol-edit").addEventListener("click", () => {
  aturModeProfil("edit");
  tampilStatus("");
  $("profil-nama").focus();
});

$("tombol-batal").addEventListener("click", () => {
  $("profil-nama").value = dataProfil.nama;
  $("profil-hp").value = dataProfil.hp;
  aturModeProfil("lihat");
  tampilStatus("");
});

// "awalnya ini"
// async function muatItem() {
//  const status = $("status-item");
//  const daftar = $("daftar-item");
//  status.textContent = "Memuat...";
//  daftar.replaceChildren();

//  try {
 //   const res = await fetch(API + "/api/item");
 //   if (!res.ok) throw new Error("HTTP " + res.status);
//    const token = await auth.currentUser.getIdToken();
//    const res = await fetch(API + "/api/item", {
  //    headers: { Authorization: "Bearer " + token }
//    });
//    if (res.status === 401) throw new Error("Sesi tidak valid, coba login ulang.");
//    if (!res.ok) throw new Error("HTTP " + res.status);
	
//    const data = await res.json();

//    for (const it of data) {
//      const li = document.createElement("li");
//      li.textContent = `${it.nama} (Rp ${it.harga.toLocaleString("id-ID")}) stok: ${it.stok}`;
//      daftar.appendChild(li);
//    }
//    status.textContent = data.length ? "" : "Belum ada item.";
//  } catch (err) {
	   //status.textContent = err.message.startsWith("Sesi")
//      ? err.message
//      : "Gagal memuat. Pastikan API menyala (python api.py).";
  //  status.textContent = "Gagal memuat. Pastikan API menyala (python api.py).";
//  }
//}
const rupiah = (n) => "Rp " + Number(n).toLocaleString("id-ID");
const adalahAdmin = () => dataSaya && dataSaya.role === "admin";
const bolehKelolaItem = () => dataSaya && ["admin", "purchasing"].includes(dataSaya.role);

function tutupFormItem() {
  $("form-item").hidden = true;
  $("form-item").reset();
  $("item-id").value = "";
  $("tombol-buka-form-item").hidden = false;
}

// item kosong (null) = tambah baru, ada isinya = ubah item itu
function bukaFormItem(item) {
  $("form-item").hidden = false;
  $("tombol-buka-form-item").hidden = true;
  $("item-id").value = item ? item.id : "";
  $("item-nama").value = item ? item.nama : "";
  $("item-harga").value = item ? item.harga : "";
  $("item-stok").value = item ? item.stok : 0;
  isiPilihanKategori(item ? item.kategori_id : "");
  $("item-harga-beli").value = item ? item.harga_beli : 0;
  $("item-stok-min").value = item ? item.stok_minimum : 0;
  $("kolom-harga").hidden = !adalahAdmin();      // harga jual hanya admin
  $("item-harga").required = adalahAdmin();
  $("tombol-simpan-item").textContent = item ? "Simpan perubahan" : "Tambah item";
  $("item-nama").focus();
}

async function muatItem() {
  const status = $("status-item");
  const daftar = $("daftar-item");
  setStatus(status, "Memuat...");
  daftar.replaceChildren();
  $("blok-tambah-item").hidden = !bolehKelolaItem();
  if (bolehKelolaItem()) muatKategori();

  try {
    const data = await panggilApi("/api/item");

    for (const it of data) {
      const li = document.createElement("li");

      const info = document.createElement("div");
      info.className = "item-info";
      const nama = document.createElement("div");
      nama.className = "item-nama";
      nama.textContent = it.nama;
      const detail = document.createElement("div");
      detail.className = "item-detail";
	  
	  let teks = `${rupiah(it.harga)} · stok ${it.stok} · ${it.kategori || "Tanpa kategori"}`;
      if (bolehKelolaItem()) teks += ` · beli ${rupiah(it.harga_beli)}`;
      if (it.harga === 0) teks += " · harga jual belum diisi";
      detail.textContent = teks;
      if (it.stok_minimum > 0 && it.stok <= it.stok_minimum) {
        const tanda = document.createElement("span");
        tanda.className = "tanda-habis";
        tanda.textContent = " ⚠️ hampir habis";
        detail.appendChild(tanda);
      }
      
	  info.append(nama, detail);
      li.appendChild(info);

            // Tombol Ubah dan Hapus untuk admin dan purchasing
        if (bolehKelolaItem()) {
        const aksi = document.createElement("div");
        aksi.className = "item-aksi";

        const ubah = document.createElement("button");
        ubah.type = "button";
        ubah.textContent = "Ubah";
        ubah.addEventListener("click", () => bukaFormItem(it));

        const hapus = document.createElement("button");
        hapus.type = "button";
        hapus.className = "bahaya";
        hapus.textContent = "Hapus";
        hapus.addEventListener("click", () => hapusItem(it));

        aksi.append(ubah, hapus);
        li.appendChild(aksi);
      }
      daftar.appendChild(li);
    }
    setStatus(status, data.length ? "" : "Belum ada item.");
  } catch (err) {
    const pesan = err instanceof TypeError
      ? "Tidak bisa terhubung ke API. Pastikan python api.py menyala."
      : err.message;
    setStatus(status, pesan, true);
  }
}

async function hapusItem(it) {
  if (!confirm(`Hapus "${it.nama}" dari daftar item?`)) return;
  try {
    await panggilApi("/api/item/" + it.id, { method: "DELETE" });
    muatItem();
  } catch (err) {
    setStatus($("status-item"), err.message, true);
  }
}

$("form-item").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("item-id").value; // kosong = tambah, berisi = ubah
  const badan = {
    nama: $("item-nama").value.trim(),
    harga: $("item-harga").value,
    stok: $("item-stok").value,
    kategori_id: $("item-kategori").value,
    harga_beli: $("item-harga-beli").value,
    stok_minimum: $("item-stok-min").value
  };

  const tombol = $("tombol-simpan-item");
  tombol.disabled = true;
  try {
    await panggilApi(id ? "/api/item/" + id : "/api/item", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(badan)
    });
    tutupFormItem();
    muatItem();
  } catch (err) {
    setStatus($("status-item"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

$("tombol-buka-form-item").addEventListener("click", () => bukaFormItem(null));
$("tombol-batal-item").addEventListener("click", tutupFormItem);

$("tombol-muat-item").addEventListener("click", muatItem);





// ---------- PROFIL ----------

function tampilStatus(teks, adaError = false) {
  statusProfil.textContent = teks;
  statusProfil.className = adaError ? "status error" : "status";
}

async function muatProfil(user) {
  $("profil-email").value = user.email;
  $("profil-nama").value = "";
  $("profil-hp").value = "";
  namaSaya = "";
    tampilStatus("Memuat data...");
  profilSudahAda = false;
  aturModeProfil("memuat");

  try {
    const snap = await getDoc(doc(db, "profil", user.uid));
    if (snap.exists()) {
      const data = snap.data();
      $("profil-nama").value = data.nama || "";
      $("profil-hp").value = data.hp || "";
            namaSaya = data.nama || "";
      profilSudahAda = true;
      dataProfil = { nama: data.nama || "", hp: data.hp || "" };
      aturModeProfil("lihat");
      tampilStatus("");
    } else {
      tampilStatus("Lengkapi data kamu lalu klik Simpan.");
	   aturModeProfil("edit");
    }
  } catch (err) {
    tampilStatus(pesanError(err.code), true);
  }
  aturInfoChat();
}

$("form-profil").addEventListener("submit", async (e) => {
  e.preventDefault();
   if ($("profil-nama").readOnly) return; // terkunci: abaikan (misalnya tekan Enter)
  const user = auth.currentUser;
  if (!user) return;

  const nama = $("profil-nama").value.trim();
  const hp = $("profil-hp").value.trim();

  if (!/^[0-9+\-\s]{8,20}$/.test(hp)) {
    tampilStatus("Nomor HP tidak valid. Isi angka saja, minimal 8 digit.", true);
    return;
  }

  const tombol = $("tombol-simpan");
  tombol.disabled = true;
  tampilStatus("Menyimpan...");

  try {
    await setDoc(
      doc(db, "profil", user.uid),
      { nama, hp, email: user.email, diubah: serverTimestamp() },
      { merge: true }
    );
        namaSaya = nama;
    profilSudahAda = true;
    dataProfil = { nama, hp };
    aturModeProfil("lihat");
    aturInfoChat();
    tampilStatus("Tersimpan!");
  } catch (err) {
    tampilStatus(pesanError(err.code), true);
  } finally {
    tombol.disabled = false;
  }
});

// ---------- CHAT ----------

const KANAL = "world"; // nanti bisa diganti: id PT, id divisi, dan seterusnya
const daftarPesan = $("daftar-pesan");

function gulirKeBawah() {
  daftarPesan.scrollTop = daftarPesan.scrollHeight;
}

// Aktifkan atau matikan kolom ketik tergantung sudah ada nama atau belum
function aturInfoChat() {
  const bisa = namaSaya !== "";
  $("teks-chat").disabled = !bisa;
  $("tombol-chat").disabled = !bisa;
  $("info-chat").textContent = bisa ? "" : "Isi nama di tab Profil dulu supaya bisa chat.";
}

function formatJam(ts) {
  if (!ts) return "";
  return ts.toDate().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

// Tampilkan daftar pesan (pakai textContent supaya aman dari kode jahat)
function gambarPesan(snapshot) {
  const dekatBawah =
    daftarPesan.scrollHeight - daftarPesan.scrollTop - daftarPesan.clientHeight < 80;

  const uidSaya = auth.currentUser ? auth.currentUser.uid : null;
  const urut = snapshot.docs.map((d) => d.data({ serverTimestamps: "estimate" })).reverse();

  daftarPesan.replaceChildren();
  if (urut.length === 0) {
    const kosong = document.createElement("p");
    kosong.className = "status";
    kosong.textContent = "Belum ada pesan. Jadi yang pertama menyapa!";
    daftarPesan.appendChild(kosong);
  }

  for (const p of urut) {
    const gelembung = document.createElement("div");
    gelembung.className = "pesan" + (p.uid === uidSaya ? " saya" : "");

    const nama = document.createElement("div");
    nama.className = "pesan-nama";
    nama.textContent = p.nama;

    const teks = document.createElement("div");
    teks.className = "pesan-teks";
    teks.textContent = p.teks;

    const jam = document.createElement("div");
    jam.className = "pesan-jam";
    jam.textContent = formatJam(p.waktu);

    gelembung.append(nama, teks, jam);
    daftarPesan.appendChild(gelembung);
  }

  if (dekatBawah || urut.length > 0 && !daftarPesan.dataset.sudahGulir) {
    gulirKeBawah();
    daftarPesan.dataset.sudahGulir = "1";
  }
}

function mulaiChat() {
  if (hentiChat) hentiChat();
  delete daftarPesan.dataset.sudahGulir;
  const q = query(
    collection(db, "chat", KANAL, "pesan"),
    orderBy("waktu", "desc"),
    limit(50)
  );
  hentiChat = onSnapshot(
    q,
    gambarPesan,
    (err) => { $("info-chat").textContent = pesanError(err.code); }
  );
}

function hentikanChat() {
  if (hentiChat) { hentiChat(); hentiChat = null; }
  daftarPesan.replaceChildren();
}

$("form-chat").addEventListener("submit", async (e) => {
  const kolomChat = $("teks-chat");

function sesuaikanTinggi() {
  kolomChat.style.height = "auto";
  kolomChat.style.height = Math.min(kolomChat.scrollHeight, 160) + "px";
}
kolomChat.addEventListener("input", sesuaikanTinggi);

kolomChat.addEventListener("keydown", (e) => {
  const komputer = window.matchMedia("(hover: hover)").matches;
  if (e.key === "Enter" && !e.shiftKey && komputer) {
    e.preventDefault();
    $("form-chat").requestSubmit();
  }
});
  
  e.preventDefault();
  const user = auth.currentUser;
  const input = $("teks-chat");
  const teks = input.value.trim();
  if (!user || !namaSaya || !teks) return;

  input.value = "";
   sesuaikanTinggi();
  try {
    await addDoc(collection(db, "chat", KANAL, "pesan"), {
      teks,
      uid: user.uid,
      nama: namaSaya,
      waktu: serverTimestamp()
    });
  } catch (err) {
    input.value = teks; // kembalikan teks supaya tidak hilang
    $("info-chat").textContent = pesanError(err.code);
  }
});

// ---------- USAHA, ROLE, UNDANGAN (data dari API / PostgreSQL) ----------

let dataSaya = null;  // hasil /api/saya: { terdaftar, role, usaha }
let modePilih = null; // "buat" atau "gabung"

const NAMA_ROLE = { admin: "Admin", kasir: "Kasir", purchasing: "Purchasing" };

function setStatus(el, teks, galat = false) {
  el.textContent = teks;
  el.className = galat ? "status error" : "status";
}

// Memanggil API dengan menyertakan tiket login
async function panggilApi(jalur, opsi = {}) {
  const token = await auth.currentUser.getIdToken();
  const res = await fetch(API + jalur, {
    ...opsi,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Gagal (kode " + res.status + ")");
  return data;
}

// Kosongkan semua tampilan usaha (dipanggil saat keluar atau sebelum memuat)
function resetUsaha() {
	
  dataSaya = null;
  modePilih = null;
  $("usaha-belum").hidden = true;
  $("usaha-sudah").hidden = true;
  $("form-usaha").hidden = true;
  $("tab-kasir").hidden = true;
  $("tab-laporan").hidden = true;
  $("tab-pembelian").hidden = true;
  $("po-daftar").replaceChildren();
  $("isi-laporan").hidden = true;
  $("form-usaha").reset();
  $("pilih-buat").classList.remove("terpilih");
  $("pilih-gabung").classList.remove("terpilih");
  $("hasil-undangan").hidden = true;
  $("kode-undangan").textContent = "";
  setStatus($("status-usaha"), "");
  setStatus($("info-undangan"), "");
}

// Tampilkan bagian yang sesuai: belum terdaftar atau sudah
function tampilUsaha() {
  const sudah = dataSaya && dataSaya.terdaftar;
  $("tab-kasir").hidden = !(sudah && ["admin", "kasir"].includes(dataSaya.role));
  $("tab-laporan").hidden = !(sudah && dataSaya.role === "admin");
  $("tab-pembelian").hidden = !(sudah && ["admin", "purchasing"].includes(dataSaya.role));
  $("usaha-belum").hidden = !!sudah;
  $("usaha-sudah").hidden = !sudah;
  if (sudah) {
    $("usaha-nama").textContent = dataSaya.usaha.nama;
    $("usaha-role").textContent = NAMA_ROLE[dataSaya.role] || dataSaya.role;
    $("blok-undangan").hidden = dataSaya.role !== "admin";
  }
}

async function muatUsaha() {
  resetUsaha();
  setStatus($("status-usaha"), "Memuat data usaha...");
  try {
    dataSaya = await panggilApi("/api/saya");
    setStatus($("status-usaha"), "");
    tampilUsaha();
	if (!$("bagian-item").hidden) muatItem(); // segarkan daftar item kalau sedang terbuka
	if (!$("bagian-kasir").hidden) muatMeja();
  } catch (err) {
    setStatus($("status-usaha"), "Gagal memuat data usaha. Pastikan API menyala (python api.py).", true);
  }
}

// Pilih: buat usaha baru atau punya kode undangan
function pilihMode(mode) {
  modePilih = mode;
  const buat = mode === "buat";
  $("pilih-buat").classList.toggle("terpilih", buat);
  $("pilih-gabung").classList.toggle("terpilih", !buat);
  $("form-usaha").hidden = false;
  $("label-usaha").textContent = buat ? "Nama PT / usaha" : "Kode undangan";
  $("isi-usaha").placeholder = buat ? "Contoh: PT Maju Jaya" : "Contoh: K7M2QX4A";
  $("isi-usaha").maxLength = buat ? 80 : 16;
  $("isi-usaha").value = "";
  $("isi-usaha").focus();
  setStatus($("status-usaha"), "");
}
$("pilih-buat").addEventListener("click", () => pilihMode("buat"));
$("pilih-gabung").addEventListener("click", () => pilihMode("gabung"));

// Simpan: buat usaha, atau bergabung dengan kode
$("form-usaha").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!namaSaya) {
    setStatus($("status-usaha"), "Isi nama dan simpan profil di atas dulu.", true);
    return;
  }

  const tombol = $("tombol-usaha");
  const isi = $("isi-usaha").value.trim();
  tombol.disabled = true;
  setStatus($("status-usaha"), "Menyimpan...");

  try {
    const buat = modePilih === "buat";
    const hasil = await panggilApi(buat ? "/api/usaha" : "/api/gabung", {
      method: "POST",
      body: JSON.stringify(buat ? { nama_usaha: isi, nama: namaSaya } : { kode: isi, nama: namaSaya })
    });
    dataSaya = { terdaftar: true, role: hasil.role, usaha: hasil.usaha };
    $("form-usaha").hidden = true;
    setStatus($("status-usaha"), "Berhasil!");
    tampilUsaha();
  } catch (err) {
    setStatus($("status-usaha"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

// Admin: buat kode undangan
$("tombol-undangan").addEventListener("click", async () => {
  const tombol = $("tombol-undangan");
  tombol.disabled = true;
  $("hasil-undangan").hidden = true;
  setStatus($("info-undangan"), "Membuat kode...");

  try {
    const hasil = await panggilApi("/api/undangan", {
      method: "POST",
      body: JSON.stringify({ role: $("pilih-role").value })
    });
    $("kode-undangan").textContent = hasil.kode;
    $("hasil-undangan").hidden = false;
    const batas = new Date(hasil.kedaluwarsa).toLocaleDateString("id-ID", {
      day: "numeric", month: "long", year: "numeric"
    });
    setStatus(
      $("info-undangan"),
      `Kode untuk ${NAMA_ROLE[hasil.role]}, berlaku sampai ${batas}, hanya sekali pakai.`
    );
  } catch (err) {
    setStatus($("info-undangan"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

// Salin kode ke clipboard
$("tombol-salin").addEventListener("click", async () => {
  const kode = $("kode-undangan").textContent;
  try {
    await navigator.clipboard.writeText(kode);
    setStatus($("info-undangan"), "Kode disalin!");
  } catch (err) {
    setStatus($("info-undangan"), "Tidak bisa menyalin otomatis. Salin manual: " + kode, true);
  }
});

// ---------- KASIR: PENGATURAN DAN KOTAK MEJA ----------

function gambarMeja(daftar) {
  const grid = $("grid-meja");
  grid.replaceChildren();

  for (const m of daftar) {
    const kotak = document.createElement("button");
    kotak.type = "button";
    kotak.className = { terisi: "meja terisi", lewat: "meja lewat" }[m.status] || "meja";

    const nomor = document.createElement("span");
    nomor.className = "nomor";
    nomor.textContent = m.nomor;

    const ket = document.createElement("span");
    ket.className = "keterangan";
    ket.textContent = m.status === "kosong" ? "Kosong" : (m.pemesan || "");

    kotak.append(nomor, ket);
    kotak.addEventListener("click", () => bukaMeja(m));
    grid.appendChild(kotak);
  }
}

// Sementara hanya pesan; Tahap 3 akan membuka lembar detail meja
//function bukaMeja(m) {
//  setStatus($("status-meja"), `Meja ${m.nomor} dipilih. Buka meja dan tambah item menyusul di tahap berikutnya.`);
//}

// ---------- LEMBAR DETAIL MEJA ----------

let nomorMeja = null;    // meja yang sedang dibuka di lembar
let sedangUbah = false;  // mencegah ketukan beruntun saat permintaan masih berjalan
let daftarMenu = [];

const jamMenit = (iso) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

function tambahInfo(el, teks) {
  const d = document.createElement("div");
  d.textContent = teks;
  el.appendChild(d);
}

function tombolQty(teks, aksi, label) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "tombol-qty";
  b.textContent = teks;
  b.setAttribute("aria-label", label);
  b.addEventListener("click", aksi);
  return b;
}

// Segarkan hanya kotak-kotak meja (tanpa mengubah pesan atau isian pengaturan)
async function segarkanGrid() {
  try {
    const data = await panggilApi("/api/meja");
    gambarMeja(data.meja);
  } catch (err) {
    // diabaikan: kotak yang lama tetap tampil
  }
}

function gambarLembar(d) {
	 detailMeja = d;
  $("tombol-bayar").hidden = !d.pesanan;
  $("lembar-judul").textContent = "Meja " + d.nomor;
  const info = $("lembar-info");
  const daftar = $("lembar-baris");
  info.replaceChildren();
  daftar.replaceChildren();

  if (!d.pesanan) {
    tambahInfo(info, "Meja kosong. Ketuk menu di bawah untuk membuka meja.");
    $("lembar-total").textContent = rupiah(0);
    return;
  }

  const p = d.pesanan;
  tambahInfo(info, "Dipesan oleh: " + p.pemesan);
  tambahInfo(info, `Dibuka: ${jamMenit(p.dibuka)} (${p.umur_menit} menit lalu)`);
  tambahInfo(info, "Terakhir diubah: " + jamMenit(p.diubah));
  if (d.status === "lewat") {
    tambahInfo(info, `⚠️ Sudah melewati batas ${d.batas_menit} menit`);
  }

  for (const b of p.baris) {
    const li = document.createElement("li");
    li.className = "baris";

    const kiri = document.createElement("div");
    kiri.className = "baris-info";
    const nama = document.createElement("div");
    nama.className = "item-nama";
    nama.textContent = b.nama;
    const rincian = document.createElement("div");
    rincian.className = "item-detail";
    rincian.textContent = `${rupiah(b.harga)} × ${b.qty} = ${rupiah(b.subtotal)}`;
    kiri.append(nama, rincian);

    const kanan = document.createElement("div");
    kanan.className = "qty";
    const jumlah = document.createElement("span");
    jumlah.textContent = b.qty;
    kanan.append(
      tombolQty("−", () => ubahItem(b.item_id, -1), "Kurangi " + b.nama),
      jumlah,
      tombolQty("+", () => ubahItem(b.item_id, 1), "Tambah " + b.nama)
    );

    li.append(kiri, kanan);
    daftar.appendChild(li);
  }
  $("lembar-total").textContent = rupiah(p.total);
}

function gambarMenu() {
  const wadah = $("lembar-menu");
  wadah.replaceChildren();

  const pesanKosong = (teks) => {
    const p = document.createElement("p");
    p.className = "status";
    p.textContent = teks;
    wadah.appendChild(p);
  };

  if (daftarMenu.length === 0) {
    pesanKosong("Belum ada item. Admin bisa menambahkannya di tab Item.");
    return;
  }

  const tampil = daftarMenu.filter((it) => {
    if (!(it.harga > 0)) return false; // belum diberi harga jual = belum dijual
    if (kategoriAktif === "semua") return true;
    if (kategoriAktif === "tanpa") return !it.kategori_id;
    return String(it.kategori_id) === kategoriAktif;
  });

  if (tampil.length === 0) {
    pesanKosong("Tidak ada item di kategori ini.");
    return;
  }

  for (const it of tampil) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menu-btn";
    
    const nama = document.createElement("span");
    nama.textContent = it.nama;
    const harga = document.createElement("span");
    harga.textContent = rupiah(it.harga);
    b.append(nama, harga);
    b.addEventListener("click", () => ubahItem(it.id, 1));
    wadah.appendChild(b);
  }
}
  for (const it of daftarMenu) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "menu-btn";
    if (it.stok <= 0) { b.disabled = true; b.classList.add("habis"); }
    const nama = document.createElement("span");
    nama.textContent = it.nama;
    const harga = document.createElement("span");
    harga.textContent = it.stok <= 0 ? "Habis" : rupiah(it.harga);
    b.append(nama, harga);
    b.addEventListener("click", () => ubahItem(it.id, 1));
    wadah.appendChild(b);
  }


async function bukaMeja(m) {
  nomorMeja = m.nomor;
  tampilLembar("isi");
  $("lapisan-meja").hidden = false;
  $("lembar-meja").classList.add("buka");
  setStatus($("lembar-status"), "Memuat...");

  try {
    const [detail, menu, kategori] = await Promise.all([
      panggilApi("/api/meja/" + m.nomor),
      panggilApi("/api/item"),
	  panggilApi("/api/kategori")
    ]);
    daftarMenu = menu;
	 daftarKategori = kategori;
    kategoriAktif = "semua";
    gambarChip();
    gambarMenu();
    gambarLembar(detail);
    setStatus($("lembar-status"), "");
  } catch (err) {
    setStatus($("lembar-status"), err.message, true);
  }
}

async function ubahItem(itemId, delta) {
  if (sedangUbah || nomorMeja === null) return;
  sedangUbah = true;
  try {
    const detail = await panggilApi(`/api/meja/${nomorMeja}/item`, {
      method: "POST",
      body: JSON.stringify({ item_id: itemId, delta })
    });
    gambarLembar(detail);
    setStatus($("lembar-status"), "");
    segarkanGrid();
  } catch (err) {
    setStatus($("lembar-status"), err.message, true);
  } finally {
    sedangUbah = false;
  }
}

function tutupLembar() {
  tampilLembar("isi");
  nomorMeja = null;
  $("lapisan-meja").hidden = true;
  $("lembar-meja").classList.remove("buka");
  segarkanGrid();
}

// ---------- PEMBAYARAN ----------

let detailMeja = null; // detail terakhir dari server (untuk tahu total)

// Pilih tampilan lembar: "isi", "bayar", atau "selesai"
function tampilLembar(bagian) {
  $("lembar-isi").hidden = bagian !== "isi";
  $("lembar-bayar").hidden = bagian !== "bayar";
  $("lembar-selesai").hidden = bagian !== "selesai";
}

function hitungKembalian() {
  const total = detailMeja && detailMeja.pesanan ? detailMeja.pesanan.total : 0;
  const diterima = parseInt($("bayar-diterima").value, 10) || 0;
  const el = $("bayar-kembalian");
  if (diterima >= total) {
    el.textContent = rupiah(diterima - total);
    el.style.color = "";
  } else {
    el.textContent = "Kurang " + rupiah(total - diterima);
    el.style.color = "#b91c1c";
  }
}

$("tombol-bayar").addEventListener("click", () => {
  if (!detailMeja || !detailMeja.pesanan) return;
  $("bayar-total").textContent = rupiah(detailMeja.pesanan.total);
  $("bayar-diterima").value = "";
  hitungKembalian();
  setStatus($("lembar-status"), "");
  tampilLembar("bayar");
  $("bayar-diterima").focus();
});

$("bayar-diterima").addEventListener("input", hitungKembalian);

$("bayar-pas").addEventListener("click", () => {
  $("bayar-diterima").value = detailMeja.pesanan.total;
  hitungKembalian();
});

document.querySelectorAll(".uang-cepat button[data-uang]").forEach((b) => {
  b.addEventListener("click", () => {
    $("bayar-diterima").value = b.dataset.uang;
    hitungKembalian();
  });
});

$("tombol-batal-bayar").addEventListener("click", () => {
  setStatus($("lembar-status"), "");
  tampilLembar("isi");
});

$("tombol-konfirmasi-bayar").addEventListener("click", async () => {
  if (sedangUbah || nomorMeja === null || !detailMeja || !detailMeja.pesanan) return;

  const diterima = parseInt($("bayar-diterima").value, 10);
  if (!Number.isInteger(diterima) || diterima < detailMeja.pesanan.total) {
    setStatus($("lembar-status"), "Uang diterima kurang dari total tagihan.", true);
    return;
  }

  sedangUbah = true;
  try {
    const hasil = await panggilApi(`/api/meja/${nomorMeja}/bayar`, {
      method: "POST",
      body: JSON.stringify({ diterima })
    });
    $("selesai-total").textContent = rupiah(hasil.total);
    $("selesai-diterima").textContent = rupiah(hasil.diterima);
    $("selesai-kembalian").textContent = rupiah(hasil.kembalian);
	isiStruk(hasil);
    setStatus($("lembar-status"), "");
    tampilLembar("selesai");
    segarkanGrid();
  } catch (err) {
    setStatus($("lembar-status"), err.message, true);
  } finally {
    sedangUbah = false;
  }
});

// Struk: teks sederhana, bisa dibagikan atau dicetak
let teksStruk = "";

function isiStruk(h) {
  const lebar = 32;
  const garis = "-".repeat(lebar);
  const rata = (kiri, kanan) =>
    kiri.slice(0, lebar - kanan.length - 1).padEnd(lebar - kanan.length) + kanan;

  const baris = [h.usaha, `Meja ${h.nomor} · No. ${h.nomor_struk}`, h.waktu, `Kasir: ${h.kasir}`, garis];
  for (const b of h.baris) {
    baris.push(b.nama);
    baris.push(rata(`  ${b.qty} x ${rupiah(b.harga)}`, rupiah(b.subtotal)));
  }
  baris.push(
    garis,
    rata("Total", rupiah(h.total)),
    rata("Tunai", rupiah(h.diterima)),
    rata("Kembali", rupiah(h.kembalian)),
    garis,
    "Terima kasih!"
  );
  teksStruk = baris.join("\n");
  $("struk-teks").textContent = teksStruk;
}

$("tombol-bagikan-struk").addEventListener("click", async () => {
  try {
    if (navigator.share) {
      await navigator.share({ title: "Struk", text: teksStruk });
    } else {
      await navigator.clipboard.writeText(teksStruk);
      setStatus($("lembar-status"), "Struk disalin. Tempel di WhatsApp atau pesan lain.");
    }
  } catch (err) {
    if (err.name !== "AbortError") {
      setStatus($("lembar-status"), "Tidak bisa membagikan struk di perangkat ini.", true);
    }
  }
});

$("tombol-cetak-struk").addEventListener("click", () => {
  $("cetak-struk").textContent = teksStruk;
  window.print();
});

$("tombol-selesai").addEventListener("click", tutupLembar);
$("tutup-lembar").addEventListener("click", tutupLembar);
$("lapisan-meja").addEventListener("click", tutupLembar);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && nomorMeja !== null) tutupLembar();
});

async function muatMeja() {
  const status = $("status-meja");
  setStatus(status, "Memuat meja...");
  $("blok-pengaturan-meja").hidden = !adalahAdmin();

  try {
    const data = await panggilApi("/api/meja");
    $("isi-jumlah-meja").value = data.jumlah_meja;
    $("isi-batas-menit").value = data.batas_menit;
    gambarMeja(data.meja);
    setStatus(status, "");
  } catch (err) {
    const pesan = err instanceof TypeError
      ? "Tidak bisa terhubung ke API. Pastikan python api.py menyala."
      : err.message;
    setStatus(status, pesan, true);
  }
}

// Tombol pilihan cepat untuk batas menit
document.querySelectorAll(".pilihan-cepat button").forEach((b) => {
  b.addEventListener("click", () => {
    $("isi-batas-menit").value = b.dataset.menit;
  });
});

// Simpan pengaturan meja (admin)
$("form-meja").addEventListener("submit", async (e) => {
  e.preventDefault();
  const tombol = $("tombol-simpan-meja");
  tombol.disabled = true;
  try {
    await panggilApi("/api/meja/pengaturan", {
      method: "PUT",
      body: JSON.stringify({
        jumlah_meja: $("isi-jumlah-meja").value,
        batas_menit: $("isi-batas-menit").value
      })
    });
    await muatMeja();
    $("blok-pengaturan-meja").open = false;
    setStatus($("status-meja"), "Pengaturan tersimpan.");
  } catch (err) {
    setStatus($("status-meja"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

// ---------- PEMBARUAN OTOMATIS KOTAK MEJA ----------

let pemantauMeja = null;
const JEDA_PEMANTAU = 50000; // milidetik (5 detik) kalau ini 50 detik tu

// Perbarui isi lembar yang sedang terbuka (tanpa mengubah pesan atau tampilan bayar)
async function segarkanLembar() {
  if (nomorMeja === null) return;
  const nomor = nomorMeja;
  try {
    const d = await panggilApi("/api/meja/" + nomor);
    // Pastikan lembar masih meja yang sama, tidak sedang diubah, dan sedang di tampilan utama
    if (nomor === nomorMeja && !sedangUbah && !$("lembar-isi").hidden) gambarLembar(d);
  } catch (err) {
    // diabaikan: tampilan lama tetap dipakai
  }
}

function mulaiPemantauMeja() {
  hentikanPemantauMeja();
  pemantauMeja = setInterval(async () => {
    if (document.hidden || sedangUbah) return;   // layar tidak terlihat atau sedang menyimpan
    if ($("bagian-kasir").hidden) return;
    await segarkanGrid();
    if (nomorMeja !== null) segarkanLembar();
  }, JEDA_PEMANTAU);
}

function hentikanPemantauMeja() {
  clearInterval(pemantauMeja);
  pemantauMeja = null;
}

// Saat kembali ke aplikasi dari aplikasi lain, langsung segarkan
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && pemantauMeja) {
    segarkanGrid();
    if (nomorMeja !== null) segarkanLembar();
  }
});

// ---------- LAPORAN (admin) ----------

let hariLaporan = 1;

const tanggalPendek = (s) =>
  new Date(s + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });

function isiDaftarLaporan(el, data, format) {
  el.replaceChildren();
  if (data.length === 0) {
    const li = document.createElement("li");
    li.textContent = "-";
    el.appendChild(li);
    return;
  }
  for (const x of data) {
    const li = document.createElement("li");
    li.textContent = format(x);
    el.appendChild(li);
  }
}

function gambarGrafik(data) {
  const wadah = $("lap-grafik");
  wadah.replaceChildren();
  $("blok-grafik").hidden = data.length < 2; // untuk satu hari, grafik tidak berguna
  if (data.length < 2) return;

  const maks = Math.max(...data.map((x) => x.omzet), 1);
  for (const x of data) {
    const keterangan = `${tanggalPendek(x.tanggal)}: ${rupiah(x.omzet)} (${x.transaksi} transaksi)`;
    const batang = document.createElement("div");
    batang.className = "batang";
    batang.style.height = Math.max((x.omzet / maks) * 100, 2) + "%";
    batang.title = keterangan; // tampil saat kursor diarahkan (komputer)
    batang.addEventListener("click", () => setStatus($("status-laporan"), keterangan)); // untuk layar sentuh
    wadah.appendChild(batang);
  }
  $("grafik-awal").textContent = tanggalPendek(data[0].tanggal);
  $("grafik-akhir").textContent = tanggalPendek(data[data.length - 1].tanggal);
}

async function muatLaporan() {
  const status = $("status-laporan");
  setStatus(status, "Memuat laporan...");

  try {
    const d = await panggilApi("/api/laporan?hari=" + hariLaporan);
    $("lap-omzet").textContent = rupiah(d.omzet);
    $("lap-transaksi").textContent = d.transaksi;
    $("lap-rata").textContent = rupiah(d.rata_rata);
	$("lap-modal").textContent = rupiah(d.modal);
    $("lap-laba").textContent = rupiah(d.laba);
    $("lap-margin").textContent = d.omzet > 0 ? Math.round((d.laba / d.omzet) * 100) + "%" : "-";
    gambarGrafik(d.per_hari);
    //isiDaftarLaporan($("lap-terlaris"), d.terlaris, (x) => `${x.nama}: ${x.qty} terjual (${rupiah(x.omzet)})`);
    isiDaftarLaporan($("lap-terlaris"), d.terlaris, (x) => `${x.nama}: ${x.qty} terjual (${rupiah(x.omzet)}, untung ${rupiah(x.laba)})`);
	isiDaftarLaporan($("lap-kasir"), d.per_kasir, (x) => `${x.nama}: ${x.transaksi} transaksi (${rupiah(x.omzet)})`);
    $("isi-laporan").hidden = false;
    setStatus(status, d.transaksi === 0 ? "Belum ada penjualan di periode ini." : "");
  } catch (err) {
    const pesan = err instanceof TypeError
      ? "Tidak bisa terhubung ke API. Pastikan python api.py menyala."
      : err.message;
    setStatus(status, pesan, true);
  }
}

document.querySelectorAll(".periode button").forEach((b) => {
  b.addEventListener("click", () => {
    hariLaporan = parseInt(b.dataset.hari, 10);
    document.querySelectorAll(".periode button").forEach((x) => {
      x.classList.toggle("terpilih", x === b);
    });
    muatLaporan();
  });
});

// ---------- KATEGORI ----------

let daftarKategori = [];
let kategoriAktif = "semua"; // "semua", "tanpa", atau id kategori (teks)

// Isi pilihan kategori di form item. 'terpilih' kosong = pertahankan pilihan sekarang
function isiPilihanKategori(terpilih) {
  const sel = $("item-kategori");
  const sekarang = terpilih !== undefined ? terpilih : sel.value;
  sel.replaceChildren(new Option("Tanpa kategori", ""));
  for (const k of daftarKategori) sel.appendChild(new Option(k.nama, k.id));
  sel.value = String(sekarang ?? "");
}

function gambarDaftarKategori() {
  const daftar = $("daftar-kategori");
  daftar.replaceChildren();

  if (daftarKategori.length === 0) {
    const li = document.createElement("li");
    li.textContent = "Belum ada kategori.";
    daftar.appendChild(li);
    return;
  }

  for (const k of daftarKategori) {
    const li = document.createElement("li");

    const info = document.createElement("div");
    info.className = "item-info";
    const nama = document.createElement("div");
    nama.className = "item-nama";
    nama.textContent = k.nama;
    info.appendChild(nama);

    const aksi = document.createElement("div");
    aksi.className = "item-aksi";
    const ubah = document.createElement("button");
    ubah.type = "button";
    ubah.textContent = "Ubah";
    ubah.addEventListener("click", () => mulaiUbahKategori(k));
    const hapus = document.createElement("button");
    hapus.type = "button";
    hapus.className = "bahaya";
    hapus.textContent = "Hapus";
    hapus.addEventListener("click", () => hapusKategori(k));
    aksi.append(ubah, hapus);

    li.append(info, aksi);
    daftar.appendChild(li);
  }
}

async function muatKategori() {
  try {
    daftarKategori = await panggilApi("/api/kategori");
  } catch (err) {
    daftarKategori = [];
  }
  isiPilihanKategori();
  gambarDaftarKategori();
}

function resetFormKategori() {
  $("form-kategori").reset();
  $("kategori-id").value = "";
  $("tombol-simpan-kategori").textContent = "Tambah kategori";
  $("tombol-batal-kategori").hidden = true;
}

function mulaiUbahKategori(k) {
  $("kategori-id").value = k.id;
  $("kategori-nama").value = k.nama;
  $("tombol-simpan-kategori").textContent = "Simpan perubahan";
  $("tombol-batal-kategori").hidden = false;
  $("kategori-nama").focus();
}

async function hapusKategori(k) {
  if (!confirm(`Hapus kategori "${k.nama}"? Item di dalamnya menjadi "Tanpa kategori".`)) return;
  try {
    await panggilApi("/api/kategori/" + k.id, { method: "DELETE" });
    resetFormKategori();
    await muatKategori();
    muatItem();
  } catch (err) {
    setStatus($("status-item"), err.message, true);
  }
}

$("form-kategori").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("kategori-id").value; // kosong = tambah, berisi = ubah nama
  const tombol = $("tombol-simpan-kategori");
  tombol.disabled = true;
  try {
    await panggilApi(id ? "/api/kategori/" + id : "/api/kategori", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify({ nama: $("kategori-nama").value.trim() })
    });
    resetFormKategori();
    await muatKategori();
    muatItem();
  } catch (err) {
    setStatus($("status-item"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

$("tombol-batal-kategori").addEventListener("click", resetFormKategori);

// Tombol penyaring kategori di lembar meja
function gambarChip() {
  const wadah = $("lembar-kategori");
  wadah.replaceChildren();

  if (daftarKategori.length === 0) {
    wadah.hidden = true;
    return;
  }
  wadah.hidden = false;

  const pilihan = [{ kunci: "semua", nama: "Semua" }];
  for (const k of daftarKategori) pilihan.push({ kunci: String(k.id), nama: k.nama });
  if (daftarMenu.some((it) => !it.kategori_id)) pilihan.push({ kunci: "tanpa", nama: "Lainnya" });

  for (const p of pilihan) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip" + (p.kunci === kategoriAktif ? " aktif" : "");
    b.textContent = p.nama;
    b.addEventListener("click", () => {
      kategoriAktif = p.kunci;
      gambarChip();
      gambarMenu();
    });
    wadah.appendChild(b);
  }
}

// ---------- PEMBELIAN (PO) ----------

const NAMA_STATUS_PO = {
  draft: "Draft", dipesan: "Dipesan", diterima: "Diterima", dibatalkan: "Dibatalkan"
};
let poAktif = null;     // id PO yang sedang dibuka (null = tampilan daftar)
let itemUntukPo = [];   // daftar item, untuk pilihan dan daftar "perlu dipesan"

const teksGalat = (err) =>
  err instanceof TypeError
    ? "Tidak bisa terhubung ke API. Pastikan python api.py menyala."
    : err.message;

function gambarPerluDipesan() {
  const perlu = itemUntukPo.filter((it) => it.stok_minimum > 0 && it.stok <= it.stok_minimum);
  $("po-perlu").hidden = perlu.length === 0;
  const ul = $("po-perlu-daftar");
  ul.replaceChildren();
  for (const it of perlu) {
    const li = document.createElement("li");
    li.textContent = `${it.nama}: stok ${it.stok} (minimum ${it.stok_minimum})`;
    ul.appendChild(li);
  }
}

// Tampilan daftar semua PO
async function muatPembelian() {
  poAktif = null;
  $("po-daftar-view").hidden = false;
  $("po-detail-view").hidden = true;
  const status = $("status-po");
  const daftar = $("po-daftar");
  setStatus(status, "Memuat...");
  daftar.replaceChildren();

  try {
    const [semua, item] = await Promise.all([
      panggilApi("/api/pembelian"),
      panggilApi("/api/item")
    ]);
    itemUntukPo = item;
    gambarPerluDipesan();

    for (const p of semua) {
      const li = document.createElement("li");

      const info = document.createElement("div");
      info.className = "item-info";
      const nama = document.createElement("div");
      nama.className = "item-nama";
      nama.textContent = `PO #${p.nomor} · ${p.pemasok}`;
      const detail = document.createElement("div");
      detail.className = "item-detail";
      detail.textContent =
        `${NAMA_STATUS_PO[p.status]} · ${p.dibuat} · ${p.jumlah_item} item · ${rupiah(p.total)}`;
      info.append(nama, detail);

      const aksi = document.createElement("div");
      aksi.className = "item-aksi";
      const buka = document.createElement("button");
      buka.type = "button";
      buka.textContent = "Buka";
      buka.addEventListener("click", () => bukaPo(p.id));
      aksi.appendChild(buka);

      li.append(info, aksi);
      daftar.appendChild(li);
    }
    setStatus(status, semua.length ? "" : "Belum ada PO.");
  } catch (err) {
    setStatus(status, teksGalat(err), true);
  }
}

// Tampilan satu PO
async function bukaPo(id) {
  poAktif = id;
  $("po-daftar-view").hidden = true;
  $("po-detail-view").hidden = false;
  await segarkanPo();
}

async function segarkanPo() {
  const status = $("status-po-detail");
  setStatus(status, "Memuat...");
  try {
    const po = await panggilApi("/api/pembelian/" + poAktif);
    gambarPo(po);
    setStatus(status, "");
  } catch (err) {
    setStatus(status, teksGalat(err), true);
  }
}

function isiPilihanItemPo() {
  const sel = $("po-item");
  const sekarang = sel.value;
  sel.replaceChildren();
  for (const it of itemUntukPo) sel.appendChild(new Option(it.nama, it.id));
  if (sekarang) sel.value = sekarang;
  aturHargaPo();
}

// Harga beli otomatis terisi dengan harga beli terakhir item itu
function aturHargaPo() {
  const it = itemUntukPo.find((x) => String(x.id) === $("po-item").value);
  $("po-harga").value = it ? it.harga_beli : "";
}
$("po-item").addEventListener("change", aturHargaPo);

function gambarPo(po) {
  const draft = po.status === "draft";
  $("po-judul").textContent = `PO #${po.nomor} · ${po.pemasok}`;

  let info = `${NAMA_STATUS_PO[po.status]} · dibuat ${po.dibuat} oleh ${po.nama_pembuat}`;
  if (po.status === "diterima") info += ` · diterima ${po.diterima} oleh ${po.nama_penerima}`;
  $("po-info").textContent = info;

  const ul = $("po-baris");
  ul.replaceChildren();
  if (po.baris.length === 0) {
    const li = document.createElement("li");
    li.textContent = "Belum ada item di PO ini.";
    ul.appendChild(li);
  }
  for (const b of po.baris) {
    const li = document.createElement("li");

    const kiri = document.createElement("div");
    kiri.className = "item-info";
    const nama = document.createElement("div");
    nama.className = "item-nama";
    nama.textContent = b.nama_item;
    const detail = document.createElement("div");
    detail.className = "item-detail";
    detail.textContent = `${b.qty} × ${rupiah(b.harga_beli)} = ${rupiah(b.qty * b.harga_beli)}`;
    kiri.append(nama, detail);
    li.appendChild(kiri);

    if (draft) {
      const aksi = document.createElement("div");
      aksi.className = "item-aksi";
      const hapus = document.createElement("button");
      hapus.type = "button";
      hapus.className = "bahaya";
      hapus.textContent = "Hapus";
      hapus.addEventListener("click", () => hapusBarisPo(b));
      aksi.appendChild(hapus);
      li.appendChild(aksi);
    }
    ul.appendChild(li);
  }
  $("po-total").textContent = "Total: " + rupiah(po.total);

  // Form tambah item hanya muncul saat masih draft
  $("form-po-item").hidden = !draft;
  if (draft) isiPilihanItemPo();

  // Tombol status sesuai status sekarang
  const aksi = $("po-aksi");
  aksi.replaceChildren();
  const tambahTombol = (teks, statusBaru, sekunder) => {
    const b = document.createElement("button");
    b.type = "button";
    if (sekunder) b.className = "sekunder";
    b.textContent = teks;
    b.addEventListener("click", () => ubahStatusPo(statusBaru));
    aksi.appendChild(b);
  };
  if (po.status === "draft") tambahTombol("Tandai sudah dipesan", "dipesan");
  if (po.status === "dipesan") tambahTombol("Barang diterima (tambah stok)", "diterima");
  if (po.status === "draft" || po.status === "dipesan") tambahTombol("Batalkan PO", "dibatalkan", true);
}

async function hapusBarisPo(b) {
  if (!confirm(`Hapus "${b.nama_item}" dari PO ini?`)) return;
  try {
    await panggilApi(`/api/pembelian/${poAktif}/item/${b.item_id}`, { method: "DELETE" });
    await segarkanPo();
  } catch (err) {
    setStatus($("status-po-detail"), err.message, true);
  }
}

async function ubahStatusPo(statusBaru) {
  const tanya = {
    dipesan: "Tandai PO ini sebagai sudah dipesan? Item tidak bisa diubah lagi.",
    diterima: "Barang sudah diterima? Stok item akan bertambah dan ini tidak bisa dibatalkan.",
    dibatalkan: "Batalkan PO ini?"
  }[statusBaru];
  if (!confirm(tanya)) return;
  try {
    await panggilApi(`/api/pembelian/${poAktif}/status`, {
      method: "POST",
      body: JSON.stringify({ status: statusBaru })
    });
    await segarkanPo();
  } catch (err) {
    setStatus($("status-po-detail"), err.message, true);
  }
}

$("po-kembali").addEventListener("click", muatPembelian);

$("form-po").addEventListener("submit", async (e) => {
  e.preventDefault();
  const tombol = $("tombol-buat-po");
  tombol.disabled = true;
  try {
    const baru = await panggilApi("/api/pembelian", {
      method: "POST",
      body: JSON.stringify({ pemasok: $("po-pemasok").value.trim() })
    });
    $("form-po").reset();
    await bukaPo(baru.id);
  } catch (err) {
    setStatus($("status-po"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});

$("form-po-item").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (poAktif === null) return;
  if (!$("po-item").value) {
    setStatus($("status-po-detail"), "Belum ada item. Tambahkan dulu di tab Item.", true);
    return;
  }
  const tombol = $("tombol-po-item");
  tombol.disabled = true;
  try {
    await panggilApi(`/api/pembelian/${poAktif}/item`, {
      method: "POST",
      body: JSON.stringify({
        item_id: $("po-item").value,
        qty: $("po-qty").value,
        harga_beli: $("po-harga").value
      })
    });
    $("po-qty").value = 1;
    await segarkanPo();
  } catch (err) {
    setStatus($("status-po-detail"), err.message, true);
  } finally {
    tombol.disabled = false;
  }
});


// ---------- PANEL INFO (geser dari kiri) ----------

const panel = $("panel-info");
const lapisan = $("lapisan");
let jamBerjalan = null;

function perbaruiJam() {
  const sekarang = new Date();
  $("panel-jam").textContent = sekarang.toLocaleTimeString("id-ID", {
    hour: "2-digit", minute: "2-digit", second: "2-digit"
  });
  $("panel-tanggal").textContent = sekarang.toLocaleDateString("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}

function isiPanel() {
  const user = auth.currentUser;
  $("panel-nama").textContent = namaSaya || "(isi dulu di Profil)";
  $("panel-email").textContent = user ? user.email : "-";
  // PT dan role diisi nanti, setelah tabel usaha dan pegawai ada
    if (dataSaya && dataSaya.terdaftar) {
    $("panel-pt").textContent = dataSaya.usaha.nama;
    $("panel-role").textContent = NAMA_ROLE[dataSaya.role] || dataSaya.role;
  } else {
    $("panel-pt").textContent = "Belum diatur";
    $("panel-role").textContent = "Belum diatur";
  }
}

function bukaPanel() {
  if (!auth.currentUser) return;
  if (nomorMeja !== null) return;
  isiPanel();
  perbaruiJam();
  clearInterval(jamBerjalan);
  jamBerjalan = setInterval(perbaruiJam, 1000);
  lapisan.hidden = false;
  panel.classList.add("buka");
}

function tutupPanel() {
  clearInterval(jamBerjalan);
  jamBerjalan = null;
  lapisan.hidden = true;
  panel.classList.remove("buka");
}

$("tombol-panel").addEventListener("click", bukaPanel);
$("tutup-panel").addEventListener("click", tutupPanel);
lapisan.addEventListener("click", tutupPanel);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") tutupPanel();
});

// Gerakan geser: dari tepi kiri ke kanan = buka, ke kiri = tutup
let awalX = null;
let awalY = null;
let dariTepi = false;

document.addEventListener("touchstart", (e) => {
  const t = e.touches[0];
  awalX = t.clientX;
  awalY = t.clientY;
  dariTepi = t.clientX <= 40; // sentuhan harus mulai dekat tepi kiri
}, { passive: true });

document.addEventListener("touchend", (e) => {
  if (awalX === null) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - awalX;
  const dy = t.clientY - awalY;
  awalX = null;

  // Harus gerakan mendatar yang jelas (bukan scroll ke atas/bawah)
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;

  const terbuka = panel.classList.contains("buka");
  if (!terbuka && dariTepi && dx > 0) bukaPanel();
  else if (terbuka && dx < 0) tutupPanel();
}, { passive: true });


// ---------- STATUS LOGIN ----------

onAuthStateChanged(auth, (user) => {
  memuat.hidden = true;
  if (user) {
	if (sesiKedaluwarsa()) { akhiriSesiHarian(); return; }
    halamanLogin.hidden = true;
    halamanApp.hidden = false;
    bukaTab("profil");
    aturInfoChat();
    muatProfil(user);
	muatUsaha();
    mulaiChat();
  } else {
    hentikanChat();
    namaSaya = "";
	 tutupPanel();
	 resetUsaha();
	  $("daftar-item").replaceChildren();
	     tutupLembar();
		 hentikanPemantauMeja();
    tutupFormItem();
    halamanApp.hidden = true;
    halamanLogin.hidden = false;
  }
});

// Daftarkan service worker (supaya bisa di-install dan jalan offline)
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js");
}


// ---------- WALLPAPER / TEMA ----------

const DAFTAR_TEMA = [
  { kunci: "polos",  nama: "Polos" },
  { kunci: "sakura", nama: "🌸 Sakura" },
  { kunci: "malam",  nama: "🌙 Malam" },
  { kunci: "salju",  nama: "❄️ Salju" }
];

const kanvas = $("latar");
const pena = kanvas.getContext("2d");
const kurangGerak = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let temaAktif = "polos";
let partikel = [];
let bunga = [];
let idAnimasi = 0;
let lebar = 0;
let tinggi = 0;

function acak(a, b) { return a + Math.random() * (b - a); }

function ukurKanvas() {
  const rasio = Math.min(window.devicePixelRatio || 1, 2);
  lebar = window.innerWidth;
  tinggi = window.innerHeight;
  kanvas.width = lebar * rasio;
  kanvas.height = tinggi * rasio;
  pena.setTransform(rasio, 0, 0, rasio, 0, 0);
}
window.addEventListener("resize", ukurKanvas);

// x,y = posisi; r = ukuran; v = kecepatan (malam: kecepatan kedip);
// g = fase goyang/kedip; s = kecepatan putar; sudut = putaran sekarang
function buatPartikel(acakY) {
  const p = {
    x: acak(0, lebar),
    y: acakY ? acak(0, tinggi) : -20,
    g: acak(0, 6.28),
    sudut: acak(0, 6.28),
    s: acak(-0.03, 0.03)
  };
  if (temaAktif === "sakura") { p.r = acak(5, 9); p.v = acak(0.5, 1.4); }
  if (temaAktif === "salju")  { p.r = acak(1.5, 4); p.v = acak(0.4, 1.2); }
  if (temaAktif === "malam")  { p.r = acak(0.6, 2); p.v = acak(0.5, 2); p.y = acak(0, tinggi); }
  return p;
}

function siapkanPartikel() {
  const jumlah = { sakura: 40, malam: 90, salju: 70 }[temaAktif] || 0;
  partikel = [];
  for (let i = 0; i < jumlah; i++) partikel.push(buatPartikel(true));

  bunga = [];
  if (temaAktif === "sakura") {
    const warna = ["#ffffff", "#fbcfe8", "#fde047"];
    for (let i = 0; i < 60; i++) {
      bunga.push({ x: Math.random(), y: acak(0.9, 0.99), r: acak(2, 4), warna: warna[i % 3] });
    }
  }
}

function gambarPadang() {
  pena.fillStyle = "#86efac";
  pena.beginPath();
  pena.ellipse(lebar * 0.25, tinggi + 40, lebar * 0.7, tinggi * 0.16, 0, 0, 6.283);
  pena.fill();

  pena.fillStyle = "#4ade80";
  pena.beginPath();
  pena.ellipse(lebar * 0.8, tinggi + 60, lebar * 0.75, tinggi * 0.15, 0, 0, 6.283);
  pena.fill();

  for (const b of bunga) {
    pena.fillStyle = b.warna;
    pena.beginPath();
    pena.arc(b.x * lebar, b.y * tinggi, b.r, 0, 6.283);
    pena.fill();
  }
}

function gambarLatar(t) {
  pena.clearRect(0, 0, lebar, tinggi);
  if (temaAktif === "sakura") gambarPadang();

  for (const p of partikel) {
    if (temaAktif === "malam") {
      // bintang diam di tempat, hanya berkedip
      pena.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t / 1000 * p.v + p.g));
      pena.fillStyle = "#ffffff";
      pena.beginPath();
      pena.arc(p.x, p.y, p.r, 0, 6.283);
      pena.fill();
      continue;
    }

    if (!kurangGerak) {
      p.y += p.v;
      p.g += 0.02;
      p.x += Math.sin(p.g) * 0.6;
      p.sudut += p.s;
      if (p.y > tinggi + 20) Object.assign(p, buatPartikel(false));
    }

    pena.globalAlpha = 0.9;
    if (temaAktif === "sakura") {
      pena.save();
      pena.translate(p.x, p.y);
      pena.rotate(p.sudut);
      pena.fillStyle = "#f9a8d4";
      pena.beginPath();
      pena.ellipse(0, 0, p.r, p.r * 0.55, 0, 0, 6.283);
      pena.fill();
      pena.restore();
    } else {
      pena.fillStyle = "#ffffff";
      pena.beginPath();
      pena.arc(p.x, p.y, p.r, 0, 6.283);
      pena.fill();
    }
  }
  pena.globalAlpha = 1;

  if (!kurangGerak) idAnimasi = requestAnimationFrame(gambarLatar);
}

function terapkanTema(kunci) {
  if (!DAFTAR_TEMA.some((t) => t.kunci === kunci)) kunci = "polos";
  temaAktif = kunci;
  document.body.dataset.tema = kunci;
  try { localStorage.setItem("tema", kunci); } catch (e) { /* abaikan */ }

  cancelAnimationFrame(idAnimasi);
  pena.clearRect(0, 0, lebar, tinggi);
  siapkanPartikel();
  if (kunci !== "polos") idAnimasi = requestAnimationFrame(gambarLatar);

  for (const b of document.querySelectorAll("#pilih-tema .chip")) {
    b.classList.toggle("aktif", b.dataset.kunci === kunci);
  }
}

// Tombol pilihan dibuat di bagian bawah panel info
const wadahTema = document.createElement("div");
wadahTema.id = "pilih-tema";
const judulTema = document.createElement("h3");
judulTema.textContent = "Wallpaper";
const barisTema = document.createElement("div");
barisTema.className = "chip-baris";
for (const t of DAFTAR_TEMA) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "chip";
  b.dataset.kunci = t.kunci;
  b.textContent = t.nama;
  b.addEventListener("click", () => terapkanTema(t.kunci));
  barisTema.appendChild(b);
}
wadahTema.append(judulTema, barisTema);
$("panel-info").appendChild(wadahTema);

// Mulai: pakai tema yang tersimpan terakhir
ukurKanvas();
let temaTersimpan = "polos";
try { temaTersimpan = localStorage.getItem("tema") || "polos"; } catch (e) { /* abaikan */ }
terapkanTema(temaTersimpan);

// ---------- VERSI, TENTANG, DONASI, STATISTIK, SESI HARIAN ----------

const VERSI_APP = "1.0.0";   // naikkan tiap rilis (samakan dengan nama cache di sw.js)
const LINK_DONASI = "";      // isi tautan Saweria/Trakteer kalau ada, contoh "https://saweria.co/namamu"
const JAM_GANTI_HARI = 4;    // sesi login berlaku sampai jam 04:00 WIB berikutnya (0 = tengah malam)

$("versi-login").textContent = "v" + VERSI_APP;
$("versi-tentang").textContent = VERSI_APP;

// -- Jendela Tentang dan Donasi --
function bukaModal(id) { $(id).hidden = false; }
function tutupModal(id) { $(id).hidden = true; }

for (const id of ["lapisan-tentang", "lapisan-donasi"]) {
  $(id).addEventListener("click", (e) => { if (e.target === $(id)) tutupModal(id); });
}
$("tombol-tutup-tentang").addEventListener("click", () => tutupModal("lapisan-tentang"));
$("tombol-tutup-donasi").addEventListener("click", () => tutupModal("lapisan-donasi"));
$("link-tentang-login").addEventListener("click", (e) => {
  e.preventDefault();
  bukaModal("lapisan-tentang");
});

// Tombol di bagian bawah panel info
const wadahAksi = document.createElement("div");
wadahAksi.id = "aksi-tentang";
for (const a of [
  { teks: "ℹ️ Tentang & Disclaimer", modal: "lapisan-tentang" },
  { teks: "☕ Dukung program ini", modal: "lapisan-donasi" }
]) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sekunder";
  b.textContent = a.teks;
  b.addEventListener("click", () => { tutupPanel(); bukaModal(a.modal); });
  wadahAksi.appendChild(b);
}
$("panel-info").appendChild(wadahAksi);

// Donasi: tautan hanya tampil kalau diisi; gambar QRIS disembunyikan kalau filenya tidak ada
if (LINK_DONASI) {
  $("link-donasi").href = LINK_DONASI;
  $("link-donasi").hidden = false;
}
const gambarQris = $("gambar-qris");
if (gambarQris.complete && gambarQris.naturalWidth === 0) gambarQris.hidden = true;
gambarQris.addEventListener("error", () => { gambarQris.hidden = true; });

// -- Jumlah usaha dan pengguna terdaftar (halaman login) --
async function muatStatistik() {
  try {
    const res = await fetch(API + "/api/statistik");
    if (!res.ok) return;
    const d = await res.json();
    const el = $("statistik");
    el.textContent =
      `🏪 ${d.usaha.toLocaleString("id-ID")} usaha · 👥 ${d.pengguna.toLocaleString("id-ID")} pengguna terdaftar`;
    el.hidden = false;
  } catch (e) { /* kalau gagal, tidak ditampilkan */ }
}
muatStatistik();

// -- Logout otomatis saat hari berganti --
// "Hari kerja" menurut WIB (UTC+7), batasnya jam JAM_GANTI_HARI
function kodeHariKerja() {
  const geser = (7 - JAM_GANTI_HARI) * 3600 * 1000;
  return new Date(Date.now() + geser).toISOString().slice(0, 10); // contoh "2026-12-02"
}

function catatHariLogin() {
  try { localStorage.setItem("hariLogin", kodeHariKerja()); } catch (e) { /* abaikan */ }
}

function sesiKedaluwarsa() {
  if (!auth.currentUser) return false;
  let tersimpan = null;
  try { tersimpan = localStorage.getItem("hariLogin"); } catch (e) { return false; }
  if (!tersimpan) { catatHariLogin(); return false; }   // sesi lama sebelum fitur ini
  return tersimpan !== kodeHariKerja();
}

function akhiriSesiHarian() {
  signOut(auth).then(() => {
    errorEl.textContent = "Sesi berakhir karena hari sudah berganti. Silakan masuk lagi.";
  });
}

setInterval(() => { if (sesiKedaluwarsa()) akhiriSesiHarian(); }, 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && sesiKedaluwarsa()) akhiriSesiHarian();
});
