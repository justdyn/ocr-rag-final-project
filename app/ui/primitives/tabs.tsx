import { SearchField } from './search-field.tsx'
import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { focusOutline } from './button.tsx'
import { prefersReducedMotion } from '../../utils/motion.ts'

type Tab = { id: string; label: string; content: RemixNode; icon?: RemixNode; disabled?: boolean; keywords?: string }
export function Tabs(handle: Handle<{ id: string; label: string; tabs: readonly Tab[]; sidebar?: boolean }>) {
  let search = ''
  let activeId: string | undefined
  let content: HTMLElement | null = null
  let frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  return () => {
    let { id, label, tabs, sidebar } = handle.props
    let available = tabs.filter(tab => !tab.disabled)
    let active = available.find(tab => tab.id === activeId) ?? available[0]
    let query = search.trim().toLowerCase()
    let visible = tabs.filter(tab => `${tab.label} ${tab.keywords ?? ''}`.toLowerCase().includes(query))
    let enabled = visible.filter(tab => !tab.disabled)
    let focusTab = enabled.includes(active) ? active : enabled[0]
    function updateSearch(value: string) {
      search = value
      handle.update()
    }
    function select(tab: Tab) {
      if (tab === active) return
      if (sidebar && content && !prefersReducedMotion()) {
        cancelAnimationFrame(frame)
        if (timer) clearTimeout(timer)
        content.style.opacity = '0'
        activeId = tab.id
        handle.update()
        frame = requestAnimationFrame(() => {
          if (!content) return
          content.style.opacity = '1'
          timer = setTimeout(() => content?.style.removeProperty('opacity'), 120)
        })
        return
      }
      activeId = tab.id
      handle.update()
    }
    let tabList = (
      <div role="tablist" aria-label={label}
        className={sidebar ? 'flex min-w-max md:flex-col' : 'flex flex-wrap gap-oai-2'}
        mix={sidebar ? ref((node, signal) => {
          let query = window.matchMedia?.('(min-width: 768px)')
          if (!query) return
          let sync = () => node.setAttribute('aria-orientation', query.matches ? 'vertical' : 'horizontal')
          sync()
          query.addEventListener?.('change', sync, { signal })
        }) : undefined}>
        {visible.map(tab => <button key={tab.id} id={`${id}-tab-${tab.id}`} role="tab" type="button" disabled={tab.disabled}
          tabIndex={focusTab === tab ? 0 : -1} aria-selected={active === tab} aria-controls={`${id}-panel-${tab.id}`}
          className={`inline-flex min-h-9 items-center whitespace-nowrap border-0 text-oai-web-body-sm disabled:opacity-50 ${sidebar ? 'gap-[6px] rounded-[10px] px-[10px] text-start text-oai-text-primary hover:bg-black/[0.025] aria-selected:bg-black/[0.04] aria-selected:hover:bg-black/[0.04]' : 'gap-3 rounded-oai-full px-oai-8 text-oai-text-secondary hover:bg-oai-bg-tertiary hover:text-oai-text-primary aria-selected:bg-oai-bg-secondary aria-selected:font-semibold aria-selected:text-oai-text-primary aria-selected:hover:bg-oai-bg-secondary'} ${focusOutline}`}
          mix={[on('click', () => select(tab)), on('keydown', event => {
            let index = enabled.indexOf(tab)
            let rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
            let vertical = event.currentTarget.parentElement?.getAttribute('aria-orientation') === 'vertical'
            let forward = vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight'
            let backward = vertical ? 'ArrowUp' : rtl ? 'ArrowRight' : 'ArrowLeft'
            let next = event.key === 'Home' ? enabled[0] : event.key === 'End' ? enabled.at(-1)
              : event.key === forward ? enabled[(index + 1) % enabled.length]
              : event.key === backward ? enabled[(index + enabled.length - 1) % enabled.length] : undefined
            if (!next) return
            event.preventDefault()
            event.currentTarget.ownerDocument.getElementById(`${id}-tab-${next.id}`)?.focus()
            select(next)
          })]}>{tab.icon}{tab.label}</button>)}
      </div>
    )
    return <div className={sidebar ? 'grid min-h-0 min-w-0 h-full grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[210px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]' : 'grid gap-oai-4'}
      mix={sidebar ? ref(node => { content = node.querySelector('[data-tabs-content]') }) : undefined}>
      {sidebar ? <div data-settings-nav="" className="flex min-h-0 min-w-0 flex-col border-b border-oai-border pt-[59px] md:border-b-0 md:border-e">
        <div className="h-11 shrink-0 ps-[9px] pe-[10px]">
          <SearchField label="Search settings" placeholder="Search settings" value={search}
            onInput={updateSearch} onClear={() => updateSearch('')}
            onEnter={() => { if (enabled[0]) select(enabled[0]) }} />
        </div>
        <div className="hide-scrollbar min-h-0 overflow-auto overscroll-contain px-[6px]" data-lenis-prevent="">
          {tabList}
          <div role="status" className="px-[10px] text-oai-web-body-sm text-oai-text-secondary">
            {visible.length === 0 ? 'No settings found' : ''}
          </div>
        </div>
      </div> : tabList}
      <div data-tabs-content="" className={sidebar ? 'min-h-0 min-w-0 overflow-auto overscroll-contain transition-opacity duration-[var(--motion-fast)] ease-[var(--ease-out)] motion-reduce:transition-none' : undefined}>
        {tabs.map(tab => <section key={tab.id} role="tabpanel" id={`${id}-panel-${tab.id}`} aria-label={visible.includes(tab) ? undefined : tab.label} aria-labelledby={visible.includes(tab) ? `${id}-tab-${tab.id}` : undefined} tabIndex={0}
          className={`${sidebar ? 'min-w-0 px-4 pb-oai-6 md:ps-7 md:pe-4' : ''} ${focusOutline}`} hidden={tab !== active}>{tab.content}</section>)}
      </div>
    </div>
  }
}
