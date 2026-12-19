import { KontenHarianFooter } from "@/components/tiktok/KontenHarianFooter"

/**
 * Dokumen publik aplikasi TikTok "Konten Harian". Bisa dibuka tanpa login
 * (proxy.ts hanya menjaga /learn, /admin, dan /auth/sandi-baru). Tanpa navbar;
 * hanya kaki halaman berisi tautan antardokumen dan kontak.
 */
export default function TiktokLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">{children}</div>
      <KontenHarianFooter />
    </div>
  )
}
