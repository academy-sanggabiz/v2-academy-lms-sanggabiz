import Link from "next/link"

import { EMAIL_KONTAK_KONTEN_HARIAN } from "@/lib/konten-harian"

/**
 * Kaki halaman untuk dokumen aplikasi TikTok "Konten Harian".
 *
 * Sengaja bukan PublicFooter: halaman ini dibaca peninjau TikTok, dan yang
 * mereka cari adalah tautan Terms, Privacy, dan alamat kontak -- bukan katalog
 * kelas LMS. Tidak ada navbar di atas karena dokumen ini berdiri sendiri.
 */
export function KontenHarianFooter() {
  return (
    <footer className="border-t border-border bg-card px-6 py-10 text-center">
      <p className="text-sm font-semibold">Konten Harian · Sanggabiz</p>
      <nav aria-label="Dokumen Konten Harian" className="mt-4 flex flex-wrap justify-center gap-5 text-sm">
        <Link href="/tiktok/terms" className="underline underline-offset-4">
          Syarat Penggunaan / Terms of Service
        </Link>
        <Link href="/tiktok/privacy" className="underline underline-offset-4">
          Kebijakan Privasi / Privacy Policy
        </Link>
        <a href={`mailto:${EMAIL_KONTAK_KONTEN_HARIAN}`} className="underline underline-offset-4">
          {EMAIL_KONTAK_KONTEN_HARIAN}
        </a>
      </nav>
      <p className="mt-4 text-xs text-muted-foreground">© 2026 Sanggabiz</p>
    </footer>
  )
}
