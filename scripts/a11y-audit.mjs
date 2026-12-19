// WCAG 2.2 A/AA audit of every main page with axe-core, run in a real browser.
//
//   npm run build && npm run start          (in another terminal)
//   AUDIT_LEARNER_EMAIL=... AUDIT_LEARNER_PASSWORD=... \
//   AUDIT_ADMIN_EMAIL=... AUDIT_ADMIN_PASSWORD=... \
//   AUDIT_SUPERADMIN_EMAIL=... AUDIT_SUPERADMIN_PASSWORD=... npm run audit:a11y
//
// Tanpa AUDIT_SUPERADMIN_*, delapan halaman superadmin tidak diperiksa dan
// ringkasan di akhir mengatakannya.
//
// playwright dipin ke 1.45.3: versi yang lebih baru menolak memasang browser
// di macOS 12 ("Playwright does not support chromium on mac12"), sehingga
// gerbang ini tidak bisa dijalankan sama sekali di mesin pengembang ini.
// Naikkan versinya hanya bersamaan dengan menaikkan macOS, atau jalankan
// audit ini di CI Linux.
//
// Needs Playwright with Chromium (`npm i -D playwright && npx playwright
// install chromium` if it is not installed globally). Exits with code 1 when
// any page has a violation, so it can gate a release (definition of done in
// docs/V2-UPGRADE.md). Automated checks find only part of the barriers: keep
// the manual keyboard and screen-reader pass as well.

import { readFileSync } from "node:fs"
import { createRequire } from "node:module"

// require() rather than import: it also honours NODE_PATH, so a globally
// installed Playwright works as well as a project-local one.
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const AXE_SOURCE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8")
const BASE = process.env.AUDIT_BASE_URL ?? "http://localhost:3000"
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]
// Beberapa hambatan nyata hanya dilaporkan axe sebagai "best-practice" --
// terutama landmark-one-main dan region, yang menentukan apakah pengguna
// screen reader bisa melompati navigasi. Disertakan supaya tidak tersaring.
const EXTRA_RULES = ["landmark-one-main", "region", "landmark-unique"]

/*
 * Halaman yang hanya boleh dibuka superadmin.
 *
 * Dengan akun pengelola biasa, `visit()` mencetak "dialihkan, akunnya tidak
 * berwenang" dan TIDAK mengaku lolos -- jujur, tetapi berarti delapan halaman
 * tidak pernah benar-benar diperiksa. Lubang itu sempat menyembunyikan tiga
 * pelanggaran WCAG sungguhan sampai 13 November 2026. Setel
 * AUDIT_SUPERADMIN_EMAIL dan AUDIT_SUPERADMIN_PASSWORD supaya satu kali jalan
 * memeriksa keduanya; tanpa itu, ringkasan di akhir mengatakan berapa yang
 * terlewat, bukan membiarkannya lewat tanpa suara.
 */
const HALAMAN_SUPERADMIN = [
  "/admin/mentor",
  "/admin/landing",
  "/admin/seo",
  "/admin/organization",
  "/admin/certificates",
  "/admin/integrations",
  "/admin/integrations/petunjuk",
  "/admin/ai-usage",
]

const results = []

/** Lebar yang dipulihkan setelah pemeriksaan reflow. */
const LEBAR_DESKTOP = { width: 1366, height: 900 }

async function audit(page, name) {
  /*
   * Menyuntikkan axe bisa jatuh dengan "Execution context was destroyed"
   * ketika halaman kebetulan berpindah saat itu juga -- biasanya pengalihan
   * sisi klien yang baru berjalan. Itu bukan temuan aksesibilitas, hanya
   * perlombaan waktu, dan gerbang yang kadang-kadang gagal tanpa sebab nyata
   * cepat berhenti dipercaya. Dicoba ulang sekali setelah halaman tenang.
   */
  try {
    await page.addScriptTag({ content: AXE_SOURCE })
  } catch (err) {
    if (!/Execution context was destroyed/i.test(String(err))) throw err
    await settle(page)
    await page.addScriptTag({ content: AXE_SOURCE })
  }

  const violations = await page.evaluate(
    async (tags) =>
      (
        await window.axe.run(document, {
          runOnly: { type: "tag", values: tags.tags },
          rules: Object.fromEntries(tags.extra.map((id) => [id, { enabled: true }])),
        })
      ).violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target.join(" ")),
      })),
    { tags: TAGS, extra: EXTRA_RULES }
  )
  results.push({ name, violations })
  const mark = violations.length === 0 ? "ok  " : "FAIL"
  console.log(`${mark} ${name}${violations.map((v) => `\n       ${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes[0]}`).join("")}`)
}

