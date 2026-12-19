import type { Metadata } from "next"

import { BERLAKU_EN, BERLAKU_ID, EMAIL_KONTAK_KONTEN_HARIAN } from "@/lib/konten-harian"

export const metadata: Metadata = {
  title: "Kebijakan Privasi / Privacy Policy — Konten Harian",
  description:
    "Data apa yang Konten Harian terima dari TikTok, untuk apa, dan bagaimana menghapusnya.",
}

const email = (
  <a href={`mailto:${EMAIL_KONTAK_KONTEN_HARIAN}`} className="text-ring underline underline-offset-4">
    {EMAIL_KONTAK_KONTEN_HARIAN}
  </a>
)

/**
 * Kebijakan privasi aplikasi TikTok "Konten Harian" -- terpisah dari
 * /legal/privasi, yang mengatur data peserta LMS. Dua bahasa di satu halaman;
 * bagian Inggris diberi `lang="en"`.
 */
export default function TiktokPrivacyPage() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl px-6 py-16">
      <section aria-labelledby="privasi-id">
        <h1 id="privasi-id" className="text-3xl font-bold tracking-tight">
          Kebijakan Privasi — Konten Harian
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Berlaku sejak {BERLAKU_ID}</p>
        <ul className="mt-8 list-disc space-y-3 pl-5 text-sm leading-relaxed">
          <li>
            <strong>Data yang kami terima dari TikTok:</strong> ID akun dan nama tampilan akun yang
            menyambungkan alat ini, serta token akses yang memberi izin mengunggah video ke akun
            tersebut.
          </li>
          <li>
            <strong>Untuk apa:</strong> hanya untuk mengirim video ke akun itu dan memastikan video
            terkirim ke akun yang benar. Kami tidak membaca pesan, pengikut, atau data lain dari
            akun.
          </li>
          <li>
            <strong>Penyimpanan:</strong> token disimpan terenkripsi sebagai rahasia di sistem
            otomasi kami (GitHub Actions Secrets) dan tidak dicetak di catatan atau dikirim lewat
            email.
          </li>
          <li>
            <strong>Berbagi:</strong> data tidak dijual dan tidak dibagikan ke pihak lain.
          </li>
          <li>
            <strong>Penghapusan:</strong> cabut izin di pengaturan TikTok atau hubungi kami; token
            dihapus dari sistem kami paling lambat 7 hari setelah permintaan.
          </li>
          <li>
            <strong>Kontak:</strong> {email}.
          </li>
        </ul>
      </section>

      <hr className="my-12 border-border" />

      <section lang="en" aria-labelledby="privacy-en">
        <h2 id="privacy-en" className="text-3xl font-bold tracking-tight">
          Privacy Policy — Konten Harian
        </h2>
        <p className="mt-3 text-sm text-muted-foreground">Effective {BERLAKU_EN}</p>
        <ul className="mt-8 list-disc space-y-3 pl-5 text-sm leading-relaxed">
          <li>
            <strong>Data we receive from TikTok:</strong> the account ID and display name of the
            account that connects the tool, and an access token that allows uploading videos to
            that account.
          </li>
          <li>
            <strong>Purpose:</strong> only to send videos to that account and confirm they reached
            the right account. We do not read messages, followers, or any other account data.
          </li>
          <li>
            <strong>Storage:</strong> tokens are stored encrypted as secrets in our automation
            system (GitHub Actions Secrets) and are never printed in logs or sent by email.
          </li>
          <li>
            <strong>Sharing:</strong> data is not sold or shared with third parties.
          </li>
          <li>
            <strong>Deletion:</strong> revoke access in TikTok settings or contact us; tokens are
            removed from our systems within 7 days of a request.
          </li>
          <li>
            <strong>Contact:</strong> {email}.
          </li>
        </ul>
      </section>
    </main>
  )
}
