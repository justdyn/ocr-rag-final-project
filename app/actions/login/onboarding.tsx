import { clientEntry, css, on, type Handle } from 'remix/component'

import { Icon } from '../../ui/icons.tsx'
import { focusOutline } from '../../ui/primitives/button.tsx'
import { routes } from '../../routes.ts'
import { nextSlideIndex, SlideShow, SLIDE_SHOW_IMAGES } from './slide-show.tsx'

const SLIDE_DURATION_MS = 5000

// Hide + reveal in one css() mixin so Remix's @layer rmx.hash cannot split them
// (Tailwind data-[show=false] never made it into public/tailwind.css).
const splashFrameStyle = css({
  position: 'fixed',
  inset: 0,
  zIndex: 50,
  color: '#fff',
  opacity: 1,
  visibility: 'visible',
  pointerEvents: 'auto',
  transitionProperty: 'opacity, visibility',
  transitionDuration: '300ms',
  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
  '&[data-show="false"]': {
    pointerEvents: 'none',
    visibility: 'hidden',
    opacity: 0,
  },
  '@media (prefers-reduced-motion: reduce)': {
    transitionDuration: '0ms',
  },
})

export const Onboarding = clientEntry(
  import.meta.url,
  function Onboarding(handle: Handle<{ show?: boolean }>) {
    // Setup scope — runs once per instance; state here drives every re-render.
    // Direct /login (register Sign in) starts hidden; anonymous `/` passes show=true.
    let showSplash = handle.props.show === true
    let index = 0

    handle.queueTask(() => {
      // Tell the page (e.g. the Tensho logo) whether the splash is covering it.
      let root = document.documentElement
      root.dataset.splash = showSplash ? 'open' : 'closed'
      handle.signal.addEventListener('abort', () => delete root.dataset.splash)
      
      // prefers-reduced-motion: keep the splash static (no interval rotation).
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

      let timer = setInterval(() => {
        index = nextSlideIndex(index, SLIDE_SHOW_IMAGES.length)
        handle.update()
      }, SLIDE_DURATION_MS)
      // queueTask's own signal aborts on re-render; the shared clock must survive
      // every handle.update(), so cleanup binds to the component lifecycle instead.
      handle.signal.addEventListener('abort', () => clearInterval(timer))
    })

    return () => (
      <div
        data-auth-onboarding=""
        data-show={showSplash ? 'true' : 'false'}
        mix={splashFrameStyle}
        className="h-dvh overflow-hidden bg-black"
        inert={!showSplash}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-1/3 z-50 flex items-center justify-center sm:inset-auto sm:bottom-auto sm:left-10 sm:top-10 sm:block">
          <img src="/tensho.svg" alt="Tensho" className="h-6 w-auto" />
        </div>
        <SlideShow index={index} />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent" />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-black/50 via-black/10 to-transparent" />

        <div className="relative flex h-full flex-col justify-end">
          <div className="max-h-full w-full max-w-3xl overflow-y-auto px-6 pt-16 pb-8 sm:px-10 sm:pt-20 sm:pb-10 lg:px-16 lg:pb-14">
            <h1 className="m-0 max-w-3xl text-2xl font-light leading-[1.15] tracking-tight lg:text-4xl">From receipts to a finished SPJ.</h1>
            <p className="mt-6 max-w-xl text-sm font-light leading-relaxed text-white/60 lg:text-base">Upload receipts and campus letters, read them with OCR, search them with cited answers, and prepare SPJ drafts in one place.</p>
            <div className="mt-8 flex flex-col items-start gap-6 sm:flex-row sm:items-center sm:gap-7">
              <button type="button" aria-label="Get started"
                className="group inline-flex min-w-40 items-center justify-center gap-2 bg-white px-8 py-3 text-sm text-black hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/50"
                mix={on('click', () => {
                  showSplash = false
                  document.documentElement.dataset.splash = 'closed'
                  handle.update()
                  handle.queueTask(() => document.getElementById('email')?.focus())
                })}>
                Get started
                <span className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"><Icon name="ArrowRight" size={16} /></span>
              </button>
              <a href={routes.register.index.href()} className={`text-sm text-white/60 hover:text-white ${focusOutline}`}>Create an account</a>
            </div>
          </div>
        </div>
      </div>
    )
  },
)
