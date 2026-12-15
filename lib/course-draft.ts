import { z } from "zod"

import { normalizeCourseCertificateSettings } from "@/lib/certificate-settings"
import type { LessonContentType, QuizMeasureKind } from "@/lib/courses"
import type {
  AdminCourseDetail,
  AdminQuiz,
  AuthorableQuestionType,
  CourseCertificateSettings,
} from "@/lib/courses-admin"

/**
 * Client-authored draft of a course, held in CourseDraftContext and diffed
 * against a fresh server snapshot on Save (see saveCourseDraft in
 * lib/courses-admin.ts). Ordering is carried by array index -- `position` is
 * deliberately absent from every draft type, and the save layer assigns
 * position = index. This replaces the old nextPosition() read-then-insert
 * and makes reorder a pure array splice.
 */

export type DraftOption = {
  id: string
  text: string
  is_correct: boolean
}

// No `points`: points are derived from `type` (see QUESTION_TYPE_POINTS in
// lib/courses.ts) rather than authored -- the save layer assigns them.
export type DraftQuestion = {
  id: string
  type: AuthorableQuestionType
  prompt: string
  allow_multiple: boolean
  case_sensitive: boolean
  /** Shown to the learner after they submit, next to their result. */
  explanation: string
  /**
   * Modul yang diukur soal ini. Hanya dipakai di kuis ukur; null untuk kuis
   * biasa. Inilah yang membuat layar Perkembangan bisa menjawab "modul mana
   * yang naik" dan bukan sekadar "nilainya naik".
   */
  measured_section_id: string | null
  options: DraftOption[]
}

// No `title`: ensureQuiz copied the lesson's title at creation time and no UI
// ever edits it separately -- the save layer derives it from the lesson title.
export type DraftQuiz = {
  id: string
  pass_score: number
  max_attempts: number | null
  shuffle: boolean
  /**
   * Berapa soal ditarik acak tiap percobaan. NULL = tampilkan semuanya.
   * Soal yang ditarik dipilih basis data saat percobaan dibuat, bukan di sini.
   */
  draw_count: number | null
  is_assessment: boolean
  /**
   * null = kuis biasa, dan itu nilai bawaan setiap kuis yang sudah ada.
   * pretest/posttest membuat kuis ini MENGUKUR: tidak masuk nilai akhir,
   * tidak menjadi syarat sertifikat, dan tuntas begitu dikirim.
   */
  measure_kind: QuizMeasureKind | null
  // No `weight`: a quiz's weight in the final course grade is derived from
  // is_assessment (see quizGradeWeight in lib/course-grade.ts), not authored.
  questions: DraftQuestion[]
}

export type DraftResource = {
  id: string
  title: string
  file_url: string
  type: string | null
}

export type DraftLesson = {
  id: string
  title: string
  content_type: LessonContentType
  video_url: string | null
  content: string | null
  /** Transkrip teks untuk pelajaran video/slide (WCAG 1.2.2). */
  transcript: string | null
  duration_seconds: number | null
  resources: DraftResource[]
  quiz: DraftQuiz | null
}

export type DraftSection = {
  id: string
  title: string
  lessons: DraftLesson[]
}

export type CourseDraft = {
  title: string
  description: string
  requirementsText: string
  audienceText: string
  thumbnail_url: string
  level: string
  /** id kategori, "" berarti belum dipilih. */
  categoryId: string
  // Derived from price, not a courses column: price > 0 => "paid".
  enrollmentMode: "free" | "paid"
  price: number
  isPrivate: boolean
  /**
   * Kode yang harus diketik peserta untuk mendaftar. Kosong = bebas.
   *
   * Keadaan ketiga di antara "publik bebas" dan "privat": kursusnya tetap
   * terlihat di katalog, hanya pendaftarannya yang dikunci. Pagarnya di
   * basis data (`gabung_dengan_kode`), bukan di layar ini.
   */
  kodeEnrol: string
  /** Tautan produk Lynk.id untuk tombol Beli. Kosong = tombol tidak muncul. */
  linkBeli: string
  // Minimum weighted final course grade for certificate eligibility.
  passingGrade: number
  // A real courses column, previously written outside the form by
  // setRequirePrerequisites -- folded into the same batch save now.
  requirePrerequisites: boolean
  /** true = peserta harus menyelesaikan pelajaran berurutan. */
  sequential: boolean
  prerequisiteIds: string[]
  // null = no course_certificate_settings row yet.
  certificate: CourseCertificateSettings | null
  instructorId: string | null
  sections: DraftSection[]
}

