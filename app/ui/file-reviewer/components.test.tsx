import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

let dom = parseHTML('<!doctype html><html><body></body></html>')
let globals = globalThis as Record<string, unknown>
for (let key of ['document','window','HTMLElement','SVGElement','Element','Node','NodeList','Text','Comment','DocumentFragment','CharacterData','CSSStyleDeclaration','MutationObserver','customElements','getComputedStyle','requestAnimationFrame','cancelAnimationFrame']) {
  let value = (dom as unknown as Record<string, unknown>)[key]
  if (value !== undefined) globals[key] = value
}
class FakeCSSStyleSheet { cssRules: { cssText: string }[] = []; insertRule(rule: string, index = 0) { this.cssRules.splice(index, 0, { cssText: rule }); return index }; deleteRule(index: number) { this.cssRules.splice(index, 1) } }
globals.CSSStyleSheet = FakeCSSStyleSheet
;(dom.document as unknown as { adoptedStyleSheets: unknown[] }).adoptedStyleSheets = []
let { render } = await import('remix/component/test')
let { CellBar } = await import('./cell-bar.tsx')
let { DocFrame } = await import('./doc-frame.tsx')
let { ReviewerToolbar } = await import('./toolbar.tsx')
let { FileReviewer } = await import('./panel.tsx')
let { SheetGrid } = await import('./sheet-grid.tsx')
let { ChatReviewerControls } = await import('./chat-controls.tsx')
let { emptyCell } = await import('../../utils/sheet-window.ts')

function mockCardLayout(host: HTMLElement, card: HTMLElement) {
  Object.defineProperties(host, { clientWidth: { value: 1000 }, clientHeight: { value: 800 } })
  Object.defineProperties(card, {
    offsetLeft: { value: 500 }, offsetTop: { value: 250 },
    offsetWidth: { value: 700 }, offsetHeight: { value: 480 },
  })
  globals.getComputedStyle = () => ({
    getPropertyValue: (name: string) => name === '--reviewer-top-chrome' ? '96px' : '56px',
  })
}

