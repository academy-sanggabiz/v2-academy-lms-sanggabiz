"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"
import { recordEnrollmentTransaction } from "@/lib/transactions-server"

/**
 * `butuhKode` berarti: kelasnya perlu kode, dan pemanggilnya tidak mengirim
 * satu pun. Dibedakan dari galat biasa karena tindakan yang perlu diambil
 * berbeda -- bukan "coba lagi", melainkan "tampilkan kotak kodenya".
 *
 * Ada karena tombol di sisi peserta (`EnrollButton`) dipakai di tiga layar
 * yang tidak semuanya tahu kelasnya berkode. Tanpa tanda ini mereka hanya
 * bisa menebak dari kalimat galatnya.
 */
export type EnrollResult = { ok: true } | { ok: false; error: string; butuhKode?: boolean }

/**
 * `kode` hanya dipakai untuk kursus berkode, dan TIDAK diperiksa di sini.
 *
 * Pemeriksaannya di `gabung_dengan_kode()` di basis data, karena peserta bisa
 * memanggil REST langsung tanpa melewati action ini sama sekali. Yang di sini
 * hanya memilih jalur dan menerjemahkan alasannya jadi kalimat.
 */
export async function enroll(courseId: string, kode?: string): Promise<EnrollResult> {
  if (!courseId) return { ok: false, error: "Kursus tidak ditemukan." }

  const supabase = await createClient()
  const { data: claimsData } = await supabase.auth.getClaims()
  const userId = claimsData?.claims?.sub
  if (!userId) return { ok: false, error: "Anda perlu masuk untuk mengikuti kursus." }

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("price")
    .eq("id", courseId)
    .single()

  if (courseError || !course) {
    console.error("enroll (course lookup) failed:", courseError?.message)
    return { ok: false, error: "Kursus tidak ditemukan." }
  }

  /*
   * Kursus berkode tidak bisa didaftar lewat penyisipan biasa: policy-nya
   * menolak, karena `is_open_enrollment_course()` mengembalikan false begitu
   * kursusnya punya baris kode. Jalurnya fungsi basis data di bawah.
   */
  const { data: butuhKode } = await supabase.rpc("kursus_butuh_kode", { cid: courseId })

  if (butuhKode === true) {
    /*
     * Kode kosong BUKAN kode salah.
     *
     * Sebelum pemeriksaan ini, `gabung_dengan_kode()` dipanggil dengan string
     * kosong, membandingkannya dengan kode sungguhan, dan wajar saja menjawab
     * `kode_salah`. Peserta di layar /learner/courses/[id] lalu membaca
     * "Kodenya tidak cocok" pada layar yang tidak pernah menawarkan tempat
     * mengetik kode -- tuduhan atas sesuatu yang tidak pernah mereka lakukan,
     * dan jalan buntu yang terlihat seperti kerusakan.
     */
    if (!kode?.trim()) {
      return {
        ok: false,
        butuhKode: true,
        error: "Kelas ini perlu kode pendaftaran. Masukkan kodenya untuk ikut.",
      }
    }

    const { data: hasil, error: rpcError } = await supabase.rpc("gabung_dengan_kode", {
      p_course_id: courseId,
      p_kode: kode ?? "",
    })

    if (rpcError) {
      console.error("gabung_dengan_kode failed:", rpcError.message)
      return { ok: false, error: "Gagal mendaftar ke kursus. Coba lagi." }
    }
    if (hasil === "kode_salah") {
      return { ok: false, error: "Kodenya tidak cocok. Periksa lagi, atau minta kode terbaru ke pengelola." }
    }
    if (hasil === "berbayar") {
      return {
        ok: false,
        error: "Kursus ini berbayar dan belum bisa didaftar sendiri. Hubungi pengelola untuk didaftarkan.",
      }
    }
    if (hasil === "kode_terpakai") {
      return {
        ok: false,
        error:
          "Kode itu sudah dipakai. Satu kode hanya untuk satu orang. Hubungi tim kami lewat WhatsApp.",
      }
    }
    if (hasil !== "ok") {
      return { ok: false, error: "Kursus ini tidak bisa didaftar sendiri. Hubungi pengelola." }
    }
  } else {
    /*
     * Kursus berbayar TANPA kode tidak boleh didaftar sendiri.
     *
     * Pemeriksaannya ada di cabang ini saja, bukan di atas seperti dulu.
     * Sejak kode sekali pakai ada, kursus berbayar punya jalan masuk yang sah
     * -- satu voucher = satu pembayaran yang sudah dikonfirmasi tim -- dan
     * `gabung_dengan_kode()` yang memutuskan kode mana yang berhak. Pagar di
     * atas akan menutup jalan itu sebelum kodenya sempat diperiksa.
     *
     * Di sini, tanpa kode sama sekali, alasan lamanya masih berlaku penuh:
     * menekan "Ikuti kursus" akan memberi akses penuh ke kursus berharga Rp
     * berapa pun, dan recordEnrollmentTransaction() mencatatnya sebagai
     * transaksi `completed` sebesar harga penuh -- pembukuan yang menyatakan
     * sesuatu yang tidak pernah dibayar.
     */
    if (course.price > 0) {
      return {
        ok: false,
        error: "Kursus ini berbayar dan belum bisa didaftar sendiri. Hubungi pengelola untuk didaftarkan.",
      }
    }

    const { error } = await supabase
      .from("enrollments")
      .upsert(
        { learner_id: userId, course_id: courseId },
        { onConflict: "learner_id,course_id", ignoreDuplicates: true }
      )

    if (error) {
      console.error("enroll failed:", error.message)
      return { ok: false, error: "Gagal mendaftar ke kursus. Coba lagi." }
    }
  }

  await recordEnrollmentTransaction(supabase, userId, courseId)

  revalidatePath("/learner/courses")
  revalidatePath("/learner/courses/[id]", "page")
  revalidatePath("/learner/dashboard")

  return { ok: true }
}
