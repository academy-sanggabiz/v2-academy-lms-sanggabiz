import { listCategories } from "@/lib/categories-server"
import { notFound } from "next/navigation"

import {
  countCourseEnrollments,
  getCourseDetailForAdmin,
  listCoursesForPrerequisitePicker,
  listInstructors,
} from "@/lib/courses-admin"
import { getCourseRoster } from "@/lib/learners-admin"
import { listVouchers } from "@/lib/vouchers-admin"
import { parseListParams, type RawSearchParams } from "@/lib/pagination"
import { CourseFormShell } from "@/components/admin/courses/CourseFormShell"
import { aiAktif } from "@/lib/ai/client"
import { certificateDefaultsReady, getCertificateDefaults } from "@/lib/certificate-defaults-server"

export default async function EditCoursePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<RawSearchParams & { new?: string; impor?: string }>
}) {
  const [{ id }, raw] = await Promise.all([params, searchParams])
  const rosterParams = parseListParams<Record<string, never>>(raw, {
    prefix: "roster",
    sortable: ["enrolled_at"],
    defaultSort: "enrolled_at",
    defaultDir: "desc",
  })
  // Keempatnya tetap berjalan bersamaan, tetapi hanya `course` yang ditunggu:
  // ia satu-satunya yang dibutuhkan untuk menampilkan editor. Instruktur,
  // prasyarat, dan daftar peserta hanya dipakai tab Pengaturan dan Peserta,
  // jadi promise-nya dioper apa adanya dan diselesaikan di balik <Suspense> --
  // editor tidak lagi menunggu query paling lambat sebelum muncul.
  const instructorsPromise = listInstructors()
  const categoriesPromise = listCategories()
  const prerequisitesPromise = listCoursesForPrerequisitePicker(id)
  const rosterPromise = getCourseRoster(id, rosterParams)
  // Kode sekali pakai hanya dipakai tab Pengaturan, jadi ikut dioper sebagai
  // promise alih-alih ditunggu di sini.
  const vouchersPromise = listVouchers(id)
  // Kesiapan ikut dibaca supaya editor tidak menawarkan "Ikut Pengaturan
  // Utama" sebelum migrasinya dijalankan. Menawarkannya lebih dulu berarti
  // menulis NULL ke kolom yang masih not null -- gagal di basis data, dan
  // penyusun hanya melihat pesan galat umum tanpa tahu ruas mana.
  const certificateDefaultsPromise = getCertificateDefaults()
  const certificateReadyPromise = certificateDefaultsReady()

  const [course, learnerCount] = await Promise.all([
    getCourseDetailForAdmin(id),
    countCourseEnrollments(id),
  ])
  if (!course) notFound()

  return (
    <CourseFormShell
      course={course}
      instructorsPromise={instructorsPromise}
      categoriesPromise={categoriesPromise}
      prerequisitesPromise={prerequisitesPromise}
      rosterPromise={rosterPromise}
      vouchersPromise={vouchersPromise}
      certificateDefaultsPromise={certificateDefaultsPromise}
      certificateReadyPromise={certificateReadyPromise}
      learnerCount={learnerCount}
      // Diputuskan di server: tanpa kunci AI tombol "Susun dari SOP" tidak
      // dirender sama sekali, bukan dirender lalu gagal.
      aiAktif={aiAktif()}
      isNew={raw.new === "1"}
      openImport={raw.impor === "1"}
      openAi={raw.ai === "1"}
    />
  )
}
