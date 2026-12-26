import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { parseHTML } from 'linkedom'

import type { IconName } from './icons.tsx'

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

let { render } = await import('remix/component/test')
let { Icon } = await import('./icons.tsx')

describe('SDK icon rendering', () => {
  it('renders every glyph in the icon inventory', () => {
    let inventory = {
      ArrowDown: true, ArrowRight: true, ArrowUp: true, BookOpen: true, Chat: true,
      Eye: true, EyeOff: true,
      Minus: true, Calendar: true, Trash: true, DotsVertical: true, PictureInPicture: true, ExitFullView: true,
      Spreadsheet: true, ImageFile: true, DownloadTray: true,
      ChevronDown: true, ChevronLeft: true, ChevronRight: true, CircleQuestion: true,
      ComposeEditSquare: true, DotsHorizontal: true, FileDocument: true, Key: true,
      Logout: true, Pencil: true, PlusComposer: true, Search: true, Settings: true,
      Sidebar: true, SidebarCollapseLeft: true, SidebarOpenLeft: true, Sparkles: true, User: true, X: true,
    } satisfies Record<IconName, true>
    let names = Object.keys(inventory) as IconName[]

    // The design document is gitignored and may be absent in a clean checkout.
    let design = new URL('../../.docs/design/design.md', import.meta.url)
    if (existsSync(design)) {
      let mapped = readFileSync(design, 'utf8').split(/\r?\n/)
        .filter((line) => /\| mapped \|$/.test(line))
        .flatMap((line) => Array.from(line.split('|')[4].matchAll(/`(\w+)`/g), (match) => match[1]))
      assert.ok(mapped.every((name) => names.includes(name as IconName)), 'design inventory only references available glyphs')
    }

    for (let name of names) {
      let view = render(<Icon name={name} />)
      try {
        assert.ok(view.$('svg path[d]'), `${name} renders a glyph path`)
      } finally {
        view.cleanup()
      }
    }
  })

  it('renders a decorative SVG at the requested size with inherited paint', () => {
    let view = render(<Icon name="Search" size={16} />)
    try {
      let svg = view.$('svg')
      assert.ok(svg)
      assert.equal(svg.getAttribute('aria-hidden'), 'true')
      assert.equal(svg.getAttribute('fill'), 'currentColor')
      assert.equal(svg.getAttribute('width'), '16')
      assert.equal(svg.getAttribute('height'), '16')
      assert.equal(svg.getAttribute('viewBox'), '0 0 24 24')
      assert.equal(svg.querySelector('path')?.getAttribute('fill-rule'), 'evenodd')
    } finally {
      view.cleanup()
    }
  })

  it('renders the 24px sidebar outline and divider', () => {
    let view = render(<Icon name="Sidebar" size={24} />)
    try {
      assert.equal(view.$('svg')?.getAttribute('width'), '24')
      assert.equal(view.$('svg rect')?.getAttribute('rx'), '4.25')
      assert.equal(view.$('svg path')?.getAttribute('d'), 'M8.75 4.11v15.78')
    } finally {
      view.cleanup()
    }
  })
})
