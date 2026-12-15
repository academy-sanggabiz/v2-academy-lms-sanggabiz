"use server"

import { revalidatePath } from "next/cache"

import { requireAdmin } from "@/lib/auth/require-admin"
import {
  buatVoucher,
  hapusVoucher,
  hapusVoucherBelumTerpakai,
  listVouchers,
} from "@/lib/vouchers-admin"
import type { Voucher } from "@/lib/vouchers"
import type { ActionResult } from "@/app/admin/courses/actions"

/**
 * Kode sekali pakai disimpan di luar siklus draf/simpan editor kursus.
 *
 * Alasannya sama dengan kategori di editor yang sama: ini bukan sunting yang
 * bisa dibatalkan. Begitu sebuah kode dibuat, ia sudah bisa ditempel ke
 * Lynk.id dan dibeli orang -- menahannya sampai seseorang menekan "Simpan"
 * berarti tim bisa menyalin kode yang pada akhirnya tidak pernah ada.
 *
 * Konsekuensinya jujur dan ditulis di layar: menutup editor tanpa menyimpan
 * tidak membatalkan kode yang sudah dibuat.
 */

function revalidateCourse() {
  revalidatePath("/admin/courses/[id]/edit", "page")
}

export async function listVouchersAction(courseId: string): Promise<ActionResult<Voucher[]>> {
  try {
    await requireAdmin()
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
  return { ok: true, data: await listVouchers(courseId) }
}

export async function buatVoucherAction(
  courseId: string,
  jumlah: number,
  awalan: string,
  catatan: string
): Promise<ActionResult<Voucher[]>> {
  try {
    await requireAdmin()
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }

  const hasil = await buatVoucher(courseId, jumlah, awalan, catatan)
  if ("error" in hasil) return { ok: false, error: hasil.error }

  revalidateCourse()
  return { ok: true, data: hasil.data }
}

export async function hapusVoucherAction(
  courseId: string,
  voucherId: string
): Promise<ActionResult<undefined>> {
  try {
    await requireAdmin()
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }

  const hasil = await hapusVoucher(courseId, voucherId)
  if ("error" in hasil) return { ok: false, error: hasil.error }

  revalidateCourse()
  return { ok: true, data: undefined }
}

export async function hapusVoucherBelumTerpakaiAction(
  courseId: string
): Promise<ActionResult<{ jumlah: number }>> {
  try {
    await requireAdmin()
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }

  const hasil = await hapusVoucherBelumTerpakai(courseId)
  if ("error" in hasil) return { ok: false, error: hasil.error }

  revalidateCourse()
  return { ok: true, data: hasil.data }
}
