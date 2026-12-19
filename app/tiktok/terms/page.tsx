import type { Metadata } from "next"

import { BERLAKU_EN, BERLAKU_ID, EMAIL_KONTAK_KONTEN_HARIAN } from "@/lib/konten-harian"

export const metadata: Metadata = {
  title: "Syarat Penggunaan / Terms of Service — Konten Harian",
  description:
    "Syarat penggunaan Konten Harian, alat internal Sanggabiz untuk mengirim video ke akun TikTok.",
}

const email = (
  <a href={`mailto:${EMAIL_KONTAK_KONTEN_HARIAN}`} className="text-ring underline underline-offset-4">
    {EMAIL_KONTAK_KONTEN_HARIAN}
  </a>
)

/**
 * Dua bahasa di satu halaman, bukan lewat pengalih bahasa LMS: peninjau
 * TikTok membaca versi Inggris, dan mereka tidak akan menekan tombol bahasa.
 * Bagian Inggris diberi `lang="en"` supaya pembaca layar melafalkannya benar.
 */
export default function TiktokTermsPage() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl px-6 py-16">
      <section aria-labelledby="syarat-id">
        <h1 id="syarat-id" className="text-3xl font-bold tracking-tight">
          Syarat Penggunaan — Konten Harian
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Berlaku sejak {BERLAKU_ID}</p>
        <div className="mt-8 space-y-4 text-sm leading-relaxed">
          <p>
            Konten Harian adalah alat internal Sanggabiz untuk mengirim video yang kami buat
            sendiri ke akun TikTok milik Sanggabiz, atau ke akun TikTok klien yang telah memberi
            izin secara tertulis kepada Sanggabiz.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Alat ini tidak tersedia untuk umum. Hanya tim Sanggabiz yang mengoperasikannya.</li>
            <li>
              Video dikirim sebagai draf ke kotak masuk TikTok pemilik akun, atau diterbitkan hanya
              jika pemilik akun telah menyetujuinya. Pemilik akun tetap memegang kendali penuh atas
              akunnya.
            </li>
            <li>
              Pemilik akun dapat mencabut izin kapan saja melalui pengaturan TikTok (Pengaturan dan
              privasi → Keamanan → Aplikasi dan layanan) atau dengan menghubungi kami.
            </li>
            <li>Penggunaan TikTok tetap tunduk pada Ketentuan Layanan TikTok.</li>
            <li>Pertanyaan: {email}.</li>
          </ol>
        </div>
      </section>

      <hr className="my-12 border-border" />

      <section lang="en" aria-labelledby="terms-en">
        <h2 id="terms-en" className="text-3xl font-bold tracking-tight">
          Terms of Service — Konten Harian
        </h2>
        <p className="mt-3 text-sm text-muted-foreground">Effective {BERLAKU_EN}</p>
        <div className="mt-8 space-y-4 text-sm leading-relaxed">
          <p>
            Konten Harian is an internal Sanggabiz tool that sends videos we produce ourselves to
            Sanggabiz&apos;s own TikTok account, or to the TikTok accounts of clients who have given
            Sanggabiz written permission.
          </p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>The tool is not available to the public. Only the Sanggabiz team operates it.</li>
            <li>
              Videos are sent as drafts to the account owner&apos;s TikTok inbox, or published only
              when the account owner has approved it. Account owners keep full control of their
              accounts.
            </li>
            <li>
              Account owners can revoke access at any time in TikTok settings (Settings and privacy
              → Security → Apps and services) or by contacting us.
            </li>
            <li>Use of TikTok remains subject to TikTok&apos;s Terms of Service.</li>
            <li>Questions: {email}.</li>
          </ol>
        </div>
      </section>
    </main>
  )
}
