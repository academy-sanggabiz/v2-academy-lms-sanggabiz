-- Kode pendaftaran kursus.
--
-- Keadaan ketiga di antara dua yang sudah ada. Sebelumnya sebuah kursus hanya
-- bisa "publik bebas" (siapa pun menekan Ikuti) atau "privat" (tidak terlihat,
-- admin yang mendaftarkan). Yang kurang: kursus yang BOLEH dilihat siapa saja
-- -- judul, kurikulum, halaman jualannya -- tetapi pendaftarannya hanya untuk
-- orang yang diberi kodenya.
--
-- Kodenya dibagikan di luar sistem: dicetak, dikirim lewat percakapan, atau
-- disebut di ruang pelatihan. Itu sekaligus menjawab penghalang nyata yang
-- tercatat di docs/KESIAPAN-PAKAI.md butir 1 -- pengiriman surel belum bisa
-- diandalkan, dan kode tidak membutuhkannya sama sekali.
--
-- == Pagarnya di sini, bukan di tombol ==
--
-- Peserta boleh menyisipkan barisnya sendiri ke `enrollments`, dibatasi
-- `is_open_enrollment_course()`. Kalau kodenya hanya diperiksa di layar,
-- siapa pun bisa mengirim permintaan langsung ke REST dan terdaftar tanpa
-- pernah mengetik kode. Karena itu fungsi penjaga itu kini MENOLAK kursus
-- berkode, dan satu-satunya jalan masuk adalah `gabung_dengan_kode()` yang
-- memeriksa kodenya lebih dulu.
--
-- Aditif: kolomnya boleh kosong, dan kursus yang ada tetap berperilaku persis
-- seperti sebelumnya.

alter table public.courses
  add column if not exists kode_enrol text;

comment on column public.courses.kode_enrol is
  'Kode yang harus diketik peserta untuk mendaftar. Kosong berarti pendaftaran bebas.';

-- Kode pendek gampang ditebak, dan satu kursus pelatihan bukan brankas --
-- enam huruf sudah memadai untuk menahan tebakan iseng. Dibatasi di sini,
-- bukan hanya di layar admin, supaya jalur mana pun tunduk pada aturan sama.
alter table public.courses
  drop constraint if exists courses_kode_enrol_panjang;
alter table public.courses
  add constraint courses_kode_enrol_panjang
  check (kode_enrol is null or length(btrim(kode_enrol)) >= 6);

-- Kursus berkode bukan kursus yang pendaftarannya terbuka.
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
      and c.kode_enrol is null
  );
$$;

grant execute on function public.is_open_enrollment_course(uuid) to authenticated;

/*
 * Satu-satunya jalan masuk ke kursus berkode.
 *
 * `security definer` karena policy `enrollments` sengaja menolak penyisipan
 * mandiri untuk kursus ini; fungsi inilah yang memegang izinnya, dan ia baru
 * menyisipkan setelah kodenya cocok.
 *
 * Mengembalikan alasan sebagai teks, bukan melempar: pemanggilnya perlu
 * membedakan "kodenya salah" (pesan untuk peserta) dari "kursusnya memang
 * tidak bisa didaftar sendiri" (pesan lain), dan galat basis data mentah
 * tidak boleh sampai ke layar.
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

  select c.kode_enrol, c.price
    into v_kode, v_harga
  from public.courses c
  where c.id = p_course_id
    and c.status = 'published'
    and not c.is_private;

  if not found or v_kode is null then
    -- Kursus tidak ada, belum terbit, privat, atau memang tidak berkode.
    -- Semuanya dijawab sama supaya fungsi ini tidak bisa dipakai memeriksa
    -- kursus mana yang berkode.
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
