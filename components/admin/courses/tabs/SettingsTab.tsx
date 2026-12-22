"use client"

import { useState } from "react"
import { TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { Category, Instructor } from "@/lib/courses"
import type { CoursePrerequisite } from "@/lib/courses-admin"
import { InstructorPicker } from "../InstructorPicker"
import { CategoryPicker } from "../CategoryPicker"
import { VoucherPanel } from "../VoucherPanel"
import type { Voucher } from "@/lib/vouchers"
import { PrerequisitesSettings } from "./PrerequisitesSettings"
import { SequenceSettings } from "./SequenceSettings"
import { CertificateSettings } from "./CertificateSettings"
import type { CertificateDefaults } from "@/lib/certificate-settings"
import { useCourseDraft } from "../CourseDraftContext"
import { useI18n } from "@/components/i18n/LocaleProvider"

const LEVELS = ["beginner", "intermediate", "advanced"] as const

/**
 * Tiga cara masuk, dipilih satu.
 *
 * Bukan nilai yang disimpan: keadaannya DIBACA dari data yang ada -- ada
 * baris voucher berarti "sekali pakai", ada kode bersama berarti "bersama".
 * Menyimpan pilihan mode sebagai kolom tersendiri akan melahirkan keadaan
 * keempat yang tidak mungkin: mode "tanpa kode" pada kursus yang kodenya
 * masih ada, dan dua sumber kebenaran yang bisa berselisih.
 */
type ModePendaftaran = "tanpa" | "bersama" | "voucher"

export function SettingsTab({
  courseId,
  vouchers,
  status,
  instructors,
  categories,
  availableCoursesForPrerequisites,
  certificateDefaults,
  certificateDefaultsReady,
}: {
  courseId: string
  vouchers: Voucher[]
  /** Last-saved status -- `private` and `draft` are independent, and a private
   *  DRAFT is invisible even to invited learners (can_read_course requires
   *  published), which is easy to mistake for the feature being broken. */
  status: "draft" | "published"
  instructors: Instructor[]
  categories: Category[]
  availableCoursesForPrerequisites: CoursePrerequisite[]
  certificateDefaults: CertificateDefaults
  certificateDefaultsReady: boolean
}) {
  const { draft, dispatch } = useCourseDraft()
  const { t } = useI18n()

  const LEVEL_LABEL: Record<string, string> = {
    beginner: t.editor.levelBeginner,
    intermediate: t.editor.levelIntermediate,
    advanced: t.editor.levelAdvanced,
  }

  function setField<
    K extends "level" | "isPrivate" | "enrollmentMode" | "price" | "kodeEnrol" | "linkBeli",
  >(key: K, value: (typeof draft)[K]) {
    dispatch({ type: "setField", patch: { [key]: value } })
  }

  const [mode, setMode] = useState<ModePendaftaran>(
    vouchers.length > 0 ? "voucher" : draft.kodeEnrol.trim() !== "" ? "bersama" : "tanpa"
  )

  /*
   * Mengganti pilihan TIDAK menghapus apa pun.
   *
   * Versi pertama mengosongkan `kodeEnrol` begitu pilihannya bergeser keluar
   * dari "bersama", dan simpan berikutnya menghapus baris kodenya. Satu klik
   * pada sebuah radio -- gerakan yang orang lakukan hanya untuk MELIHAT
   * pilihan lain -- menghancurkan kode yang sedang dipakai, tanpa satu kata
   * peringatan pun. Lebih buruk: catatan "kode bersama masih tersimpan" di
   * bawah tidak pernah bisa muncul, karena ruasnya sudah dikosongkan sebelum
   * syaratnya diperiksa. Terjadi sungguhan pada kelas "Peta Beasiswa 2027":
   * kodenya lenyap dan kelasnya terbuka bebas sampai ada yang menyadarinya.
   *
   * Kini pilihan hanya mengganti yang tampak. Yang menghapus kode adalah
   * tombol yang berbunyi "Hapus kode bersama", ditekan dengan sengaja.
   */
  function gantiMode(baru: ModePendaftaran) {
    setMode(baru)
  }

  const MODE: { nilai: ModePendaftaran; judul: string; isi: string }[] = [
    { nilai: "tanpa", judul: t.editor.enrolModeNone, isi: t.editor.enrolModeNoneDesc },
    { nilai: "bersama", judul: t.editor.enrolModeShared, isi: t.editor.enrolModeSharedDesc },
    { nilai: "voucher", judul: t.editor.enrolModeVoucher, isi: t.editor.enrolModeVoucherDesc },
  ]

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h3 className="text-xl font-bold">{t.editor.basicSettings}</h3>
        <div className="space-y-1.5">
          <Label htmlFor="level">{t.editor.level}</Label>
          <Select
            items={LEVELS.map((level) => ({ value: level, label: LEVEL_LABEL[level] ?? level }))}
            value={draft.level || undefined}
            onValueChange={(value) => setField("level", value ?? "")}
          >
            <SelectTrigger id="level" className="w-full">
              <SelectValue placeholder={t.editor.pickLevel} />
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((level) => (
                <SelectItem key={level} value={level}>
                  {LEVEL_LABEL[level] ?? level}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <CategoryPicker categories={categories} />
      </section>

      <section className="space-y-3">
        <h3 className="text-xl font-bold">{t.editor.enrollmentSettings}</h3>
        <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
          <div>
            <Label htmlFor="isPrivate" className="text-sm font-medium">
              {t.editor.privateCourse}
            </Label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t.editor.privateDesc}
            </p>
          </div>
          <Switch
            id="isPrivate"
            checked={draft.isPrivate}
            onCheckedChange={(checked) => setField("isPrivate", checked)}
          />
        </div>
        {draft.isPrivate && status === "draft" && (
          <div className="flex items-start gap-2 rounded-lg border border-pill-border bg-draft-background p-3 text-xs">
            <TriangleAlert className="mt-px size-4 shrink-0 text-destructive" />
            <p>
              <span className="font-medium">{t.editor.draftWarnTitle}</span> {t.editor.draftWarnRest}
            </p>
          </div>
        )}
        {draft.isPrivate && (
          <p className="text-xs text-muted-foreground">
            {t.editor.privateNote}
          </p>
        )}

        {/*
          Keadaan ketiga di antara publik bebas dan privat: kursusnya tetap
          terlihat di katalog, hanya pendaftarannya yang dikunci. Disembunyikan
          saat privat, karena kursus privat sudah tidak bisa didaftar sendiri --
          dua kunci untuk satu pintu hanya membingungkan.
        */}
        {!draft.isPrivate && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <p className="text-sm font-medium">{t.editor.enrolModeTitle}</p>
            <RadioGroup
              value={mode}
              onValueChange={(value) => gantiMode(value as ModePendaftaran)}
              className="gap-2"
            >
              {MODE.map(({ nilai, judul, isi }) => (
                <label key={nilai} className="flex items-start gap-2.5 rounded-lg border border-border p-3">
                  <RadioGroupItem value={nilai} className="mt-0.5" />
                  <span>
                    <span className="block text-sm font-medium">{judul}</span>
                    <span className="block text-xs text-muted-foreground">{isi}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>

            {mode === "bersama" && (
              <div className="space-y-1.5">
                <Label htmlFor="kodeEnrol" className="text-sm font-medium">
                  {t.editor.enrolCodeLabel}
                </Label>
                <p className="text-xs text-muted-foreground">{t.editor.enrolCodeDesc}</p>
                <Input
                  id="kodeEnrol"
                  value={draft.kodeEnrol}
                  placeholder={t.editor.enrolCodePlaceholder}
                  onChange={(e) => setField("kodeEnrol", e.target.value)}
                />
                {draft.kodeEnrol.trim() !== "" && (
                  <p className="text-xs text-muted-foreground">{t.editor.enrolCodeActive}</p>
                )}
              </div>
            )}

            {mode === "voucher" && <VoucherPanel courseId={courseId} awal={vouchers} />}

            {/*
              Berpindah mode tidak menghapus apa pun, dan itu dikatakan terus
              terang. Kode yang masih tersimpan tetap MENGUNCI kursus ini;
              layar yang diam soal itu membuat penyusun mengira pintunya sudah
              terbuka padahal belum -- dan sebaliknya.
            */}
            {mode !== "bersama" && draft.kodeEnrol.trim() !== "" && (
              <div className="flex items-start gap-2 rounded-lg border border-pill-border bg-draft-background p-3 text-xs">
                <TriangleAlert className="mt-px size-4 shrink-0 text-destructive" aria-hidden />
                <div className="min-w-0 space-y-2">
                  <p>{t.editor.voucherSharedLeft}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setField("kodeEnrol", "")}
                  >
                    {t.editor.sharedRemove}
                  </Button>
                </div>
              </div>
            )}
            {mode !== "voucher" && vouchers.length > 0 && (
              <p className="text-xs text-muted-foreground">{t.editor.voucherStillActive}</p>
            )}
          </div>
        )}
        <RadioGroup
          value={draft.enrollmentMode}
          onValueChange={(value) => setField("enrollmentMode", value as "free" | "paid")}
          className="gap-3"
        >
          <label className="flex items-start gap-2.5 rounded-lg border border-border p-3">
            <RadioGroupItem value="free" className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{t.admin.filterPublic}</span>
              <span className="block text-xs text-muted-foreground">
                {t.editor.publicDesc}
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 rounded-lg border border-border p-3">
            <RadioGroupItem value="paid" className="mt-0.5" />
            <span>
              <span className="block text-sm font-medium">{t.admin.filterPaid}</span>
              <span className="block text-xs text-muted-foreground">
                {t.editor.paidDesc}
              </span>
            </span>
          </label>
        </RadioGroup>
        {draft.enrollmentMode === "paid" && (
          <div className="space-y-1.5">
            <Label htmlFor="price">{t.editor.priceLabel}</Label>
            <Input
              id="price"
              type="number"
              min={0}
              step={1000}
              value={draft.price}
              onChange={(e) => setField("price", Number(e.target.value) || 0)}
              placeholder={t.editor.pricePh}
            />
          </div>
        )}
        {draft.enrollmentMode === "paid" && (
          <div className="space-y-1.5">
            <Label htmlFor="linkBeli">{t.editor.buyLinkLabel}</Label>
            <p className="text-xs text-muted-foreground">{t.editor.buyLinkDesc}</p>
            <Input
              id="linkBeli"
              type="url"
              inputMode="url"
              value={draft.linkBeli}
              onChange={(e) => setField("linkBeli", e.target.value)}
              placeholder={t.editor.buyLinkPlaceholder}
            />
            {draft.linkBeli.trim() === "" && (
              <p className="text-xs text-muted-foreground">{t.editor.buyLinkNote}</p>
            )}
          </div>
        )}
      </section>

      <SequenceSettings />

      <PrerequisitesSettings availableCourses={availableCoursesForPrerequisites} />

      <CertificateSettings defaults={certificateDefaults} ready={certificateDefaultsReady} />

      <section className="space-y-3">
        <h3 className="text-xl font-bold">{t.editor.instructorSettings}</h3>
        <InstructorPicker instructors={instructors} />
      </section>
    </div>
  )
}
