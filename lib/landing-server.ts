import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { dbErrorMessage } from "@/lib/db-error-message"
import { sanitizeRichText } from "@/lib/sanitize-content"
import { defaultBlocks, parseBlocks, type LandingBlock } from "@/lib/landing-blocks"
import { checkTheme, parseTheme, type LandingTheme } from "@/lib/landing-theme"
import type { LandingTestimonial, PlatformTotals } from "@/lib/landing"
export type { LandingTestimonial, PlatformTotals }
import {
  defaultFeaturedCourseIds,
  defaultFeatures,
  defaultHero,
  type Feature,
  type LandingContent,
} from "@/lib/landing"
import type { Locale } from "@/lib/i18n/config"
import type { Instructor } from "@/lib/courses"

type LandingContentRow = {
  blocks: unknown
  heading: string
  highlight_word: string
  subheading: string
  primary_cta_text: string
  primary_cta_href: string
  features: Feature[]
  featured_course_ids: string[]
}

/** Reads the single landing_content row, falling back to the built-in defaults. */
export async function getLandingContent(): Promise<LandingContent> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("landing_content")
    .select(
      "heading, highlight_word, subheading, primary_cta_text, primary_cta_href, features, featured_course_ids, blocks"
    )
    .eq("id", true)
    .maybeSingle<LandingContentRow>()

  if (error || !data) {
    return { hero: defaultHero, features: defaultFeatures, featuredCourseIds: defaultFeaturedCourseIds }
  }

  return {
    hero: {
      heading: data.heading,
      highlightWord: data.highlight_word,
      subheading: data.subheading,
      primaryCtaText: data.primary_cta_text,
      primaryCtaHref: data.primary_cta_href,
    },
    features: data.features?.length ? data.features : defaultFeatures,
    featuredCourseIds: data.featured_course_ids ?? defaultFeaturedCourseIds,
  }
}

/**
 * Blok halaman depan, berurutan.
 *
 * Jatuh ke susunan bawaan yang dibangun dari kolom lama bila `blocks` belum
 * terisi atau bentuknya tidak dikenali. Itu yang membuat peralihannya aman:
 * halaman depan tidak pernah kosong, dan mengosongkan `blocks` mengembalikan
 * tampilan lamanya.
 */
export async function getLandingBlocks(locale: Locale = "id"): Promise<LandingBlock[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("landing_content")
    .select("blocks, blocks_en")
    .eq("id", true)
    .maybeSingle<{ blocks: unknown; blocks_en: unknown }>()

  // Versi Inggris dipakai utuh bila ada; bila belum pernah disimpan,
  // pengunjung EN mendapat versi Indonesia -- halaman depan tidak boleh
  // kosong hanya karena terjemahannya belum ditulis.
  if (locale === "en") {
    const en = parseBlocks(data?.blocks_en)
    if (en) return en
  }

  const parsed = parseBlocks(data?.blocks)
  if (parsed) return parsed

  return defaultBlocks(await getLandingContent())
}

/**
 * Nomor WhatsApp pengelola, satu-satunya di sistem ini.
 *
 * Dibaca dari blok halaman depan, bukan dari setelan tersendiri. Satu nomor
 * dengan dua tempat pengaturan adalah cara tercepat punya dua nomor berbeda
 * di satu produk, dan nomor yang salah di halaman pembayaran berarti pembeli
 * yang menyerah.
 *
 * Blok yang DISEMBUNYIKAN tetap dibaca. Menyembunyikan tombol mengambang di
 * halaman depan adalah keputusan tampilan halaman itu; ia tidak berarti
 * nomornya tidak berlaku lagi. Yang membuat tautan ini hilang hanyalah
 * ketiadaan bloknya -- dan ketika itu terjadi, barisnya tidak muncul sama
 * sekali, bukan menjadi tautan rusak.
 */
export async function getKontakWhatsapp(): Promise<string | null> {
  const blocks = await getLandingBlocks("id")
  const wa = blocks.find((b) => b.type === "whatsapp")
  return wa && "number" in wa && wa.number.trim() ? wa.number : null
}

/** Apakah versi Inggris halaman depan sudah pernah disimpan. */
export async function hasEnglishLandingBlocks(): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("landing_content")
    .select("blocks_en")
    .eq("id", true)
    .maybeSingle<{ blocks_en: unknown }>()
  return parseBlocks(data?.blocks_en) !== null
}

