"use client"

import { useMemo, useState, useTransition } from "react"
import { Copy, Download, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { StatusMessage } from "@/components/ui/status-message"
import { useI18n } from "@/components/i18n/LocaleProvider"
import { MAKS_VOUCHER_SEKALI, voucherKeCsv, type Voucher } from "@/lib/vouchers"
import {
  buatVoucherAction,
  hapusVoucherAction,
  hapusVoucherBelumTerpakaiAction,
} from "@/app/admin/courses/voucher-actions"

/**
 * Pembuatan dan pengelolaan kode sekali pakai, di dalam editor kursus.
 *
 * Hidup di LUAR siklus draf/simpan editor, dan itu disebutkan di layar.
 * Begitu sebuah kode dibuat ia sudah bisa ditempel ke Lynk.id dan dibeli
 * orang; menahannya sampai seseorang menekan "Simpan" berarti tim bisa
 * menyalin kode yang pada akhirnya tidak pernah ada.
 *
 * Satu hal yang sengaja TIDAK ada di sini: tombol untuk melihat kode yang
 * sudah terpakai dalam bentuk yang mudah disalin massal. Kode terpakai hanya
 * berguna sebagai catatan siapa membayar apa, dan daftar yang gampang disalin
 * mengundang pemakaian ulang yang tidak akan berhasil.
 */
export function VoucherPanel({ courseId, awal }: { courseId: string; awal: Voucher[] }) {
  const { t } = useI18n()
  // Tipenya disimpulkan dari `awal`; menulis <Voucher[]> di sini hanya
  // mengulang apa yang sudah ada di tanda tangan prop.
  const [vouchers, setVouchers] = useState(awal)
  const [jumlah, setJumlah] = useState("10")
  const [awalan, setAwalan] = useState("")
  const [catatan, setCatatan] = useState("")
  const [galat, setGalat] = useState("")
  const [membuat, startBuat] = useTransition()
  const [menghapus, startHapus] = useTransition()
  const [hapusSatu, setHapusSatu] = useState<string | null>(null)

  const belumTerpakai = useMemo(() => vouchers.filter((v) => !v.dipakai_oleh), [vouchers])

  function buat() {
    const n = Number.parseInt(jumlah, 10)
    if (!Number.isInteger(n) || n < 1 || n > MAKS_VOUCHER_SEKALI) {
      setGalat(`Isi jumlah antara 1 dan ${MAKS_VOUCHER_SEKALI}.`)
      return
    }
    startBuat(async () => {
      setGalat("")
      const hasil = await buatVoucherAction(courseId, n, awalan, catatan)
      if (!hasil.ok) {
        setGalat(hasil.error)
        return
      }
      // Yang baru di atas: itulah yang akan disalin orang berikutnya.
      setVouchers((lama) => [...hasil.data, ...lama])
      toast.success(`${hasil.data.length} kode dibuat.`)
    })
  }

  async function salinSatu() {
    const kode = belumTerpakai[0]?.kode
    if (!kode) {
      setGalat(t.editor.voucherNoneLeft)
      return
    }
    try {
      await navigator.clipboard.writeText(kode)
      toast.success(`${t.editor.voucherCopied} ${kode}`)
    } catch {
      // Papan klip bisa ditolak peramban (izin, atau halaman tanpa https).
      // Kodenya tetap ditunjukkan supaya masih bisa disalin tangan.
      setGalat(`Tidak bisa menyalin otomatis. Kodenya: ${kode}`)
    }
  }

  function unduh() {
    const berkas = new Blob([voucherKeCsv(vouchers)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(berkas)
    const a = document.createElement("a")
    a.href = url
    a.download = `kode-${courseId}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function hapus(id: string) {
    startHapus(async () => {
      setGalat("")
      const hasil = await hapusVoucherAction(courseId, id)
      setHapusSatu(null)
      if (!hasil.ok) {
        setGalat(hasil.error)
        return
      }
      setVouchers((lama) => lama.filter((v) => v.id !== id))
    })
  }

  function hapusSemuaBelumTerpakai() {
    startHapus(async () => {
      setGalat("")
      const hasil = await hapusVoucherBelumTerpakaiAction(courseId)
      if (!hasil.ok) {
        setGalat(hasil.error)
        return
      }
      setVouchers((lama) => lama.filter((v) => v.dipakai_oleh))
      toast.success(`${hasil.data.jumlah} kode dihapus.`)
    })
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-3">
      <p className="text-xs text-muted-foreground">{t.editor.voucherImmediate}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="voucher-jumlah" className="text-sm font-medium">
            {t.editor.voucherCountLabel}
          </Label>
          <Input
            id="voucher-jumlah"
            inputMode="numeric"
            value={jumlah}
            onChange={(e) => setJumlah(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="voucher-awalan" className="text-sm font-medium">
            {t.editor.voucherPrefixLabel}
          </Label>
          <Input
            id="voucher-awalan"
            value={awalan}
            placeholder={t.editor.voucherPrefixPlaceholder}
            onChange={(e) => setAwalan(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="voucher-catatan" className="text-sm font-medium">
            {t.editor.voucherNoteLabel}
          </Label>
          <Input
            id="voucher-catatan"
            value={catatan}
            placeholder={t.editor.voucherNotePlaceholder}
            onChange={(e) => setCatatan(e.target.value)}
          />
        </div>
      </div>

      <StatusMessage>{galat}</StatusMessage>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="bg-brand-gradient text-white hover:brightness-105"
          pending={membuat}
          pendingLabel={t.editor.voucherCreating}
          onClick={buat}
        >
          {t.editor.voucherCreate}
        </Button>
        <Button type="button" variant="outline" onClick={salinSatu} disabled={vouchers.length === 0}>
          <Copy className="size-4" aria-hidden />
          {t.editor.voucherCopyNext}
        </Button>
        <Button type="button" variant="outline" onClick={unduh} disabled={vouchers.length === 0}>
          <Download className="size-4" aria-hidden />
          {t.editor.voucherExport}
        </Button>
      </div>

      {vouchers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.editor.voucherEmpty}</p>
      ) : (
        <>
          <p className="text-sm font-medium">
            {belumTerpakai.length} {t.editor.voucherSummary} {vouchers.length}
          </p>

          {/* Daftarnya bisa panjang. Digulir di dalam kotaknya sendiri, bukan
              membuat seluruh halaman admin melebar -- lihat STANDAR 1.4.10. */}
          <div className="max-h-72 overflow-y-auto rounded-md border border-border">
            <ul className="divide-y divide-border">
              {vouchers.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <code className="font-mono text-sm font-semibold">{v.kode}</code>
                  <span
                    className={
                      v.dipakai_oleh
                        ? "text-xs text-muted-foreground"
                        : "text-xs font-medium text-primary"
                    }
                  >
                    {v.dipakai_oleh ? t.editor.voucherStatusUsed : t.editor.voucherStatusUnused}
                  </span>
                  {v.nama_pemakai && (
                    <span className="text-xs text-muted-foreground">{v.nama_pemakai}</span>
                  )}
                  {!v.dipakai_oleh && (
                    <AlertDialog
                      open={hapusSatu === v.id}
                      onOpenChange={(next) => {
                        if (!next && menghapus) return
                        setHapusSatu(next ? v.id : null)
                      }}
                    >
                      <AlertDialogTrigger
                        render={
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="ml-auto"
                            aria-label={`${t.editor.voucherDeleteOne} ${v.kode}`}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>{t.editor.voucherDeleteOne}</AlertDialogTitle>
                          <AlertDialogDescription>{v.kode}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                          <AlertDialogAction
                            pending={menghapus}
                            pendingLabel={t.editor.voucherDeleting}
                            onClick={(e) => {
                              e.preventDefault()
                              hapus(v.id)
                            }}
                          >
                            {t.editor.voucherDeleteOne}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {belumTerpakai.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button type="button" variant="outline" size="sm">
                    {t.editor.voucherDeleteUnused}
                  </Button>
                }
              />
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t.editor.voucherDeleteUnused}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {belumTerpakai.length} {t.editor.voucherSummary} {vouchers.length}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                  <AlertDialogAction
                    pending={menghapus}
                    pendingLabel={t.editor.voucherDeleting}
                    onClick={(e) => {
                      e.preventDefault()
                      hapusSemuaBelumTerpakai()
                    }}
                  >
                    {t.editor.voucherDeleteUnused}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </>
      )}
    </div>
  )
}
