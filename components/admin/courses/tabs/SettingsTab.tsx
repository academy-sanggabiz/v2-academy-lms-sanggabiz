"use client"

import { TriangleAlert } from "lucide-react"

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
import { PrerequisitesSettings } from "./PrerequisitesSettings"
import { SequenceSettings } from "./SequenceSettings"
import { CertificateSettings } from "./CertificateSettings"
import type { CertificateDefaults } from "@/lib/certificate-settings"
import { useCourseDraft } from "../CourseDraftContext"
import { useI18n } from "@/components/i18n/LocaleProvider"

const LEVELS = ["beginner", "intermediate", "advanced"] as const

export function SettingsTab({
  status,
  instructors,
  categories,
  availableCoursesForPrerequisites,
  certificateDefaults,
  certificateDefaultsReady,
}: {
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

  function setField<K extends "level" | "isPrivate" | "enrollmentMode" | "price" | "kodeEnrol">(
    key: K,
    value: (typeof draft)[K]
  ) {
    dispatch({ type: "setField", patch: { [key]: value } })
  }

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
          <div className="space-y-1.5 rounded-lg border border-border p-3">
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
