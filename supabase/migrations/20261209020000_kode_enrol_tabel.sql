-- Kode pendaftaran pindah dari kolom `courses.kode_enrol` ke tabelnya sendiri.
--
-- == Kenapa dipindah, satu jam setelah dibuat ==
--
-- RLS mengunci BARIS, bukan kolom. `courses` sengaja bisa dibaca peserta dan
-- bahkan pengunjung anonim untuk kursus terbit -- itulah yang membuat katalog
-- dan halaman kelas bekerja -- dan `getCourseDetail()` membacanya dengan
-- `select("*")`. Jadi kolom `kode_enrol` ikut terkirim ke peramban setiap
-- pengunjung, dan bisa dibaca langsung lewat REST dengan anon key yang memang
-- publik. Kode yang bisa dibaca semua orang bukan kode.
--
-- Hak baca per kolom juga bukan jalan keluar: mencabut satu kolom dari
-- `authenticated` membuat `select *` GAGAL untuk peran itu, dan admin pun
-- memakai peran yang sama -- RLS tidak bisa membedakan admin dari peserta di
-- tingkat kolom.
--
-- Maka: tabel sendiri, dengan policy yang hanya mengizinkan pemilik kursus.
-- Peserta tidak pernah membacanya; yang memeriksanya `gabung_dengan_kode()`,
-- yang `security definer` sehingga boleh melihat tanpa memberi lihat.

drop function if exists public.gabung_dengan_kode(uuid, text);
alter table public.courses drop constraint if exists courses_kode_enrol_panjang;
alter table public.courses drop column if exists kode_enrol;

create table if not exists public.course_enrol_codes (
  course_id uuid primary key references public.courses (id) on delete cascade,
  kode text not null check (length(btrim(kode)) >= 6),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.course_enrol_codes is
  'Kode pendaftaran per kursus. Hanya pemilik kursus yang boleh membacanya; peserta memakainya lewat gabung_dengan_kode().';

alter table public.course_enrol_codes enable row level security;

-- Satu policy untuk semua perintah: yang boleh mengelola kursusnya, boleh
-- mengelola kodenya. `owns_course()` sudah memperlakukan superadmin sebagai
-- superset, jadi tidak perlu cabang kedua.
drop policy if exists "pemilik kursus mengelola kode" on public.course_enrol_codes;
create policy "pemilik kursus mengelola kode" on public.course_enrol_codes
  for all to authenticated
  using (public.owns_course(course_id))
  with check (public.owns_course(course_id));

-- Tidak ada grant untuk anon: pengunjung tidak punya urusan dengan tabel ini.
grant select, insert, update, delete on public.course_enrol_codes to authenticated;

-- Kursus yang punya baris di tabel itu bukan kursus berpendaftaran bebas.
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
  );
$$;

grant execute on function public.is_open_enrollment_course(uuid) to authenticated;

/*
 * Satu-satunya jalan masuk ke kursus berkode.
 *
 * `security definer` karena policy `enrollments` menolak penyisipan mandiri
 * untuk kursus ini, dan karena peserta memang tidak boleh membaca tabel
 * kodenya. Fungsi ini memegang kedua izin itu, dan baru memakainya setelah
 * kodenya cocok.
 *
 * Mengembalikan alasan sebagai teks, bukan melempar: pemanggilnya perlu
 * membedakan "kodenya salah" dari "kursusnya memang tidak bisa didaftar
 * sendiri", dan galat basis data mentah tidak boleh sampai ke layar.
 *
 * Perbandingannya mengabaikan besar-kecil huruf dan spasi di ujung. Kode
 * diketik tangan dari kertas atau papan tulis, dan menolak "cuti2026 " karena
 * satu spasi adalah kekalahan yang tidak perlu.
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

  select k.kode into v_kode
  from public.course_enrol_codes k
  where k.course_id = p_course_id;

  -- Kursus tanpa kode tidak lewat sini: jalurnya pendaftaran biasa. Dijawab
  -- sama dengan kursus yang tidak ada supaya fungsi ini tidak bisa dipakai
  -- memeriksa kursus mana yang berkode.
  if v_kode is null then
    return 'tidak_bisa';
  end if;

  -- Aturan yang sama dengan pendaftaran biasa: belum ada gerbang pembayaran,
  -- jadi kursus berbayar tidak boleh didaftar sendiri walau kodenya benar.
  if coalesce(v_harga, 0) > 0 then
    return 'berbayar';
  end if;

  if upper(btrim(v_kode)) <> upper(btrim(coalesce(p_kode, ''))) then
    return 'kode_salah';
  end if;

  insert into public.enrollments (learner_id, course_id)
  values (v_uid, p_course_id)
  on conflict (learner_id, course_id) do nothing;

  return 'ok';
end;
$$;

revoke all on function public.gabung_dengan_kode(uuid, text) from public;
grant execute on function public.gabung_dengan_kode(uuid, text) to authenticated;

/*
 * Apakah sebuah kursus berkode -- TANPA memberitahu kodenya.
 *
 * Halaman kelas perlu tahu apakah harus menampilkan kotak kode. Tanpa fungsi
 * ini, satu-satunya cara adalah membaca tabel kodenya, dan itu persis yang
 * tidak boleh dilakukan peserta.
 */
create or replace function public.kursus_butuh_kode(cid uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (select 1 from public.course_enrol_codes k where k.course_id = cid);
$$;

grant execute on function public.kursus_butuh_kode(uuid) to anon, authenticated;
