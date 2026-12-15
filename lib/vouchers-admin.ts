import "server-only"

import { createClient } from "@/lib/supabase/server"
import { dbErrorMessage } from "@/lib/db-error-message"
import { buatKodeVoucher, MAKS_VOUCHER_SEKALI, type Voucher } from "@/lib/vouchers"

/**
 * Pembacaan dan penulisan kode sekali pakai, sisi admin.
 *
 * Tidak ada klien service-role di sini: setiap kueri berjalan sebagai admin
 * yang sedang masuk, dan policy "pemilik kursus mengelola voucher" yang
 * menentukan baris mana yang terlihat. Admin yang bukan pemilik kursus
 * mendapat daftar kosong, bukan galat -- sama seperti seluruh sisi admin
 * lainnya.
 */

type BarisVoucher = {
  id: string
  kode: string
  catatan: string | null
  dipakai_oleh: string | null
  dipakai_pada: string | null
  created_at: string
  pemakai: { full_name: string | null } | { full_name: string | null }[] | null
}

function keVoucher(row: BarisVoucher): Voucher {
  const pemakai = Array.isArray(row.pemakai) ? (row.pemakai[0] ?? null) : row.pemakai
  return {
    id: row.id,
    kode: row.kode,
    catatan: row.catatan,
    dipakai_oleh: row.dipakai_oleh,
    dipakai_pada: row.dipakai_pada,
    created_at: row.created_at,
    nama_pemakai: pemakai?.full_name ?? null,
  }
}

export async function listVouchers(courseId: string): Promise<Voucher[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("course_vouchers")
    // `profiles` boleh dibaca admin secara global (lihat CLAUDE.md), jadi
    // nama pemakainya bisa ikut dalam satu perjalanan.
    .select("id, kode, catatan, dipakai_oleh, dipakai_pada, created_at, pemakai:profiles(full_name)")
    .eq("course_id", courseId)
    // Yang belum terpakai lebih dulu: itulah yang dicari orang yang sedang
    // melayani pembeli. Riwayat ada di bawahnya.
    .order("dipakai_pada", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: false })
    .returns<BarisVoucher[]>()

  if (error) {
    console.error("listVouchers failed:", error.message)
    return []
  }
  return (data ?? []).map(keVoucher)
}

/**
 * Membuat sekumpulan kode baru.
 *
 * Tabrakan kode ditangani dengan mencoba lagi, bukan dengan berharap tidak
 * terjadi: ruang kodenya 31^6 per awalan, jadi tabrakan praktis tidak pernah
 * ada, tapi indeks uniknya nyata dan satu tabrakan tanpa penanganan akan
 * menggagalkan seluruh kumpulan dan membuat tim mengira fiturnya rusak.
 *
 * Penyisipannya satu perintah untuk seluruh kumpulan. Dua puluh `insert`
 * terpisah bisa berhenti di tengah dan meninggalkan separuh kumpulan yang
 * tidak diminta siapa pun.
 */
export async function buatVoucher(
  courseId: string,
  jumlah: number,
  awalan: string,
  catatan: string
): Promise<{ data: Voucher[] } | { error: string }> {
  if (!Number.isInteger(jumlah) || jumlah < 1) {
    return { error: "Jumlah kode minimal 1." }
  }
  if (jumlah > MAKS_VOUCHER_SEKALI) {
    return { error: `Sekali buat paling banyak ${MAKS_VOUCHER_SEKALI} kode.` }
  }

  const supabase = await createClient()
  const bersihCatatan = catatan.trim().slice(0, 200) || null

  for (let percobaan = 0; percobaan < 3; percobaan++) {
    // Set, bukan array: tabrakan bisa terjadi di dalam satu kumpulan juga,
    // dan `insert` akan menolak seluruh kumpulan karena bentrok dengan
    // dirinya sendiri -- kegagalan yang membingungkan karena tabelnya kosong.
    const kodeBaru = new Set<string>()
    while (kodeBaru.size < jumlah) kodeBaru.add(buatKodeVoucher(awalan))

    const { data, error } = await supabase
      .from("course_vouchers")
      .insert(
        [...kodeBaru].map((kode) => ({
          course_id: courseId,
          kode,
          catatan: bersihCatatan,
        }))
      )
      .select("id, kode, catatan, dipakai_oleh, dipakai_pada, created_at, pemakai:profiles(full_name)")
      .returns<BarisVoucher[]>()

    if (!error) return { data: (data ?? []).map(keVoucher) }

    // 23505 = pelanggaran keunikan. Hanya itu yang layak dicoba lagi; galat
    // lain (izin, koneksi) tidak akan berubah hasilnya pada percobaan kedua.
    if (error.code !== "23505") {
      console.error("buatVoucher failed:", error.message)
      return { error: dbErrorMessage(error.message, "Gagal membuat kode.") }
    }
  }

  return { error: "Gagal membuat kode yang unik. Coba lagi." }
}

/**
 * Menghapus satu kode.
 *
 * Hanya yang belum terpakai. Menghapus kode yang sudah ditukar tidak
 * mengeluarkan siapa pun dari kursus -- pendaftarannya baris lain -- tapi ia
 * menghapus satu-satunya catatan yang menghubungkan pembayaran dengan orang
 * yang memakainya. Syarat `is` di bawah ditegakkan basis data, bukan hanya
 * layar: dua tab yang terbuka bersamaan bisa saja mengirim penghapusan untuk
 * kode yang baru saja ditukar seseorang.
 */
export async function hapusVoucher(
  courseId: string,
  voucherId: string
): Promise<{ data: undefined } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("course_vouchers")
    .delete()
    .eq("course_id", courseId)
    .eq("id", voucherId)
    .is("dipakai_oleh", null)
    .select("id")

  if (error) {
    console.error("hapusVoucher failed:", error.message)
    return { error: dbErrorMessage(error.message, "Gagal menghapus kode.") }
  }
  if ((data ?? []).length === 0) {
    return { error: "Kode itu sudah terpakai, jadi tidak bisa dihapus." }
  }
  return { data: undefined }
}

export async function hapusVoucherBelumTerpakai(
  courseId: string
): Promise<{ data: { jumlah: number } } | { error: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("course_vouchers")
    .delete()
    .eq("course_id", courseId)
    .is("dipakai_oleh", null)
    .select("id")

  if (error) {
    console.error("hapusVoucherBelumTerpakai failed:", error.message)
    return { error: dbErrorMessage(error.message, "Gagal menghapus kode.") }
  }
  return { data: { jumlah: (data ?? []).length } }
}
