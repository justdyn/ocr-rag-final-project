import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document', 'window', 'HTMLElement', 'Element', 'Node', 'NodeList', 'Text', 'Comment',
  'DocumentFragment', 'CharacterData', 'CSSStyleDeclaration', 'MutationObserver', 'customElements',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
;(dom.window as unknown as { matchMedia: () => { matches: boolean } }).matchMedia = () => ({ matches: true })
class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }
  deleteRule(index: number) { this.cssRules.splice(index, 1) }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

let { render } = await import('remix/component/test')
let { routes } = await import('../routes.ts')
let { SpjDraftStepper } = await import('./spj-draft-stepper.tsx')
let { spjDetailsFromFields, spjSuggestedSlotsFromFields } = await import('./spj-package-fields.tsx')
import type { SpjDraftSerializable } from './spj-review-panel.tsx'

function change(element: Element, type: 'change' | 'input' = 'change') {
  element.dispatchEvent(new dom.window.Event(type, { bubbles: true }))
}

function makeDraft(overrides: Record<string, unknown> = {}): SpjDraftSerializable {
  return {
    id: 'draft-1', knowledge_id: 'kb-1', conversation_id: 'chat-1', document_total_computed: 2000,
    confirmed: false, revision: 'rev-1', fields: {
      vendor: 'Toko Uji', date: '2026-11-24', currency: 'IDR', activity: 'Kegiatan', program: 'Sistem Informasi',
      payee: 'Bendahara', purpose: 'Kertas kegiatan', recipient_nip: '001',
      lines: [{ desc: 'Kertas A4', qty: 2, unit_price: 1000, line_total: 2000, spby_index: 0, file_id: 'receipt' }],
      evidence: [
        { id: 'receipt', name: 'nota.jpg', receipt_hint: true },
        { id: 'store', name: 'toko.jpg' }, { id: 'goods', name: 'barang.jpg' },
      ], evidence_ids: ['receipt', 'store', 'goods'],
      evidence_roles: { receipt: 'receipt', store: 'store_photo', goods: 'goods_photo' },
      photo_groups: [{ vendor: 'Toko Uji', store_photo: 'store', goods_photo: 'goods' }],
      evidence_notes: {},
    }, ...overrides,
  } as unknown as SpjDraftSerializable
}

function button(view: ReturnType<typeof render>, label: string): HTMLButtonElement {
  let found = Array.from(view.container.querySelectorAll('button')).find((item) => item.textContent?.includes(label))
  assert.ok(found, `button ${label} exists`)
  return found
}

async function tick() { await new Promise<void>((resolve) => setImmediate(resolve)) }
async function confirmationResponse(input: RequestInfo | URL, init?: RequestInit): Promise<Response | null> {
  let url = String(input)
  if (url === routes.spj.update.href({ draftId: 'draft-1' })) return Response.json({})
  if (url.startsWith(routes.spj.exportDraft.href({ draftId: 'draft-1' })))
    return new Response('%PDF', { headers: { 'X-SPJ-Revision': '1.digest' } })
  if (url === routes.spj.confirm.href({ draftId: 'draft-1' })) {
    assert.equal(init?.method, 'POST')
    assert.equal(new Headers(init?.headers).get('X-SPJ-Revision'), '1.digest')
    return Response.json({ confirmed: true })
  }
  return null
}
async function press(view: ReturnType<typeof render>, label: string) {
  button(view, label).click()
  await tick()
}

describe('SpjDraftStepper', () => {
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
    assert.deepEqual(Array.from(view.container.querySelectorAll('select')).map((select) => select.value),
      ['receipt', 'store_photo', 'goods_photo', 'store', 'goods'])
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
        assert.equal(payload.evidence_roles['toko.png'], 'store_photo')
        assert.equal(payload.evidence_roles['barang.jpg'], 'goods_photo')
        assert.ok(payload.evidence_ids.includes('toko.png') && payload.evidence_ids.includes('barang.jpg'))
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
    assert.equal(view.container.querySelectorAll('select')[4].value, 'toko.png')
    assert.equal(view.container.querySelector('textarea')?.disabled, false)
    assert.doesNotMatch(view.container.textContent ?? '', /Unggah foto untuk mengisi keterangan/)
    fail = true
    choose(1, 'barang.jpg', 'image/jpeg')
    await tick()
    finishUpload()
    await tick()
    assert.ok(view.container.querySelector('[role="alert"]')?.textContent)
    assert.equal(view.container.querySelectorAll('select')[5].value, '')
    fail = false
    choose(1, 'barang.jpg', 'image/jpeg')
    await tick()
    finishUpload()
    await tick()
    assert.equal(view.container.querySelectorAll('select')[6].value, 'barang.jpg')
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

  it('marks completed, current and upcoming steps; only completed steps are focusable buttons', async () => {
    let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    let states = () => Array.from(view.container.querySelectorAll('nav li')).map((li) => li.getAttribute('data-state'))
    assert.deepEqual(states(), ['current', 'upcoming', 'upcoming', 'upcoming'])
    assert.equal(view.container.querySelectorAll('nav button').length, 0)
    await press(view, 'Lanjut')
    assert.deepEqual(states(), ['completed', 'current', 'upcoming', 'upcoming'])
    assert.equal(view.container.querySelectorAll('nav [aria-current="step"]').length, 1)
    assert.equal(view.container.querySelectorAll('nav button').length, 1)
    view.container.querySelector<HTMLButtonElement>('nav button')!.click()
    await tick()
    assert.deepEqual(states(), ['current', 'upcoming', 'upcoming', 'upcoming'])
    view.cleanup()
  })

  it('validates each step and keeps extracted line count locked', async () => {
    let view = render(<SpjDraftStepper draft={makeDraft({ fields: { ...makeDraft().fields, activity: '' } })}
      opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    assert.match(view.container.querySelector('[role="alert"]')?.textContent ?? '', /nama kegiatan/)
    assert.equal(view.container.querySelectorAll('[aria-current="step"]').length, 1)
    view.cleanup()

    view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    assert.equal(view.container.querySelectorAll('input[type="number"]').length, 2)
    assert.equal(Array.from(view.container.querySelectorAll('button')).some((item) => /Tambah|Hapus baris/.test(item.textContent ?? '')), false)
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    assert.ok(view.container.textContent?.includes('Tinjau'))
    view.cleanup()
  })

  it('does not offer photo slots to receipt evidence', async () => {
    let view = render(<SpjDraftStepper draft={makeDraft()} opener={null} onClose={() => {}} onGenerated={() => {}} />)
    await press(view, 'Lanjut')
    await press(view, 'Lanjut')
    let receiptSelect = Array.from(view.container.querySelectorAll('select')).find((select) =>
      select.closest('label')?.textContent?.includes('nota.jpg'))
    assert.ok(receiptSelect?.disabled)
    assert.deepEqual(Array.from(receiptSelect.options).map((option) => option.value), ['receipt'])
    view.cleanup()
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
