/**
 * 记忆图谱 · 深空鎏金星海（Celestial Star-Sea Observatory）视觉基元
 * - 底图离屏缓存：深邃夜空、多层星云辉光、星盘赤道刻度环与多色温繁星
 * - 光晕用预渲染精灵配合 lighter 加法混合，支撑 1000+ 节点璀璨发光且零 shadowBlur 开销
 */

const TAU = Math.PI * 2

export const STAR_SEA = {
  base: '#070b16',
  accent: '#f6b36b',
  label: '#cbd7ec',
  labelStrong: '#f8fafc',
  labelHalo: 'rgba(6, 10, 20, 0.92)'
} as const

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 把 #rgb / #rrggbb 转成带透明度的 rgba，非法输入按白色兜底 */
export function withAlpha(color: string, alpha: number): string {
  const hex = color.replace('#', '')
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((char) => char + char)
          .join('')
      : hex
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value) || full.length !== 6) {
    return `rgba(255,255,255,${alpha})`
  }
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r},${g},${b},${alpha})`
}

const STAR_TINTS = [
  '255, 248, 236', // 暖白星
  '206, 229, 255', // 冰蓝星
  '255, 221, 182', // 鎏金星
  '226, 214, 255'  // 紫微星
]

export function createBackdropLayer(
  width: number,
  height: number,
  dpr: number
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(dpr, dpr)

  // 1. 深空夜幕基底渐变
  const base = ctx.createLinearGradient(0, 0, width * 0.85, height)
  base.addColorStop(0, '#060913')
  base.addColorStop(0.46, '#0b1224')
  base.addColorStop(1, '#10182f')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  // 2. 多重体积感星云（暖珀鎏金 + 极光青蓝 + 暮夜紫晶）
  const maxDim = Math.max(width, height)

  const amberNebula = ctx.createRadialGradient(
    width * 0.34,
    height * 0.38,
    0,
    width * 0.34,
    height * 0.38,
    maxDim * 0.56
  )
  amberNebula.addColorStop(0, 'rgba(235, 142, 78, 0.16)')
  amberNebula.addColorStop(0.45, 'rgba(196, 96, 62, 0.07)')
  amberNebula.addColorStop(1, 'rgba(196, 96, 62, 0)')
  ctx.fillStyle = amberNebula
  ctx.fillRect(0, 0, width, height)

  const cyanNebula = ctx.createRadialGradient(
    width * 0.72,
    height * 0.34,
    0,
    width * 0.72,
    height * 0.34,
    maxDim * 0.52
  )
  cyanNebula.addColorStop(0, 'rgba(62, 178, 212, 0.15)')
  cyanNebula.addColorStop(0.5, 'rgba(46, 118, 176, 0.06)')
  cyanNebula.addColorStop(1, 'rgba(46, 118, 176, 0)')
  ctx.fillStyle = cyanNebula
  ctx.fillRect(0, 0, width, height)

  const violetNebula = ctx.createRadialGradient(
    width * 0.54,
    height * 0.74,
    0,
    width * 0.54,
    height * 0.74,
    maxDim * 0.55
  )
  violetNebula.addColorStop(0, 'rgba(142, 104, 232, 0.14)')
  violetNebula.addColorStop(0.52, 'rgba(198, 98, 146, 0.05)')
  violetNebula.addColorStop(1, 'rgba(142, 104, 232, 0)')
  ctx.fillStyle = violetNebula
  ctx.fillRect(0, 0, width, height)

  // 3. 星盘赤道与天球轨道暗纹（呼应 3D 记忆天球）
  const cx = width * 0.5
  const cy = height * 0.48
  const minDim = Math.min(width, height)
  ctx.save()
  ctx.strokeStyle = 'rgba(238, 212, 176, 0.055)'
  ctx.lineWidth = 1
  for (const ratio of [0.24, 0.38, 0.52]) {
    ctx.beginPath()
    ctx.arc(cx, cy, minDim * ratio, 0, TAU)
    ctx.stroke()
  }
  ctx.setLineDash([3, 7])
  ctx.strokeStyle = 'rgba(140, 198, 242, 0.065)'
  ctx.beginPath()
  ctx.ellipse(cx, cy, minDim * 0.46, minDim * 0.22, -0.24, 0, TAU)
  ctx.stroke()
  ctx.restore()

  // 4. 多色温星尘与十字星芒亮星
  const rand = mulberry32(0x5eed1a7)
  const starCount = Math.min(240, Math.max(110, Math.round((width * height) / 5600)))
  for (let i = 0; i < starCount; i += 1) {
    const x = rand() * width
    const y = rand() * height
    const tint = STAR_TINTS[Math.floor(rand() * STAR_TINTS.length)]
    const roll = rand()
    const radius = roll > 0.96 ? 1.45 : roll > 0.78 ? 0.95 : 0.58
    const alpha = roll > 0.96 ? 0.78 : 0.18 + rand() * 0.38

    ctx.fillStyle = `rgba(${tint}, ${alpha})`
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, TAU)
    ctx.fill()

    // 极少数主星带柔和星芒十字，增添深空精致感
    if (roll > 0.972) {
      const flare = 4.5 + rand() * 3.5
      ctx.strokeStyle = `rgba(${tint}, ${alpha * 0.38})`
      ctx.lineWidth = 0.75
      ctx.beginPath()
      ctx.moveTo(x - flare, y)
      ctx.lineTo(x + flare, y)
      ctx.moveTo(x, y - flare)
      ctx.lineTo(x, y + flare)
      ctx.stroke()
    }
  }

  return canvas
}

let backdropCache: { key: string; layer: HTMLCanvasElement } | null = null

export function getBackdropLayer(
  width: number,
  height: number,
  dpr: number
): HTMLCanvasElement {
  const key = `${Math.round(width)}x${Math.round(height)}@${dpr}`
  if (backdropCache && backdropCache.key === key) return backdropCache.layer
  backdropCache = { key, layer: createBackdropLayer(width, height, dpr) }
  return backdropCache.layer
}

/** 底图铺满视口，并按相机位移做视差取模包裹 */
export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number
): void {
  let ox = offsetX % width
  let oy = offsetY % height
  if (ox < 0) ox += width
  if (oy < 0) oy += height
  ox = Math.round(ox)
  oy = Math.round(oy)

  ctx.save()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  if (ox === 0 && oy === 0) {
    ctx.drawImage(layer, 0, 0, width, height)
  } else {
    ctx.drawImage(layer, -ox, -oy, width, height)
    ctx.drawImage(layer, width - ox, -oy, width, height)
    ctx.drawImage(layer, -ox, height - oy, width, height)
    ctx.drawImage(layer, width - ox, height - oy, width, height)
  }
  ctx.restore()
}

const glowCache = new Map<string, HTMLCanvasElement>()

function createGlowSprite(radius: number, color: string): HTMLCanvasElement {
  const size = radius * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const gradient = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius)
  gradient.addColorStop(0, withAlpha(color, 0.44))
  gradient.addColorStop(0.24, withAlpha(color, 0.24))
  gradient.addColorStop(0.56, withAlpha(color, 0.085))
  gradient.addColorStop(1, withAlpha(color, 0))
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return canvas
}

/**
 * 以 lighter 混合叠加光晕；调用方负责 globalCompositeOperation。
 * 半径按像素量化以便复用精灵（缓存上限约 13 色 × 118 档）。
 */
export function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number
): void {
  if (radius < 2 || alpha <= 0.01) return
  const bucket = Math.max(2, Math.min(118, Math.round(radius)))
  const key = `${color}|${bucket}`
  let sprite = glowCache.get(key)
  if (!sprite) {
    sprite = createGlowSprite(bucket, color)
    glowCache.set(key, sprite)
  }
  const previous = ctx.globalAlpha
  ctx.globalAlpha = previous * alpha
  ctx.drawImage(sprite, x - bucket, y - bucket, bucket * 2, bucket * 2)
  ctx.globalAlpha = previous
}
