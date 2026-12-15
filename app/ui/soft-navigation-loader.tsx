import { clientEntry, ref } from 'remix/component'

import { showWhileNavigating } from '../utils/navigation-loading.ts'
import { wordmark } from './home-splash.ts'

export const SoftNavigationLoader = clientEntry(import.meta.url, function SoftNavigationLoader() {
  return () => (
    <div
      data-softnav-loader=""
      data-loading-reel=""
      data-state="idle"
      aria-hidden="true"
      class="bg-oai-bg-primary text-oai-text-primary"
      mix={ref((node, lifetime) => {
        const navigation = window.navigation
        navigation?.addEventListener('navigate', event => {
          if (!event.canIntercept || event.hashChange || event.downloadRequest !== null ||
              event.formData || event.destination.sameDocument && event.navigationType !== 'traverse') return
          // Remix intercepts during dispatch. The browser exposes the transition after dispatch.
          setTimeout(() => {
            const transition = navigation.transition
            if (lifetime.aborted || event.signal.aborted || !transition) return
            showWhileNavigating(transition.finished, AbortSignal.any([event.signal, lifetime]), visible => {
              if (visible) {
                const sidebar = document.querySelector('#chat-navigation')
                const box = sidebar?.getBoundingClientRect()
                const left = window.innerWidth >= 768 && box ? Math.max(0, box.right) : 0
                node.style.setProperty('--loader-left', `${left}px`)
              } else {
                node.style.removeProperty('--loader-left')
              }
              node.dataset.state = visible ? 'pending' : 'idle'
            })
          }, 0)
        }, { signal: lifetime })
      })}
    >
      <svg viewBox="0 0 485 113" fill="currentColor" aria-hidden="true">
        <defs><path id="tensho-soft-loading-word" d={wordmark} /></defs>
        {[0, -500, -1000, -1500].map(delay => (
          <use href="#tensho-soft-loading-word" style={{ animationDelay: `${delay}ms` }} />
        ))}
      </svg>
    </div>
  )
})