// Lebar ponsel ikut diuji: pelanggaran reflow (WCAG 1.4.10) dan target sentuh
// hanya muncul di layar sempit, dan audit sebelumnya hanya pernah jalan di
// 1366px sehingga seluruh kelas temuan itu tidak pernah terlihat.
const WIDTHS = [
  { label: "desktop", width: 1366, height: 900 },
  { label: "ponsel", width: 390, height: 844 },
]

/**
 * Preferensi tampilan ikut diaudit, bukan hanya tampilan bawaannya. Mode
 * kontras tinggi dan teks lebih besar mengubah warna dan tata letak, jadi
 * keduanya bisa melanggar aturan yang dipenuhi tampilan bawaan -- misalnya
 * teks yang mulai bertumpuk, atau sasaran sentuh yang menyusut.
 * Cookie-nya dibaca lib/preferences/display.ts.
 */
const DISPLAY_MODES = [
  { label: "kontras tinggi", value: { textSize: "device", contrast: "high", motion: "device" } },
  { label: "teks lebih besar", value: { textSize: "larger", contrast: "device", motion: "device" } },
]

/**
 * `networkidle` saja terlalu cepat. Sebagian widget menetapkan atribut
 * aksesibilitasnya di dalam effect React yang berjalan setelah jaringan diam --
 * tablist base-ui, misalnya, baru menaikkan satu tab ke `tabindex="0"`
 * beberapa saat kemudian. Mengaudit sebelum itu menghasilkan kegagalan palsu
 * (`scrollable-region-focusable` pada editor kursus) yang muncul-hilang antar
 * jalan, dan gerbang yang kadang berbohong lebih buruk daripada tidak ada
 * gerbang. Jadi tunggu sampai setiap tablist punya tab yang bisa difokus.
 */
async function settle(page) {
  await page.waitForLoadState("networkidle").catch(() => {})
  await page
    .waitForFunction(
      () =>
        [...document.querySelectorAll('[role="tablist"]')].every((list) =>
          list.querySelector('[role="tab"][tabindex="0"]')
        ),
      undefined,
      { timeout: 5000 }
    )
    .catch(() => {})
}

/**
 * WCAG 2.2 AA kriteria 1.4.10 (Reflow): pada lebar 320 px tidak boleh ada
 * gulir mendatar.
 *
 * Diperiksa terpisah karena **axe tidak mengujinya**, dan itu bukan kekurangan
 * kecil: gerbang ini pernah melaporkan 58/58 halaman bersih sementara dua
 * halaman melebar sampai 437 px. Alat yang lolos bukan bukti halaman bisa
 * dipakai -- docs/STANDAR-PLATFORM-DIGITAL-LEARNING.md §1.
 *
 * 320 px dipilih karena itu lebar yang disyaratkan kriterianya, bukan lebar
 * ponsel terkecil yang kebetulan kita punya.
 */
async function reflow(page, path) {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(BASE + path)
  await settle(page)
  await tungguPengalihan(page)

  const landed = new URL(page.url()).pathname
  if (landed !== path) {
    await page.setViewportSize(LEBAR_DESKTOP)
    return
  }

  const ukuran = await page.evaluate(() => ({
    isi: document.documentElement.scrollWidth,
    layar: window.innerWidth,
  }))
  // Satu piksel ditoleransi: pembulatan sub-piksel browser bukan pelanggaran.
  const meluber = ukuran.isi - ukuran.layar > 1
  results.push({
    name: `${path} [reflow 320px]`,
    violations: meluber
      ? [{ id: "reflow-320", help: `isi ${ukuran.isi}px melebihi layar ${ukuran.layar}px`, nodes: [] }]
      : [],
  })
  console.log(
    `${meluber ? "GAGAL" : "ok   "} ${path} [reflow 320px]` +
      (meluber ? ` -- isi ${ukuran.isi}px vs layar ${ukuran.layar}px` : "")
  )
  // Dikembalikan ke lebar desktop, bukan ke lebar sebelumnya. Pemeriksaan
  // sesudah ini membuka dialog dan menekan tab yang hanya ada di layar lebar;
  // meninggalkan halaman pada lebar ponsel membuatnya gagal mencari tab yang
  // sebenarnya ada.
  await page.setViewportSize(LEBAR_DESKTOP)
}

