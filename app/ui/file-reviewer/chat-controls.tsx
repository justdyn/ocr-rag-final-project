import { on, ref, type Handle, type RemixNode } from 'remix/component'
import { Icon } from '../icons.tsx'
import { focusOutline } from '../primitives/button.tsx'
import { animate, prefersReducedMotion } from '../../utils/motion.ts'
import { clampCardOffset, positionCard, type Offset } from '../../utils/floating-position.ts'
import { motionSeconds, reviewerEase } from './reviewer-motion.ts'
import { CLOSE_MOVE, CLOSE_SIZE, OPEN_MOVE, OPEN_SIZE, cardPoses, chatButtonBox, readPose, startCardMotion, type CardMotion, type CardStep } from './card-motion.ts'

type Mode = 'none'|'split'|'full'|'full-chat'|'sheet-chat'
export type ChatReviewerControlsProps = { mode: Mode; setMode:(mode:Mode)=>void; title:string; mobile?:boolean; fileId:string; conversationId:string; renderChat?: (minimize: (event: MouseEvent) => void) => RemixNode }
const names = { 'bottom-center': 'bottom center', 'bottom-left': 'bottom left', 'bottom-right': 'bottom right', 'top-center': 'top center' } as const

export function ChatReviewerControls(handle: Handle<ChatReviewerControlsProps>) {
  let offset: Offset = { x: 0, y: 0 }, menuOpen = false, announcement = '', priorKey = '', drag: { id:number; x:number; y:number; geometry: NonNullable<ReturnType<typeof boundsFor>>; start:Offset; nodes:HTMLElement[] } | null = null
  let frame = 0, pending: Offset | null = null, sheetStart: { y:number; height:number; time:number; sheet:HTMLElement } | null = null
  let observer: ResizeObserver | null = null
  let motion: { node: HTMLElement; controls: { stop(): void; then(onfulfilled: () => void): Promise<void> } }[] = [], motionGeneration = 0
  let cardMotion: CardMotion | null = null, cardLeftover: CardMotion | null = null
  let closing = false
  let sheetButton: HTMLButtonElement | null = null, skipSheetClick = false
  handle.signal.addEventListener('abort', () => {
    stopMotion()
    observer?.disconnect()
    if (frame) cancelAnimationFrame(frame)
  }, { once: true })
  function cardNodes() { return [document.querySelector<HTMLElement>('[data-chat-column]'), document.querySelector<HTMLElement>('[data-floating-chat]')].filter((node): node is HTMLElement => !!node) }
  function hostNode() { return document.querySelector<HTMLElement>('[data-chat-host]') }
  function paint(next: Offset) {
    for (let node of cardNodes()) {
      if(handle.props.mode==='full-chat'){
        node.style.setProperty('--reviewer-chat-x',`${next.x}px`)
        node.style.setProperty('--reviewer-chat-y',`${next.y}px`)
      } else {
        node.style.removeProperty('--reviewer-chat-x')
        node.style.removeProperty('--reviewer-chat-y')
      }
    }
  }
  function boundsFor() {
    const host = hostNode(), card = document.querySelector<HTMLElement>('[data-chat-column]')
    if (!host || !card || handle.props.mode !== 'full-chat' || !card.offsetHeight) return null
    const style = getComputedStyle(host)
    // Offsets describe layout even while the card is translating or scaling.
    return {
      card: { left: card.offsetLeft - card.offsetWidth / 2, top: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight },
      bounds: { left: 0, top: 0, width: host.clientWidth, height: host.clientHeight },
      top: parseFloat(style.getPropertyValue('--reviewer-top-chrome')),
      bottom: parseFloat(style.getPropertyValue('--reviewer-bottom-chrome')),
    }
  }
  function clamp(next: Offset, geometry: NonNullable<ReturnType<typeof boundsFor>>) {
    return clampCardOffset(next, geometry.card, geometry.bounds, 48, geometry.top, geometry.bottom)
  }
  function translation(x: number, y: number) { return `translate(${x}px, ${y}px)` }
  function commit(next: Offset, label?: string) { offset = next; paint(offset); if (label) announcement = `Chat moved to ${label}`; handle.update() }
  function clearMotionStyles(node: HTMLElement) { node.style.removeProperty('opacity');node.style.removeProperty('transform') }
  function animateReviewer(node: HTMLElement, keyframes: Parameters<typeof animate>[1], options: Parameters<typeof animate>[2]) {
    let controls=animate(node,keyframes,options)
    motion.push({node,controls})
    return controls
  }
  function finishMotion(generation: number, done?: () => void) {
    requestAnimationFrame(()=>{
      if(generation!==motionGeneration)return
      for(let animation of motion)clearMotionStyles(animation.node)
      motion=[]
      done?.()
    })
  }
  function stopMotion() {
    motionGeneration++
    for (let animation of motion){animation.controls.stop();clearMotionStyles(animation.node)}
    motion=[]
    cardMotion?.stop(); cardMotion = null
    cardLeftover?.clear(); cardLeftover = null
  }
  /**
   * Runs an open or close motion on the chat card or sheet. `afterClose` swaps the mode once the end pose
   * is reached; the end pose stays inline until that render hides the card, so it never flashes back.
   */
  function runCard(steps: CardStep[], holdFrames: number, afterClose?: () => void, mark?: string) {
    const generation = motionGeneration
    const run = cardMotion = startCardMotion(steps, { holdFrames, mark })
    void run.finished.then(completed => {
      if (!completed || generation !== motionGeneration) return
      cardMotion = null
      if (!afterClose) { run.clear(); return }
      cardLeftover = run
      afterClose()
      handle.queueTask(() => { if (cardLeftover === run) { cardLeftover = null; run.clear() } })
    })
  }
  function morph(expand: boolean) {
    const nodes = cardNodes()
    if (!nodes.length) { stopMotion(); if (!expand) minimize(); return }
    // Read the live pose before stopping, so a reversal mid-motion continues from where the card is.
    // The scroll region and the header row fade; the white box around them does not.
    const contents = nodes.map(node => (node.matches('[data-chat-column]') ? node.querySelector('[data-chat-scroll]') : node.firstElementChild) as HTMLElement | null)
    const interrupted = cardMotion !== null
    const live = interrupted ? nodes.map(readPose) : null
    const liveFade = interrupted ? contents.map(node => (node ? Number(getComputedStyle(node).opacity) : 1)) : null
    stopMotion()
    // All layout reads first, then the writes in startCardMotion: one forced layout, no thrash.
    const rects = nodes.map(node => node.getBoundingClientRect())
    const button = chatButtonBox(innerWidth, innerHeight)
    // Position and size run on separate springs: the card heads for the button faster than it shrinks.
    const steps = nodes.flatMap((node, index): CardStep[] => {
      const poses = cardPoses(rects[index]!, rects[0]!, button)
      const from = live ? { ...poses.open, ...live[index] } : expand ? poses.start : poses.open
      const to = expand ? poses.open : poses.tucked
      const content = contents[index]
      const fade = liveFade?.[index] ?? 1
      // Opening, as in ChatGPT: the content shows at full size from the first frame and only the
      // white panel (the `::before` layer drawn while `data-card-unfold` is set) grows behind it.
      // Closing clips the card itself, so the content disappears with the shrinking box.
      return [
        { node, from: { transform: from.transform }, to: { transform: to.transform }, timing: expand ? OPEN_MOVE : CLOSE_MOVE },
        { node, from: { clipPath: from.clipPath }, to: { clipPath: to.clipPath }, timing: expand ? OPEN_SIZE : CLOSE_SIZE, ...(expand ? { pseudo: '::before' as const } : {}) },
        ...(content && (!expand || fade < 1) ? [{ node: content, from: { opacity: fade }, to: { opacity: expand ? 1 : 0 }, timing: expand ? OPEN_SIZE : CLOSE_SIZE }] : []),
      ]
    })
    runCard(steps, expand && !interrupted ? 2 : 0, expand ? undefined : minimize, expand ? 'data-card-unfold' : undefined)
  }
  function minimize() {
    closing = false
    handle.props.setMode('full')
    handle.queueTask(() => document.querySelector<HTMLElement>('[aria-label="Open chat"]')?.focus())
  }
  function toggleCard(event: MouseEvent) {
    if (event.detail === 0 || prefersReducedMotion()) { stopMotion(); minimize(); return }
    closing = !closing
    morph(!closing)
    handle.update()
  }
  function toggleChat(event: MouseEvent) {
    if (handle.props.mode === 'sheet-chat') closeSheet()
    else toggleCard(event)
  }
  function openChat(event: MouseEvent) {
    const shouldAnimate = event.detail > 0 && !prefersReducedMotion()
    if (closing) {
      closing = false
      if (shouldAnimate) morph(true)
      else stopMotion()
      handle.update()
      handle.queueTask(() => document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.focus({ preventScroll: true }))
      return
    }
    stopMotion()
    if (shouldAnimate && !handle.props.mobile) hostNode()?.setAttribute('data-card-opening', '')
    handle.props.setMode(handle.props.mobile ? 'sheet-chat' : 'full-chat')
    handle.queueTask(() => {
      const column = cardNodes()[0]
      if (column && !handle.props.mobile) {
        onResize()
        if (shouldAnimate) morph(true)
      } else if (column && shouldAnimate) {
        const steps: CardStep[] = [{ node: column, from: { transform: 'translateY(100%)' }, to: { transform: 'translateY(0px)' }, timing: OPEN_SIZE }]
        const backdrop = document.querySelector<HTMLElement>('[data-sheet-backdrop]')
        if (backdrop) steps.push({ node: backdrop, from: { opacity: 0 }, to: { opacity: 1 }, timing: OPEN_SIZE })
        runCard(steps, 2)
      }
      hostNode()?.removeAttribute('data-card-opening')
      document.querySelector<HTMLTextAreaElement>('[aria-label="Message"]')?.focus({ preventScroll: true })
    })
  }
  function closeSheet() {
    const done = () => { handle.props.setMode('full'); handle.queueTask(() => document.querySelector<HTMLElement>('[aria-label="Open chat"]')?.focus()) }
    const sheet = document.querySelector<HTMLElement>('[data-chat-column]')
    if (prefersReducedMotion() || !sheet) { stopMotion(); done(); return }
    // Start from where a drag or an unfinished open left the sheet, read before stopping clears it.
    const transform = getComputedStyle(sheet).transform
    const backdrop = document.querySelector<HTMLElement>('[data-sheet-backdrop]')
    const fade = backdrop ? Number(getComputedStyle(backdrop).opacity) : 1
    stopMotion()
    const steps: CardStep[] = [{ node: sheet, from: { transform: transform === 'none' ? 'translateY(0px)' : transform }, to: { transform: 'translateY(100%)' }, timing: CLOSE_SIZE }]
    if (backdrop) steps.push({ node: backdrop, from: { opacity: fade }, to: { opacity: 0 }, timing: CLOSE_SIZE })
    runCard(steps, 0, done)
  }
  function onSheetPointerDown(event:PointerEvent) {
    let sheet=document.querySelector<HTMLElement>('[data-chat-column]');if(!sheet)return
    // Grabbing mid-slide takes over from where the sheet is; a running animation would override the drag.
    let shift=cardMotion?new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42:0
    stopMotion()
    if(shift)sheet.style.transform=`translateY(${shift}px)`
    sheetStart={y:event.clientY-shift,height:sheet.getBoundingClientRect().height,time:performance.now(),sheet};(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }
  function onSheetPointerMove(event:PointerEvent) { if(sheetStart)sheetStart.sheet.style.transform=`translateY(${Math.max(0,event.clientY-sheetStart.y)}px)` }
  function onSheetPointerUp(event:PointerEvent) { if(!sheetStart)return;let {sheet,y,height,time}=sheetStart,delta=event.clientY-y,fast=delta/(performance.now()-time)*1000>500,threshold=delta>height*.25;sheetStart=null;if(threshold||fast){skipSheetClick=true;closeSheet()}else settleSheet(sheet) }
  function settleSheet(sheet: HTMLElement) {
    const from = sheet.style.transform || 'translateY(0px)'
    stopMotion()
    if (prefersReducedMotion()) { sheet.style.removeProperty('transform'); return }
    runCard([{ node: sheet, from: { transform: from }, to: { transform: 'translateY(0px)' }, timing: CLOSE_MOVE }], 0)
  }
  function onSheetPointerCancel() { if(sheetStart){let {sheet}=sheetStart;sheetStart=null;settleSheet(sheet)} }
  function onPointerDown(event: PointerEvent) {
    const target = event.target as Element
    if (!event.isPrimary || event.button !== 0 || drag || closing ||
        target.closest('button, [role="menu"]')) return
    const geometry = boundsFor()
    if (!geometry) return
    stopMotion()
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, geometry, start: offset, nodes: cardNodes() }
    const header = event.currentTarget as HTMLElement
    header.setPointerCapture(event.pointerId)
    header.dataset.dragging = ''
  }
  function dragTarget(event: PointerEvent, active: NonNullable<typeof drag>) {
    const raw = { x: active.start.x + event.clientX - active.x, y: active.start.y + event.clientY - active.y }
    return { raw, limited: clamp(raw, active.geometry) }
  }
  let drawn: Offset | null = null
  function onPointerMove(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return
    pending = dragTarget(event, drag).limited
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0
      if (!drag || !pending) return
      drawn = pending
      for (const node of drag.nodes) node.style.transform = translation(pending.x - drag.start.x, pending.y - drag.start.y)
    })
  }
  function finishDrag(event: PointerEvent, commitPosition: boolean) {
    if (!drag || drag.id !== event.pointerId) return
    const { raw, limited } = dragTarget(event, drag)
    const { nodes } = drag
    drag = null
    cancelAnimationFrame(frame)
    frame = 0
    const last = drawn
    pending = drawn = null
    delete (event.currentTarget as HTMLElement).dataset.dragging
    if (commitPosition) offset = limited
    for (const node of nodes) node.style.removeProperty('transform')
    onResize()
    if (commitPosition && last && (limited.x !== raw.x || limited.y !== raw.y) &&
        (last.x !== offset.x || last.y !== offset.y) && !prefersReducedMotion()) {
      const generation = motionGeneration
      const animations = nodes.map(node => animateReviewer(node, {
        transform: [translation(last.x - offset.x, last.y - offset.y), 'translate(0px, 0px)'],
      }, { duration: motionSeconds('fast'), ease: reviewerEase }))
      void Promise.all(animations).then(() => finishMotion(generation))
    }
    handle.update()
  }
  function onResize() {
    if (drag) return
    const geometry = boundsFor()
    if (geometry) paint(offset = clamp(offset, geometry))
  }
  return () => {
    let { mode,title,mobile=false,fileId,conversationId }=handle.props
    let identity=`${fileId}:${conversationId}`
    if(identity!==priorKey){priorKey=identity;offset={x:0,y:0};announcement='';menuOpen=false;closing=false;handle.queueTask(()=>{stopMotion();onResize()})}
    if (mode === 'full-chat' && !observer && typeof ResizeObserver !== 'undefined') {
      handle.queueTask(() => {
        const host = hostNode()
        if (observer || !host) return
        observer = new ResizeObserver(onResize)
        observer.observe(host)
      })
    }
    return <>
      {handle.props.renderChat?.(toggleChat)}
      {mode==='full' || closing ? <button type="button" aria-label="Open chat" mix={on<HTMLButtonElement,'click'>('click',openChat)} className="fixed bottom-6 right-6 z-40 grid size-11 place-items-center rounded-full border border-oai-border bg-white text-oai-text-primary shadow-oai-01 focus-visible:outline-2 focus-visible:outline-oai-selected"><Icon name="Chat" size={20}/></button> : null}
      {mode==='full-chat' ? <div data-floating-chat="" mix={[on<HTMLElement, 'pointerdown'>('pointerdown', onPointerDown), on<HTMLElement, 'pointermove'>('pointermove', onPointerMove), on<HTMLElement, 'pointerup'>('pointerup', event => finishDrag(event, true)), on<HTMLElement, 'pointercancel'>('pointercancel', event => finishDrag(event, false)), on<HTMLElement, 'lostpointercapture'>('lostpointercapture', event => finishDrag(event, false))]} style={{'--reviewer-chat-x':`${offset.x}px`,'--reviewer-chat-y':`${offset.y}px`}} className="absolute z-[32] flex h-12 w-[min(700px,calc(100%-48px))] items-center rounded-t-[20px] border border-oai-border bg-oai-bg-primary px-3">
        <header className="flex h-12 min-w-0 flex-1 items-center gap-2 px-1">
          <MinimizeChat onClick={toggleChat} />
          <strong id="reviewer-chat-title" className="min-w-0 flex-1 truncate text-oai-label-sm">{title}</strong>
          <div className="relative"><button type="button" data-move-handle="" aria-label="Move chat" aria-haspopup="menu" aria-expanded={menuOpen} aria-controls="chat-position-menu" mix={[on('click',()=>{menuOpen=!menuOpen;handle.update()}),on('keydown',(event)=>{let e=event as KeyboardEvent;if(e.key.startsWith('Arrow')){e.preventDefault();let step=e.shiftKey?64:16,dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;let r=boundsFor();if(r)commit(clamp({x:offset.x+dx,y:offset.y+dy},r),`x ${offset.x+dx}, y ${offset.y+dy}`)}})]} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-oai-text-tertiary focus-visible:outline-2"><Icon name="DotsVertical" size={20}/></button>
            {menuOpen?<div id="chat-position-menu" role="menu" aria-label="Chat position" className="absolute right-0 top-full z-50 mt-1 grid min-w-48 gap-1 rounded-xl border border-oai-border bg-oai-bg-primary p-1 shadow-oai-01">
              {(['bottom-center','bottom-left','bottom-right','top-center'] as const).map((position)=><button type="button" role="menuitem" key={position} mix={on('click',()=>{let r=boundsFor();if(r)commit(positionCard(position,r.card,r.bounds,r.top,r.bottom),names[position]);menuOpen=false;handle.update()})} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-oai-bg-tertiary">Move to {names[position]}</button>)}
              <button type="button" role="menuitem" mix={on('click',()=>{offset={x:0,y:0};paint(offset);announcement='Chat position reset';menuOpen=false;handle.update()})} className="rounded-lg px-3 py-2 text-left text-sm hover:bg-oai-bg-tertiary">Reset position</button>
            </div>:null}
          </div>
        </header>
      </div> : null}
      {mode==='sheet-chat' ? <><button type="button" data-sheet-backdrop="" aria-label="Close chat" tabIndex={-1} className="fixed inset-0 z-40 bg-black/30 opacity-100" mix={on('click',()=>{if(skipSheetClick){skipSheetClick=false;return}closeSheet()})}/><button type="button" data-sheet-close="" aria-label="Close chat" mix={[ref((node)=>{if(sheetButton){sheetButton.removeEventListener('pointerdown',onSheetPointerDown);sheetButton.removeEventListener('pointermove',onSheetPointerMove);sheetButton.removeEventListener('pointerup',onSheetPointerUp);sheetButton.removeEventListener('pointercancel',onSheetPointerCancel)}sheetButton=node;if(node){node.addEventListener('pointerdown',onSheetPointerDown);node.addEventListener('pointermove',onSheetPointerMove);node.addEventListener('pointerup',onSheetPointerUp);node.addEventListener('pointercancel',onSheetPointerCancel)}}),on('click',()=>{if(skipSheetClick){skipSheetClick=false;return}closeSheet()})]} style={{top:'calc(15dvh - 16px)',left:'50%'}} className={`fixed z-50 grid h-9 w-11 -translate-x-1/2 touch-none place-items-center rounded-full ${focusOutline}`}><span aria-hidden="true" className="h-[5px] w-9 rounded-full bg-oai-border-heavy"/></button></> : null}
      <div className="sr-only" aria-live="polite">{announcement}</div>
    </>
  }
}

export function MinimizeChat(handle: Handle<{ onClick: (event: MouseEvent) => void; mobile?: boolean }>) {
  return () => <button type="button" aria-label="Minimize chat"
    className={`grid ${handle.props.mobile ? 'size-11' : 'size-9'} shrink-0 place-items-center rounded-full ${focusOutline}`}
    mix={on<HTMLButtonElement, 'click'>('click', handle.props.onClick)}><Icon name="Minus" size={20} /></button>
}
