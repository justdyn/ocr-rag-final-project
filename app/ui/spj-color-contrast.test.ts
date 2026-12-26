import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const css = await readFile(new URL('../assets/tailwind.css', import.meta.url), 'utf8')
const light = css.slice(css.indexOf('@theme static {'), css.indexOf('/* Dark web roles'))
const dark = css.slice(css.indexOf('[data-theme="dark"] {'), css.indexOf('\n}', css.indexOf('[data-theme="dark"] {')))

function color(block: string, name: string): string {
  const match = block.match(new RegExp(`--color-oai-${name}:\\s*(?:(#[0-9a-f]{6})|var\\(--color-oai-([a-z-]+)\\))`, 'i'))
  if (match) return match[1] ?? color(block, match[2]!)
  if (block === dark) return color(light, name)
  assert.fail(`missing --color-oai-${name}`)
}

function luminance(hex: string) {
  const [r, g, b] = hex.slice(1).match(/.{2}/g)!.map((byte) => {
    const value = parseInt(byte, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0]! + 0.05) / (values[1]! + 0.05)
}

test('SPJ semantic text and danger button colors meet WCAG AA in both themes', () => {
  for (const theme of [light, dark]) {
    for (const status of ['success', 'warning', 'danger']) {
      for (const surface of ['bg-primary', 'bg-secondary', 'bg-tertiary']) {
        assert.ok(contrast(color(theme, status), color(theme, surface)) >= 4.5, `${status} on ${surface}`)
      }
    }
    assert.ok(contrast(color(theme, 'action-on-danger'), color(theme, 'accent-red')) >= 4.5)
  }
})

test('primary button inverts in dark mode with readable text and a visible fill', async () => {
  const button = await readFile(new URL('./primitives/button.tsx', import.meta.url), 'utf8')
  assert.match(button, /primary: 'border-0 bg-oai-interactive text-oai-text-inverse /)
  for (const theme of [light, dark]) {
    assert.ok(contrast(color(theme, 'text-inverse'), color(theme, 'interactive')) >= 4.5, 'primary text')
    assert.ok(contrast(color(theme, 'interactive'), color(theme, 'bg-primary')) >= 3, 'primary fill on surface')
  }
  assert.ok(luminance(color(dark, 'interactive')) > luminance(color(dark, 'bg-primary')), 'dark primary is a light fill')
})

test('SPJ danger hover tint is a utility the CSS build emits', async () => {
  const built = await readFile(new URL('../../public/tailwind.css', import.meta.url), 'utf8')
  for (const file of ['spj-wizard-store.tsx', 'spj-wizard-photos.tsx', 'primitives/photo-upload.tsx']) {
    const source = await readFile(new URL(`./${file}`, import.meta.url), 'utf8')
    assert.match(source, /hover:bg-oai-danger\/10/, file)
  }
  assert.match(built, /\.hover\\:bg-oai-danger\\\/10 \{[^}]*var\(--color-oai-danger\) 10%/)
})

test('wizard and the primitives it imports use theme-aware fills, never hardcoded black', async () => {
  const { readdir } = await import('node:fs/promises')
  const wizard = (await readdir(new URL('./', import.meta.url)))
    .filter((name) => /^spj-(draft-stepper|wizard-[a-z-]+)\.tsx?$/.test(name) && !name.includes('.test.'))
  const sources = await Promise.all(wizard.map((name) => readFile(new URL(`./${name}`, import.meta.url), 'utf8')))
  const primitives = [...new Set(sources.join('\n').match(/primitives\/[a-z-]+\.tsx/g))]
  assert.ok(primitives.includes('primitives/date-picker.tsx'))
  for (const file of [...wizard, ...primitives]) {
    assert.doesNotMatch(await readFile(new URL(`./${file}`, import.meta.url), 'utf8'), /bg-oai-black-primary/, file)
  }
  const picker = await readFile(new URL('./primitives/date-picker.tsx', import.meta.url), 'utf8')
  assert.match(picker, /value === selected \? 'bg-oai-interactive text-oai-text-inverse'/)
})
