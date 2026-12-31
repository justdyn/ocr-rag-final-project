/**
 * A browser-only preference kept in localStorage.
 *
 * Read it in `handle.queueTask` (Remix's post-render hook, where React would use `useEffect`) or in an
 * event handler, never during setup or render: the server has no storage, so a value read there would
 * make the first client render differ from the server markup and break hydration.
 */
export type LocalPreference<T> = {
  read(): T | null
  write(value: T): void
  clear(): void
}

export function localPreference<T>(
  key: string,
  parse: (raw: string) => T | null,
  serialize: (value: T) => string = String,
): LocalPreference<T> {
  function storage(): Storage | null {
    if (typeof window === 'undefined') return null
    // Accessing localStorage throws when the browser blocks storage for the site.
    try { return window.localStorage ?? null } catch { return null }
  }
  return {
    read() {
      try {
        let raw = storage()?.getItem(key)
        return raw == null ? null : parse(raw)
      } catch { return null }
    },
    // A full or blocked store loses only persistence; the in-memory value stays in effect.
    write(value) { try { storage()?.setItem(key, serialize(value)) } catch {} },
    clear() { try { storage()?.removeItem(key) } catch {} },
  }
}
