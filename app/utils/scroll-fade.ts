export function scrollFade({ scrollTop, clientHeight, scrollHeight }: {
  scrollTop: number
  clientHeight: number
  scrollHeight: number
}) {
  const scrollable = clientHeight > 0 && scrollHeight > clientHeight
  return {
    top: scrollable && scrollTop > 0,
    bottom: scrollable && scrollTop + clientHeight < scrollHeight - 1,
  }
}