/**
 * Batas waktu Playwright bawaan 30 detik cukup untuk build produksi, tetapi
 * tidak untuk server dev yang mengompilasi halaman saat pertama dibuka --
 * editor kursus bisa lewat satu menit. Dinaikkan di satu tempat supaya tidak
 * ditambal per pemanggilan, dan supaya kegagalan yang tersisa benar-benar
 * berarti halamannya rusak.
 */
const BATAS_MS = 120_000

function siapkanBatas(page) {
  page.setDefaultTimeout(BATAS_MS)
  page.setDefaultNavigationTimeout(BATAS_MS)
  return page
}

/**
 * redirect() di Server Component kadang dirender Next sebagai halaman perantara
 * ber-meta-refresh (#__next-page-redirect) sebelum peramban benar-benar
 * berpindah. Kalau audit berjalan tepat di jendela itu, axe menandai
 * meta-refresh sebagai pelanggaran kritis -- padahal yang diaudit adalah
 * halaman perantara yang tidak pernah dilihat siapa pun lebih dari sekejap.
 * Ditunggu habis dulu; kalau 5 detik masih ada, biarkan audit menilainya,
 * karena meta-refresh yang bertahan selama itu memang masalah sungguhan.
 */
async function tungguPengalihan(page) {
  await page
    .waitForFunction(() => !document.querySelector("#__next-page-redirect"), { timeout: 5000 })
    .catch(() => {})
}

async function visit(page, path) {
  for (const { label, width, height } of WIDTHS) {
    await page.setViewportSize({ width, height })
    await page.goto(BASE + path)
    await settle(page)
    await tungguPengalihan(page)
    // Halaman khusus superadmin mengalihkan akun pengelola biasa ke dasbor.
    // Tanpa pemeriksaan ini auditnya mencetak "ok <halaman>" padahal yang
    // diperiksa dasbor -- laporan bersih untuk halaman yang tidak pernah
    // dibuka. Lebih baik mengaku tidak terjangkau daripada mengaku lolos.
    const landed = new URL(page.url()).pathname
    if (landed !== path) {
      console.log(`lewat ${path} [${label}]: dialihkan ke ${landed}, akunnya tidak berwenang`)
      continue
    }
    await audit(page, `${path} [${label}]`)
  }
  await reflow(page, path)
}

/**
 * Mengembalikan null -- bukan melempar -- ketika masuk gagal.
 *
 * Sebelumnya kegagalan masuk keluar sebagai TimeoutError Playwright mentah
 * dengan jejak tumpukan, yang terbaca seperti aplikasinya rusak. Penyebab
 * paling sering sebenarnya sepele: kata sandi di environment sudah diganti
 * dan tertinggal basi. Gerbang ini menjaga aksesibilitas, jadi ia tidak boleh
 * berteriak tentang hal yang bukan urusannya.
 */
async function login(browser, loginPath, email, password, label) {
  const page = siapkanBatas(await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage())
  try {
    await page.goto(BASE + loginPath)
    // Ditunggu sampai jaringan tenang sebelum mengisi. Tanpa ini, pada server
    // dev yang masih mengompilasi halaman, isian masuk sebelum halaman
    // terhidrasi -- pengiriman lalu berjalan sebagai POST biasa tanpa penangan
    // sisi klien, dan auditnya melaporkan "gagal masuk" untuk kredensial yang
    // sebenarnya benar.
    await page.waitForLoadState("networkidle")
    await page.fill("input[name=email]", email)
    await page.fill("input[name=password]", password)
    await page.click("button[type=submit]")
    await page.waitForURL(/dashboard/, { timeout: 20000 })
    return page
  } catch {
    console.log(`skip ${label} pages: gagal masuk sebagai ${email} -- periksa kata sandinya di environment`)
    await page.close()
    return null
  }
}

