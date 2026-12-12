import { PALETTE } from '../../shared/bot'

const TAU = Math.PI * 2
const COLORS = PALETTE.filter((color) => !['ink', 'cocoa', 'slate'].includes(color.id)).map((color) => color.value)
const RIBBON_LENGTH = 64
const RAIN_WAVE_MS = 60
const FRAME_MS = 16.67

type Kind = 'paper' | 'ribbon' | 'dot'

interface Piece {
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  color: string
  back: string
  size: number
  long: number
  rotation: number
  spin: number
  tilt: number
  tiltSpin: number
  wobble: number
  wobbleSpeed: number
  sway: number
  drag: number
  gravity: number
  age: number
  life: number
  trail: { x: number; y: number }[]
  delayMs: number
}

/** One piece of work done: a burst under the island, cannons from both bottom corners, a light rain from the top. */
export function celebrate(count: number) {
  if (isCalm()) return
  confetti.burst(innerWidth / 2, 90, 60)
  confetti.cannons(70 + count * 14, 1)
  confetti.rain(40, 600)
}

/** All of it done: three waves of cannons and a long rain. */
export function celebrateAll() {
  if (isCalm()) return
  confetti.cannons(160, 1.15)
  confetti.cannons(120, 1, 550)
  confetti.cannons(100, 1.25, 1100)
  confetti.rain(260, 3200)
}

const isCalm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true

const confetti = (() => {
  let canvas: HTMLCanvasElement | null = null
  let pieces: Piece[] = []
  let frame = 0
  let last = 0

  const add = (more: Piece[]) => {
    canvas ??= createCanvas()
    raise(canvas)
    pieces = [...pieces, ...more]
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
  const tick = (now: number) => {
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const step = Math.min((now - last) / FRAME_MS, 3)
    last = now
    const ratio = devicePixelRatio || 1
    if (canvas.width !== innerWidth * ratio) canvas.width = innerWidth * ratio
    if (canvas.height !== innerHeight * ratio) canvas.height = innerHeight * ratio
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    context.clearRect(0, 0, innerWidth, innerHeight)
    pieces = pieces
      .map((piece) => move(piece, step))
      .filter((piece) => piece.age < piece.life && piece.y < innerHeight + 80)
    for (const piece of pieces) if (piece.delayMs <= 0) draw(context, piece)
    if (pieces.length) {
      frame = requestAnimationFrame(tick)
      return
    }
    frame = 0
    if (canvas.matches(':popover-open')) canvas.hidePopover()
  }
  return {
    burst: (x: number, y: number, count: number) =>
      add(Array.from({ length: count }, () => pieceAt(x, y, random(0, TAU), random(8, 20)))),
    cannons: (count: number, power: number, delayMs = 0) => {
      const reach = Math.max(innerHeight, 640) * 0.052 * power
      add(
        after(
          delayMs,
          [-1, 1].flatMap((side) =>
            Array.from({ length: count }, () => {
              const aim = side < 0 ? -Math.PI * 0.31 : -Math.PI * 0.69
              const x = side < 0 ? -10 : innerWidth + 10
              return pieceAt(x, innerHeight + 10, aim + random(-0.3, 0.3), reach * random(0.55, 1.1))
            }),
          ),
        ),
      )
    },
    rain: (count: number, durationMs: number) => {
      const waves = Math.max(1, Math.round(durationMs / RAIN_WAVE_MS))
      add(
        Array.from({ length: waves }, (_, wave) =>
          after(
            wave * RAIN_WAVE_MS,
            Array.from({ length: Math.ceil(count / waves) }, () =>
              pieceAt(random(0, innerWidth), random(-40, -10), Math.PI / 2 + random(-0.4, 0.4), random(1, 3.5)),
            ),
          ),
        ).flat(),
      )
    },
  }
})()

function createCanvas() {
  const canvas = document.createElement('canvas')
  canvas.popover = 'manual'
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: '0',
    width: '100vw',
    height: '100vh',
    margin: '0',
    padding: '0',
    border: '0',
    background: 'transparent',
    pointerEvents: 'none',
    overflow: 'visible',
  })
  document.body.append(canvas)
  return canvas
}

// the top layer stacks in the order things were shown: showing it again puts it over a dialog opened since
function raise(canvas: HTMLCanvasElement) {
  if (typeof canvas.showPopover !== 'function') return
  if (canvas.matches(':popover-open')) canvas.hidePopover()
  canvas.showPopover()
}

