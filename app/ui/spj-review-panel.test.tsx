/**
 * SPJ Review panel component test (node:test + remix/component/test + linkedom).
 * Verifies Confirm POST call, Download link wiring, and empty-state rendering.
 */
import assert from 'node:assert/strict'
import { describe, it, before, after } from 'node:test'
import { parseHTML } from 'linkedom'

// --- DOM shim (must run before any remix/component import) -------------------------
let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of [
  'document',
  'window',
  'HTMLElement',
  'Element',
  'Node',
  'NodeList',
  'Text',
  'Comment',
  'DocumentFragment',
  'CharacterData',
  'CSSStyleDeclaration',
  'MutationObserver',
  'customElements',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
]) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}

class FakeCSSStyleSheet {
  cssRules: { cssText: string }[] = []
  insertRule(rule: string, index = 0): number {
    this.cssRules.splice(index, 0, { cssText: rule })
    return index
  }
  deleteRule(index: number): void {
    this.cssRules.splice(index, 1)
  }
}
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []

// Mock fetch globally
let originalFetch = globalThis.fetch
let mockFetch: typeof fetch = async () => new Response('', { status: 200 })

before(() => {
  globalThis.fetch = mockFetch
})

after(() => {
  globalThis.fetch = originalFetch
})

// --- dynamic imports after the shim -----------------------------------------
let { render } = await import('remix/component/test')
let { routes } = await import('../routes.ts')
let { SHELL_COPY } = await import('../utils/chat-shell-copy.ts')
let { SpjReviewPanel } = await import('./spj-review-panel.tsx')

function makeDraft(overrides: Partial<{
  id: string
  knowledge_id: string
  conversation_id?: string | null
  fields: {
    vendor: string
    date: string
    currency: string
    lines: { desc: string; qty: number; unit_price: number; line_total: number; confidence?: number }[]
    confidence?: number
    below_threshold?: boolean
  }
  document_total_computed: number
  confirmed: boolean
}> = {}) {
  return {
    id: 'draft-1',
    knowledge_id: 'kb-1',
    conversation_id: null as string | null,
    fields: {
      vendor: 'PT Vendor',
      date: '2026-01-15',
      currency: 'IDR',
      lines: [
        { desc: 'Item A', qty: 2, unit_price: 50000, line_total: 100000, confidence: 0.95 },
        { desc: 'Item B', qty: 1, unit_price: 75000, line_total: 75000, confidence: 0.9 },
      ],
    },
    document_total_computed: 175000,
    confirmed: false,
    ...overrides,
  }
}

