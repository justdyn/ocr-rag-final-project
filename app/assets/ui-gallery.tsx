import { clientEntry, type Handle, type RemixNode } from 'remix/component'
import { PrimitiveIcon } from '../ui/icons.tsx'
import { Alert, Banner } from '../ui/primitives/alert.tsx'
import { Avatar } from '../ui/primitives/avatar.tsx'
import { Badge, Tag } from '../ui/primitives/badge.tsx'
import { Button, IconButton, focusOutline } from '../ui/primitives/button.tsx'
import { Card } from '../ui/primitives/card.tsx'
import { Dialog } from '../ui/primitives/dialog.tsx'
import { FileArtifactCard } from '../ui/primitives/file-artifact-card.tsx'
import { Checkbox, Radio, RadioGroup, Select, Switch, Textarea, TextInput } from '../ui/primitives/form-controls.tsx'
import { FormField } from '../ui/primitives/form-field.tsx'
import { Skeleton, Spinner } from '../ui/primitives/loading.tsx'
import { Menu } from '../ui/primitives/menu.tsx'
import { Tabs } from '../ui/primitives/tabs.tsx'
import { ToastStack, type ToastItem } from '../ui/primitives/toast.tsx'
import { Tooltip } from '../ui/primitives/tooltip.tsx'

const sampleFile = 'data:text/plain,Tensho%20gallery%20sample'

function Sample(handle: Handle<{ title: string; children: RemixNode }>) {
  return () => <section className="grid min-w-0 gap-oai-6 rounded-oai-2xl border border-oai-border p-oai-8">
    <h3 className="text-oai-web-heading-3">{handle.props.title}</h3>
    {handle.props.children}
  </section>
}

