// Six paintings share one safe area on the rear wall. Old saves use these positions.
const ART_LAYOUT = {
  catPhoto1Art: { x: -.65, y: 1.15, width: .30, height: .40 },
  catPhoto2Art: { x: .65, y: 1.15, width: .30, height: .40 },
  catPhoto3Art: { x: 0, y: 1.53, width: .27, height: .36 },
  wallArt: { x: 0, y: 1.12, width: .34, height: .26 },
  catCloseArt: { x: -1.23, y: 1.29, width: .44, height: .44 },
  catLoungeArt: { x: 1.23, y: 1.29, width: .44, height: .44 }
}

const AREA = { left: -1.8, right: 1.8, bottom: .9, top: 1.9 }
const GAP = .025

function inside(key, x, y) {
  const frame = ART_LAYOUT[key]
  return !!frame && Number.isFinite(x) && Number.isFinite(y) &&
    x - frame.width / 2 >= AREA.left && x + frame.width / 2 <= AREA.right &&
    y - frame.height / 2 >= AREA.bottom && y + frame.height / 2 <= AREA.top
}

function normalizeArtPositions(raw) {
  const positions = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return positions
  for (const key of Object.keys(ART_LAYOUT)) {
    const value = raw[key]
    if (value && inside(key, value.x, value.y)) positions[key] = { x: value.x, y: value.y }
  }
  return positions
}

function resolveArtPosition(key, positions = {}) {
  const frame = ART_LAYOUT[key]
  if (!frame) return null
  const value = positions && positions[key]
  return value && inside(key, value.x, value.y)
    ? { x: value.x, y: value.y }
    : { x: frame.x, y: frame.y }
}

function canPlaceArt(key, x, y, positions = {}, occupiedKeys = Object.keys(ART_LAYOUT)) {
  if (!inside(key, x, y)) return false
  const frame = ART_LAYOUT[key]
  for (const otherKey of occupiedKeys) {
    if (otherKey === key || !ART_LAYOUT[otherKey]) continue
    const other = ART_LAYOUT[otherKey]
    const point = resolveArtPosition(otherKey, positions)
    if (Math.abs(x - point.x) < (frame.width + other.width) / 2 + GAP &&
        Math.abs(y - point.y) < (frame.height + other.height) / 2 + GAP) return false
  }
  return true
}

function findAvailableArtPosition(key, positions = {}, occupiedKeys = Object.keys(ART_LAYOUT)) {
  const home = resolveArtPosition(key, {})
  if (!home) return null
  if (canPlaceArt(key, home.x, home.y, positions, occupiedKeys)) return home
  let best = null, bestDistance = Infinity
  for (let yi = 0; yi <= 16; yi++) {
    for (let xi = 0; xi <= 64; xi++) {
      const x = Number((-1.6 + xi * .05).toFixed(3))
      const y = Number((1 + yi * .05).toFixed(3))
      if (!canPlaceArt(key, x, y, positions, occupiedKeys)) continue
      const distance = Math.hypot(x - home.x, y - home.y)
      if (distance < bestDistance) { best = { x, y }; bestDistance = distance }
    }
  }
  return best
}

module.exports = { ART_LAYOUT, normalizeArtPositions, resolveArtPosition, canPlaceArt, findAvailableArtPosition }
