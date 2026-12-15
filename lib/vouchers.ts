/**
 * Kode pendaftaran sekali pakai -- bagian yang aman dibawa ke peramban.
 *
 * Pembuatan kodenya ada di sini, bukan di basis data, karena layar admin
 * perlu menunjukkan kode yang akan dibuat sebelum menyimpannya, dan karena
 * aturan "huruf yang tidak bisa tertukar" di bawah adalah keputusan tampilan,
 * bukan keputusan data.
 */

export type Voucher = {
  id: string
  kode: string
  catatan: string | null
  dipakai_oleh: string | null
  dipakai_pada: string | null
  created_at: string
  /** Nama peserta yang memakainya. Null selama kodenya belum terpakai. */
  nama_pemakai: string | null
}

/**
 * Batas satu kali pembuatan.
 *
 * Bukan batas teknis -- `insert` seribu baris pun tidak berat. Ini batas
 * manusia: seribu kode yang terlanjur dibuat tidak bisa dibatalkan satu per
 * satu dengan nyaman, dan satu angka salah ketik di kolom "jumlah" tidak
 * boleh berakhir dengan daftar yang harus dibersihkan tangan.
 */
export const MAKS_VOUCHER_SEKALI = 200

/**
 * Huruf dan angka yang tidak bisa tertukar saat dibaca.
 *
 * Tanpa O, 0, I, 1 dan L. Kode ini disalin orang dari layar Lynk.id ke layar
 * LMS, kadang lewat tangkapan layar di ponsel, dan "O atau nol" adalah
 * kegagalan yang bisa dicegah sejak awal. Penukaran memang mengabaikan
 * besar-kecil huruf, tapi tidak bisa menebak O yang dimaksud nol.
 */
const ALFABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

const PANJANG_ACAK = 6

/**
 * Awalan yang bisa dibaca mesin dan manusia.
 *
 * Dipakai tim untuk menandai satu kumpulan -- "LYNK-JAN" untuk yang dijual
 * Januari. Huruf dibesarkan dan spasi jadi strip, supaya kode yang muncul di
 * daftar selalu satu bentuk dan bisa dicari.
 */
export function rapikanAwalan(awalan: string): string {
  return awalan
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 16)
}

/**
 * Satu kode acak.
 *
 * `crypto.getRandomValues` dan bukan `Math.random()`: kode ini adalah
 * satu-satunya bukti bahwa seseorang sudah membayar. Deret `Math.random()`
 * bisa diramalkan dari keluaran sebelumnya, dan kode pembayaran yang bisa
 * ditebak adalah kelas gratis bagi yang mau menebaknya.
 *
 * Sisa pembagian 256 % 31 tidak nol, jadi byte mentah akan sedikit memihak
 * huruf-huruf awal. Byte di atas ambang dibuang dan diambil lagi -- lebih
 * jelas daripada menghitung bias yang tidak perlu ada.
 */
export function buatKodeVoucher(awalan: string): string {
  const batas = Math.floor(256 / ALFABET.length) * ALFABET.length
  let acak = ""
  while (acak.length < PANJANG_ACAK) {
    const bytes = new Uint8Array(PANJANG_ACAK * 2)
    crypto.getRandomValues(bytes)
    for (const b of bytes) {
      if (b >= batas) continue
      acak += ALFABET[b % ALFABET.length]
      if (acak.length === PANJANG_ACAK) break
    }
  }
  const depan = rapikanAwalan(awalan)
  return depan ? `${depan}-${acak}` : acak
}

/**
 * Daftar kode sebagai CSV.
 *
 * Tim memakainya untuk menempelkan kode ke Lynk.id satu per satu, dan untuk
 * mencocokkan siapa membayar apa. Kolomnya sengaja sedikit: yang tidak dipakai
 * di pekerjaan itu hanya membuat berkasnya lebih sulit dibaca.
 *
 * Setiap sel dikutip, termasuk yang tidak mengandung koma. Catatan ditulis
 * tangan dan bisa berisi apa saja, dan satu koma di sana menggeser seluruh
 * baris satu kolom ke kanan tanpa pesan galat apa pun.
 */
export function voucherKeCsv(vouchers: Voucher[]): string {
  const sel = (v: string | null) => `"${(v ?? "").replace(/"/g, '""')}"`
  const baris = vouchers.map((v) =>
    [
      sel(v.kode),
      sel(v.dipakai_oleh ? "Terpakai" : "Belum terpakai"),
      sel(v.nama_pemakai),
      sel(v.dipakai_pada),
      sel(v.catatan),
    ].join(",")
  )
  return ["Kode,Status,Dipakai oleh,Dipakai pada,Catatan", ...baris].join("\n")
}