const browser = await chromium.launch()
try {
  const anon = siapkanBatas(await (await browser.newContext()).newPage())
  for (const path of [
    "/",
    "/auth/login",
    "/auth/learner/signup",
    "/auth/admin/login",
    // Keduanya terlewat di versi sebelumnya meski keduanya halaman publik.
    "/auth/auth-code-error",
    "/auth/lupa-sandi",
    "/legal/privasi",
    // Dokumen aplikasi TikTok "Konten Harian": dibaca peninjau TikTok.
    "/tiktok/terms",
    "/tiktok/privacy",
    // Katalog kelas publik: halaman pertama yang dilihat pengunjung yang
    // belum punya akun, jadi ia tidak boleh lolos hanya karena ada sesi.
    // Dokumentasi API: terbuka untuk umum dan dibaca tim IT pelanggan.
    "/api-docs",
    "/kelas",
  ])
    await visit(anon, path)

  // Satu halaman detail kelas, id-nya diambil dari tautan di katalog supaya
  // tidak ada id yang membusuk di dalam skrip ini.
  {
    /*
     * Katalognya dibuka sendiri di sini, bukan diandaikan masih terbuka dari
     * gelung di atas.
     *
     * Versi sebelumnya membaca halaman yang KEBETULAN sedang terbuka, jadi
     * menambahkan satu alamat di akhir daftar itu -- sesuatu yang tampak
     * sepenuhnya aman -- membuat blok ini mencetak "katalog publik masih
     * kosong" dan melewati satu halaman, dengan gerbang tetap hijau. Itu
     * terjadi sungguhan saat /api-docs ditambahkan.
     */
    await anon.setViewportSize(LEBAR_DESKTOP)
    await anon.goto(BASE + "/kelas")
    await settle(anon)
    const kelas = await anon
      .locator('a[href^="/kelas/"]')
      .evaluateAll((ns) => [...new Set(ns.map((n) => n.getAttribute("href")).filter(Boolean))])
    if (kelas[0]) await visit(anon, kelas[0])
    else console.log("lewat detail kelas: katalog publik masih kosong")
  }

  /*
   * Dokumentasi API, dalam keadaan DIPAKAI.
   *
   * WAJIB sesudah blok detail kelas di atas. Blok itu mengambil tautan
   * `/kelas/...` dari halaman yang sedang terbuka di `anon`; kalau langkah
   * ini berjalan lebih dulu, halaman itu sudah berpindah ke /api-docs dan
   * blok tersebut mencetak "katalog publik masih kosong" lalu melewati satu
   * halaman tanpa menggagalkan apa pun. Diukur: jumlahnya turun dari 100
   * ke 97 dengan status tetap hijau.
   *
   * Halaman ini memuat Swagger UI, yang membangun hampir seluruh antarmukanya
   * hanya setelah disentuh. Saat dimuat saja ia bersih; begitu satu operasi
   * dibuka, dijalankan, dan dialog Authorize dibuka, axe menemukan sepuluh
   * pelanggaran lagi -- satu di antaranya kritis (tombol tutup tanpa nama).
   * Memeriksa halamannya saja akan melaporkan "ok" untuk layar yang belum
   * pernah dilihat, persis lubang yang sudah pernah terjadi pada kartu
   * pelajaran di bawah.
   */
  {
    await anon.setViewportSize(LEBAR_DESKTOP)
    await anon.goto(BASE + "/api-docs")
    await settle(anon)
    // Swagger memasang dirinya sesudah bundelnya diunduh; tanpa menunggu
    // tombolnya ada, langkah-langkah di bawah menembak ruang kosong.
    const dibuka = await anon
      .locator('[id*="daftarPendaftaran"] .opblock-summary-control')
      .waitFor({ timeout: 20000 })
      .then(() => true)
      .catch(() => false)

    if (!dibuka) {
      console.log("lewat /api-docs [dipakai]: Swagger UI tidak termuat")
    } else {
      await anon.click('[id*="daftarPendaftaran"] .opblock-summary-control')
      await anon.waitForTimeout(800)
      await audit(anon, "/api-docs [operasi terbuka]")

      await anon.click('[id*="daftarPendaftaran"] button.execute')
      // Jawabannya 401 -- memang begitu tanpa kunci, dan justru tampilan
      // galat itu yang perlu ikut diperiksa.
      await anon.waitForTimeout(2500)
      await audit(anon, "/api-docs [jawaban 401]")

      /*
       * Jawaban BERISI DATA, bukan hanya galat.
       *
       * Badan 401 hanya dua untai teks, jadi pewarnaan sintaksnya nyaris
       * tidak terpakai. Jawaban endpoint publik penuh angka dan tanda baca,
       * dan di situlah warna angka Swagger (#d36363 di atas #333333, 3,45)
       * terlihat. Versi pertama pemeriksaan ini hanya menjalankan yang 401,
       * melaporkan bersih, dan cacatnya baru ketahuan saat dibuka di
       * produksi -- 14 simpul sekaligus.
       */
      await anon.click('[id*="statistikPublik"] .opblock-summary-control')
      await anon.waitForTimeout(600)
      await anon.click('[id*="statistikPublik"] button.execute')
      await anon.waitForTimeout(3000)
      await audit(anon, "/api-docs [jawaban berisi data]")

      /*
       * Keadaan ISIAN SALAH.
       *
       * Ada karena pemilik mengetik "digital" ke kolom offset, mengira itu
       * pencarian. Dulu kolom itu bertipe string, jadi diterima tanpa
       * keberatan dan diam-diam dibaca sebagai 0. Sekarang ia integer dan
       * Swagger menolaknya -- dan layar penolakan itu, seperti layar lain,
       * harus ikut diperiksa.
       */
      await anon.click('[id*="daftarKursus"] .opblock-summary-control')
      await anon.waitForTimeout(600)
      await anon.fill('[id*="daftarKursus"] tr[data-param-name="offset"] input', "digital")
      await anon.click('[id*="daftarKursus"] button.execute')
      await anon.waitForTimeout(1500)
      await audit(anon, "/api-docs [isian salah ditolak]")

      await anon.click("button.authorize")
      await anon.waitForTimeout(800)
      await audit(anon, "/api-docs [dialog Authorize]")
    }
  }

  // Sampel halaman publik diaudit ulang pada tiap mode tampilan.
  for (const mode of DISPLAY_MODES) {
    await anon.context().addCookies([
      {
        name: "tampilan",
        value: JSON.stringify(mode.value),
        url: BASE,
      },
    ])
    for (const path of ["/", "/auth/login"]) {
      for (const { label, width, height } of WIDTHS) {
        await anon.setViewportSize({ width, height })
        await anon.goto(BASE + path)
        await settle(anon)
        await audit(anon, `${path} [${mode.label} · ${label}]`)
      }
    }
  }
  await anon.context().clearCookies()

  const {
    AUDIT_LEARNER_EMAIL,
    AUDIT_LEARNER_PASSWORD,
    AUDIT_ADMIN_EMAIL,
    AUDIT_ADMIN_PASSWORD,
    AUDIT_SUPERADMIN_EMAIL,
    AUDIT_SUPERADMIN_PASSWORD,
  } = process.env

  if (AUDIT_LEARNER_EMAIL && AUDIT_LEARNER_PASSWORD) {
    const page = await login(browser, "/auth/login", AUDIT_LEARNER_EMAIL, AUDIT_LEARNER_PASSWORD, "learner")
    if (page)
    for (const path of [
      "/learner/dashboard",
      "/learner/courses",
      "/learner/purchase",
      "/learner/profile",
      "/learner/settings",
      "/learner/notifications",
    ])
      await visit(page, path)
    if (page) {
    // Kursus yang BISA dibuka peserta ini dicari dengan mencobanya, bukan
    // ditebak dari tautan pertama. Katalog dan dasbor sama-sama memuat kursus
    // yang belum tentu ia ikuti, dan /learn/<id> untuk kursus yang tidak
    // diikuti akan dialihkan -- sehingga halaman belajar kadang teraudit dan
    // kadang terlewat, tergantung kursus mana yang kebetulan tampil pertama.
    await page.goto(BASE + "/learner/courses")
    await settle(page)
    const kandidat = await page
      .locator('a[href^="/learner/courses/"]')
      .evaluateAll((ns) => [...new Set(ns.map((n) => n.getAttribute("href")).filter(Boolean))])

    let courseHref = null
    for (const href of kandidat) {
      await page.goto(BASE + href.replace("/learner/courses/", "/learn/"))
      // Tunggu pengalihan meta-refresh Next selesai dulu: tanpa ini kursus
      // yang sebenarnya menolak akses sempat terbaca "/learn/..." sesaat,
      // terpilih sebagai kandidat, lalu kunjungan sungguhan dialihkan dan
      // halaman pemutarnya tidak pernah diaudit.
      await tungguPengalihan(page)
      if (new URL(page.url()).pathname.startsWith("/learn/")) {
        courseHref = href
        break
      }
    }
    if (!courseHref && kandidat.length > 0) {
      console.log("lewat halaman belajar: peserta audit tidak mengikuti satu kursus pun yang bisa dibuka")
    }

    if (courseHref) {
      await visit(page, courseHref)
      await visit(page, courseHref.replace("/learner/courses/", "/learn/"))
    }
    }
  } else {
    console.log("skip learner pages (set AUDIT_LEARNER_EMAIL / AUDIT_LEARNER_PASSWORD)")
  }

  if (AUDIT_ADMIN_EMAIL && AUDIT_ADMIN_PASSWORD) {
    const page = await login(browser, "/auth/admin/login", AUDIT_ADMIN_EMAIL, AUDIT_ADMIN_PASSWORD, "admin")
    if (page)
    for (const path of [
      "/admin/dashboard",
      "/admin/courses",
      "/admin/learners",
      "/admin/purchases",
      "/admin/grading",
      "/admin/tracking",
      "/admin/mentor",
      "/admin/landing",
      "/admin/seo",
      "/admin/organization",
      "/admin/certificates",
      "/admin/settings",
      "/admin/profile",
      ...HALAMAN_SUPERADMIN,
    ])
      await visit(page, path)
    if (page) {
    // Panduan materi interaktif: halaman penuh yang dibaca tim penyusun.
    await visit(page, "/admin/courses/panduan-interaktif")

    await page.goto(BASE + "/admin/courses")
    const editHref = await page.locator('a[href$="/edit"]').first().getAttribute("href").catch(() => null)
    if (editHref) {
      await visit(page, editHref)
      for (const tab of ["Pelajaran", "Pengaturan", "Peserta", "Pratinjau"]) {
        await page.click(`[role=tab]:has-text("${tab}")`, { timeout: 90000 })
        await page.waitForTimeout(500)
        await settle(page)
        await audit(page, `${editHref} [${tab}]`)
      }

      // Dialog diaudit terbuka, bukan hanya tombolnya. Jebakan fokus, nama
      // yang hilang, dan judul yang tidak terkait adalah kegagalan khas
      // dialog, dan tidak satu pun terlihat selama ia tertutup.
      await page.goto(BASE + editHref)
      await settle(page)
      const importButton = page.getByRole("button", { name: /Impor \/ ekspor/i })
      if (await importButton.count()) {
        await importButton.click()
        await page.waitForTimeout(600)
        await audit(page, `${editHref} [dialog impor]`)
      }

      // Dialog bank soal: isinya daftar bisa dicentang di dalam dialog, pola
      // yang paling sering kehilangan nama pada kotak centangnya.
      // Dicari lintas kursus, bukan hanya kursus pertama: akun audit yang
      // berbeda memiliki kursus yang berbeda, dan kursus pertama belum tentu
      // punya pelajaran kuis. Sebelumnya pemeriksaan ini diam-diam dilewati
      // begitu akun auditnya diganti -- cakupan yang hilang tanpa ada yang
      // gagal.
      await page.goto(BASE + "/admin/courses")
      await settle(page)
      const semuaEdit = await page
        .locator('a[href$="/edit"]')
        .evaluateAll((ns) => [...new Set(ns.map((n) => n.getAttribute("href")).filter(Boolean))])

      let bankOpened = false
      for (const href of semuaEdit) {
        if (bankOpened) break
        await page.goto(BASE + href)
        await settle(page)
        await page.click('[role=tab]:has-text("Pelajaran")', { timeout: 90000 })
        await page.waitForTimeout(500)
        const toggles = page.locator('button[title="Buka/tutup"]')
        const toggleCount = await toggles.count()
        for (let i = 1; i < toggleCount && !bankOpened; i++) {
          await toggles.nth(i).click()
          await page.waitForTimeout(500)
          const bankButton = page.getByRole("button", { name: "Ambil dari Bank" })
          if (await bankButton.count()) {
            await bankButton.first().click()
            await page.waitForTimeout(900)
            await audit(page, `${href} [dialog bank soal]`)
            bankOpened = true
          } else {
            await toggles.nth(i).click()
            await page.waitForTimeout(300)
          }
        }
      }
      if (!bankOpened) console.log("lewat dialog bank soal: tidak ada satu pun kursus berpelajaran kuis")
    }

      // Kartu pelajaran diaudit TERBUKA, bukan hanya daftarnya.
      //
      // Dijalankan PALING AKHIR dengan sengaja. Memilih jenis pelajaran
      // menandai draf "belum disimpan", dan navigasi sesudahnya tertahan
      // konfirmasi tinggalkan-halaman. Saat blok ini berada di tengah, audit
      // dialog impor terlewat tanpa pesan apa pun dan jumlah halaman turun
      // dari 94 ke 93 -- cakupan yang hilang diam-diam, persis yang coba
      // dicegah pemeriksaan ini.
      await page.goto(BASE + editHref)
      await settle(page)
      //
      // Selama kartunya tertutup, seluruh panel isi pelajaran -- pilihan
      // jenis, penyunting teks, unggahan materi interaktif -- tidak ada di
      // halaman, jadi axe melaporkan layar ini bersih tanpa pernah melihatnya.
      // Terukur 14 Nov 2026: input berkas materi interaktif tidak punya nama,
      // dan pelanggaran `label` itu lolos gerbang ini berkali-kali karena
      // panelnya tidak pernah dibuka.
      //
      // Tombol buka/tutup modul muncul lebih dulu di DOM daripada tombol
      // pelajaran, jadi yang diklik adalah yang TERAKHIR -- menekan yang
      // pertama justru menutup modulnya dan menyembunyikan pelajarannya.
      await page.click('[role=tab]:has-text("Pelajaran")', { timeout: 90000 })
      await settle(page)
      const togel = page.getByLabel("Buka/tutup")
      const jumlahTogel = await togel.count()
      if (jumlahTogel > 0) {
        await togel.nth(jumlahTogel - 1).click()
        await page.waitForTimeout(800)
        await settle(page)
        await audit(page, `${editHref} [pelajaran terbuka]`)

        const pilihanInteraktif = page.locator("text=Materi Interaktif").first()
        if (await pilihanInteraktif.count()) {
          await pilihanInteraktif.click()
          await page.waitForTimeout(800)
          await settle(page)
          await audit(page, `${editHref} [materi interaktif]`)
        }
      }
    }
  } else {
    console.log("skip admin pages (set AUDIT_ADMIN_EMAIL / AUDIT_ADMIN_PASSWORD)")
  }

  if (AUDIT_SUPERADMIN_EMAIL && AUDIT_SUPERADMIN_PASSWORD) {
    const page = await login(
      browser,
      "/auth/admin/login",
      AUDIT_SUPERADMIN_EMAIL,
      AUDIT_SUPERADMIN_PASSWORD,
      "superadmin"
    )
    if (page) for (const path of HALAMAN_SUPERADMIN) await visit(page, path)
  }
} finally {
  await browser.close()
}

const failed = results.filter((r) => r.violations.length > 0)
console.log(`\n${results.length - failed.length}/${results.length} pages without WCAG 2.2 A/AA violations`)

/*
 * Halaman yang dialihkan bukan halaman yang lolos. Tanpa baris ini, laporan
 * "113/113 bersih" terbaca menyeluruh padahal delapan halaman superadmin tidak
 * pernah dibuka.
 */
const takDiperiksa = HALAMAN_SUPERADMIN.filter(
  (p) => !results.some((r) => r.name.startsWith(`${p} [`))
)
if (takDiperiksa.length > 0) {
  console.log(
    `\nCATATAN: ${takDiperiksa.length} halaman superadmin tidak diperiksa ` +
      `(${takDiperiksa.join(", ")}). Setel AUDIT_SUPERADMIN_EMAIL dan ` +
      `AUDIT_SUPERADMIN_PASSWORD untuk mencakupnya.`
  )
}
process.exit(failed.length > 0 ? 1 : 0)