const random = (low: number, high: number) => low + Math.random() * (high - low)

// waits run on animation frames, not timeouts: frames stop with the window, a timeout would fire after it is gone
const after = (delayMs: number, pieces: Piece[]) => pieces.map((piece) => ({ ...piece, delayMs }))

function pieceAt(x: number, y: number, angle: number, speed: number): Piece {
  const roll = Math.random()
  const kind: Kind = roll < 0.55 ? 'paper' : roll < 0.82 ? 'ribbon' : 'dot'
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]
  const isRibbon = kind === 'ribbon'
  return {
    kind,
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    color,
    back: darker(color),
    size: isRibbon ? random(3, 4) : kind === 'dot' ? random(2.6, 4) : random(7, 11),
    long: random(1.3, 1.9),
    rotation: random(0, TAU),
    spin: random(-0.18, 0.18),
    tilt: random(0, TAU),
    tiltSpin: random(0.08, 0.24),
    wobble: random(0, TAU),
    wobbleSpeed: random(0.05, 0.11),
    sway: isRibbon ? random(1.6, 3) : random(0.5, 1.5),
    drag: isRibbon ? 0.955 : 0.93,
    gravity: isRibbon ? 0.17 : 0.25,
    age: 0,
    life: random(190, 320),
    trail: [],
    delayMs: 0,
  }
}

const darker = (hex: string) =>
  `rgb(${[1, 3, 5].map((at) => Math.round(Number.parseInt(hex.slice(at, at + 2), 16) * 0.7)).join(' ')})`

function move(piece: Piece, step: number): Piece {
  if (piece.delayMs > 0) return { ...piece, delayMs: piece.delayMs - step * FRAME_MS }
  const decay = piece.drag ** step
  const vx = piece.vx * decay
  const vy = piece.vy * decay + piece.gravity * step
  const wobble = piece.wobble + piece.wobbleSpeed * step
  const x = piece.x + (vx + Math.sin(wobble) * piece.sway * Math.min(1, piece.age / 40)) * step
  const y = piece.y + vy * step
  return {
    ...piece,
    x,
    y,
    vx,
    vy,
    wobble,
    rotation: piece.rotation + piece.spin * step,
    tilt: piece.tilt + piece.tiltSpin * step,
    age: piece.age + step,
    trail: piece.kind === 'ribbon' ? trimmed([{ x, y }, ...piece.trail]) : piece.trail,
  }
}

/** A ribbon is the last stretch of its own path, cut to a fixed length. */
function trimmed(trail: { x: number; y: number }[]) {
  let length = 0
  const end = trail.findIndex((point, index) => {
    if (index === 0) return false
    length += Math.hypot(point.x - trail[index - 1].x, point.y - trail[index - 1].y)
    return length > RIBBON_LENGTH
  })
  return end === -1 ? trail : trail.slice(0, end + 1)
}

function draw(context: CanvasRenderingContext2D, piece: Piece) {
  const flip = Math.cos(piece.tilt)
  context.globalAlpha = Math.max(0, Math.min(1, (piece.life - piece.age) / 45))
  context.fillStyle = flip > 0 ? piece.color : piece.back
  switch (piece.kind) {
    case 'paper': {
      const height = piece.size * piece.long * Math.max(Math.abs(flip), 0.08)
      context.save()
      context.translate(piece.x, piece.y)
      context.rotate(piece.rotation)
      context.fillRect(-piece.size / 2, -height / 2, piece.size, height)
      context.restore()
      return
    }
    case 'dot':
      context.beginPath()
      context.ellipse(piece.x, piece.y, piece.size, piece.size * Math.max(Math.abs(flip), 0.15), piece.rotation, 0, TAU)
      context.fill()
      return
    case 'ribbon':
      context.lineWidth = piece.size
      context.lineCap = 'round'
      piece.trail.slice(1).forEach((point, index) => {
        context.strokeStyle = Math.sin(index * 0.9 + piece.wobble * 3) > 0 ? piece.color : piece.back
        context.beginPath()
        context.moveTo(piece.trail[index].x, piece.trail[index].y)
        context.lineTo(point.x, point.y)
        context.stroke()
      })
      return
    default:
      return piece.kind satisfies never
  }
}