export function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  // crypto.randomUUID() is only defined in a secure context (e.g. not
  // http://192.168.x.x:3000 when testing over LAN) -- fall back rather than
  // crash the editor.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === "x" ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function linesToArray(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
}

function arrayToLines(items: string[]): string {
  return items.join("\n")
}

export function stripEmptyHtml(html: string): string | null {
  return html.replace(/<[^>]*>/g, "").trim() ? html : null
}

/**
 * The single mapper from server state to draft state. Field-by-field, not a
 * spread of DB rows, so key order (and therefore serializeDraft output) is
 * stable and no stray column (created_at, position, ...) leaks into the draft.
 */
/**
 * Counts lessons/questions present in `baseline` but missing from `draft` --
 * i.e. what a Save would actually delete from the database. Deleting used to
 * be one explicit click (with its own confirm dialog) per item; under the
 * draft model, many such deletes can land on a single Save, so the Save flow
 * shows this summary before writing (see CourseFormShell).
 */
export function countDestructiveChanges(
  draft: CourseDraft,
  baseline: CourseDraft
): { lessons: number; questions: number } {
  const draftLessonIds = new Set(draft.sections.flatMap((s) => s.lessons.map((l) => l.id)))
  const draftQuestionIds = new Set(
    draft.sections.flatMap((s) => s.lessons.flatMap((l) => l.quiz?.questions.map((q) => q.id) ?? []))
  )
  const baselineLessons = baseline.sections.flatMap((s) => s.lessons)
  const baselineQuestions = baselineLessons.flatMap((l) => l.quiz?.questions ?? [])

  return {
    lessons: baselineLessons.filter((l) => !draftLessonIds.has(l.id)).length,
    questions: baselineQuestions.filter((q) => !draftQuestionIds.has(q.id)).length,
  }
}

/**
 * A quiz question that can't be graded as authored. Deliberately NOT expressed
 * as a zod .superRefine on questionSchema: CourseFormShell flattens zod issues
 * to issue.path[0], so a sections[i].lessons[j].quiz.questions[k] path would
 * collapse to the key "sections" and render nowhere. A separate pass keeps the
 * message locatable (which lesson, which question number).
 */
export type QuizIssue = {
  lessonId: string
  questionId: string
  questionIndex: number
  lessonTitle: string
  message: string
}

function hasText(html: string): boolean {
  return html.replace(/<[^>]*>/g, "").trim().length > 0
}

/**
 * Semantic validation of every quiz in a draft. The rules mirror what
 * public.grade_attempt() actually does: an MC/TF question with no is_correct
 * option is marked WRONG for every learner while still counting its points in
 * the denominator, so saving one is never intentional.
 *
 * A quiz is either a normal quiz (auto-graded only, always resolves to an
 * immediate score) or a study case (exactly one essay/file_upload question,
 * always manually graded) -- never a mix. That split is what lets
 * grade_attempt()'s pending_review path stay a pure legacy/backstop branch
 * for new content: short_answer with no accepted answers used to be the
 * documented route into manual grading inside a normal quiz (see
 * isManuallyGraded in lib/grading-server.ts) but is now an error here, and a
 * normal quiz can no longer contain essay/file_upload at all -- QuizEditor's
 * "Add Question" picker doesn't offer them; only "Add Study Case" does.
 *
 * Shared by CourseFormShell (blocks Save) and saveCourseDraft (backstop
 * against a stale client), so the two can't drift.
 */