function Swatches(handle: Handle<{ id: string; title: string; dark?: boolean; tertiary?: boolean }>) {
  let notifications: ToastItem[] = []
  let hidden = new Set<string>()
  let checked = true
  let nextToast = 0
  let feedback = ''

  function notify(title: string, action?: ToastItem['action']) {
    notifications = [...notifications, { id: String(++nextToast), title, action }].slice(-3)
    handle.update()
  }

  return () => {
    let { id, title, dark, tertiary } = handle.props
    return <section id={id} data-theme={dark ? 'dark' : undefined}
      className={`grid min-w-0 gap-oai-8 rounded-oai-3xl border border-oai-border p-oai-8 text-oai-text-primary md:p-oai-12 ${tertiary ? 'bg-oai-bg-tertiary' : 'bg-oai-bg-primary'}`}>
      <h2 className="text-oai-web-heading-2">{title}</h2>
      <div className="grid min-w-0 items-start gap-oai-6 xl:grid-cols-2">
        <Sample title="Buttons">
          <div className="grid gap-oai-4">
            {(['primary', 'secondary', 'outline', 'ghost', 'danger'] as const).map(variant =>
              <div key={variant} className="flex flex-wrap items-center gap-oai-4">
                <Button variant={variant} size="sm">{variant}</Button>
                <Button variant={variant} size="md" disabled>Disabled</Button>
                <Button variant={variant} size="lg" loading>Loading</Button>
              </div>)}
            <div className="flex flex-wrap gap-oai-4">
              <Button iconLeft={<PrimitiveIcon name="Plus" />}>Add item</Button>
              <Button iconRight={<PrimitiveIcon name="ChevronRight" />}>Continue</Button>
              <IconButton aria-label="Add item" icon={<PrimitiveIcon name="Plus" />} />
            </div>
          </div>
        </Sample>
        <Sample title="Form controls">
          <FormField id={`${id}-name`} label="Name" hint="Use the name on the form." required
            control={attributes => <TextInput {...attributes} name="name" placeholder="Ayu Rahman" />} />
          <FormField id={`${id}-email`} label="Email" layout="row" error="Enter a complete email address."
            control={attributes => <TextInput {...attributes} type="email" defaultValue="ayu" />} />
          <FormField id={`${id}-notes`} label="Notes" control={attributes => <Textarea {...attributes} rows={2} autoGrow placeholder="Notes for review" />} />
          <FormField id={`${id}-select`} label="Format" control={attributes => <Select {...attributes} defaultValue="xlsx"
            options={[{ value: 'xlsx', label: 'Spreadsheet' }, { value: 'pdf', label: 'PDF' }, { value: 'docx', label: 'Document', disabled: true }]} />} />
          <TextInput id={`${id}-disabled`} aria-label="Disabled field" defaultValue="Disabled" disabled />
          <div className="flex flex-wrap gap-oai-6">
            <Checkbox id={`${id}-checkbox`} label="Include notes" defaultChecked />
            <Checkbox id={`${id}-checkbox-disabled`} label="Locked" disabled />
            <Switch id={`${id}-switch`} label="Show totals" defaultChecked />
            <Switch id={`${id}-switch-disabled`} label="Sync files" disabled />
            <RadioGroup label="Display">
              <Radio id={`${id}-summary`} name={`${id}-display`} label="Summary" defaultChecked />
              <Radio id={`${id}-detail`} name={`${id}-display`} label="Detail" />
            </RadioGroup>
          </div>
        </Sample>
        <Sample title="Menus and tooltips">
          <div className="flex flex-wrap gap-oai-4">
            <Menu id={`${id}-menu`} label="File actions" items={[
              { label: 'Archive', onSelect: () => notify('File archived') },
              { label: 'Download', onSelect: () => notify('Download sample selected') },
              { label: 'Include notes', checked, onSelect: () => { checked = !checked; handle.update() } },
              { label: 'Move to', children: [{ label: 'Drafts', onSelect: () => notify('Moved to Drafts') }, { label: 'Library', onSelect: () => notify('Moved to Library') }] },
              { label: 'Delete', disabled: true },
            ]} />
            <Tooltip id={`${id}-tooltip`} label="Review help" description="Review details before exporting." />
          </div>
        </Sample>
        <Sample title="Dialogs">
          <div className="flex flex-wrap gap-oai-4">
            <Dialog id={`${id}-input-modal`} variant="input" title="Edit details" trigger="Open input dialog" initialFocusId={`${id}-modal-input`}>
              <FormField id={`${id}-modal-input`} label="Document name" control={attributes => <TextInput {...attributes} />} />
            </Dialog>
            <Dialog id={`${id}-login-modal`} variant="login" title="Log in" trigger="Open login dialog">
              <FormField id={`${id}-modal-email`} label="Email" control={attributes => <TextInput {...attributes} type="email" />} />
            </Dialog>
            <Dialog id={`${id}-brand-modal`} variant="brand" title="Tensho" trigger="Open brand dialog"><p>Review your documents.</p></Dialog>
          </div>
        </Sample>
      </div>
      <div className="grid min-w-0 items-start gap-oai-6 xl:grid-cols-2">
        <Sample title="Alerts and toasts">
          {(['info', 'success', 'warning', 'error'] as const).map(tone => {
            let Feedback = tone === 'info' ? Banner : Alert
            return hidden.has(tone) ? null : <Feedback key={tone} tone={tone} title={tone}
              onDismiss={() => { hidden.add(tone); handle.update() }}>
              {tone === 'error' ? 'Unable to export. Check the required fields.' : 'Review the file status.'}
            </Feedback>
          })}
          <div className="flex flex-wrap gap-oai-4">
            <Button onClick={() => notify('Changes saved')}>Show toast</Button>
            <Button variant="outline" onClick={() => notify('File archived', { label: 'Undo', run: () => notify('Archive undone') })}>Show action toast</Button>
          </div>
          <ToastStack items={notifications} onDismiss={toastId => { notifications = notifications.filter(item => item.id !== toastId); handle.update() }} />
        </Sample>
        <Sample title="Cards and file artifacts">
          <Card>Project summary</Card>
          <Card variant="interactive" action={{ label: 'Open project summary', onClick: () => { feedback = 'Opened project summary'; handle.update() } }}>Project summary</Card>
          <FileArtifactCard filename="SPBY_reimbursement_report.xlsx" kind="xlsx" version={3} downloadHref={sampleFile} onPreview={() => notify('Spreadsheet preview selected')} />
          <FileArtifactCard filename="Store_and_goods_photos.docx" kind="docx" downloadHref={sampleFile} onPreview={() => notify('Document preview selected')} />
          <FileArtifactCard filename="Receipt_packet.pdf" kind="pdf" downloadHref={sampleFile} previewHref="about:blank" />
          <p role="status">{feedback}</p>
        </Sample>
        <Sample title="Tabs, badges, avatars and loading">
          <Tabs id={`${id}-tabs`} label="Workbook" tabs={[
            { id: 'first', label: 'Summary', content: 'Summary sheet' },
            { id: 'second', label: 'Receipts', content: 'Receipt sheet' },
            { id: 'disabled', label: 'Locked', content: 'Locked sheet', disabled: true },
          ]} />
          <div className="flex flex-wrap items-center gap-oai-4">
            <Badge>Draft</Badge><Badge variant="accent" size="md">Ready</Badge>
            <Tag size="md">Document</Tag><Tag variant="accent">Receipt</Tag>
            <Avatar name="Ayu Rahman" /><Avatar name="Rizky Tan" size="sm" /><Spinner />
          </div>
          <Skeleton />
        </Sample>
      </div>
    </section>
  }
}

export const Gallery = clientEntry(import.meta.url, function Gallery() {
  return () => <main className="mx-auto grid w-full max-w-7xl gap-oai-12 bg-oai-bg-primary p-oai-8 text-oai-text-primary md:p-oai-20">
    <header className="grid gap-oai-4">
      <h1 className="text-oai-web-heading-1">Tensho UI gallery</h1>
      <nav aria-label="Gallery surfaces" className="flex flex-wrap gap-oai-6 text-oai-web-body-sm">
        <a href="#primary" className={`underline rounded-oai-xs ${focusOutline}`}>Primary surface</a>
        <a href="#tertiary" className={`underline rounded-oai-xs ${focusOutline}`}>Tertiary surface</a>
        <a href="#dark-preview" className={`underline rounded-oai-xs ${focusOutline}`}>Dark preview</a>
      </nav>
    </header>
    <Swatches id="primary" title="Primary surface" />
    <Swatches id="tertiary" title="Tertiary surface" tertiary />
    <Swatches id="dark-preview" title="Dark preview" dark />
  </main>
})
