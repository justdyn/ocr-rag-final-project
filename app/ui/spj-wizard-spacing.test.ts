import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { it } from 'node:test'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

it('keeps 24px card padding from 640px and 24px before each store section', () => {
  assert.match(read('./styles/spj/spj-draft-stepper-styles.ts'), /min-width: 640px\)': \{ padding: '24px' \}/)
  assert.match(read('./spj-wizard-store.tsx'), /<h5 className="mb-oai-6 mt-6 /)
})

it('separates store cards and review sections by 24px, and keeps warning and danger tokens distinct', () => {
  assert.match(read('./spj-wizard-fields.tsx'), /<div className="grid gap-6">/)
  assert.match(read('./spj-wizard-review.tsx'), /className="mb-6 break-words rounded-oai-lg/)
  assert.match(read('./spj-wizard-store.tsx'), /text-oai-web-caption text-oai-warning/)
  const css = read('../assets/tailwind.css')
  const token = (name: string) => [...css.matchAll(new RegExp('--color-oai-' + name + ':\\s*(#[0-9a-f]{6})', 'gi'))].map((match) => match[1])
  assert.notDeepEqual(token('warning'), token('danger'))
})

it('only uses spacing tokens that the theme defines', () => {
  const css = read('../assets/tailwind.css')
  const defined = new Set([...css.matchAll(/--spacing-oai-([\w-]+):/g)].map((match) => match[1]))
  for (const file of ['./spj-wizard-store.tsx', './spj-wizard-nav.tsx', './spj-wizard-fields.tsx', './spj-wizard-photos.tsx', './spj-wizard-review.tsx']) {
    for (const match of read(file).matchAll(/\b(?:[a-z]+:)?-?(?:p|px|py|pt|pb|m|mx|my|mt|mb|gap|space-y)-oai-(\d+)\b/g)) {
      assert.ok(defined.has(match[1]), `${file}: undefined spacing token oai-${match[1]}`)
    }
  }
})

it('hides the wizard body scrollbar arrow buttons without hiding the scrollbar', () => {
  const styles = read('./styles/spj/spj-draft-stepper-styles.ts')
  assert.match(styles, /'&::-webkit-scrollbar-button': \{ display: 'none' \}/)
  assert.doesNotMatch(styles, /scrollbarWidth/) // a standard scrollbar-width disables the webkit pseudos in Chrome
})

it('contains the fixed-size wizard dialog so step renders do not relayout the page behind it', () => {
  const styles = read('./styles/spj/spj-draft-stepper-styles.ts')
  assert.match(styles, /overflow: 'hidden'[\s\S]*contain: 'strict'/)
  assert.match(styles, /height: 'min\(760px, calc\(100dvh - 32px\)\)'/) // strict needs a content-independent size
})

it('creates every wizard css() mixin once at module scope, never during a render or step change', () => {
  const dir = new URL('./', import.meta.url)
  const files = readdirSync(dir).filter((name) => /^spj-(draft-stepper|wizard-[a-z-]+)\.tsx?$/.test(name) && !name.includes('.test.'))
    .map((name) => `./${name}`)
    .concat('./styles/spj/spj-draft-stepper-styles.ts', './primitives/date-picker.tsx', './primitives/confirm-dialog.tsx', './primitives/photo-upload.tsx')
  assert.ok(files.length > 10)
  for (const file of files) {
    for (const line of read(file).split('\n').filter((text) => /\bcss\(/.test(text))) {
      assert.match(line, /^(export )?const \w+ = css\(/, `${file}: ${line.trim()}`)
    }
  }
})

it('drops the dialog shadow below 640px, where its first-open raster cost 28-62ms frames', () => {
  assert.match(read('./primitives/date-picker.tsx'), /backdrop:bg-black\/35 sm:inset-auto sm:shadow-oai-01 /)
  assert.match(read('./primitives/confirm-dialog.tsx'), /backdrop:bg-black\/45 sm:shadow-oai-01"/)
})
