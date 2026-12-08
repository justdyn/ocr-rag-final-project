export const HOME_GREETING_FALLBACK = "What's on the agenda today?"

const greetings = [
  "What's on your mind, {name}?",
  'Back at it, {name}?',
  'Where should we start, {name}?',
  'Ready when you are, {name}.',
  'What are we working on today, {name}?',
  'Good to see you, {name}.',
  "Let's get to work, {name}.",
  'How can I help, {name}?',
] as const

export function homeGreeting({
  displayName,
  userId,
  dateKey,
}: {
  displayName?: string | null
  userId: string | number
  dateKey: string
}): string {
  let fullName = displayName?.trim() ?? ''
  if (!fullName) return HOME_GREETING_FALLBACK

  let name = Array.from(fullName).length <= 24 ? fullName : fullName.split(/\s+/)[0]!
  let seed = `${userId}:${dateKey}`
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (Math.imul(hash, 31) + seed.charCodeAt(i)) >>> 0
  return greetings[hash % greetings.length].replace('{name}', name)
}
