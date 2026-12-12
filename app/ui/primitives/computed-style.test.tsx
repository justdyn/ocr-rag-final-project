/**
 * Token-level style checks: each rendered utility class is resolved against the compiled
 * public/tailwind.css (variables expanded), so assertions are on painted values, not class names.
 * Live computed styles are covered by scripts/verify-r3b.mjs.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseHTML } from 'linkedom'
import { renderToStream } from 'remix/component/server'
import type { RemixNode } from 'remix/component'
import { Dialog } from './dialog.tsx'
import { TextInput } from './form-controls.tsx'
import { Tabs } from './tabs.tsx'

type Node = { sel: string; decls: Record<string, string>; kids: Node[] }
let css = readFileSync(new URL('../../../public/tailwind.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function parse(text: string): Node {
  let root: Node = { sel: '', decls: {}, kids: [] }, stack = [root], buf = ''
  for (let ch of text) {
    if (ch === '{') { let n = { sel: buf.trim(), decls: {}, kids: [] }; stack.at(-1)!.kids.push(n); stack.push(n); buf = '' }
    else if (ch === '}') { flush(); stack.pop() }
    else if (ch === ';') flush()
    else buf += ch
  }
  function flush() { let i = buf.indexOf(':'); if (buf.trim() && i > 0) stack.at(-1)!.decls[buf.slice(0, i).trim()] = buf.slice(i + 1).trim(); buf = '' }
  return root
}
let tree = parse(css), vars: Record<string, string> = {}
;(function walk(n: Node) { if (n.sel.startsWith('@property')) return; for (let [k, v] of Object.entries(n.decls)) if (k.startsWith('--') && !(k in vars)) vars[k] = v; n.kids.forEach(walk) })(tree)
function expand(v: string): string { return v.replace(/var\((--[\w-]+)(?:,\s*([^)]*))?\)/g, (_, n, fb) => expand((vars[n] && vars[n] !== 'initial' ? vars[n] : fb) ?? '')) }
function rules(cls: string, out: Node[] = [], n: Node = tree) {
  for (let k of n.kids) { if (k.sel === '.' + cls.replace(/([:\[\]\/.()%,>=])/g, String.raw`\$1`)) out.push(k); else rules(cls, out, k) }
  return out
}
/** Resolve declarations for `classes` when exactly the `active` conditions (nested selectors / at-rules) apply. */
function style(classes: string, active: string[] = []) {
  let out: Record<string, string> = {}
  let apply = (n: Node, path: string[]) => {
    if (path.every(p => active.includes(p))) for (let [k, v] of Object.entries(n.decls)) out[k] = expand(v)
    for (let k of n.kids) apply(k, [...path, k.sel])
  }
  for (let cls of classes.split(/\s+/).filter(Boolean)) for (let r of rules(cls)) apply(r, [])
  return out
}
async function dom(node: RemixNode) { return parseHTML(await new Response(renderToStream(node)).text()).document }

let HOVER = ['&:hover', '@media (hover: hover)'], FOCUS = ['&:focus-visible']
let BORDER = '#0d0d0d1a', HEAVY = '#0d0d0d26', BLUE = '#0285ff'

test('search field: 1px border/default, border/heavy on hover, single 2px blue outline on focus-visible, no ring', async () => {
  let doc = await dom(<TextInput id="q" name="q" type="search" value="" />)
  let cls = doc.querySelector('input[type=search]')!.getAttribute('class')!
  let rest = style(cls), hover = style(cls, HOVER), focus = style(cls, FOCUS)
  assert.equal(rest['border-width'], '1px')
  assert.equal(rest['border-color'], BORDER)
  assert.equal(hover['border-color'], HEAVY)
  assert.equal(focus['outline-width'], '2px')
  assert.equal(focus['outline-color'], BLUE)
  assert.equal(focus['outline-offset'], '2px')
  assert.equal(focus['border-color'], BORDER, 'focus keeps border/default')
  assert.equal(focus['--tw-ring-shadow'], undefined, 'no box-shadow ring')
  assert.doesNotMatch(cls, /\bring-/)
})

test('dialog surface: bg/primary, R1 radius, elevation/01, bottom sheet below 768px', async () => {
  let doc = await dom(<Dialog id="d" title="T" opener={null as never}>x</Dialog>)
  let cls = doc.querySelector('dialog')!.getAttribute('class')!
  let mobile = style(cls), desktop = style(cls, ['@media (width >= 48rem)'])
  assert.equal(mobile['background-color'], '#ffffff')
  assert.equal(mobile['--tw-shadow'], '0 4px 16px #0000000D')
  assert.equal(mobile['border-top-left-radius'], '1.25rem')
  assert.equal(mobile['border-bottom-left-radius'], undefined, 'sheet: bottom corners square')
  assert.ok(mobile['bottom'] === '0' || mobile['bottom'].endsWith('* 0)'), 'anchored to bottom')
  assert.equal(mobile['width'], '100%')
  assert.equal(desktop['border-radius'], '1.25rem')
  assert.equal(desktop['margin'], 'auto')
})

test('tablist: inactive ghost, hover bg/tertiary, active bg/secondary, focus-visible single blue outline', async () => {
  let doc = await dom(<Tabs id="t" label="Settings" tabs={[{ id: 'a', label: 'A', content: 'a' }, { id: 'b', label: 'B', content: 'b' }]} />)
  let cls = doc.querySelector('[role=tab]')!.getAttribute('class')!
  let rest = style(cls), hover = style(cls, HOVER), active = style(cls, ['&[aria-selected="true"]'])
  let focus = style(cls, FOCUS)
  assert.equal(rest['color'], '#5d5d5d')
  assert.equal(rest['border-width'], '0px')
  assert.equal(rest['background-color'], undefined, 'transparent')
  assert.equal(hover['background-color'], '#f3f3f3')
  assert.equal(hover['color'], '#0d0d0d')
  assert.equal(active['background-color'], '#e8e8e8')
  assert.equal(active['color'], '#0d0d0d')
  assert.equal(focus['outline-color'], BLUE)
  assert.equal(focus['outline-width'], '2px')
})
