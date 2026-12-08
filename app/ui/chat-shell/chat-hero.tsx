import type { Handle } from 'remix/component'
import { HOME_GREETING_FALLBACK } from '../../utils/home-greeting.ts'
import { heroHeadingStyle, heroStyle } from '../styles/chat-shell/main-styles.ts'

export function ChatHero(handle: Handle<{ greeting?: string }>) {
  return () => (
    <section mix={heroStyle} aria-labelledby="home-heading">
      <h1 id="home-heading" mix={heroHeadingStyle}>
        {handle.props.greeting ?? HOME_GREETING_FALLBACK}
      </h1>
    </section>
  )
}
