import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseHTML } from 'linkedom'
import { renderToStream } from 'remix/component/server'
import type { RemixNode } from 'remix/component'
import { Alert } from './alert.tsx'
import { Avatar } from './avatar.tsx'
import { Badge, Tag } from './badge.tsx'
import { Button, IconButton } from './button.tsx'
import { Card } from './card.tsx'
import { Dialog } from './dialog.tsx'
import { FileArtifactCard } from './file-artifact-card.tsx'
import { Checkbox, Radio, RadioGroup, Select, Switch, TextInput, Textarea } from './form-controls.tsx'
import { FormField } from './form-field.tsx'
import { Skeleton, Spinner } from './loading.tsx'
import { Menu } from './menu.tsx'
import { Tabs } from './tabs.tsx'
import { ToastStack } from './toast.tsx'
import { Tooltip } from './tooltip.tsx'

async function render(node: RemixNode) {
  let content = await new Response(renderToStream(node)).text()
  return parseHTML(content).document
}

test('button loading prevents activation and icon buttons expose their label', async () => {
  let page = await render(<><Button loading>Save</Button><IconButton aria-label="Add file" icon="+"/><Button disabled>Locked</Button></>)
  assert.ok(page.querySelector('button[disabled][aria-busy="true"]'))
  assert.equal(page.querySelectorAll('button[disabled]').length, 2)
  assert.equal(page.querySelector('button[aria-label="Add file"]')?.textContent, '+')
})

test('fields connect label, required, hint and invalid feedback and retain native controls', async () => {
  let page = await render(<>
    <FormField id="name" label="Name" hint="Full name" error="Enter a name" required
      control={attributes => <TextInput {...attributes} name="name"/>} />
    <Textarea id="notes" aria-label="Notes" autoGrow />
    <Select id="format" aria-label="Format" defaultValue="pdf" options={[{ label: 'PDF', value: 'pdf' }]} />
    <Checkbox id="include" label="Include notes" defaultChecked />
    <RadioGroup label="Display"><Radio id="full" label="Full" name="display" defaultChecked /></RadioGroup>
    <Switch id="enabled" label="Enabled" disabled />
  </>)
  assert.equal(page.querySelector('label[for="name"]')?.textContent, 'Name *')
  assert.ok(page.querySelector('#name[required][aria-invalid="true"][aria-describedby="name-hint name-error"]'))
  assert.equal(page.querySelector('#name-error[role="alert"]')?.textContent, 'Enter a name')
  assert.ok(page.querySelector('textarea[aria-label="Notes"]'))
  assert.ok(page.querySelector('select option[value="pdf"][selected]'))
  assert.ok(page.querySelector('#include[type="checkbox"][checked]'))
  assert.ok(page.querySelector('fieldset input[type="radio"][name="display"]'))
  assert.ok(page.querySelector('#enabled[role="switch"][disabled]'))
})

test('file card derives display metadata and gives opening and downloading their own controls', async () => {
  let page = await render(<Card>Report</Card>)
  assert.match(page.toString(), /Report/)
  page = await render(<FileArtifactCard kind="xlsx" filename="My_Report.XLSX" version={3} onPreview={() => {}} downloadHref="/owner-download" />)
  let open = page.querySelector('button[aria-label="Open My Report"]')!
  let download = page.querySelector('a[download="My_Report.XLSX"]')!
  assert.match(open.textContent ?? '', /My ReportSpreadsheet · XLSX · v3/)
  assert.equal(open.nextElementSibling, download)
  assert.equal(download.getAttribute('href'), '/owner-download')
  page = await render(<FileArtifactCard kind="pdf" filename="Campus_receipt.pdf" onPreview={() => {}} downloadHref="/owner-download" />)
  assert.ok(page.querySelector('button[aria-label="Open Campus receipt"]'))
  assert.equal(page.querySelector('a[download="Campus_receipt.pdf"]')?.getAttribute('href'), '/owner-download')
})

test('menu, dialog, tooltip and tabs publish matching accessibility relationships', async () => {
  let page = await render(<>
    <Menu id="menu" label="File actions" items={[{ label: 'Include notes', checked: true }, { label: 'Move to', children: [{ label: 'Library' }] }]} />
    <Dialog id="edit" title="Edit" trigger="Open"><p>Details</p></Dialog>
    <Tooltip id="tip" label="Help" description="Review instructions" />
    <Tabs id="workbook" label="Workbook" tabs={[{ id: 'summary', label: 'Summary', content: 'Page 1' }, { id: 'receipts', label: 'Receipts', content: 'Page 2' }]} />
  </>)
  assert.ok(page.querySelector('button[aria-controls="menu"][aria-haspopup="menu"][aria-expanded="false"]'))
  assert.ok(page.querySelector('[role="menuitemcheckbox"][aria-checked="true"]'))
  assert.ok(page.querySelector('[role="menuitem"][aria-haspopup="menu"]'))
  assert.equal(page.querySelector('dialog[aria-modal="true"][aria-labelledby="edit-title"] h2')?.textContent, 'Edit')
  assert.ok(page.querySelector('button[aria-describedby="tip"]'))
  assert.equal(page.querySelector('#tip[role="tooltip"]')?.textContent, 'Review instructions')
  assert.ok(page.querySelector('[role="tablist"] [role="tab"][tabindex="0"][aria-selected="true"]'))
  assert.ok(page.querySelector('#workbook-panel-receipts[hidden][aria-labelledby="workbook-tab-receipts"]'))
})

test('feedback semantics, toast limit and loading alternatives are exposed', async () => {
  let page = await render(<>
    <Alert tone="error" title="Unable to save" /><Alert tone="success" title="Saved" />
    <Avatar name="Ayu Rahman" /><Spinner /><Skeleton />
    <Badge>Ready</Badge><Tag>Draft</Tag>
    <ToastStack items={['One', 'Two', 'Three', 'Four'].map(id => ({ id, title: id }))} onDismiss={() => {}} />
  </>)
  assert.equal(page.querySelector('[role="alert"]')?.textContent, 'Unable to save')
  assert.equal(page.querySelector('[role="status"]')?.textContent, 'Saved')
  assert.equal(page.querySelector('[role="img"][aria-label="Ayu Rahman"]')?.textContent, 'AR')
  assert.ok(page.querySelector('[role="status"][aria-label="Loading"]'))
  assert.ok(page.querySelector('[role="status"][aria-label="Loading content"]'))
  let notifications = page.querySelector('[aria-live="polite"][aria-label="Notifications"]')!
  assert.equal(notifications.children.length, 3)
  assert.equal(notifications.querySelector('[aria-label="Dismiss One"]'), null)
  assert.match(page.toString(), /Ready.*Draft/s)
})
