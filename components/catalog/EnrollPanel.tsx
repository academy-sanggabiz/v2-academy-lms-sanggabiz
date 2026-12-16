"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { ExternalLink, MessageCircle } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusMessage } from "@/components/ui/status-message"
import { useI18n } from "@/components/i18n/LocaleProvider"
import { enroll } from "@/app/learner/courses/actions"

export type EnrollState = "anon" | "dapat-daftar" | "berbayar" | "terdaftar" | "butuh-kode"

/**
 * Tombol daftar di halaman pratinjau publik.
 *
 * Lima keadaan, dan tidak satu pun berbohong tentang apa yang akan terjadi:
 *
 * - **anon** -- tautan ke halaman masuk yang membawa kembali ke sini. Tombol
 *   yang berbunyi "Daftar" lalu ternyata meminta masuk adalah janji yang
 *   meleset, jadi tombolnya memang berbunyi "Masuk untuk mendaftar" dan
 *   keterangannya menyebutkan bahwa ia akan kembali.
 * - **dapat-daftar** -- sudah masuk, kelasnya publik: satu klik, langsung ke
 *   ruang belajar.
 * - **berbayar** -- beli di luar, tukar kodenya di sini. Lihat catatan di
 *   `PanelBerbayar` di bawah.
 * - **butuh-kode** -- kelas gratis yang pendaftarannya dikunci kode bersama.
 * - **terdaftar** -- tautan melanjutkan belajar.
 */
export function EnrollPanel({
  courseId,
  state,
  priceLabel,
  linkBeli = null,
  kontakHref = null,
  masuk = false,
  tampilkanHarga = true,
}: {
  courseId: string
  state: EnrollState
  priceLabel: string
  /** Tautan produk Lynk.id. Null berarti kelasnya belum dijual. */
  linkBeli?: string | null
  /** Tautan percakapan WhatsApp pengelola, sudah berisi pesan pembuka. */
  kontakHref?: string | null
  /** Apakah pengunjung sudah masuk. Hanya dipakai keadaan berbayar. */
  masuk?: boolean
  /**
   * Halaman kelas publik menampilkan harganya di dalam panel ini. Halaman
   * peserta sudah mencetaknya besar-besar tepat di atas, jadi di sana ia
   * dimatikan -- satu harga yang sama tiga kali dalam satu kartu membuat
   * orang mengira ada tiga angka yang berbeda.
   */
  tampilkanHarga?: boolean
}) {
  const { t } = useI18n()

  if (state === "terdaftar") {
    return (
      <div className="flex flex-col gap-2">
        <StatusMessage variant="success" className="rounded-lg bg-success px-3 py-2 text-sm">
          {t.catalog.alreadyEnrolled}
        </StatusMessage>
        <Button
          size="xl"
          className="w-full bg-brand-gradient text-white hover:brightness-105"
          render={<Link href={`/learn/${courseId}`} />}
          nativeButton={false}
        >
          {t.catalog.continueLearning}
        </Button>
      </div>
    )
  }

  if (state === "berbayar") {
    return (
      <PanelBerbayar
        courseId={courseId}
        priceLabel={priceLabel}
        linkBeli={linkBeli}
        kontakHref={kontakHref}
        masuk={masuk}
        tampilkanHarga={tampilkanHarga}
      />
    )
  }

  if (state === "anon") {
    return (
      <div className="flex flex-col gap-2">
        <TombolMasuk courseId={courseId} />
        <p className="text-center text-xs text-muted-foreground">{t.catalog.loginNote}</p>
      </div>
    )
  }

  if (state === "butuh-kode") {
    return (
      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold">{t.catalog.codeNeededTitle}</p>
          <p className="text-xs text-muted-foreground">{t.catalog.codeNeededDesc}</p>
        </div>
        <FormKode courseId={courseId} />
      </div>
    )
  }

  return <TombolDaftar courseId={courseId} />
}

/**
 * Kelas berbayar: beli di luar, tukar kodenya di sini.
 *
 * Sebelum ini keadaannya buntu -- harga, lalu satu kalimat yang menyuruh
 * orang "hubungi pengelola", tanpa menyebut bagaimana. Kini ada tiga hal
 * berurutan, dan urutannya mengikuti urutan yang dilalui pembeli:
 *
 * 1. **Beli.** Terlihat juga oleh pengunjung yang belum punya akun -- justru
 *    merekalah calon pembelinya. Tombolnya menyebut ke mana ia mengantar,
 *    karena orang yang tiba-tiba mendarat di situs pembayaran asing lebih
 *    sering menutup tab daripada membayar.
 * 2. **Tukar kode.** Ini butuh akun: kodenya menempel pada orang, bukan pada
 *    peramban.
 * 3. **Chat admin.** Lihat `KontakAdmin`.
 *
 * Hanya ADA SATU tombol di panel ini, dan itu disengaja. Versi pertama
 * memberi pengunjung anonim dua tombol sebesar yang lain -- "Beli" dan
 * "Masuk untuk mendaftar" -- yang menanyakan dua hal berbeda dengan suara
 * yang sama persis, lalu menyerahkan kepada pembaca untuk menebak mana yang
 * dimaksud. Orang yang belum membeli tidak punya kode, jadi jalur masuk
 * baginya adalah catatan kecil, bukan tawaran setara. Kotak kodenya muncul
 * utuh begitu mereka benar-benar masuk.
 *
 * Tanpa tautan beli, langkah 1 hilang sama sekali dan kalimat lama kembali --
 * tombol beli yang tidak mengarah ke mana-mana lebih buruk daripada tidak ada
 * tombol.
 */
