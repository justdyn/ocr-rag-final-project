import { COMPOSER_UPLOAD_CONCURRENCY } from '../utils/async-pool.ts'
import { photoFileError, withUploadedPhoto } from '../utils/spj-photo-roles.ts'
import type { SpjEvidence, SpjPhotoGroup, SpjPhotoSlot } from '../utils/spj-photo-roles.ts'
import { attachSpjEvidence } from './spj-package-fields.tsx'

export type PhotoState = {
  evidence: SpjEvidence[]
  selected: string[]
  roles: Record<string, string>
  groups: SpjPhotoGroup[]
  notes: Record<string, string>
}

export type PhotoContext = {
  state: () => PhotoState
  set: (patch: Partial<PhotoState>) => void
  knowledgeId: () => string
  uploading: () => number
  addUploading: (delta: number) => void
  setNotice: (notice: string | null) => void
  clearError: (id: string) => void
  resetErrors: () => void
  ask: (title: string, description: string, trigger: HTMLElement, confirm: () => void) => void
  signal: AbortSignal
  update: () => void
  queueTask: (task: () => void) => void
  save: () => void
}

export function photoActions(ctx: PhotoContext) {
  function remove(index: number, trigger: HTMLElement, slot?: SpjPhotoSlot) {
    const { groups } = ctx.state()
    const group = groups[index]
    const ids = slot ? [group[slot]] : [group.store_photo, group.goods_photo]
    function apply() {
      const { roles, notes, groups } = ctx.state()
      for (const id of ids) if (id) {
        delete roles[id]
        delete notes[id]
        ctx.set({ selected: ctx.state().selected.filter((fileId) => fileId !== id) })
      }
      if (slot) {
        groups[index] = { ...group, [slot]: '' }
        ctx.clearError(`spj-photo-${index}-${slot}`)
      } else {
        groups.splice(index, 1)
        ctx.resetErrors()
      }
      ctx.update()
      ctx.queueTask(() => {
        if (slot) document.getElementById(`spj-photo-${index}-${slot}`)?.focus()
        else document.getElementById(`spj-add-photo-${group.spby_index}`)?.focus()
      })
      ctx.save()
    }
    if (ids.some(Boolean)) ctx.ask(slot ? 'Hapus foto?' : 'Hapus kelompok foto?',
      'Lampiran yang dipilih akan dilepas dari draft SPJ ini.', trigger, apply)
    else apply()
  }

  function add(store: number) {
    const { groups } = ctx.state()
    const { vendor, date, program } = groups.find((group) => group.spby_index === store) ?? groups[store]
    groups.push({ vendor, date, program, spby_index: store })
    const index = groups.length - 1
    ctx.update()
    ctx.queueTask(() => document.getElementById(`spj-photo-${index}-store_photo`)?.focus())
    ctx.save()
  }

  async function upload(file: File, index: number, slot: SpjPhotoSlot, progress: (fraction: number) => void) {
    const knowledgeId = ctx.knowledgeId()
    if (ctx.uploading() >= COMPOSER_UPLOAD_CONCURRENCY) return
    const notice = photoFileError(file)
    ctx.setNotice(notice)
    if (notice) {
      ctx.update()
      return
    }
    ctx.addUploading(1)
    ctx.update()
    try {
      const url = URL.createObjectURL(file)
      try {
        const image = new Image()
        image.src = url
        await image.decode().catch(() => { throw new Error('Foto tidak dapat dibuka. Pilih foto lain.') })
      } finally {
        URL.revokeObjectURL(url)
      }
      if (ctx.signal.aborted) return
      const uploaded = await attachSpjEvidence(file, knowledgeId, progress)
      if (ctx.signal.aborted) return
      const { evidence, selected, roles, groups } = ctx.state()
      ctx.set(withUploadedPhoto({ evidence, selected, roles, groups }, uploaded, index, slot))
      ctx.clearError(`spj-photo-${index}-${slot}`)
    } catch (error) {
      ctx.setNotice(error instanceof Error ? error.message : 'Unggah bukti gagal.')
    } finally {
      ctx.addUploading(-1)
      if (!ctx.signal.aborted) ctx.update()
    }
    ctx.save()
  }

  return { remove, add, upload }
}
