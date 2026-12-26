import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { button, globals, change, confirmationResponse, dom, makeDraft, press, render, routes, spjDetailsFromFields, spjSuggestedSlotsFromFields, SpjDraftStepper, tick } from './spj-stepper-test-harness.tsx'
import type { SpjDraftSerializable } from './spj-review-panel.tsx'

describe('SpjDraftStepper', () => {
  it('adds and removes an extra photo group for the same store', async (t) => {
    let originalFetch = globalThis.fetch
    globalThis.fetch = async () => Response.json({ revision: 'rev-2' })
    t.after(() => { globalThis.fetch = originalFetch })
    let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    await press(view, 'Tambah foto & keterangan')
    assert.equal(view.container.querySelectorAll('textarea').length, 2)
    assert.equal(view.container.querySelectorAll('button[aria-label^="Unggah foto"]').length, 2)
    const remove = Array.from(view.container.querySelectorAll<HTMLButtonElement>('button'))
      .filter((item) => item.textContent?.trim() === 'Hapus').at(-1)!
    assert.match(remove.className, /text-oai-danger hover:bg-oai-danger\/10 hover:text-oai-danger/)
    remove.click()
    await tick()
    assert.equal(view.container.querySelectorAll('textarea').length, 1)
  })

  it('shows a suggestion in the existing editable field without replacing an extracted value', () => {
    assert.equal(spjDetailsFromFields({
      activity: '', program: 'Hasil OCR', suggestions: { activity: 'Saran kegiatan', program: 'Saran program' },
    }).activity, 'Saran kegiatan')
    assert.equal(spjDetailsFromFields({
      activity: '', program: 'Hasil OCR', suggestions: { activity: 'Saran kegiatan', program: 'Saran program' },
    }).program, 'Hasil OCR')
  })

  it('labels suggested fields, hides the label after edits, and restores it for the exact suggestion', async (t) => {
    let draft = makeDraft({ fields: {
      ...makeDraft().fields, activity: '', suggestions: { activity: 'Saran kegiatan', program: 'Saran program' },
      suggested_slots: { activity: 'Saran kegiatan' },
    } })
    let view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    assert.match(view.container.textContent ?? '', /Disarankan otomatis/)
    let activity = view.container.querySelector<HTMLInputElement>('#spj-activity-activity')!
    activity.value = 'Kegiatan petugas'
    change(activity, 'input')
    await tick()
    assert.doesNotMatch(view.container.textContent ?? '', /Disarankan otomatis/)
    activity.value = 'Saran kegiatan'
    change(activity, 'input')
    await tick()
    assert.match(view.container.textContent ?? '', /Disarankan otomatis/)
    assert.deepEqual(spjSuggestedSlotsFromFields({ activity: 'Saran kegiatan', suggested_slots: {
      activity: 'Saran kegiatan', program: 'Saran program',
    } }), { activity: 'Saran kegiatan', program: 'Saran program' })
    assert.deepEqual(spjSuggestedSlotsFromFields({ activity: 'Dari OCR', suggestions: {
      activity: 'Saran kegiatan',
    } }), {})
    assert.deepEqual(spjSuggestedSlotsFromFields({ activity: '' }), {})
  })

  it('restores saved evidence roles, both photo selections and the note', async (t) => {
    let draft = makeDraft()
    draft.fields.evidence_notes = { store: 'Catatan tersimpan' }
    let view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    assert.deepEqual(Array.from(view.container.querySelectorAll('img')).map((image) => image.getAttribute('src')), ['store', 'goods'].map((fileId) => routes.files.content.href({ fileId })))
    assert.doesNotMatch(view.container.textContent ?? '', /nota\.jpg/)
    assert.equal(view.container.querySelector('textarea')?.value, 'Catatan tersimpan')
  })

  it('uploads both photo slots, shows pending and errors, and explains the disabled note', async (t) => {
    let draft = makeDraft()
    draft.fields.photo_groups = [{ vendor: 'Toko Uji' }]
    let view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    let originals = { Image: globals.Image, XMLHttpRequest: globals.XMLHttpRequest, fetch: globals.fetch }
    t.after(() => Object.assign(globals, originals))
    let finishUpload = () => {}
    let responseId = ''
    let fail = false
    globals.Image = class { async decode() {} }
    globals.XMLHttpRequest = class {
      upload = {}
      status = 201
      responseText = ''
      onload?: () => void
      open(method: string, url: string) {
        assert.equal(method, 'POST')
        assert.equal(url, routes.files.upload.href())
      }
      setRequestHeader() {}
      send(body: FormData) {
        assert.equal(body.get('source_role'), 'user_photo')
        let file = body.get('file') as File
        responseId = file.name
        finishUpload = () => {
          this.status = fail ? 500 : 201
          this.responseText = JSON.stringify({ file: { id: file.name, filename: file.name } })
          this.onload?.()
        }
      }
    }
    globalThis.fetch = async (url, init) => {
      let preflight = await confirmationResponse(url, init)
      if (preflight) return preflight
      if (url === routes.spjOutput.generate.href({ draftId: draft.id })) {
        let payload = JSON.parse(String(init?.body))
        assert.equal(payload.evidence_roles['toko-baru.png'], 'store_photo')
        assert.equal(payload.evidence_roles['barang.jpg'], 'goods_photo')
        assert.ok(payload.evidence_ids.includes('toko-baru.png') && payload.evidence_ids.includes('barang.jpg'))
        return Response.json({ detail: 'Permintaan diuji.' }, { status: 502 })
      }
      assert.equal(url, routes.knowledge.addFile.href({ knowledgeId: draft.knowledge_id }))
      assert.deepEqual(JSON.parse(String(init?.body)), { file_id: responseId })
      return new Response(null, { status: 204 })
    }
    function choose(index: number, name: string, type: string) {
      let input = view.container.querySelectorAll<HTMLInputElement>('input[type="file"]')[index]
      assert.ok(input)
      Object.defineProperty(input, 'files', { configurable: true, value: [new File(['photo'], name, { type })] })
      change(input)
    }
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    assert.ok(view.container.querySelector('textarea')?.disabled)
    assert.equal(view.container.querySelector<HTMLTextAreaElement>('textarea')?.value, '')
    assert.match(view.container.textContent ?? '', /Unggah foto untuk mengisi keterangan\./)
    choose(0, 'nota.pdf', 'application/pdf')
    await tick()
    assert.match(view.container.querySelector('[role="alert"]')?.textContent ?? '', /PNG atau JPEG/)
    assert.equal(responseId, '')
    choose(0, 'toko.png', 'image/png')
    await tick()
    assert.match(view.container.querySelector('[role="status"]')?.textContent ?? '', /Mengunggah/)
    assert.ok(button(view, 'Lanjut').disabled)
    finishUpload()
    await tick()
    assert.equal(view.container.querySelector('img')?.getAttribute('src'), routes.files.content.href({ fileId: 'toko.png' }))
    await press(view, 'Hapus foto toko')
    assert.ok(view.container.querySelector('dialog[aria-label="Hapus foto?"]'))
    await press(view, 'Hapus')
    assert.ok(view.container.querySelector('button[aria-label="Unggah foto toko"]'))
    choose(0, 'toko-baru.png', 'image/png')
    await tick()
    finishUpload()
    await tick()
    assert.equal(view.container.querySelector('img')?.getAttribute('src'), routes.files.content.href({ fileId: 'toko-baru.png' }))
    assert.equal(view.container.querySelector('textarea')?.disabled, false)
    assert.doesNotMatch(view.container.textContent ?? '', /Unggah foto untuk mengisi keterangan/)
    fail = true
    choose(0, 'barang.jpg', 'image/jpeg')
    await tick()
    finishUpload()
    await tick()
    assert.ok(view.container.querySelector('[role="alert"]')?.textContent)
    assert.equal(view.container.querySelectorAll('img').length, 1)
    fail = false
    choose(0, 'barang.jpg', 'image/jpeg')
    await tick()
    finishUpload()
    await tick()
    assert.equal(view.container.querySelectorAll('img')[1]?.getAttribute('src'), routes.files.content.href({ fileId: 'barang.jpg' }))
    await press(view, 'Lanjut')
    await press(view, 'Buat draft')
    assert.equal(view.container.querySelector('[role="alert"]')?.textContent, 'Permintaan diuji.')
  })

  for (let method of ['Escape', 'X', 'overlay']) {
    it(`returns focus to Draft SPJ on ${method} and protects edits`, async (t) => {
      let opener = document.createElement('button')
      opener.textContent = 'Draft SPJ'
      let focus = t.mock.method(opener, 'focus')
      let closed = 0
      let view = render(<SpjDraftStepper draft={makeDraft()} opener={opener} onClose={() => { closed++ }} onGenerated={() => {}} />)
      t.after(view.cleanup)
      function dismiss() {
        let dialog = view.container.querySelector('[role="dialog"]')!
        if (method === 'Escape') {
          let event = new dom.window.Event('keydown', { cancelable: true })
          Object.defineProperty(event, 'key', { value: 'Escape' })
          window.dispatchEvent(event)
        } else if (method === 'X') {
          dialog.querySelector<HTMLButtonElement>('button[aria-label="Tutup dialog"]')!.click()
        } else {
          (dialog.parentElement as HTMLElement).click()
        }
      }
      let activity = view.container.querySelector('input')!
      activity.value = 'Kegiatan diubah'
      change(activity, 'input')
      await tick()
      dismiss()
      await tick()
      assert.match(view.container.textContent ?? '', /Tutup tanpa menyimpan\?/)
      assert.equal(closed, 0)
      assert.equal(focus.mock.callCount(), 0)
      await press(view, 'Batal')
      assert.equal(view.container.querySelector('input')?.value, 'Kegiatan diubah')
      dismiss()
      await tick()
      await press(view, 'Tutup')
      assert.equal(closed, 1)
      assert.equal(focus.mock.callCount(), 1)
    })
  }

  it('keeps OCR evidence read-only and exposes only the three per-store photo fields', async () => {
    let draft = makeDraft()
    draft.fields.evidence_roles = { receipt: 'store_photo', store: 'store_photo', goods: 'goods_photo' }
    draft.fields.photo_groups = [{ vendor: 'Toko Uji', store_photo: 'receipt', goods_photo: 'goods' }]
    let view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    assert.equal(view.container.querySelector('[aria-label="Sumber OCR"]'), null)
    assert.equal(view.container.querySelector('[aria-label="Sumber OCR"] select'), null)
    await press(view, 'Lanjut')
    assert.doesNotMatch(view.container.textContent ?? '', /nota\.jpg/)
    let perStoreFields = Array.from(view.container.querySelectorAll('label')).map((label) => label.textContent?.trim() ?? '')
      .filter((text) => /^(Foto toko|Foto barang|Keterangan)/.test(text))
    assert.deepEqual(perStoreFields.map((text) => text.startsWith('Foto toko') ? 'Foto toko' :
      text.startsWith('Foto barang') ? 'Foto barang' : 'Keterangan').sort(), ['Foto barang', 'Foto toko', 'Keterangan'])
    assert.equal(view.container.querySelector('select'), null)
    assert.ok(view.container.querySelector('button[aria-label="Unggah foto toko"]'))
    view.cleanup()
  })

  it('keeps null quantity and price editable and totals only known values', async (t) => {
    let draft = makeDraft()
    draft.fields.lines = [{ ...draft.fields.lines[0], qty: null, unit_price: null, line_total: null }]
    let view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    await press(view, 'Lanjut')
    let qty = view.container.querySelector<HTMLInputElement>('#spj-line-0-qty')!
    let price = view.container.querySelector<HTMLInputElement>('#spj-line-0-price')!
    assert.equal(qty.value, '')
    assert.equal(price.value, '')
    price.value = '1000'
    change(price, 'input')
    await tick()
    assert.match(view.container.textContent ?? '', /Total Rp\s?0/)
    qty.value = '2'
    change(qty, 'input')
    await tick()
    assert.match(view.container.textContent ?? '', /Total Rp\s?2\.000/)
  })

  it('offers Simpan on the first step so a blank draft can be saved without validating', async (t) => {
    const view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    assert.ok(button(view, 'Simpan'))
    assert.match(view.container.textContent ?? '', /Langkah 1 dari/)
  })

  it('keeps a cleared store name blank instead of refilling it from the opened draft', async (t) => {
    const draft = makeDraft()
    draft.fields.vendor = 'Toko Awal'
    draft.fields.photo_groups = [{ vendor: 'Toko Awal' }]
    const view = render(<SpjDraftStepper draft={draft} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    const bodies: Record<string, unknown>[] = []
    t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Response.json({ revision: 'rev-2' })
    })
    await press(view, 'Lanjut')
    const name = view.container.querySelector<HTMLInputElement>('#spj-shop-0-name')!
    name.value = ''
    change(name, 'input')
    await tick()
    await press(view, 'Simpan')
    assert.equal((bodies[0].photo_groups as { vendor: string }[])[0].vendor, '')
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    assert.doesNotMatch(view.container.textContent ?? '', /Toko Awal/)
  })

  it('saves corrected OCR descriptions, adds manual items, and deletes only the manual row', async (t) => {
    const view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    const saved: SpjDraftSerializable['fields']['lines'][] = []
    t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      saved.push(JSON.parse(String(init?.body)).lines)
      return Response.json({ revision: 'rev-2' })
    })
    const type = async (id: string, value: string) => {
      const input = view.container.querySelector<HTMLInputElement>('#' + id)!
      input.value = value
      change(input, 'input')
      await tick()
    }
    await press(view, 'Lanjut')
    await type('spj-line-0-description', 'Kertas A4 putih')
    assert.match(view.container.textContent ?? '', /Diedit/)
    await press(view, '+ Tambah barang')
    assert.match(view.container.textContent ?? '', /Belum diisi/)
    await type('spj-line-1-description', 'Ongkos kirim')
    await type('spj-line-1-qty', '2')
    await type('spj-line-1-price', '3000')
    assert.match(view.container.textContent ?? '', /Subtotal\s*Rp\s?8\.000/)
    assert.match(view.container.textContent ?? '', /Total Rp\s?8\.000/)
    await press(view, 'Simpan')
    assert.equal(saved[0][0].desc, 'Kertas A4 putih')
    assert.equal(saved[0][0].edited, true)
    assert.equal(saved[0][1].source, 'manual')
    assert.match(button(view, 'Hapus barang').className, /text-oai-danger/)
    assert.doesNotMatch(button(view, 'Kecualikan barang').className, /danger/)
    await press(view, 'Hapus barang')
    assert.ok(view.container.querySelector('dialog[aria-label="Hapus barang?"]'))
    assert.match(view.container.querySelector('dialog[aria-label="Hapus barang?"] footer button:last-child, dialog[aria-label="Hapus barang?"] button:last-of-type')!.className, /bg-oai-accent-red/)
    await press(view, 'Hapus')
    assert.deepEqual(saved[1].map((line) => line.desc), ['Kertas A4 putih'])
  })

  it('removes and restores receipt rows with their amounts and saves the original row count', async (t) => {
    const view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    t.after(view.cleanup)
    const requests = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body))
      assert.equal(body.lines.length, 1)
      assert.equal(body.lines[0].included, requests.mock.callCount() > 0)
      return Response.json({ revision: 'rev-2' })
    })
    await press(view, 'Lanjut')
    assert.match(view.container.querySelector('[data-spj-item-values]')?.className ?? '', /grid-cols-3/)
    assert.match(view.container.textContent ?? '', /Subtotal\s*Rp\s?2\.000/)
    await press(view, 'Kecualikan barang')
    assert.equal(view.container.querySelector('[data-spj-item]'), null)
    assert.match(view.container.textContent ?? '', /Total Rp\s?0/)
    assert.equal(requests.mock.callCount(), 1)
    assert.match(view.container.textContent ?? '', /Tersimpan/)
    await press(view, 'Urungkan')
    assert.match(view.container.textContent ?? '', /Total Rp\s?2\.000/)
    assert.doesNotMatch(view.container.textContent ?? '', /Diedit/)
    const storeCard = view.container.querySelector('[aria-labelledby="spj-store-0"]')!
    const itemCard = view.container.querySelector('[data-spj-item]')!
    const action = view.container.querySelector<HTMLButtonElement>('[aria-label="Kecualikan barang"]')!
    const amount = view.container.querySelector<HTMLOutputElement>('[data-spj-item-values] output')!
    assert.match(storeCard.className, /p-oai-8 sm:p-oai-12/)
    assert.match(itemCard.className, /p-oai-8[\s\S]*sm:p-oai-12/)
    assert.match(itemCard.querySelector('div')!.className, /items-end/)
    // exclusion is reversible (Urungkan/Pulihkan), so it stays neutral; danger is for irreversible removal
    assert.doesNotMatch(action.className, /danger/)
    assert.match(action.className, /text-oai-text-secondary/)
    assert.match(amount.className, /text-right[\s\S]*tabular-nums/)
  })

  it('appends generated message with three output cards', async () => {
    let originalFetch = globalThis.fetch
    let generated: unknown
    let body: Record<string, unknown> = {}
    let calls: string[] = []
    globalThis.fetch = async (input, init) => {
      calls.push(String(input))
      let preflight = await confirmationResponse(input, init)
      if (preflight) return preflight
      assert.equal(String(input), routes.spjOutput.generate.href({ draftId: 'draft-1' }))
      body = JSON.parse(String(init?.body))
      return Response.json({ message: { id: 'm2', role: 'assistant', content: 'Draft SPJ v1 siap diunduh.' },
        spj_output: { id: 'out-1', version: 1, files: [
          { kind: 'xlsx', filename: 'SPBY-v1.xlsx', size: 100, href: '' },
          { kind: 'docx', filename: 'SPJ-v1.docx', size: 110, href: '' },
          { kind: 'pdf', filename: 'Draft-SPJ-v1.pdf', size: 120, href: '' },
        ] } })
    }
    try {
      let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}}
        onGenerated={(message) => { generated = message }} />)
      await press(view, 'Lanjut')
      let vendor = Array.from(view.container.querySelectorAll('label')).find((label) => label.textContent === 'Nama toko')!.querySelector('input')!
      vendor.value = 'Toko Holand'
      change(vendor, 'input')
      await tick()
      await press(view, 'Lanjut')
      await press(view, 'Lanjut')
      button(view, 'Buat draft').click()
      await tick()
      assert.equal((body.lines as unknown[])?.length, 1)
      assert.equal((body.photo_groups as { vendor: string }[])[0].vendor, 'Toko Holand')
      assert.equal((body.details as { vendor?: string }).vendor, 'Toko Holand')
      assert.deepEqual(calls, [routes.spj.update.href({ draftId: 'draft-1' }),
        `${routes.spj.exportDraft.href({ draftId: 'draft-1' })}?preview=true&format=pdf`,
        routes.spj.confirm.href({ draftId: 'draft-1' }), routes.spjOutput.generate.href({ draftId: 'draft-1' })])
      assert.equal((generated as { content: string }).content, 'Draft SPJ v1 siap diunduh.')
      assert.equal((generated as { spj_output: { files: unknown[] } }).spj_output.files.length, 3)
      view.cleanup()
    } finally { globalThis.fetch = originalFetch }
  })

  for (let status of [422, 502]) {
    it(`keeps dialog open with backend ${status} message`, async () => {
      let originalFetch = globalThis.fetch
      globalThis.fetch = async (input, init) => {
        let preflight = await confirmationResponse(input, init)
        if (preflight) return preflight
        return Response.json({ detail: 'Foto terdeteksi sebagai nota.' }, { status })
      }
      try {
        let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
        await press(view, 'Lanjut'); await press(view, 'Lanjut'); await press(view, 'Lanjut')
        button(view, 'Buat draft').click()
        await tick()
        assert.ok(view.container.querySelector('[role="dialog"]'))
        assert.equal(view.container.querySelector('[role="alert"]')?.textContent, 'Foto terdeteksi sebagai nota.')
        view.cleanup()
      } finally { globalThis.fetch = originalFetch }
    })
  }
})