export function validateQuizzes(draft: CourseDraft): QuizIssue[] {
  const issues: QuizIssue[] = []

  /*
   * Satu pretest dan satu posttest per kursus. Basis data juga menegakkannya
   * (trigger jaga_satu_kuis_ukur), dan itu yang sebenarnya menjaga; yang di
   * sini supaya penyusun tahu sebelum menekan Simpan, bukan sesudah lewat
   * pesan Postgres berbahasa Inggris.
   */
  const ukurTerpakai = new Map<QuizMeasureKind, number>()
  for (const section of draft.sections) {
    for (const lesson of section.lessons) {
      const jenis = lesson.quiz?.measure_kind
      if (jenis) ukurTerpakai.set(jenis, (ukurTerpakai.get(jenis) ?? 0) + 1)
    }
  }

  for (const section of draft.sections) {
    for (const lesson of section.lessons) {
      const lessonTitle = lesson.title.trim() || "Pelajaran tanpa judul"
      const quiz = lesson.quiz
      if (!quiz) continue

      if (quiz.measure_kind !== null) {
        const tambahKuis = (message: string) =>
          issues.push({
            lessonId: lesson.id,
            questionId: quiz.questions[0]?.id ?? quiz.id,
            questionIndex: 0,
            lessonTitle,
            message,
          })
        if (quiz.is_assessment) {
          tambahKuis("Pretest dan posttest tidak boleh berupa studi kasus.")
        }
        if ((ukurTerpakai.get(quiz.measure_kind) ?? 0) > 1) {
          tambahKuis(
            quiz.measure_kind === "pretest"
              ? "Kursus ini punya lebih dari satu pretest. Sisakan satu."
              : "Kursus ini punya lebih dari satu posttest. Sisakan satu."
          )
        }
      }

      quiz.questions.forEach((question, index) => {
        const add = (message: string) =>
          issues.push({
            lessonId: lesson.id,
            questionId: question.id,
            questionIndex: index,
            lessonTitle,
            message,
          })

        if (!hasText(question.prompt)) {
          add("Soal ini belum memiliki pertanyaan.")
          return
        }

        const isEssay = question.type === "essay" || question.type === "file_upload"

        if (quiz.is_assessment) {
          if (index > 0) {
            add("Studi kasus hanya boleh berisi satu soal.")
          } else if (!isEssay) {
            add("Studi kasus harus berupa soal esai atau unggah berkas.")
          }
          return
        }

        if (isEssay) {
          add("Soal esai hanya untuk studi kasus, bukan kuis biasa.")
          return
        }

        /*
         * Setiap soal kuis ukur harus menunjuk satu modul.
         *
         * Tanpa ini, pretest hanya menghasilkan satu angka, dan layar
         * Perkembangan tidak bisa menjawab pertanyaan yang membuatnya ada:
         * modul mana yang naik dan modul mana yang tidak. Ditegakkan saat
         * menyimpan, bukan dibiarkan lalu ditampilkan sebagai layar kosong
         * yang terlihat rusak berbulan-bulan kemudian.
         */
        if (quiz.measure_kind !== null && !question.measured_section_id) {
          add("Soal di pretest atau posttest harus menunjuk modul yang diukurnya.")
          return
        }

        const correct = question.options.filter((o) => o.is_correct)

        if (question.type === "multiple_choice") {
          if (question.options.length < 2) {
            add("Pilihan ganda memerlukan minimal dua pilihan.")
          } else if (question.options.some((o) => !o.text.trim())) {
            add("Setiap pilihan harus berisi teks.")
          } else if (correct.length === 0) {
            add("Belum ada jawaban benar yang dipilih.")
          }
        } else if (question.type === "true_false" && correct.length === 0) {
          add("Belum ada jawaban benar yang dipilih.")
        } else if (question.type === "short_answer" && correct.length === 0) {
          add("Isian singkat memerlukan minimal satu jawaban yang diterima.")
        }
      })
    }
  }

  return issues
}

/** First issue phrased for a toast, e.g. `Soal 2 di "Intro": Belum ada jawaban benar yang dipilih.` */
export function describeQuizIssue(issue: QuizIssue): string {
  return `Soal ${issue.questionIndex + 1} di "${issue.lessonTitle}": ${issue.message}`
}

