"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusMessage } from "@/components/ui/status-message"
import { useI18n } from "@/components/i18n/LocaleProvider"
import { enroll } from "@/app/learner/courses/actions"
import { cn } from "@/lib/utils"

/**
 * `completed` ada karena kartu kursus sekarang memakai emblem Selesai, dan
 * emblem bertuliskan "Selesai" di atas tombol bertuliskan "Lanjutkan belajar"
 * saling membantah di kartu yang sama.
 */
export type EnrollState = "not_enrolled" | "not_started" | "in_progress" | "completed"

/**
 * Shared enroll/start/continue button for the course-detail sidebar,
 * catalog grid card, and the curriculum-locked "enrollment required" dialog
 * -- the only place `enroll()` is called from, so the toast fires exactly
 * once per real enroll click no matter which surface triggered it.
 *
 * == Kursus berkode ==
 *
 * Tombol ini pernah memanggil `enroll()` tanpa kode, selalu. Untuk kursus
 * berkode itu berarti membandingkan string kosong dengan kode sungguhan:
 * jawabannya "Kodenya tidak cocok", pada layar yang tidak pernah menawarkan
 * tempat mengetik kode. Terukur 15 Des 2026 di /learner/courses/[id].
 *
 * Kini ada dua jalan ke kotak kodenya, dan keduanya diperlukan:
 *
 * - **`butuhKode`** dioper dari server ketika layarnya memang tahu. Halaman
 *   detail kursus sudah membaca satu baris lagi untuk ini, jadi kotaknya ada
 *   sebelum orang menekan apa pun.
 * - **Ditemukan sendiri** ketika tidak tahu. Kartu di grid merender puluhan
 *   kursus sekaligus; satu panggilan per kartu hanya untuk menyiapkan kotak
 *   yang hampir selalu tidak terpakai adalah harga yang tidak sepadan. Di
 *   sana klik pertama yang menjawab `butuhKode` yang menentukan langkahnya.
 *
 * Di kartu grid langkah itu BUKAN kotak isian, melainkan pindah ke halaman
 * kursusnya (`kodeDi="halaman"`). Dua sebab, dan keduanya cukup sendirian:
 * tombol di kartu itu diberi `className="h-11"` oleh pemanggilnya -- tinggi
 * yang pas untuk tombol dan memotong habis sebuah formulir -- dan kartu di
 * grid tidak punya ruang untuk label, kotak, dan pesan galat tanpa merusak
 * barisnya. Halaman kursus sudah menampilkan kotaknya sejak dimuat, jadi
 * tidak ada formulir kedua yang harus dirawat.
 */
export function EnrollButton({
  courseId,
  state,
  size = "default",
  className,
  butuhKode = false,
  kodeDi = "inline",
  onEnrolled,
}: {
  courseId: string
  state: EnrollState
  size?: "default" | "xl"
  className?: string
  /** Server sudah tahu kursus ini berkode: kotaknya langsung dirender. */
  butuhKode?: boolean
  /** Di mana kode diketik ketika kursusnya ternyata berkode. */
  kodeDi?: "inline" | "halaman"
  onEnrolled?: () => void
}) {
  const { t } = useI18n()
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [mintaKode, setMintaKode] = useState(butuhKode && kodeDi === "inline")
  const [kode, setKode] = useState("")
  const [galat, setGalat] = useState("")

  if (state !== "not_enrolled") {
    // The full "Enrolled ✓" prefix only fits the wide xl sidebar button; the
    // compact grid-card size sits next to a Preview button in the same row.
    const label =
      state === "completed"
        ? t.enroll.openAgain
        : state === "in_progress"
          ? t.enroll.continueLearning
          : size === "xl"
            ? t.enroll.enrolledStartLearning
            : t.enroll.startLearning
    return (
      <Button
        size={size}
        variant="outline"
        className={cn("border-ring bg-secondary text-primary hover:bg-secondary/80 hover:text-primary", className)}
        render={<Link href={`/learn/${courseId}`} />}
        nativeButton={false}
      >
        {label}
      </Button>
    )
  }

  function handleEnroll(kodeDikirim?: string) {
    startTransition(async () => {
      setGalat("")
      const result = await enroll(courseId, kodeDikirim)
      if (result.ok) {
        toast.success(t.courseDetail.enrolledToastOk)
        onEnrolled?.()
        return
      }
      // Kelasnya berkode dan kita belum tahu: munculkan kotaknya, dan jangan
      // menuduh lewat toast merah -- orang ini belum melakukan apa pun yang
      // salah. Pesannya ditulis di tempat kotaknya muncul.
      if (result.butuhKode) {
        if (kodeDi === "halaman") {
          router.push(`/learner/courses/${courseId}`)
          return
        }
        setMintaKode(true)
        setGalat(result.error)
        return
      }
      if (mintaKode) {
        setGalat(result.error)
        return
      }
      toast.error(result.error)
    })
  }

  if (mintaKode) {
    const idKotak = `kode-enrol-${courseId}`
    return (
      <div className={cn("space-y-2", className)}>
        <Label htmlFor={idKotak} className="text-sm font-medium">
          {t.catalog.codeNeededTitle}
        </Label>
        <Input
          id={idKotak}
          value={kode}
          onChange={(e) => setKode(e.target.value)}
          placeholder={t.catalog.codePlaceholder}
          autoComplete="off"
        />
        {/* Selalu dirender, juga saat kosong: wilayah aria-live yang baru
            muncul bersama isinya sering tidak terbaca pembaca layar. */}
        <StatusMessage>{galat}</StatusMessage>
        <Button
          size={size}
          className={cn("w-full bg-brand-gradient text-white hover:brightness-105")}
          onClick={() => handleEnroll(kode)}
          pending={pending}
          pendingLabel={t.courseDetail.enrollPending}
          disabled={kode.trim() === ""}
        >
          {t.enroll.join}
        </Button>
      </div>
    )
  }

  return (
    <Button
      size={size}
      className={cn("bg-brand-gradient text-white hover:brightness-105", className)}
      onClick={() => handleEnroll()}
      pending={pending}
      pendingLabel={t.courseDetail.enrollPending}
    >
      {t.enroll.join}
    </Button>
  )
}
