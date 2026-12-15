-- Pembayaran lewat Lynk.id: tautan beli per kursus, dan kode sekali pakai.
--
-- == Dua hal yang kelihatan mirip tapi berlawanan ==
--
-- `courses.link_beli` SENGAJA publik. Ia duduk di `courses`, yang memang
-- dibaca pengunjung anonim, dan itu justru syaratnya: tombol "Beli" harus
-- terlihat oleh orang yang belum punya akun -- merekalah calon pembelinya.
-- Tautan produk Lynk.id bukan rahasia; ia iklan.
--
-- `course_vouchers` adalah kebalikannya, dan karena itu ia tabel sendiri
-- dengan policy pemilik saja -- alasan yang sama persis dengan yang ditulis
-- panjang di 20261209020000_kode_enrol_tabel.sql: RLS mengunci baris, bukan
-- kolom. Kode yang bisa dibaca pengunjung bukan kode.
--
-- == Kenapa kode sekali pakai, padahal kode bersama sudah ada ==
--
-- Kode bersama memecahkan "kursus publik yang pendaftarannya dikunci":
-- dicetak, disebut di kelas, dibagikan ke satu angkatan. Kelemahannya
-- diketahui dan diterima -- siapa pun yang diberi tahu bisa masuk.
--
-- Untuk pembayaran, kelemahan itu tidak bisa diterima: satu pembeli
-- membayar, lalu kodenya disebar ke dua puluh orang. Maka kode pembayaran
-- adalah BARIS, bukan kolom, dan baris itu habis ketika dipakai.
--
-- == Aturan yang membedakan keduanya, dan kenapa ==
--
-- Kode bersama TIDAK membuka kursus berbayar; kode sekali pakai MEMBUKANYA.
-- Bukan kerumitan yang dicari-cari: kode bersama tidak punya cara membedakan
-- yang sudah membayar dari yang sekadar diberi tahu temannya, sedangkan satu
-- voucher = satu pembayaran yang sudah dikonfirmasi tim. Memberi kode bersama
-- kuasa membuka kelas berbayar berarti satu kebocoran membuka kelas itu untuk
-- selamanya.
--
-- Aditif: kursus yang ada tidak punya baris di tabel ini dan tidak punya
-- `link_beli`, jadi perilakunya persis seperti sebelumnya.

-- ---------------------------------------------------------------------------
-- 1. Tautan pembelian per kursus
-- ---------------------------------------------------------------------------

alter table public.courses
  add column if not exists link_beli text;

comment on column public.courses.link_beli is
  'Tautan produk di penyedia pembayaran luar (Lynk.id). Publik -- tombol Beli harus terlihat pengunjung anonim. Kosong berarti tombol Beli tidak ditampilkan.';

-- https saja. Tombol beli yang mengantar orang ke halaman tanpa enkripsi,
-- lalu meminta mereka membayar di sana, adalah hal yang tidak boleh kita
-- pasang sendiri. Dibatasi di sini, bukan hanya di layar admin, supaya jalur
-- mana pun -- impor, API, tempel langsung -- tunduk pada aturan yang sama.
alter table public.courses
  drop constraint if exists courses_link_beli_https;
alter table public.courses
  add constraint courses_link_beli_https
  check (link_beli is null or link_beli ~ '^https://[^\s]+$');

-- ---------------------------------------------------------------------------
-- 2. Kode sekali pakai
-- ---------------------------------------------------------------------------

