/**
 * Always-mounted ↓ fab + generating dots above the composer (prd-chat-viewport CV-4/CV-5).
 */
import { ref, type Handle } from 'remix/component'

import { SHELL_COPY } from '../utils/chat-shell-copy.ts'
import {
  dockControlsStyle,
  generatingDotStyle,
  generatingIndicatorStyle,
  scrollFabStyle,
} from './styles/chat-shell/main-styles.ts'
import { Icon } from './icons.tsx'
import { IconButton } from './primitives/button.tsx'
import { pressFeedback } from '../utils/motion.ts'

export interface ChatDockControlsProps {
  showScrollFab: boolean
  streaming: boolean
  empty: boolean
  onJumpToBottom: () => void
  onScrollFabRef: (el: HTMLElement | null) => void
  onGeneratingRef: (el: HTMLElement | null) => void
  onDotRef: (index: number, el: HTMLElement | null) => void
}

export function ChatDockControls(handle: Handle<ChatDockControlsProps>) {
  return () => {
    let {
      showScrollFab,
      streaming,
      empty,
      onJumpToBottom,
      onScrollFabRef,
      onGeneratingRef,
      onDotRef,
    } = handle.props

    return (
      <div mix={dockControlsStyle} data-empty={empty ? 'true' : 'false'}>
        <IconButton
          icon={<>
            <span aria-hidden="true" data-glass-surface="" className="oai-glass" />
            <Icon name="ArrowDown" size={18} />
          </>}
          variant="ghost"
          data-glass="true"
          mix={[
            scrollFabStyle,
            pressFeedback(),
            ref((node) => {
              onScrollFabRef(node as HTMLElement | null)
            }),
          ]}
          onClick={onJumpToBottom}
          data-visible={showScrollFab ? 'true' : 'false'}
          aria-label={SHELL_COPY.scrollToBottom}
          aria-hidden={showScrollFab ? undefined : 'true'}
          tabIndex={showScrollFab ? 0 : -1}
        />
        <div
          mix={[
            generatingIndicatorStyle,
            ref((node) => {
              onGeneratingRef(node as HTMLElement | null)
            }),
          ]}
          data-visible={streaming ? 'true' : 'false'}
          role="status"
          aria-live="polite"
          aria-label={SHELL_COPY.generating}
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              mix={[
                generatingDotStyle,
                ref((node) => {
                  onDotRef(i, node as HTMLElement | null)
                }),
              ]}
            />
          ))}
        </div>
      </div>
    )
  }
}
