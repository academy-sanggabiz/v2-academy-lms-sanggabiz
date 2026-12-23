/**
 * Bukti bahwa kode sekali pakai benar-benar sekali pakai.
 *
 *   node scripts/uji-voucher.mjs
 *
 * Semuanya lewat REST sebagai orang sungguhan, bukan lewat layar -- layar
 * bukan penjaga. Siapa pun bisa memanggil REST langsung dengan anon key yang
 * memang publik, jadi satu-satunya pemeriksaan yang berarti adalah
 * pemeriksaan yang dilakukan basis data.
 *
 * Tujuh hal yang dibuktikan, dan kenapa masing-masing penting:
 *
 *   1. Peserta tidak mendapat satu baris pun dari `course_vouchers`. Kode
 *      yang bisa dibaca calon pembeli bukan kode.
 *   2. Peserta tidak bisa menyisipkan pendaftarannya sendiri ke kursus
 *      berkode. Kalau bisa, seluruh fitur ini hanya hiasan di layar.
 *   3. Kode salah ditolak.
 *   4. Kode benar diterima walau diketik huruf kecil dan berspasi -- kode
 *      disalin tangan dari layar lain, dan menolak " lynk-a7k2 " adalah
 *      kekalahan yang tidak perlu.
 *   5. Pendaftarannya benar-benar tercatat, dan transaksinya ikut tercatat
 *      sebagai pembelian -- kalau tidak, laporan penjualan kosong.
 *   6. Orang KEDUA dengan kode yang sama ditolak `kode_terpakai`. Inilah
 *      seluruh alasan fitur ini ada.
 *   7. Kode BERSAMA membuka kursus berbayar, dan penukarannya tercatat
 *      sebagai pembelian. Aturan ini dibalik atas keputusan pemilik pada 23
 *      Des 2026 (lihat 20261223010000_kode_bersama_kelas_berbayar.sql);
 *      pernyataan ini ada supaya pembalikannya tidak diam-diam kembali.
 *
 * Kursus ujinya dibuat dan dihapus lagi oleh skrip ini.
 */
import fs from "node:fs"

function lepasKutip(v) {
  return /^(["']).*\1$/s.test(v) ? v.slice(1, -1) : v
}

const env = Object.fromEntries(
  fs
    .readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), lepasKutip(l.slice(l.indexOf("=") + 1).trim())])
)

const URL_ = env.NEXT_PUBLIC_SUPABASE_URL
const ANON = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY

const SVC = {
  apikey: SERVICE,
  Authorization: `Bearer ${SERVICE}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
}

let lulus = 0
let gagal = 0

function periksa(nama, benar, catatan = "") {
  if (benar) {
    lulus++
    console.log(`ok   ${nama}`)
  } else {
    gagal++
    console.log(`GAGAL ${nama}${catatan ? ` -- ${catatan}` : ""}`)
  }
}

async function masuk(email, sandi) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: sandi }),
  })
  if (!r.ok) throw new Error(`gagal masuk ${email}: ${r.status}`)
  const j = await r.json()
  return { token: j.access_token, id: j.user.id }
}

function kepala(token) {
  return { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
}

async function rpc(token, nama, args) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${nama}`, {
    method: "POST",
    headers: kepala(token),
    body: JSON.stringify(args),
  })
  return r.ok ? await r.json() : `http=${r.status}`
}

const peserta = await masuk(env.AUDIT_LEARNER_EMAIL, env.AUDIT_LEARNER_PASSWORD)
const orangKedua = await masuk(env.AUDIT_ADMIN_EMAIL, env.AUDIT_ADMIN_PASSWORD)

const tanda = Math.random().toString(36).slice(2, 8)
const KODE = `UJI-${tanda.toUpperCase()}`
const KODE_BERSAMA = `BERSAMA${tanda.toUpperCase()}`
const HARGA = 150000

let kursusId = null

