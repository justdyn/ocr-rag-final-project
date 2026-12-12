export type Rect = { left: number; top: number; width: number; height: number }
export type Offset = { x: number; y: number }

export function clampCardOffset(
  offset: Offset,
  card: Rect,
  bounds: Rect,
  keep = 48,
  topChrome = 96,
  bottomChrome = 56,
): Offset {
  let minX = bounds.left - card.left - (card.width - keep)
  let maxX = bounds.left + bounds.width - card.left - keep
  let minY = bounds.top + topChrome - card.top
  let maxY = bounds.top + bounds.height - bottomChrome - card.top - card.height
  return { x: Math.min(maxX, Math.max(minX, offset.x)), y: Math.min(maxY, Math.max(minY, offset.y)) }
}

export function positionCard(position: 'bottom-center'|'bottom-left'|'bottom-right'|'top-center', card: Rect, bounds: Rect, topChrome = 96, bottomChrome = 56): Offset {
  let left = position === 'bottom-left' ? bounds.left + 16 : position === 'bottom-right' ? bounds.left + bounds.width - card.width - 16 : bounds.left + (bounds.width - card.width) / 2
  let top = position === 'top-center' ? bounds.top + topChrome : bounds.top + bounds.height - bottomChrome - card.height
  return clampCardOffset({ x: left - card.left, y: top - card.top }, card, bounds, 48, topChrome, bottomChrome)
}