/** Susunan blok versi Inggris apa adanya (null bila belum diterjemahkan). */
export async function getEnglishLandingBlocks(): Promise<LandingBlock[] | null> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("landing_content")
    .select("blocks_en")
    .eq("id", true)
    .maybeSingle<{ blocks_en: unknown }>()
  return parseBlocks(data?.blocks_en)
}

/**
 * Membersihkan setiap teks yang nanti dirender dengan
 * `dangerouslySetInnerHTML`.
 *
 * Dipanggil di TITIK SIMPAN, bukan saat render, dan berlaku untuk draf
 * maupun terbitan. Draf memang belum dilihat pengunjung, tetapi draf adalah
 * calon terbitan: membersihkannya hanya pada saat diterbitkan berarti
 * membiarkan muatan berbahaya hidup di basis data sampai saat itu, dan
 * mengandalkan satu jalur saja untuk membersihkannya.
 */
function bersihkanBlok(blocks: LandingBlock[]): LandingBlock[] {
  return blocks.map((block) => {
    switch (block.type) {
      case "hero":
        return { ...block, hero: { ...block.hero, subheading: sanitizeRichText(block.hero.subheading) } }
      case "features":
        return {
          ...block,
          features: block.features.map((f) => ({ ...f, description: sanitizeRichText(f.description) })),
        }
      case "faq":
        return {
          ...block,
          items: block.items.map((item) => ({ ...item, answer: sanitizeRichText(item.answer) })),
        }
      default:
        return block
    }
  })
}

/**
 * Menyimpan susunan blok LANGSUNG KE TERBITAN.
 *
 * Masih dipakai sebagai jalan pintas internal; alur pengelola sekarang
 * melewati draf (`saveLandingDraft` lalu `publishLandingDraft`).
 */
export async function saveLandingBlocks(
  blocks: LandingBlock[],
  locale: Locale = "id"
): Promise<{ ok: true } | { error: string }> {
  const clean = bersihkanBlok(blocks)
  const supabase = await createClient()
  const kolom = locale === "en" ? { blocks_en: clean } : { blocks: clean }
  // UPDATE, bukan upsert: baris tunggalnya sudah disemai migrasi, dan jalur
  // INSERT pada upsert memeriksa NOT NULL kolom lain (heading dkk.) SEBELUM
  // resolusi konflik -- jadi upsert tanpa kolom-kolom itu selalu gagal.
  const { error } = await supabase
    .from("landing_content")
    .update({ ...kolom, updated_at: new Date().toISOString() })
    .eq("id", true)

  if (error) {
    console.error("saveLandingBlocks failed:", error.message)
    return { error: dbErrorMessage(error.message) }
  }

  return { ok: true }
}

/**
 * Ulasan peserta untuk blok testimoni di halaman depan.
 *
 * Dibaca lewat klien service role karena halaman depan dilihat pengunjung
 * yang belum masuk, sementara `course_feedback` hanya terbaca pemiliknya dan
 * pengelola kursusnya. Yang dikembalikan sengaja dipangkas: **hanya nama
 * depan**, nilai, dan komentarnya -- tanpa id peserta, tanpa email, tanpa
 * judul kursus. Nama lengkap bersama judul kursus di halaman publik sudah
 * cukup untuk membuat seseorang bisa ditemukan, dan itu bukan yang disetujui
 * peserta saat menulis ulasan.
 */
export async function getLandingTestimonials(limit = 6): Promise<LandingTestimonial[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from("course_feedback")
    .select("id, rating, comment, learner:profiles(full_name)")
    .gte("rating", 4)
    .order("created_at", { ascending: false })
    .limit(limit)

  if (error) {
    console.error("getLandingTestimonials failed:", error.message)
    return []
  }

  return (data ?? []).map((row) => {
    const learner = Array.isArray(row.learner) ? row.learner[0] : row.learner
    const full = (learner as { full_name?: string } | null)?.full_name ?? ""
    return {
      id: row.id as string,
      firstName: full.trim().split(/\s+/)[0] || "Peserta",
      rating: row.rating as number,
      comment: row.comment as string,
    }
  })
}