try {
  // ---- Siapkan kursus berbayar yang terbit -------------------------------
  const rKursus = await fetch(`${URL_}/rest/v1/courses`, {
    method: "POST",
    headers: SVC,
    body: JSON.stringify({
      title: `Uji voucher ${tanda}`,
      slug: `uji-voucher-${tanda}`,
      status: "published",
      is_private: false,
      price: HARGA,
      created_by: orangKedua.id,
      link_beli: "https://lynk.id/contoh/uji",
    }),
  })
  const kursus = await rKursus.json()
  if (!rKursus.ok) throw new Error(`gagal membuat kursus uji: ${JSON.stringify(kursus)}`)
  kursusId = kursus[0].id

  await fetch(`${URL_}/rest/v1/course_vouchers`, {
    method: "POST",
    headers: SVC,
    body: JSON.stringify({ course_id: kursusId, kode: KODE, catatan: "uji otomatis" }),
  })

  // ---- 1. Kodenya tidak terbaca peserta ----------------------------------
  const rBaca = await fetch(
    `${URL_}/rest/v1/course_vouchers?select=kode&course_id=eq.${kursusId}`,
    { headers: kepala(peserta.token) }
  )
  const dibaca = rBaca.ok ? await rBaca.json() : null
  periksa(
    "peserta tidak mendapat baris course_vouchers",
    !rBaca.ok || (Array.isArray(dibaca) && dibaca.length === 0),
    `http=${rBaca.status} baris=${Array.isArray(dibaca) ? dibaca.length : "-"}`
  )

  // ---- 2. Pendaftaran mandiri ditolak ------------------------------------
  const rSisip = await fetch(`${URL_}/rest/v1/enrollments`, {
    method: "POST",
    headers: kepala(peserta.token),
    body: JSON.stringify({ learner_id: peserta.id, course_id: kursusId }),
  })
  periksa("peserta TIDAK bisa mendaftar sendiri tanpa kode", rSisip.status >= 400, `http=${rSisip.status}`)

  // ---- 3. Halaman kelas tahu kursusnya berkode, tanpa tahu kodenya -------
  const butuh = await rpc(peserta.token, "kursus_butuh_kode", { cid: kursusId })
  periksa("kursus_butuh_kode mengembalikan true", butuh === true, `nilai=${JSON.stringify(butuh)}`)

  // ---- 4. Kode salah ditolak ---------------------------------------------
  const salah = await rpc(peserta.token, "gabung_dengan_kode", {
    p_course_id: kursusId,
    p_kode: "SALAH-SEKALI",
  })
  periksa("kode salah ditolak", salah === "kode_salah", `nilai=${JSON.stringify(salah)}`)

  // ---- 5. Kode benar diterima walau huruf kecil dan berspasi -------------
  const benar = await rpc(peserta.token, "gabung_dengan_kode", {
    p_course_id: kursusId,
    p_kode: `  ${KODE.toLowerCase()} `,
  })
  periksa("kode benar diterima (huruf kecil, berspasi)", benar === "ok", `nilai=${JSON.stringify(benar)}`)

  // ---- 6. Pendaftaran dan transaksinya benar-benar ada -------------------
  const rDaftar = await fetch(
    `${URL_}/rest/v1/enrollments?select=id&course_id=eq.${kursusId}&learner_id=eq.${peserta.id}`,
    { headers: SVC }
  )
  const daftar = await rDaftar.json()
  periksa("pendaftarannya tercatat", Array.isArray(daftar) && daftar.length === 1, JSON.stringify(daftar))

  const rTrx = await fetch(
    `${URL_}/rest/v1/transactions?select=amount,status,gateway&course_id=eq.${kursusId}`,
    { headers: SVC }
  )
  const trx = await rTrx.json()
  periksa(
    "pembeliannya tercatat sebagai transaksi berbayar",
    Array.isArray(trx) &&
      trx.length === 1 &&
      Number(trx[0].amount) === HARGA &&
      trx[0].status === "completed" &&
      trx[0].gateway === "lynk.id",
    JSON.stringify(trx)
  )

  // ---- 7. Orang kedua dengan kode yang sama ditolak ----------------------
  const kedua = await rpc(orangKedua.token, "gabung_dengan_kode", {
    p_course_id: kursusId,
    p_kode: KODE,
  })
  periksa("orang kedua ditolak: kode sudah terpakai", kedua === "kode_terpakai", `nilai=${JSON.stringify(kedua)}`)

  // ---- 8. Kode bersama tidak membuka kursus berbayar ---------------------
  await fetch(`${URL_}/rest/v1/course_enrol_codes`, {
    method: "POST",
    headers: SVC,
    body: JSON.stringify({ course_id: kursusId, kode: KODE_BERSAMA }),
  })
  const bersama = await rpc(orangKedua.token, "gabung_dengan_kode", {
    p_course_id: kursusId,
    p_kode: KODE_BERSAMA,
  })
  periksa(
    "kode bersama MEMBUKA kursus berbayar",
    bersama === "ok",
    `nilai=${JSON.stringify(bersama)}`
  )

  const rTrx2 = await fetch(
    `${URL_}/rest/v1/transactions?select=amount,gateway&course_id=eq.${kursusId}&learner_id=eq.${orangKedua.id}`,
    { headers: SVC }
  )
  const trx2 = await rTrx2.json()
  periksa(
    "penukaran kode bersama ikut tercatat sebagai pembelian",
    Array.isArray(trx2) && trx2.length === 1 && Number(trx2[0].amount) === HARGA,
    JSON.stringify(trx2)
  )
} finally {
  if (kursusId) {
    // Cascade membawa serta voucher, pendaftaran, dan transaksinya.
    await fetch(`${URL_}/rest/v1/courses?id=eq.${kursusId}`, { method: "DELETE", headers: SVC })
  }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`)
process.exit(gagal > 0 ? 1 : 0)
