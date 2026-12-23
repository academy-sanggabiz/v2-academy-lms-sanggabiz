-- Kode bersama kini MEMBUKA kelas berbayar. Keputusan pemilik, 23 Des 2026.
--
-- == Apa yang dibatalkan ==
--
-- 20261215010000_pembayaran_lynk.sql menulis panjang-panjang kenapa kode
-- bersama tidak boleh membuka kelas berbayar: satu kode yang beredar membuka
-- kelas itu untuk selamanya, dan kode bersama tidak punya cara membedakan
-- yang sudah membayar dari yang sekadar diberi tahu temannya. Alasan itu
-- masih benar. Yang salah adalah saya memutuskannya sendiri.
--
-- == Kenapa dibatalkan ==
--
-- Diukur pada basis data ini, 22 Des: EMPAT kelas berbayar dibuat dengan kode
-- bersama -- Rp 8.000 sampai Rp 19.000 -- dan keempatnya menolak kodenya
-- sendiri. Pemiliknya mengira sistemnya rusak. Aturan yang membuat orang
-- membangun empat kali hal yang sama lalu menemukan semuanya mati bukan
-- aturan yang menjaga mereka.
--
-- Sebabnya praktis: Lynk.id mengirim pesan yang SAMA ke setiap pembeli. Kode
-- berbeda per orang berarti tim mengirimnya manual tiap penjualan. Untuk
-- kelas seharga Rp 10.000 itu lebih mahal daripada risiko kodenya bocor --
-- dan kodenya bisa diganti kapan saja.
--
-- Jadi pilihannya dikembalikan kepada yang menanggung akibatnya. Kode sekali
-- pakai tetap ada, tetap lebih aman, dan tetap disarankan di layar admin
-- untuk yang nilainya sepadan.
--
-- == Yang TIDAK berubah ==
--
-- Kode tetap wajib: kelas berbayar tanpa kode tetap tidak bisa didaftar
-- sendiri (pagarnya di `enroll()`, cabang tanpa-kode). Voucher tetap sekali
-- pakai. Kode tetap tidak pernah terbaca peserta. Yang bergeser hanya satu
-- kalimat: kode bersama yang COCOK kini diterima walau kelasnya berharga.

/*
 * Catatan pembelian untuk pendaftaran lewat kode.
 *
 * Dipisah jadi fungsinya sendiri karena kini ada DUA jalur yang menghasilkan
 * penjualan -- voucher sekali pakai dan kode bersama di kelas berbayar -- dan
 * pembukuan yang ditulis dua kali akan segera berbeda isinya di satu tempat.
 *
 * Dibungkus exception: akses lebih penting daripada buku besar. Orang ini
 * sudah membayar di Lynk.id, dan baris laporan yang gagal ditulis tidak boleh
 * membuat mereka kehilangan kelas yang sudah dibayar. Kegagalannya terlihat
 * di /admin/purchases sebagai baris yang hilang, bukan sebagai peserta yang
 * terkunci di luar.
 *
 * Tidak menulis apa pun untuk kelas gratis, dan tidak menulis ketika
 * pendaftarannya tidak jadi dibuat (konflik) -- transaksi tanpa pendaftaran
 * adalah baris yatim yang tidak berarti apa-apa di layar pembelian.
 */
create or replace function public.catat_pembelian_kode(
  p_uid uuid,
  p_course_id uuid,
  p_enrollment uuid,
  p_harga numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_harga, 0) <= 0 or p_enrollment is null then
    return;
  end if;
  begin
    insert into public.transactions
      (learner_id, course_id, enrollment_id, amount, currency, status, gateway)
    values
      (p_uid, p_course_id, p_enrollment, p_harga, 'IDR', 'completed', 'lynk.id');
  exception when others then null;
  end;
end;
$$;

revoke all on function public.catat_pembelian_kode(uuid, uuid, uuid, numeric) from public;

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
  --
  -- Diperiksa lebih dulu, dan itu makin penting sekarang: sebuah kelas boleh
  -- punya keduanya, dan kalau kode bersama diperiksa duluan lalu kebetulan
  -- cocok, voucher orang yang sudah membayar tidak pernah terbakar dan tetap
  -- bisa dipakai ulang.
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

    perform public.catat_pembelian_kode(v_uid, p_course_id, v_enrollment, v_harga);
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

  -- Di sinilah aturannya berubah. Dulu: `if v_harga > 0 then return
  -- 'berbayar'`. Sekarang kode yang cocok cukup, berapa pun harganya.
  insert into public.enrollments (learner_id, course_id)
  values (v_uid, p_course_id)
  on conflict (learner_id, course_id) do nothing
  returning id into v_enrollment;

  perform public.catat_pembelian_kode(v_uid, p_course_id, v_enrollment, v_harga);
  return 'ok';
end;
$$;

revoke all on function public.gabung_dengan_kode(uuid, text) from public;
grant execute on function public.gabung_dengan_kode(uuid, text) to authenticated;
