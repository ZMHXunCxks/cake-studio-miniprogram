// Old records without wallId retain their rear-wall coordinates (x × 1.18 metres).
const ART_LAYOUT = {
  catPhoto1Art: { x: -.65, y: 1.15, width: .30, height: .40 },
  catPhoto2Art: { x: .65, y: 1.15, width: .30, height: .40 },
  catPhoto3Art: { x: 0, y: 1.53, width: .27, height: .36 },
  wallArt: { x: 0, y: 1.12, width: .34, height: .26 },
  catCloseArt: { x: -1.23, y: 1.29, width: .44, height: .44 },
  catLoungeArt: { x: 1.23, y: 1.29, width: .44, height: .44 }
}

const ART_WALLS = { back: { span: 5.2, yaw: 0 }, left: { span: 4.6, yaw: Math.PI / 2 }, right: { span: 4.6, yaw: -Math.PI / 2 }, front: { span: 5.2, yaw: Math.PI } }
const GAP = .025

function inside(key, x, y, wallId = 'back') {
  const frame = ART_LAYOUT[key]
  const wall = ART_WALLS[wallId]
  if (!frame || !wall || !Number.isFinite(x) || !Number.isFinite(y)) return false
  const u = x * 1.18, half = frame.width / 2
  if (Math.abs(u) + half > wall.span / 2 - .03 || y - frame.height / 2 < .25 || y + frame.height / 2 > 2.65) return false
  // Painted window and door openings remain clear; furniture is checked against the live scene.
  if (wallId === 'left' && u + half > -1.15 && u - half < 1.1 && y + frame.height / 2 > .55) return false
  if (wallId === 'front' && u + half > .185 && u - half < 2.045 && y - frame.height / 2 < 2.75) return false
  return true
}

function positionValue(x, y, wallId) { return wallId === 'back' ? { x, y } : { x, y, wallId } }

function artTransform(key, positions = {}) {
  const point = resolveArtPosition(key, positions), wallId = point.wallId || 'back', u = point.x * 1.18
  const pose = wallId === 'left' ? [-2.574, point.y, .8 - u, 1, 0] : wallId === 'right' ? [2.574, point.y, .8 + u, -1, 0] : wallId === 'front' ? [-u, point.y, 3.074, 0, -1] : [u, point.y, -1.474, 0, 1]
  return { position: pose.slice(0, 3), normal: [pose[3], 0, pose[4]], yaw: ART_WALLS[wallId].yaw, wallId }
}

function normalizeArtPositions(raw) {
  const positions = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return positions
  for (const key of Object.keys(ART_LAYOUT)) {
    const value = raw[key]
    const wallId = value && (value.wallId || 'back')
    if (value && inside(key, value.x, value.y, wallId)) positions[key] = positionValue(value.x, value.y, wallId)
  }
  return positions
}

function resolveArtPosition(key, positions = {}) {
  const frame = ART_LAYOUT[key]
  if (!frame) return null
  const value = positions && positions[key]
  const wallId = value && (value.wallId || 'back')
  return value && inside(key, value.x, value.y, wallId)
    ? positionValue(value.x, value.y, wallId)
    : { x: frame.x, y: frame.y }
}

function canPlaceArt(key, x, y, positions = {}, occupiedKeys = Object.keys(ART_LAYOUT), wallId = 'back') {
  if (!inside(key, x, y, wallId)) return false
  const frame = ART_LAYOUT[key]
  for (const otherKey of occupiedKeys) {
    if (otherKey === key || !ART_LAYOUT[otherKey]) continue
    const other = ART_LAYOUT[otherKey]
    const point = resolveArtPosition(otherKey, positions)
    if ((point.wallId || 'back') !== wallId) continue
    if (Math.abs((x - point.x) * 1.18) < (frame.width + other.width) / 2 + GAP &&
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

module.exports = { ART_LAYOUT, ART_WALLS, artTransform, normalizeArtPositions, resolveArtPosition, canPlaceArt, findAvailableArtPosition }