describe('spj-review-panel component', () => {
  it('offers only evidence with the matching role in each photo slot', () => {
    const draft = makeDraft({ conversation_id: 'chat-a' })
    const fields = {
      ...draft.fields,
      evidence: [
        { id: 'receipt', name: 'nota.jpg', receipt_hint: true },
        { id: 'store', name: 'toko.jpg' },
        { id: 'goods', name: 'barang.jpg' },
      ],
      evidence_roles: { receipt: 'receipt', store: 'store_photo', goods: 'goods_photo' },
      photo_groups: [{}],
    }
    const view = render(<SpjReviewPanel initialDraft={{ ...draft, fields }} />)
    const root = view.$('[data-spj-review-panel]')!
    const options = [...root.querySelectorAll('fieldset select')].map((select) =>
      [...select.querySelectorAll('option')].map((option) => option.value))
    assert.deepEqual(options, [['', 'store'], ['', 'goods']])
    assert.match(root.textContent ?? '', /Dugaan nota dari OCR/)
    view.cleanup()
  })

  it('renders lines table with desc, qty, unit_price, line_total', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft()} />)
    let root = view.$('[data-spj-review-panel]')
    assert.ok(root, 'panel root exists')

    let table = view.$('[role="table"]')
    assert.ok(table, 'table exists')

    // Header columns
    let headerRow = view.$('[role="row"]')
    assert.ok(headerRow)
    let headers = headerRow.querySelectorAll('[role="columnheader"]')
    assert.equal(headers.length, 4)
    assert.match(headers[0]?.textContent ?? '', /Description/)
    assert.match(headers[1]?.textContent ?? '', /Qty/)
    assert.match(headers[2]?.textContent ?? '', /Unit price/)
    assert.match(headers[3]?.textContent ?? '', /Line total/)

    // Row data - 1 header + 2 data rows (total is a sibling div without role="row")
    let rows = table.querySelectorAll('[role="row"]')
    assert.equal(rows.length, 3)

    // Total block is a div inside table but without role="row"
    let totalDiv = table.querySelector('[mix*="spjReviewTotalStyle"], div:not([role]):last-child')
    assert.ok(totalDiv, 'total div exists')
    assert.match(totalDiv.textContent ?? '', /Total/)
    // Check total value is rendered (IDR format)
    assert.ok((totalDiv.textContent ?? '').includes('175') || (totalDiv.textContent ?? '').includes('175000'))

    view.cleanup()
  })

  it('shows empty state when lines array is empty', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft({ fields: { vendor: '', date: '', currency: 'IDR', lines: [] }, document_total_computed: 0 })} />)
    let root = view.$('[data-spj-review-panel]')
    assert.ok(root)
    assert.match(root.textContent ?? '', /No line items yet/)
    view.cleanup()
  })

  it('Confirm button calls POST /confirm and updates confirmed state', async () => {
    let confirmCalled = false
    let lastConfirmUrl = ''

    mockFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      let url = String(input)
      if (url.includes('/confirm') && init?.method === 'POST') {
        confirmCalled = true
        lastConfirmUrl = url
        return Response.json({
          ...makeDraft({ confirmed: true }),
          id: 'draft-1',
        })
      }
      return new Response('', { status: 404 })
    }
    globalThis.fetch = mockFetch

    let view = render(<SpjReviewPanel initialDraft={makeDraft()} />)
    let panel = view.$('[data-spj-review-panel]')
    assert.ok(panel)
    let buttons = panel.querySelectorAll('button')
    let confirmButton: HTMLButtonElement | null = null
    for (let btn of Array.from(buttons)) {
      if (btn.textContent?.includes(SHELL_COPY.spjReviewConfirm)) {
        confirmButton = btn
        break
      }
    }
    assert.ok(confirmButton, 'confirm button exists')

    confirmButton.click()
    // Wait for async update
    await new Promise((r) => setTimeout(r, 50))

    assert.equal(confirmCalled, true)
    assert.ok(lastConfirmUrl.includes('/confirm'))

    // After confirm, download link should be enabled (no data-disabled="true")
    let downloadLink = panel.querySelector('a[href*="/export"]')
    assert.ok(downloadLink)
    assert.equal(downloadLink.getAttribute('data-disabled'), 'false')
    view.cleanup()
  })

  it('reviews an LLM proposal before saving and uses read-only amounts in chat drafts', async () => {
    let writes = 0
    const draft = makeDraft({ conversation_id: 'chat-a' })
    globalThis.fetch = async (url, init) => {
      if (String(url).endsWith('/suggest')) {
        assert.equal(JSON.parse(String(init?.body)).instruction, 'Perbaiki uraian')
        return Response.json({
          message: 'Usulan',
          revision: 'revision-1',
          patch: { details: { purpose: 'Pembelian kertas' } },
          changes: [{
            section: 'spby', index: 1, field: 'purpose', before: '', after: 'Pembelian kertas',
            source: { file_id: 'file-1', name: 'Nota.pdf', excerpt: 'Kertas' },
          }],
        })
      }
      writes++
      assert.equal(init?.method, 'PATCH')
      assert.equal(JSON.parse(String(init?.body)).revision, 'revision-1')
      return Response.json({ ...draft, fields: { ...draft.fields, purpose: 'Pembelian kertas' } })
    }
    let view = render(<SpjReviewPanel initialDraft={draft} />)
    const root = view.$('[data-spj-review-panel]')!
    assert.equal(root.querySelectorAll('input[type=number]').length, 0)
    const prompt = root.querySelector('textarea')!
    const wait = () => new Promise((resolve) => setTimeout(resolve, 40))
    const request = async () => {
      prompt.value = 'Perbaiki uraian'
      prompt.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
      root.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
      await wait()
    }
    const button = (label: string) => [...root.querySelectorAll('button')].find((item) => item.textContent === label)!
    await request()
    assert.ok(root.querySelector('a[href="/files/file-1/content"]'))
    assert.equal(writes, 0)
    button('Tolak usulan').click()
    await wait()
    assert.equal(writes, 0)
    await request()
    button('Terapkan revisi').click()
    await wait()
    assert.equal(writes, 1)
    assert.match(root.textContent ?? '', /Pembelian kertas/)
    view.cleanup()
  })

  it('opens the missing SPBY form before fetching preview and saves its NIP as text', async () => {
    const draft = makeDraft({ conversation_id: 'chat-a' })
    let saved: Record<string, string> | undefined
    globalThis.fetch = async (url, init) => {
      assert.ok(!String(url).includes('/export'), 'incomplete form blocks PDF request')
      const { details } = JSON.parse(String(init?.body))
      saved = details
      return Response.json({ ...draft, fields: { ...draft.fields, ...details } })
    }
    const view = render(<SpjReviewPanel initialDraft={draft} />)
    const panel = view.$('[data-spj-review-panel]')!
    const button = (name: string) => [...panel.querySelectorAll('button')].find((b) => b.textContent === name)!
    button('Pratinjau PDF').click()
    await new Promise((resolve) => setTimeout(resolve, 0))
    const form = panel.querySelector('form[aria-label="Data SPBY 1"]')!
    assert.ok(form)
    assert.equal(form.querySelectorAll('[required]').length, 0, 'editing a draft allows partial saves')
    const nip = form.querySelector<HTMLInputElement>('input[inputmode="numeric"]')!
    nip.value = '012345678901234567'
    form.querySelector<HTMLTextAreaElement>('textarea[name="purpose"]')!.value = 'Pembelian alat tulis'
    form.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    assert.equal(saved?.recipient_nip, '012345678901234567')
    assert.equal(saved?.purpose, 'Pembelian alat tulis')
    view.cleanup()
  })

  it('offers both exports after confirmation', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft({
      conversation_id: 'chat-a', confirmed: true,
    })} />)
    assert.ok(view.$('a[href$="?format=pdf"]'))
    assert.ok(view.$('a[href$="?format=zip"]'))
    view.cleanup()
  })

  it('Download link uses routes.spj.exportDraft.href', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft({ confirmed: true })} />)
    let panel = view.$('[data-spj-review-panel]')
    assert.ok(panel)
    let downloadLink = panel.querySelector('a[href*="/export"]')
    assert.ok(downloadLink)
    assert.match(downloadLink.getAttribute('href') ?? '', /\/spj\/drafts\/draft-1\/export/)
    view.cleanup()
  })

  it('Confirm button hidden when already confirmed', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft({ confirmed: true })} />)
    let root = view.$('[data-spj-review-panel]')
    assert.ok(root)
    // Confirm button should not be in the DOM when confirmed
    let confirmButton = Array.from(root.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(SHELL_COPY.spjReviewConfirm),
    )
    assert.equal(confirmButton, undefined)
    view.cleanup()
  })

  it('Download link disabled (data-disabled="true") when not confirmed', () => {
    let view = render(<SpjReviewPanel initialDraft={makeDraft({ confirmed: false })} />)
    let panel = view.$('[data-spj-review-panel]')
    assert.ok(panel)
    let downloadLink = panel.querySelector('a[href*="/export"]')
    assert.ok(downloadLink)
    assert.equal(downloadLink.getAttribute('data-disabled'), 'true')
    view.cleanup()
  })

  it('Confirm disabled and shows low-confidence notice when below_threshold', () => {
    let view = render(
      <SpjReviewPanel
        initialDraft={makeDraft({
          confirmed: false,
          fields: {
            vendor: 'PT Vendor',
            date: '2026-01-15',
            currency: 'IDR',
            lines: [{ desc: 'Item A', qty: 1, unit_price: 1000, line_total: 1000 }],
            confidence: 0.2,
            below_threshold: true,
          },
          document_total_computed: 1000,
        })}
      />
    )
    let panel = view.$('[data-spj-review-panel]')
    assert.ok(panel)

    // Confirm button exists but is disabled
    let buttons = panel.querySelectorAll('button')
    let confirmButton: HTMLButtonElement | null = null
    for (let btn of Array.from(buttons)) {
      if (btn.textContent?.includes(SHELL_COPY.spjReviewConfirm)) {
        confirmButton = btn
        break
      }
    }
    assert.ok(confirmButton, 'confirm button exists')
    assert.equal(confirmButton.disabled, true)

    // Notice text includes low-confidence copy
    assert.match(panel.textContent ?? '', /Confidence below threshold — cannot confirm or download\./)

    view.cleanup()
  })
})
