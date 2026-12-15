/**
 * Tautan percakapan WhatsApp dari sebuah nomor yang diketik manusia.
 *
 * Nomornya dibersihkan di sini, bukan dipercaya apa adanya: pemilik mengetik
 * "0812-3456-7890" atau "+62 812 3456 7890" sama wajarnya, sementara wa.me
 * hanya menerima angka berformat internasional tanpa tanda baca. Awalan 0
 * diubah ke 62 -- nyaris semua nomor yang akan diketik di sini nomor Indonesia,
 * dan nomor berawalan 0 yang dikirim apa adanya menghasilkan tautan rusak yang
 * baru ketahuan setelah ada pengunjung yang menekannya.
 *
 * Tinggal di `lib/` dan bukan di komponen tombol mengambangnya, karena
 * nomor yang sama kini juga dipakai halaman kelas untuk tautan "chat admin"
 * di bawah tombol beli. Fitur pembayaran yang mengimpor dari komponen halaman
 * depan adalah keterkaitan yang menyesatkan pembaca berikutnya.
 */
export function waHref(nomor: string, pesan?: string): string | null {
  const angka = nomor.replace(/[^\d+]/g, "").replace(/^\+/, "")
  if (!angka) return null
  const internasional = angka.startsWith("0") ? `62${angka.slice(1)}` : angka
  // Nomor Indonesia terpendek pun 10 angka dengan kode negara; di bawah itu
  // hampir pasti salah ketik, dan tautan rusak lebih buruk daripada tidak ada.
  if (internasional.length < 10) return null
  const teks = pesan?.trim() ? `?text=${encodeURIComponent(pesan.trim())}` : ""
  return `https://wa.me/${internasional}${teks}`
}