export function draftFromDetail(course: AdminCourseDetail): CourseDraft {
  return {
    title: course.title,
    description: course.description ?? "",
    requirementsText: arrayToLines(course.requirements ?? []),
    audienceText: arrayToLines(course.who_for ?? []),
    thumbnail_url: course.thumbnail_url ?? "",
    level: course.level ?? "",
    categoryId: course.category_id ?? "",
    enrollmentMode: course.price > 0 ? "paid" : "free",
    price: course.price ?? 0,
    isPrivate: course.is_private,
    kodeEnrol: course.kode_enrol ?? "",
    linkBeli: course.link_beli ?? "",
    passingGrade: course.passing_grade,
    requirePrerequisites: course.require_prerequisites,
    sequential: course.sequential ?? false,
    prerequisiteIds: course.prerequisites.map((p) => p.id),
    // Dilengkapi lewat satu fungsi, bukan ruas per ruas: ruas sertifikat baru
    // yang kolomnya belum ada di basis data akan datang sebagai `undefined`,
    // dan itu sudah dua kali membuat seluruh draf gagal divalidasi.
    certificate: normalizeCourseCertificateSettings(course.certificate_settings),
    instructorId: course.instructor?.id ?? null,
    sections: course.sections.map((section) => ({
      id: section.id,
      title: section.title,
      lessons: section.lessons.map((lesson) => {
        // lib/courses.ts's client-safe Quiz/Question/QuestionOption types
        // omit is_correct (an RLS tradeoff for the public quiz-taking path),
        // but getCourseDetailForAdmin's rows have it at runtime -- same cast
        // LessonsTab.tsx uses to reach the admin-only shape.
        const quiz = lesson.quiz as AdminQuiz | null
        return {
          id: lesson.id,
          title: lesson.title,
          content_type: lesson.content_type,
          video_url: lesson.video_url,
          content: lesson.content,
          transcript: lesson.transcript ?? null,
          duration_seconds: lesson.duration_seconds,
          resources: lesson.resources.map((r) => ({
            id: r.id,
            title: r.title,
            file_url: r.file_url,
            type: r.type,
          })),
          quiz: quiz
            ? {
                id: quiz.id,
                pass_score: quiz.pass_score,
                max_attempts: quiz.max_attempts,
                shuffle: quiz.shuffle,
                draw_count: quiz.draw_count ?? null,
                is_assessment: quiz.is_assessment,
                measure_kind: quiz.measure_kind ?? null,
                questions: quiz.questions.map((q) => ({
                  id: q.id,
                  type: q.type as AuthorableQuestionType,
                  prompt: q.prompt,
                  allow_multiple: q.allow_multiple,
                  case_sensitive: q.case_sensitive,
                  explanation: q.explanation ?? "",
                  measured_section_id: q.measured_section_id ?? null,
                  options: q.options.map((o) => ({
                    id: o.id,
                    text: o.text,
                    is_correct: o.is_correct,
                  })),
                })),
              }
            : null,
        }
      }),
    })),
  }
}

/**
 * Stable JSON serialization used for BOTH dirty-checking (draft vs baseline)
 * and localStorage autosave. Field order is guaranteed by draftFromDetail /
 * the reducer building object literals the same way every time.
 */
export function serializeDraft(draft: CourseDraft): string {
  return JSON.stringify(draft)
}

const optionSchema = z.object({
  id: z.string().uuid(),
  text: z.string().max(2000),
  is_correct: z.boolean(),
})

const authorableQuestionType = z.enum([
  "multiple_choice",
  "true_false",
  "short_answer",
  "essay",
  "file_upload",
])

const questionSchema = z.object({
  id: z.string().uuid(),
  type: authorableQuestionType,
  prompt: z.string().max(50_000),
  allow_multiple: z.boolean(),
  case_sensitive: z.boolean(),
  // .default("") so a v1 draft restored from localStorage still parses.
  explanation: z.string().max(5000).default(""),
  // .nullish().default(null) karena alasan yang sama dengan `explanation`:
  // draf yang tersimpan di localStorage sebelum kolom ini ada harus tetap
  // bisa diparse, bukan dibuang diam-diam.
  measured_section_id: z.string().uuid().nullish().transform((v) => v ?? null),
  options: z.array(optionSchema).max(50),
})

const quizSchema = z.object({
  id: z.string().uuid(),
  pass_score: z.number().min(0).max(100),
  max_attempts: z.number().min(1).nullable(),
  shuffle: z.boolean(),
  draw_count: z.number().int().min(1).nullish().transform((v) => v ?? null),
  is_assessment: z.boolean(),
  measure_kind: z.enum(["pretest", "posttest"]).nullish().transform((v) => v ?? null),
  questions: z.array(questionSchema).max(200),
})

const resourceSchema = z.object({
  id: z.string().uuid(),
  title: z.string().max(500),
  file_url: z.string().max(2000),
  type: z.string().max(50).nullable(),
})

/**
 * Daftar jenis pelajaran untuk zod, diturunkan dari `LessonContentType`.
 *
 * Ditulis sebagai `Record<LessonContentType, true>` lebih dulu, BUKAN sebagai
 * larik literal. Larik literal adalah daftar runtime yang TypeScript tidak
 * bisa periksa kelengkapannya: saat `interactive` ditambahkan, delapan peta
 * `Record<LessonContentType, …>` menolak kompilasi sampai diisi, sedangkan
 * baris ini diam saja. Akibatnya kursus berisi pelajaran interaktif gagal
 * disimpan dari penyunting dengan pesan "Pilihannya tidak dikenali", jauh dari
 * sebabnya.
 *
 * Dengan bentuk Record, jenis ke-sepuluh akan menolak kompilasi di sini juga.
 */
const SEMUA_JENIS: Record<LessonContentType, true> = {
  video: true,
  text: true,
  quiz: true,
  mixed: true,
  ppt: true,
  interactive: true,
}