function PanelBerbayar({
  courseId,
  priceLabel,
  linkBeli,
  kontakHref,
  masuk,
  tampilkanHarga,
}: {
  courseId: string
  priceLabel: string
  linkBeli: string | null
  kontakHref: string | null
  masuk: boolean
  tampilkanHarga: boolean
}) {
  const { t } = useI18n()

  return (
    <div className="flex flex-col gap-3">
      {tampilkanHarga && (
        <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-center text-sm font-semibold">
          {priceLabel}
        </div>
      )}

      {linkBeli ? (
        <div className="flex flex-col gap-2">
          <Button
            size="xl"
            className="w-full bg-brand-gradient text-white hover:brightness-105"
            render={<a href={linkBeli} target="_blank" rel="noopener noreferrer" />}
            nativeButton={false}
          >
            {t.catalog.buyAtProvider}
            <ExternalLink className="size-4" aria-hidden />
          </Button>
          <p className="text-center text-xs text-muted-foreground">{t.catalog.buyDesc}</p>
        </div>
      ) : (
        <StatusMessage className="rounded-lg bg-muted px-3 py-2 text-sm">
          {t.catalog.paidNotice}
        </StatusMessage>
      )}

      {masuk ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm font-semibold">{t.catalog.haveCodeTitle}</p>
          {/* Bukan "Daftar, tanpa biaya": kalimat itu benar untuk kelas
              gratis berkode, dan membantah dirinya sendiri tepat di bawah
              harga Rp 8.000. */}
          <FormKode courseId={courseId} label={t.catalog.redeemCode} />
        </div>
      ) : (
        <TautanMasuk courseId={courseId} />
      )}

      {kontakHref && <KontakAdmin href={kontakHref} />}
    </div>
  )
}

/**
 * Jalan keluar ketika pembayarannya macet.
 *
 * Teks kecil, di bawah tombol, di tempat yang sama -- bukan di kaki halaman.
 * Orang yang pembayarannya gagal sedang menatap tombol itu, dan di situlah
 * pertanyaan muncul; menaruh jawabannya di layar lain berarti kehilangan
 * mereka.
 *
 * Pesannya sudah berisi nama kelasnya. Tim yang menerima pesan "halo saya
 * tidak bisa bayar" harus bertanya balik kelas yang mana, dan satu putaran
 * tanya-jawab di WhatsApp sering memakan sehari.
 */
function KontakAdmin({ href }: { href: string }) {
  const { t } = useI18n()
  return (
    <p className="text-center">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex min-h-6 items-center gap-1.5 rounded-md text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        <MessageCircle className="size-3.5 shrink-0" aria-hidden />
        {t.catalog.contactAdmin}
      </a>
    </p>
  )
}

/**
 * Jalur masuk untuk yang SUDAH membeli, di halaman kelas berbayar.
 *
 * Teks, bukan tombol. Lihat catatan di `PanelBerbayar`: di layar ini hanya
 * satu hal yang perlu ditekan, dan hal itu adalah membeli.
 */
function TautanMasuk({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  const next = encodeURIComponent(`/kelas/${courseId}`)
  return (
    <p className="text-center">
      <Link
        href={`/auth/login?next=${next}`}
        className="inline-flex min-h-6 items-center rounded-md text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
      >
        {t.catalog.haveCodeSignIn}
      </Link>
    </p>
  )
}

function TombolMasuk({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  // Alamat kembali dibawa lewat ?next=, dan di sisi penerima ia masih
  // disaring safeNextPath() -- parameter yang datang dari luar tidak pernah
  // dipercaya apa adanya untuk mengarahkan orang.
  const next = encodeURIComponent(`/kelas/${courseId}`)
  return (
    <Button
      size="xl"
      className="w-full bg-brand-gradient text-white hover:brightness-105"
      render={<Link href={`/auth/login?next=${next}`} />}
      nativeButton={false}
    >
      {t.catalog.loginToEnroll}
    </Button>
  )
}

function FormKode({ courseId, label }: { courseId: string; label?: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [kode, setKode] = useState("")
  const [galat, setGalat] = useState("")

  return (
    <div className="space-y-2">
      <Label htmlFor="kode-enrol" className="sr-only">
        {t.catalog.codeLabel}
      </Label>
      <Input
        id="kode-enrol"
        value={kode}
        onChange={(e) => setKode(e.target.value)}
        placeholder={t.catalog.codePlaceholder}
        autoComplete="off"
      />
      {/* Selalu dirender, juga saat kosong: wilayah aria-live yang baru
          muncul bersama isinya sering tidak terbaca pembaca layar. */}
      <StatusMessage>{galat}</StatusMessage>
      <Button
        size="xl"
        className="w-full bg-brand-gradient text-white hover:brightness-105"
        pending={pending}
        pendingLabel={t.catalog.enrollingNow}
        disabled={kode.trim() === ""}
        onClick={() =>
          startTransition(async () => {
            setGalat("")
            const result = await enroll(courseId, kode)
            if (!result.ok) {
              setGalat(result.error)
              return
            }
            router.push(`/learn/${courseId}`)
          })
        }
      >
        {label ?? t.catalog.enrollFree}
      </Button>
    </div>
  )
}

function TombolDaftar({ courseId }: { courseId: string }) {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Button
      size="xl"
      className="w-full bg-brand-gradient text-white hover:brightness-105"
      pending={pending}
      pendingLabel={t.catalog.enrollingNow}
      onClick={() =>
        startTransition(async () => {
          const result = await enroll(courseId)
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          // Langsung ke ruang belajar: pendaftaran yang berhasil lalu
          // meninggalkan orang di halaman pemasaran yang sama membuat mereka
          // menebak apakah tombolnya bekerja.
          router.push(`/learn/${courseId}`)
        })
      }
    >
      {t.catalog.enrollFree}
    </Button>
  )
}