describe('reviewer read-only controls', () => {
  it('shows generic image controls and preserves the download name', t => {
    const candidate = { id: 'photo', filename: 'private.png', kind: 'image' as const }
    const view = render(<ReviewerToolbar candidate={candidate} candidates={[candidate]} mode="full"
      zoom={100} setZoom={() => {}} setMode={() => {}} switchFile={() => {}} close={() => {}} />)
    t.after(view.cleanup)
    assert.ok([...view.container.querySelectorAll('button')].some(button => button.textContent === 'Image'))
    assert.match(view.container.textContent ?? '', /Image 1/)
    assert.doesNotMatch(view.container.textContent ?? '', /private\.png/)
    assert.ok(view.$('a[download="private.png"]'))
    assert.equal(view.$('[aria-label="Close reviewer"]')?.parentElement?.textContent, 'Exit full view')
  })

  it('shows and downloads a draft image from its local blob', t => {
    const draft = { id: 'draft:a', filename: 'nota.jpeg', kind: 'image' as const, src: 'blob:x' }
    const view = render(<FileReviewer candidates={[draft]} candidate={draft} mode="full" title="Preview"
      data={null} loading={false} error={null} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    t.after(view.cleanup)
    assert.equal(view.$('img[data-reviewer-image-el]')?.getAttribute('src'), 'blob:x')
    assert.equal(view.$('a[download="nota.jpeg"]')?.getAttribute('href'), 'blob:x')
  })

  it('resets zoom to 100% on a file switch and keeps it when a draft is sent', async t => {
    const previousMatchMedia = window.matchMedia
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: true }) })
    t.after(() => Object.defineProperty(window, 'matchMedia', { configurable: true, value: previousMatchMedia }))
    const sheet = { id: 'sheet', filename: 'report.xlsx', kind: 'xlsx' as const }
    const image = { id: 'photo', filename: 'photo.png', kind: 'image' as const }
    const props = {
      candidates: [sheet, image], mode: 'full' as const, title: 'Preview',
      data: null, loading: false, error: null, onMode() {}, onSwitch() {}, onClose() {},
    }
    const view = render(<FileReviewer {...props} candidate={sheet} />)
    t.after(view.cleanup)
    const checked = (zoom: number) => view.$(`[role="menuitemcheckbox"][aria-label="${zoom}%"][aria-checked="true"]`)
    const choose = async (zoom: number) => {
      for (const panel of view.container.querySelectorAll('[popover]')) {
        const matches = panel.matches.bind(panel)
        Object.defineProperty(panel, 'matches', { configurable: true, value: (selector: string) => selector !== ':popover-open' && matches(selector) })
      }
      const item = view.$(`[role="menuitemcheckbox"][aria-label="${zoom}%"]`)!
      await view.act(() => item.dispatchEvent(new dom.window.Event('click', { bubbles: true })))
      assert.ok(checked(zoom))
    }
    await choose(68)
    await view.act(() => view.root.render(<FileReviewer {...props} candidate={image} />))
    assert.ok(checked(100))
    await choose(200)
    await view.act(() => view.root.render(<FileReviewer {...props} candidate={sheet} />))
    assert.ok(checked(100))
    const draft = { ...image, id: 'draft:photo', draft: { fileId: image.id } }
    await view.act(() => view.root.render(<FileReviewer {...props} candidates={[draft]} candidate={draft} />))
    await choose(200)
    await view.act(() => view.root.render(<FileReviewer {...props} candidate={image} />))
    assert.ok(checked(200), 'sending a draft keeps its zoom')
  })
  it('shows formula in the cell bar before the cached value', () => {
    let view = render(<CellBar cell={{ r: 6, c: 6, v: 'Rp 20.000', f: '=SUM(F2:F5)', bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null }} />)
    try { assert.equal(view.$('[aria-label="Cell address"]')?.textContent, 'F6'); assert.equal(view.$('[aria-label="Cell value"]')?.children[0]?.textContent, '=SUM(F2:F5)'); assert.equal(view.$('[aria-label="Cell value"]')?.children[1]?.textContent, 'Rp 20.000') } finally { view.cleanup() }
  })

  it('renders DOCX as unstyled paper in a script-free iframe with restrictive CSP', () => {
    let view = render(<DocFrame html="<p>Safe</p>" filename="report.docx" zoom={150} />)
    try {
      let frame = view.$('iframe')
      let srcdoc = frame?.getAttribute('srcdoc') ?? ''
      assert.equal(frame?.getAttribute('sandbox'), 'allow-same-origin')
      assert.match(srcdoc, /<div data-zoom style="zoom:1\.5"><p>Safe<\/p><\/div>/)
      assert.doesNotMatch(srcdoc, /max-width|system-ui|#ddd|font|(?<!-)color:/)
      assert.equal(frame?.getAttribute('csp'), "default-src 'none'; img-src data:; style-src 'unsafe-inline'")
      assert.match(frame?.getAttribute('srcdoc') ?? '', /Content-Security-Policy/)
    } finally { view.cleanup() }
  })

  it('zooms the open DOCX without reloading it', async t => {
    let view = render(<DocFrame html="<p>Safe</p>" filename="report.docx" zoom={100} />)
    t.after(view.cleanup)
    let frame = view.$('iframe')!, sheets = document.createElement('div')
    let before = frame.getAttribute('srcdoc')
    Object.defineProperty(frame, 'contentDocument', { value: { querySelector: () => sheets } })
    await view.act(() => view.root.render(<DocFrame html="<p>Safe</p>" filename="report.docx" zoom={50} />))
    assert.equal(sheets.style.zoom, '0.5')
    assert.equal(frame.getAttribute('srcdoc'), before)
  })

  it('embeds the owner-scoped inline PDF and keeps its download separate', () => {
    const candidate = { id: 'spj:o1:pdf', outputId: 'o1', filename: 'Campus receipt.pdf', kind: 'pdf' as const }
    const view = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="full" title="Preview" data={null} error={null} loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try {
      const frame = view.$('iframe[title="Campus receipt.pdf"]')
      const download = view.$('a[download="Campus receipt.pdf"]')
      assert.ok(frame)
      assert.ok(download)
      assert.equal(frame.getAttribute('src'), download.getAttribute('href') + '?inline=1')
      assert.equal(view.$('[data-file-reviewer]')?.hasAttribute('hidden'), false)
    } finally { view.cleanup() }
  })

  it('exposes split resize semantics and keeps the reviewer shell mounted when closed', async () => {
    const candidate = { id: 'f1', filename: 'report.docx', kind: 'docx' as const }
    const props = {
      candidates: [candidate], mode: 'split' as const, title: 'Preview',
      data: null, loading: true, error: null, onMode() {}, onSwitch() {}, onClose() {},
    }
    const view = render(<div><FileReviewer {...props} candidate={candidate} /></div>)
    try {
      const panel = view.$('[data-file-reviewer]')!
      assert.ok(panel.matches('[data-file-reviewer][data-lenis-prevent]'))
      const separator = view.$('[role="separator"][aria-label="Resize preview"]')!
      assert.equal(separator.getAttribute('aria-orientation'), 'vertical')
      assert.equal(separator.getAttribute('aria-valuemin'), '420')
      assert.equal(separator.getAttribute('tabindex'), '0')
      await view.act(() => view.root.render(<div><FileReviewer {...props} /></div>))
      assert.equal(view.$('[data-file-reviewer]'), panel)
      assert.ok(panel.hasAttribute('data-preview-hidden'))
      assert.ok(panel.hasAttribute('inert'))
      assert.equal(view.$('[role="separator"]'), null)
    } finally { view.cleanup() }
  })

  it('shows the partial-preview notice and retryable error copy', () => {
    let candidate = { id: 'f1', filename: 'report.docx', kind: 'docx' as const }
    let partial = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="full" title="Preview" data={{ file_id: 'f1', kind: 'docx', filename: 'report.docx', html: '<p>Preview</p>', pages: [], truncated: true }} error={null} loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try { assert.match(partial.container.textContent ?? '', /Partial preview/) } finally { partial.cleanup() }
    let failed = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="full" title="Preview" data={null} error="The file could not be previewed." loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try { assert.match(failed.$('[role="alert"]')?.textContent ?? '', /could not be previewed/); assert.ok([...failed.container.querySelectorAll('button')].some(button => button.textContent === 'Retry preview')) } finally { failed.cleanup() }
  })

  it('exposes the selected file and zoom as menu choices and keeps download semantics', t => {
    let candidate = { id: 'f1', filename: 'report.xlsx', kind: 'xlsx' as const }
    let view = render(<ReviewerToolbar candidate={candidate} candidates={[candidate]} mode="split"
      zoom={100} setZoom={() => {}} setMode={() => {}} switchFile={() => {}} close={() => {}} />)
    t.after(view.cleanup)
    assert.equal(view.$('button[aria-label="Choose file"]')?.getAttribute('aria-haspopup'), 'menu')
    assert.ok(view.$('[role="menuitemcheckbox"][aria-label="report.xlsx"][aria-checked="true"]'))
    assert.ok(view.$('[role="menuitemcheckbox"][aria-label="100%"][aria-checked="true"]'))
    assert.equal(view.$('a[download]')?.getAttribute('download'), 'report.xlsx')
  })

  it('moves the selected cell with arrow keys and tabs with roving focus', async () => {
    let sheets = ['One', 'Two'].map((name) => ({ name, max_row: 2, max_col: 2, col_widths: {}, row_heights: {}, merges: [], cells: [] }))
    let candidate = { id: 'f1', filename: 'report.xlsx', kind: 'xlsx' as const }
    let view = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="split" title="Preview" data={{ file_id: 'f1', kind: 'xlsx', filename: 'report.xlsx', sheets, images: [], truncated: false }} error={null} loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try {
      let cell = view.$('[aria-label="A1: "]')!
      await view.act(() => cell.dispatchEvent(Object.assign(new dom.window.Event('keydown', { bubbles: true, cancelable: true }), { key: 'ArrowRight' })))
      assert.equal(view.$('[aria-label="Cell address"]')?.textContent, 'B1')
      let tab = view.$('[data-sheet-tab="0"]')!
      await view.act(() => tab.dispatchEvent(Object.assign(new dom.window.Event('keydown', { bubbles: true, cancelable: true }), { key: 'ArrowRight' })))
      assert.equal(view.$('[data-sheet-tab="1"]')?.getAttribute('aria-selected'), 'true')
    } finally { view.cleanup() }
  })

  it('renders legacy workbook shape with A1 selected and skips hidden rows and columns', async () => {
    let legacy = { name: 'Old', max_row: 3, max_col: 3, col_widths: {}, row_heights: {}, merges: [], cells: [] }
    let candidate = { id: 'old', filename: 'legacy.xlsx', kind: 'xlsx' as const }
    let view = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="full" title="Preview" data={{ file_id: 'old', kind: 'xlsx', filename: 'legacy.xlsx', sheets: [legacy], images: [], truncated: false }} error={null} loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try {
      assert.equal(view.$('[aria-label="Cell address"]')?.textContent, 'A1')
      assert.equal(view.$('[data-cell="1:1"]')?.getAttribute('aria-selected'), 'true')
      view.cleanup()
    } finally { view.cleanup() }
    let hidden = { ...legacy, hidden_cols: ['B'], hidden_rows: [2] }
    let navigable = render(<FileReviewer candidate={candidate} candidates={[candidate]} mode="full" title="Preview" data={{ file_id: 'old', kind: 'xlsx', filename: 'legacy.xlsx', sheets: [hidden], images: [], truncated: false }} error={null} loading={false} onMode={() => {}} onSwitch={() => {}} onClose={() => {}} />)
    try {
      await navigable.act(() => navigable.$('[data-cell="1:1"]')!.dispatchEvent(Object.assign(new dom.window.Event('keydown', { bubbles: true, cancelable: true }), { key: 'ArrowRight' })))
      assert.equal(navigable.$('[data-cell="1:3"]')?.getAttribute('aria-label'), 'C1: ')
      await navigable.act(() => navigable.$('[data-cell="1:3"]')!.dispatchEvent(Object.assign(new dom.window.Event('keydown', { bubbles: true, cancelable: true }), { key: 'ArrowDown' })))
      assert.equal(navigable.$('[data-cell="3:3"]')?.getAttribute('aria-label'), 'C3: ')
    } finally { navigable.cleanup() }
  })

  it('keeps selection rectangle equal to selected cell at 100% and 68% zoom', () => {
    let sheet = { name: 'Sheet', max_row: 1, max_col: 1, col_widths: {}, row_heights: {}, merges: [], cells: [] }
    let a1 = { r: 1, c: 1, v: null, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null }
    for (let zoom of [100, 68]) {
      let view = render(<SheetGrid sheet={sheet} zoom={zoom} selected={a1} select={() => {}} />)
      try {
        let cell = view.$('[data-cell="1:1"]')!.style
        let selection = view.$('[data-selection-outline]')!.style
        assert.equal(selection.insetInlineStart, cell.insetInlineStart)
        assert.equal(selection.top, cell.top)
        assert.equal(selection.width, cell.width)
        assert.equal(selection.height, cell.height)
        assert.equal(selection.boxShadow, 'inset 0 0 0 2px var(--color-oai-selected)')
        assert.equal(cell.width, `${zoom === 100 ? 64 : 43.52}px`)
      } finally { view.cleanup() }
    }
  })

  it('does not leave borders or padding in hidden rows and columns', () => {
    let sheet = { name: 'Sheet', max_row: 3, max_col: 3, col_widths: {}, row_heights: {}, hidden_cols: ['B'], hidden_rows: [2], merges: [], cells: [] }
    let selected = { r: 1, c: 1, v: null, f: null, bold: false, italic: false, align: null, wrap: false, font_size: null, border: {}, fill: null }
    let view = render(<SheetGrid sheet={sheet} zoom={100} selected={selected} select={() => {}} />)
    try {
      assert.equal(view.$('[data-cell="1:2"]'), null)
      assert.equal(view.$('[data-cell="2:1"]'), null)
      assert.equal(view.$('[role="columnheader"]')?.textContent, 'A')
      assert.equal(view.$('[role="rowheader"]')?.textContent, '1')
    } finally { view.cleanup() }
  })

  it('renders a multi-row merge once and outlines its full rectangle', () => {
    let sheet = { name: 'Sheet', max_row: 3, max_col: 3, col_widths: {}, row_heights: {}, merges: ['A1:B2'], cells: [{ r: 1, c: 1, v: 'Merged', f: null, bold: false, italic: false, align: 'center', wrap: false, font_size: null, border: {}, fill: null, t: 's' as const }] }
    let selected = sheet.cells[0]!
    let view = render(<SheetGrid sheet={sheet} zoom={100} selected={selected} select={() => {}} />)
    try {
      assert.equal(view.$('[data-cell="1:1"]')?.style.width, '128px')
      assert.equal(view.$('[data-cell="1:1"]')?.style.height, '40px')
      assert.equal(view.$('[data-cell="2:1"]'), null)
      assert.equal(view.$('[data-selection-outline]')?.style.boxShadow, 'inset 0 0 0 2px var(--color-oai-selected)')
      assert.equal(view.$('[data-selection-outline]')?.style.width, '128px')
    } finally { view.cleanup() }
  })

  it('paints overflow text without a border or background and hides the gridline it crosses', t => {
    let widths: Record<string, number> = { ':': 6, 'long label': 90 }
    let createElement = document.createElement.bind(document)
    document.createElement = ((tag: string) => tag === 'canvas'
      ? { getContext: () => ({ font: '', measureText: (text: string) => ({ width: widths[text] ?? 0 }) }) }
      : createElement(tag)) as typeof document.createElement
    t.after(() => { document.createElement = createElement as typeof document.createElement })
    let text = (r: number, c: number, v: string, align: string | null = null) => ({ ...emptyCell(r, c), v, align, t: 's' as const })
    let border = { r: { s: 'dashed', c: '#FF0000' }, b: { s: 'double', c: '#00FF00' }, l: { s: 'hair', c: '#0000FF' } }
    let sheet = { name: 'Sheet', max_row: 4, max_col: 4, col_widths: {}, row_heights: {}, merges: [], cells: [
      text(1, 2, ':', 'center'), text(2, 2, 'long label'), { ...emptyCell(3, 2), border }, { ...emptyCell(4, 4), fill: '#FFFF00' },
    ] }
    let grid = (props = {}) => render(<SheetGrid sheet={{ ...sheet, ...props }} zoom={100} selected={emptyCell(1, 1)} select={() => {}} />)
    let view = grid()
    t.after(view.cleanup)
    assert.equal(view.$('[data-cell="1:2"] [data-overflow]'), null)
    let overflow = view.$('[data-cell="2:2"] [data-overflow]')!
    assert.equal(overflow.style.right, '-30px')
    assert.doesNotMatch(overflow.getAttribute('style') ?? '', /border|background/)
    for (let cell of view.container.querySelectorAll('[data-cell]')) {
      assert.doesNotMatch(cell.getAttribute('style') ?? '', /border/)
      assert.match(cell.getAttribute('style') ?? '', /background:\s*transparent/)
    }
    // B|C sits at x=128. Row 1 keeps its gridline, row 2 is crossed by the label.
    let gridlines = view.$('[data-sheet-layer="gridlines"] path')!.getAttribute('d') ?? ''
    assert.match(gridlines, /M128\.5 0V20/)
    assert.doesNotMatch(gridlines, /M128\.5 20V40/)
    assert.equal(view.$('[data-edge="right:3:2"]')?.style.borderLeft, '1px dashed #FF0000')
    assert.equal(view.$('[data-edge="bottom:3:2"]')?.style.borderTop, '3px double #00FF00')
    assert.equal(view.$('[data-edge="right:3:1"]')?.style.opacity, '0.5')
    assert.equal(view.$('[data-fill="4:4"]')?.style.background, '#FFFF00')
    let plain = grid({ show_grid_lines: false })
    t.after(plain.cleanup)
    assert.equal(plain.$('[data-sheet-layer="gridlines"] path')?.getAttribute('d'), '')
  })

  it('honours vertical alignment, indent and the document font', t => {
    let styled = (r: number, more: object) => ({ ...emptyCell(r, 1), v: 'Text', t: 's' as const, ...more })
    let sheet = { name: 'Sheet', max_row: 4, max_col: 2, col_widths: {}, row_heights: {}, merges: [], cells: [
      styled(1, { valign: 'center', indent: 2, font_name: 'Times New Roman' }), styled(2, { valign: 'top', underline: true, strike: true }), styled(3, {}),
    ] }
    let view = render(<SheetGrid sheet={sheet} zoom={150} selected={emptyCell(1, 1)} select={() => {}} />)
    t.after(view.cleanup)
    let style = (key: string) => view.$(`[data-cell="${key}"] [data-cell-text]`)!.style
    assert.deepEqual(['1:1', '2:1', '3:1'].map(key => style(key).alignItems), ['center', 'flex-start', 'flex-end'])
    assert.deepEqual([style('1:1').paddingLeft, style('1:1').paddingRight, style('3:1').paddingLeft], ['30px', '3px', '3px'])
    assert.match(style('1:1').font, /22px "Times New Roman", Tinos/)
    assert.equal(style('2:1').textDecoration, 'underline line-through')
    assert.equal(style('3:1').color, '#000')
  })

  it('does not carry a formula into the empty cell next to it', async () => {
    let formula = { ...emptyCell(1, 1), v: '3', f: '=1+2', t: 'n' as const }
    let sheet = { name: 'Sheet', max_row: 2, max_col: 2, col_widths: {}, row_heights: {}, merges: [], cells: [formula] }
    let picked: unknown
    let view = render(<SheetGrid sheet={sheet} zoom={100} selected={formula} select={cell => { picked = cell }} />)
    try {
      await view.act(() => view.$('[data-cell="1:1"]')!.dispatchEvent(Object.assign(new dom.window.Event('keydown', { bubbles: true, cancelable: true }), { key: 'ArrowRight' })))
      assert.deepEqual(picked, emptyCell(1, 2))
    } finally { view.cleanup() }
  })

  it('offers pointer position choices and announces the selected position', async () => {
    let host=document.createElement('div'),card=document.createElement('div')
    host.setAttribute('data-chat-host','');card.setAttribute('data-chat-column','');host.append(card);document.body.append(host)
    mockCardLayout(host, card)
    let view=render(<ChatReviewerControls mode="full-chat" setMode={()=>{}} title="Review thread" fileId="f1" conversationId="c1" />)
    try {
      let handle=view.$('[aria-label="Move chat"]')!
      let original=view.$('[data-floating-chat]')!.getAttribute('style')
      await view.act(()=>handle.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      assert.deepEqual([...view.container.querySelectorAll('[role="menuitem"]')].map((item)=>item.textContent),['Move to bottom center','Move to bottom left','Move to bottom right','Move to top center','Reset position'])
      assert.equal(view.$('[data-floating-chat]')!.getAttribute('style'),original)
      await view.act(()=>view.$('[role="menuitem"]')!.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      assert.equal(view.$('[aria-live="polite"]')?.textContent,'Chat moved to bottom center')
    } finally { view.cleanup();host.remove() }
  })

  it('nudges by 16px, uses 64px with Shift, and announces changed offsets', async () => {
    let host=document.createElement('div'),card=document.createElement('div')
    host.setAttribute('data-chat-host','');card.setAttribute('data-chat-column','');host.append(card);document.body.append(host)
    mockCardLayout(host, card)
    let view=render(<ChatReviewerControls mode="full-chat" setMode={()=>{}} title="Review thread" fileId="f1" conversationId="c1" />)
    try {
      let handle=view.$('[aria-label="Move chat"]')!
      let arrow=new dom.window.Event('keydown',{bubbles:true,cancelable:true});Object.assign(arrow,{key:'ArrowRight',shiftKey:false})
      await view.act(()=>handle.dispatchEvent(arrow))
      assert.equal(view.$('[aria-live="polite"]')?.textContent,'Chat moved to x 16, y 0')
      let shifted=new dom.window.Event('keydown',{bubbles:true,cancelable:true});Object.assign(shifted,{key:'ArrowDown',shiftKey:true})
      await view.act(()=>handle.dispatchEvent(shifted))
      assert.equal(view.$('[aria-live="polite"]')?.textContent,'Chat moved to x 16, y 64')
    } finally { view.cleanup();host.remove() }
  })

  it('resets the card offset when its file changes or the reviewer closes', async () => {
    let host=document.createElement('div'),card=document.createElement('div'),header=document.createElement('div')
    host.setAttribute('data-chat-host','');card.setAttribute('data-chat-column','');header.setAttribute('data-floating-chat','');host.append(card,header);document.body.append(host)
    mockCardLayout(host, card)
    let view=render(<ChatReviewerControls mode="full-chat" setMode={()=>{}} title="Review thread" fileId="f1" conversationId="c1" />)
    try {
      await view.act(()=>view.$('[aria-label="Move chat"]')!.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      await view.act(()=>view.container.querySelectorAll('[role="menuitem"]')[2]!.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      view.root.render(<ChatReviewerControls mode="full-chat" setMode={()=>{}} title="Review thread" fileId="f2" conversationId="c1" />);view.root.flush()
      assert.match(view.$('[data-floating-chat]')?.getAttribute('style') ?? '',/--reviewer-chat-x:0px;--reviewer-chat-y:0px/)
      await view.act(()=>view.$('[aria-label="Move chat"]')!.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      await view.act(()=>view.$('[role="menuitem"]')!.dispatchEvent(new dom.window.Event('click',{bubbles:true})))
      view.root.render(<ChatReviewerControls mode="full" setMode={()=>{}} title="Review thread" fileId="" conversationId="c1" />);view.root.flush()
      view.root.render(<ChatReviewerControls mode="full-chat" setMode={()=>{}} title="Review thread" fileId="" conversationId="c1" />);view.root.flush()
      assert.match(view.$('[data-floating-chat]')?.getAttribute('style') ?? '',/--reviewer-chat-x:0px;--reviewer-chat-y:0px/)
    } finally { view.cleanup();host.remove() }
  })
})