create table if not exists public.course_vouchers (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  kode text not null check (length(btrim(kode)) >= 6),
  catatan text,
  dipakai_oleh uuid references public.profiles (id) on delete set null,
  dipakai_pada timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.course_vouchers is
  'Kode pendaftaran sekali pakai, satu baris per pembeli. Hanya pemilik kursus yang boleh membacanya; peserta memakainya lewat gabung_dengan_kode().';

-- Dibandingkan dengan upper(btrim(...)) saat ditukar, jadi keunikannya harus
-- diukur dengan cara yang sama -- kalau tidak, "lynk-a7k2" dan "LYNK-A7K2"
-- bisa hidup berdampingan di satu kursus dan yang kedua tidak akan pernah
-- bisa dipakai.
create unique index if not exists course_vouchers_kode_unik
  on public.course_vouchers (course_id, upper(btrim(kode)));

-- Layar admin selalu bertanya "kode mana yang belum terpakai untuk kursus
-- ini", dan penukaran bertanya hal yang sama. Satu indeks melayani keduanya.
create index if not exists course_vouchers_belum_terpakai_idx
  on public.course_vouchers (course_id)
  where dipakai_oleh is null;

alter table public.course_vouchers enable row level security;

-- Satu policy untuk semua perintah, sama seperti course_enrol_codes:
-- yang boleh mengelola kursusnya, boleh mengelola kodenya. `owns_course()`
-- sudah memperlakukan superadmin sebagai superset.
drop policy if exists "pemilik kursus mengelola voucher" on public.course_vouchers;
create policy "pemilik kursus mengelola voucher" on public.course_vouchers
  for all to authenticated
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

-- Tidak ada grant untuk anon.
grant select, insert, update, delete on public.course_vouchers to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Kursus bervoucher juga bukan kursus berpendaftaran bebas
-- ---------------------------------------------------------------------------

create or replace function public.is_open_enrollment_course(cid uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.courses c
    where c.id = cid
      and c.status = 'published'
      and not c.is_private
  )
  and not exists (
    select 1 from public.course_enrol_codes k where k.course_id = cid
  )
  and not exists (
    select 1 from public.course_vouchers v where v.course_id = cid
  );
$$;

grant execute on function public.is_open_enrollment_course(uuid) to authenticated;

create or replace function public.kursus_butuh_kode(cid uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (select 1 from public.course_enrol_codes k where k.course_id = cid)
      or exists (select 1 from public.course_vouchers v where v.course_id = cid);
$$;

grant execute on function public.kursus_butuh_kode(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Penukaran
-- ---------------------------------------------------------------------------

/*
 * Satu-satunya jalan masuk ke kursus berkode -- kini melayani dua jenis kode.
 *
 * Urutannya: voucher dulu, baru kode bersama. Sebuah kursus boleh punya
 * keduanya selama masa peralihan, dan voucher yang sah harus menang -- kalau
 * kode bersama diperiksa lebih dulu dan kebetulan cocok, voucher orang yang
 * sudah membayar tidak pernah terbakar dan tetap bisa dipakai ulang.
 *
 * Penukaran voucher adalah SATU `update` berkondisi, bukan select-lalu-update.
 * Dua permintaan yang tiba bersamaan dengan kode sama: yang pertama menulis
 * `dipakai_oleh`, yang kedua tidak menemukan baris dengan `dipakai_oleh is
 * null` dan pulang dengan tangan kosong. Tanpa itu, dua orang bisa menukar
 * satu voucher yang sama -- persis kebocoran yang fitur ini ada untuk ditutup.
 */
create or replace function public.gabung_dengan_kode(p_course_id uuid, p_kode text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_kode text;
  v_harga numeric;
  v_bersih text := upper(btrim(coalesce(p_kode, '')));
  v_voucher uuid;
  v_ada_voucher boolean;
  v_enrollment uuid;
begin
  if v_uid is null then
    return 'belum_masuk';
  end if;

  select c.price into v_harga
  from public.courses c
  where c.id = p_course_id
    and c.status = 'published'
    and not c.is_private;

  if not found then
    return 'tidak_bisa';
  end if;

  -- Sudah terdaftar: pulang tanpa membakar voucher. Orang yang menekan tombol
  -- dua kali, atau membuka tautan lama, tidak boleh kehilangan kode kedua.
  if exists (
    select 1 from public.enrollments e
    where e.learner_id = v_uid and e.course_id = p_course_id
  ) then
    return 'ok';
  end if;

  -- -- Voucher -------------------------------------------------------------
  update public.course_vouchers
     set dipakai_oleh = v_uid,
         dipakai_pada = now()
   where course_id = p_course_id
     and upper(btrim(kode)) = v_bersih
     and dipakai_oleh is null
  returning id into v_voucher;

  if v_voucher is not null then
    insert into public.enrollments (learner_id, course_id)
    values (v_uid, p_course_id)
    on conflict (learner_id, course_id) do nothing
    returning id into v_enrollment;

    /*
     * Catatan pembelian. Dibungkus exception sendiri karena akses lebih
     * penting daripada buku besar: orang ini sudah membayar di Lynk.id, dan
     * baris laporan yang gagal ditulis tidak boleh membuat mereka kehilangan
     * kelas yang sudah dibayar. Kegagalannya terlihat di /admin/purchases
     * sebagai baris yang hilang, bukan sebagai peserta yang terkunci.
     */
    if coalesce(v_harga, 0) > 0 and v_enrollment is not null then
      begin
        insert into public.transactions
          (learner_id, course_id, enrollment_id, amount, currency, status, gateway)
        values
          (v_uid, p_course_id, v_enrollment, v_harga, 'IDR', 'completed', 'lynk.id');
      exception when others then null;
      end;
    end if;

    return 'ok';
  end if;

  -- Kodenya ada, tapi sudah dipakai orang lain. Dibedakan dari "kode salah"
  -- karena tindakan yang perlu diambil pembeli berbeda: salah ketik bisa
  -- diperbaiki sendiri, voucher terpakai harus dibawa ke tim.
  if exists (
    select 1 from public.course_vouchers v
    where v.course_id = p_course_id
      and upper(btrim(v.kode)) = v_bersih
  ) then
    return 'kode_terpakai';
  end if;

  -- -- Kode bersama --------------------------------------------------------
  select k.kode into v_kode
  from public.course_enrol_codes k
  where k.course_id = p_course_id;

  select exists (select 1 from public.course_vouchers v where v.course_id = p_course_id)
    into v_ada_voucher;

  -- Kursus tanpa kode sama sekali tidak lewat sini: jalurnya pendaftaran
  -- biasa. Dijawab sama dengan kursus yang tidak ada supaya fungsi ini tidak
  -- bisa dipakai memeriksa kursus mana yang berkode.
  if v_kode is null then
    return case when v_ada_voucher then 'kode_salah' else 'tidak_bisa' end;
  end if;

  if upper(btrim(v_kode)) <> v_bersih then
    return 'kode_salah';
  end if;

  -- Kode bersama cocok, tapi kelasnya berbayar. Lihat catatan panjang di
  -- kepala berkas: satu kode yang beredar tidak boleh membuka kelas berbayar.
  if coalesce(v_harga, 0) > 0 then
    return 'berbayar';
  end if;

  insert into public.enrollments (learner_id, course_id)
  values (v_uid, p_course_id)
  on conflict (learner_id, course_id) do nothing;

  return 'ok';
end;
$$;

revoke all on function public.gabung_dengan_kode(uuid, text) from public;
grant execute on function public.gabung_dengan_kode(uuid, text) to authenticated;