/** Tema halaman depan; jatuh ke bawaan bila belum diatur atau gagal kontras. */
export async function getLandingTheme(): Promise<LandingTheme> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("landing_content")
    .select("theme")
    .eq("id", true)
    .maybeSingle<{ theme: unknown }>()

  return parseTheme(data?.theme)
}

/**
 * Menyimpan tema. Ditolak bila ada pasangan warna yang gagal ambang kontras --
 * dengan menyebutkan angkanya, bukan sekadar "tidak boleh". Pemeriksaan ini
 * ada di server, bukan hanya di layar, karena server action bisa dipanggil
 * langsung lewat jaringan.
 */
export async function saveLandingTheme(
  theme: LandingTheme
): Promise<{ ok: true } | { error: string }> {
  const check = checkTheme(theme)
  if (!check.ok) return { error: check.problems.join(". ") }

  // UPDATE, bukan upsert -- lihat catatan di saveLandingBlocks.
  const supabase = await createClient()
  const { error } = await supabase
    .from("landing_content")
    .update({ theme, updated_at: new Date().toISOString() })
    .eq("id", true)

  if (error) {
    console.error("saveLandingTheme failed:", error.message)
    return { error: dbErrorMessage(error.message) }
  }

  return { ok: true }
}


/**
 * Angka platform untuk pita statistik di halaman depan.
 *
 * Akun demo (@contoh.test) dikurangkan dari jumlah peserta. View
 * `public_platform_totals` memang sudah memisahkan hitungannya persis supaya
 * pemakainya bisa melakukan ini -- menampilkan angka gabungan di halaman
 * pemasaran berarti memamerkan akun uji sebagai peserta sungguhan.
 */
export async function getPlatformTotals(): Promise<PlatformTotals> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("public_platform_totals")
    .select("learner_count, demo_learner_count, course_count, enrollment_count")
    .maybeSingle<{
      learner_count: number
      demo_learner_count: number
      course_count: number
      enrollment_count: number
    }>()

  if (error || !data) {
    if (error) console.error("getPlatformTotals failed:", error.message)
    return { learners: 0, courses: 0, enrollments: 0 }
  }

  return {
    learners: Math.max(0, (data.learner_count ?? 0) - (data.demo_learner_count ?? 0)),
    courses: data.course_count ?? 0,
    enrollments: data.enrollment_count ?? 0,
  }
}

/**
 * Pengajar untuk blok "Pengajar kami" di halaman depan.
 *
 * Dibaca dengan klien anon, bukan lewat `listInstructors()` di
 * `lib/courses-admin.ts`: modul itu milik layar pengelola, dan halaman
 * publik yang menariknya ikut membawa seluruh isinya ke jalur render
 * publik. Policy `instructors are readable` memang sudah mengizinkan anon,
 * jadi tidak ada yang perlu dilonggarkan.
 */
export async function listPublicInstructors(limit = 12): Promise<Instructor[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from("instructors")
    .select("id, name, title, bio, avatar_url")
    .order("name")
    .limit(limit)

  if (error) {
    console.error("listPublicInstructors failed:", error.message)
    return []
  }
  return (data ?? []) as Instructor[]
}

/* ------------------------------------------------------------------ *
 * Draf halaman depan
 *
 * Pemisahan "simpan" dari "terbitkan". Kolom `blocks`/`blocks_en`/`theme`
 * tetap satu-satunya yang dibaca halaman depan; kembarannya yang berakhiran
 * `_draft` hanya dibaca penyunting. Halaman publik tidak tahu-menahu soal
 * draf, dan memang tidak perlu.
 * ------------------------------------------------------------------ */

export type LandingDraft = {
  blocks: LandingBlock[]
  /** null berarti versi Inggris belum pernah ditulis, bukan "kosong". */
  blocksEn: LandingBlock[] | null
  theme: LandingTheme
  /** Ada perubahan tersimpan yang belum dilihat pengunjung. */
  adaDraf: boolean
  draftUpdatedAt: string | null
}

/**
 * Keadaan yang dibuka penyunting: draf bila ada, terbitan bila tidak.
 *
 * Dibaca sekali untuk semuanya, bukan sekali per kolom. Tiga kueri terpisah
 * bisa jatuh di antara dua penyimpanan dan memberi penyunting campuran draf
 * lama dengan terbitan baru -- halaman yang tidak pernah benar-benar ada.
 */