const lessonContentType = z.enum(
  Object.keys(SEMUA_JENIS) as [LessonContentType, ...LessonContentType[]]
)

const lessonSchema = z.object({
  id: z.string().uuid(),
  title: z.string().max(500),
  content_type: lessonContentType,
  video_url: z.string().max(2000).nullable(),
  content: z.string().max(500_000).nullable(),
  // Default agar draf lama di localStorage (ditulis sebelum kolom ini ada)
  // tetap bisa diparse, pola yang sama dipakai `explanation`.
  transcript: z.string().max(200_000).nullable().default(null),
  duration_seconds: z.number().min(0).nullable(),
  resources: z.array(resourceSchema).max(100),
  quiz: quizSchema.nullable(),
})

const sectionSchema = z.object({
  id: z.string().uuid(),
  title: z.string().max(500),
  lessons: z.array(lessonSchema).max(500),
})

const certificateTypeSchema = z.enum(["completion", "participation", "achievement", "custom"])

const certificateSettingsSchema = z.object({
  enabled: z.boolean(),
  template_url: z.string().max(2000).nullable(),
  // Boleh NULL: itulah cara kursus menyatakan "ikut pengaturan utama".
  // Tanpa .nullable() di sini, memilih warisan membuat seluruh draf gagal
  // divalidasi dan tombol Simpan diam saja.
  certificate_type: certificateTypeSchema.nullable(),
  custom_title: z.string().max(500).nullable(),
  description: z.string().max(5000).nullable(),
  signature_url: z.string().max(2000).nullable(),
  signer_name: z.string().max(500).nullable(),
  signer_title: z.string().max(500).nullable(),
  additional_text: z.string().max(5000).nullable(),
  /**
   * `.nullish()`, bukan `.nullable()`. Kolomnya baru ada setelah migrasi
   * certificate_defaults dijalankan, jadi baris pengaturan yang sudah ada
   * mengembalikan `undefined` -- dan skema yang mewajibkan nilainya membuat
   * SETIAP kursus yang punya baris sertifikat gagal disimpan, dengan pesan
   * yang menunjuk sertifikat padahal penyusunnya sedang menyunting hal lain.
   */
  layout: z.enum(["klasik", "modern", "formal"]).nullish().transform((v) => v ?? null),
})

export const courseDraftSchema = z.object({
  title: z.string().trim().min(1, "Judul wajib diisi").max(500),
  description: z.string().trim().max(20_000),
  requirementsText: z.string().trim().max(20_000),
  audienceText: z.string().trim().max(20_000),
  thumbnail_url: z.string().trim().max(2000),
  level: z.string().trim().max(100),
  categoryId: z.string().trim().max(64),
  enrollmentMode: z.enum(["free", "paid"]),
  price: z.number().min(0, "Harga tidak boleh negatif"),
  isPrivate: z.boolean(),
  // Panjang minimumnya ditegakkan di basis data juga (constraint
  // courses_kode_enrol_panjang); di sini supaya penyusun tahu sebelum simpan.
  kodeEnrol: z
    .string()
    .refine((v) => v.trim() === "" || v.trim().length >= 6, "Kode minimal 6 karakter")
    .default(""),
  /*
   * https saja, sama dengan constraint courses_link_beli_https.
   *
   * Diperiksa di sini supaya penyusun tahu sebelum menyimpan, dan di basis
   * data supaya jalur apa pun tunduk pada aturan sama. Tombol beli yang
   * mengantar orang ke halaman tanpa enkripsi, lalu meminta mereka membayar
   * di sana, bukan hal yang boleh kita pasang sendiri.
   */
  linkBeli: z
    .string()
    .trim()
    .max(2000)
    .refine(
      (v) => v === "" || /^https:\/\/\S+$/.test(v),
      "Tautan harus diawali https://"
    )
    .default(""),
  passingGrade: z.number().int().min(0).max(100),
  requirePrerequisites: z.boolean(),
  sequential: z.boolean(),
  prerequisiteIds: z.array(z.string().uuid()).max(50),
  certificate: certificateSettingsSchema.nullable(),
  instructorId: z.string().uuid().nullable(),
  sections: z.array(sectionSchema).max(200),
})

export type CourseFormValues = Pick<
  CourseDraft,
  | "title"
  | "description"
  | "requirementsText"
  | "audienceText"
  | "thumbnail_url"
  | "level"
  | "categoryId"
  | "enrollmentMode"
  | "price"
  | "isPrivate"
  | "kodeEnrol"
  | "linkBeli"
>