export async function getLandingDraft(): Promise<LandingDraft> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("landing_content")
    .select("blocks, blocks_en, theme, blocks_draft, blocks_en_draft, theme_draft, draft_updated_at")
    .eq("id", true)
    .maybeSingle<{
      blocks: unknown
      blocks_en: unknown
      theme: unknown
      blocks_draft: unknown
      blocks_en_draft: unknown
      theme_draft: unknown
      draft_updated_at: string | null
    }>()

  const draf = parseBlocks(data?.blocks_draft)
  const terbit = parseBlocks(data?.blocks)
  const adaDraf = draf !== null

  return {
    blocks: draf ?? terbit ?? defaultBlocks(await getLandingContent()),
    // Versi Inggris: draf menang, lalu terbitan, lalu null. null bukan
    // kekosongan yang perlu diisi -- itu yang memberi tahu penyunting untuk
    // menawarkan "mulai dari salinan versi Indonesia".
    blocksEn: adaDraf
      ? parseBlocks(data?.blocks_en_draft)
      : parseBlocks(data?.blocks_en),
    theme: parseTheme(adaDraf && data?.theme_draft ? data.theme_draft : data?.theme),
    adaDraf,
    draftUpdatedAt: data?.draft_updated_at ?? null,
  }
}

/** Menyimpan draf. Tidak mengubah apa pun yang dilihat pengunjung. */
export async function saveLandingDraft(
  blocks: LandingBlock[],
  blocksEn: LandingBlock[] | null,
  theme: LandingTheme
): Promise<{ ok: true } | { error: string }> {
  const check = checkTheme(theme)
  if (!check.ok) return { error: check.problems.join(". ") }

  const supabase = await createClient()
  const { error } = await supabase
    .from("landing_content")
    .update({
      blocks_draft: bersihkanBlok(blocks),
      blocks_en_draft: blocksEn ? bersihkanBlok(blocksEn) : null,
      theme_draft: theme,
      draft_updated_at: new Date().toISOString(),
    })
    .eq("id", true)

  if (error) {
    console.error("saveLandingDraft failed:", error.message)
    return { error: dbErrorMessage(error.message) }
  }
  return { ok: true }
}

/**
 * Menerbitkan draf: menyalinnya ke kolom terbit, lalu mengosongkan draf.
 *
 * Salinannya diambil dari apa yang dikirim penyunting, bukan dibaca ulang
 * dari kolom draf. Membaca ulang berarti menerbitkan keadaan yang belum tentu
 * sama dengan yang baru saja dilihat penyusun di layarnya -- sesi lain bisa
 * saja menimpa draf itu sedetik sebelumnya.
 */
export async function publishLandingDraft(
  blocks: LandingBlock[],
  blocksEn: LandingBlock[] | null,
  theme: LandingTheme
): Promise<{ ok: true } | { error: string }> {
  const check = checkTheme(theme)
  if (!check.ok) return { error: check.problems.join(". ") }
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { error: "Halaman depan harus punya setidaknya satu bagian." }
  }

  const supabase = await createClient()
  const { error } = await supabase
    .from("landing_content")
    .update({
      blocks: bersihkanBlok(blocks),
      blocks_en: blocksEn ? bersihkanBlok(blocksEn) : null,
      theme,
      updated_at: new Date().toISOString(),
      blocks_draft: null,
      blocks_en_draft: null,
      theme_draft: null,
      draft_updated_at: null,
    })
    .eq("id", true)

  if (error) {
    console.error("publishLandingDraft failed:", error.message)
    return { error: dbErrorMessage(error.message) }
  }
  return { ok: true }
}

/** Membuang draf. Yang terbit tidak disentuh. */
export async function discardLandingDraft(): Promise<{ ok: true } | { error: string }> {
  const supabase = await createClient()
  const { error } = await supabase
    .from("landing_content")
    .update({ blocks_draft: null, blocks_en_draft: null, theme_draft: null, draft_updated_at: null })
    .eq("id", true)

  if (error) {
    console.error("discardLandingDraft failed:", error.message)
    return { error: dbErrorMessage(error.message) }
  }
  return { ok: true }
}
