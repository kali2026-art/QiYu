/**
 * 记忆星图 · 天文光学级双境视觉引擎（Astronomical Star-Chart & Song-Porcelain Scroll）
 * - 「星海（starsea，默认）」：深邃午夜靛青天球、细腻胶片暗角、精密浑天赤道仪刻度与微光星尘，
 *    配合随星团移动的世界坐标体积星云（Volumetric Nebula）与光学十字衍射星芒（JWST Diffraction Spikes）。
 * - 「素境（glass）」：通透融合全局壁纸与宋瓷宣纸气韵，金石细线星轨与矿物水墨柔晕。
 */

const TAU = Math.PI * 2

export type GraphThemeMode = 'glass' | 'starsea'

export interface GraphVisualTheme {
  mode: GraphThemeMode
  dark: boolean
  starsea: boolean
  hasWallpaper: boolean
  accent: string
  accentDeep: string
  starCore: string
  dustTint: string
  label: string
  labelStrong: string
  labelMuted: string
  labelHalo: string
  pillBg: string
  pillBorder: string
  cardBg: string
  cardBorder: string
  ringLine: string
  ringAccent: string
  tooltipBg: string
  tooltipBorder: string
}

export const STAR_SEA_GRAPH_THEME: GraphVisualTheme = {
  mode: 'starsea',
  dark: true,
  starsea: true,
  hasWallpaper: false,
  accent: '#f0c07d',
  accentDeep: '#d49248',
  starCore: '#fffdf9',
  dustTint: '#dce7f7',
  label: 'rgba(208, 220, 240, 0.86)',
  labelStrong: '#f8fafd',
  labelMuted: 'rgba(136, 154, 184, 0.78)',
  labelHalo: 'rgba(5, 8, 17, 0.92)',
  pillBg: 'rgba(11, 16, 30, 0.76)',
  pillBorder: 'rgba(240, 192, 125, 0.28)',
  cardBg: 'rgba(13, 20, 36, 0.80)',
  cardBorder: 'rgba(204, 222, 252, 0.14)',
  ringLine: 'rgba(220, 232, 252, 0.055)',
  ringAccent: 'rgba(240, 192, 125, 0.12)',
  tooltipBg: 'rgba(9, 14, 26, 0.94)',
  tooltipBorder: 'rgba(240, 192, 125, 0.30)'
}

export const DEFAULT_LIGHT_GRAPH_THEME: GraphVisualTheme = {
  mode: 'glass',
  dark: false,
  starsea: false,
  hasWallpaper: false,
  accent: '#c2603e',
  accentDeep: '#984225',
  starCore: '#fffdf9',
  dustTint: '#736558',
  label: 'rgba(64, 54, 44, 0.90)',
  labelStrong: '#1f1a16',
  labelMuted: 'rgba(128, 116, 104, 0.84)',
  labelHalo: 'rgba(255, 253, 249, 0.94)',
  pillBg: 'rgba(255, 253, 250, 0.86)',
  pillBorder: 'rgba(194, 96, 62, 0.24)',
  cardBg: 'rgba(255, 254, 251, 0.90)',
  cardBorder: 'rgba(92, 74, 56, 0.15)',
  ringLine: 'rgba(104, 84, 64, 0.085)',
  ringAccent: 'rgba(194, 96, 62, 0.17)',
  tooltipBg: 'rgba(255, 253, 250, 0.97)',
  tooltipBorder: 'rgba(92, 74, 56, 0.18)'
}

export function resolveGraphVisualTheme(
  element: HTMLElement | null,
  mode: GraphThemeMode = 'starsea'
): GraphVisualTheme {
  if (mode === 'starsea') {
    return STAR_SEA_GRAPH_THEME
  }
  if (typeof window === 'undefined' || !element) {
    return DEFAULT_LIGHT_GRAPH_THEME
  }
  const style = window.getComputedStyle(element)
  const rootStyle = window.getComputedStyle(document.documentElement)
  const scheme = (
    style.colorScheme ||
    rootStyle.colorScheme ||
    'light'
  ).toLowerCase()
  const dark = scheme.includes('dark')
  const hasWallpaper = Boolean(element.closest('[data-wallpaper="active"]'))
  const accent =
    style.getPropertyValue('--accent').trim() ||
    rootStyle.getPropertyValue('--accent').trim() ||
    (dark ? '#84c5ff' : '#b8623c')
  const accentDeep =
    style.getPropertyValue('--accent-deep').trim() ||
    rootStyle.getPropertyValue('--accent-deep').trim() ||
    accent
  const text =
    style.getPropertyValue('--text').trim() || (dark ? '#f2f6fc' : '#1f1a16')
  const textSecondary =
    style.getPropertyValue('--text-secondary').trim() ||
    (dark ? '#c0cde2' : '#4e453c')
  const textTertiary =
    style.getPropertyValue('--text-tertiary').trim() ||
    (dark ? '#8798b4' : '#8a7f73')

  if (dark) {
    return {
      mode: 'glass',
      dark: true,
      starsea: false,
      hasWallpaper,
      accent,
      accentDeep,
      starCore: '#fffdf9',
      dustTint: '#d6e4f8',
      label: textSecondary,
      labelStrong: text,
      labelMuted: textTertiary,
      labelHalo: 'rgba(8, 13, 25, 0.88)',
      pillBg: 'rgba(14, 22, 40, 0.78)',
      pillBorder: withAlpha(accent, 0.30),
      cardBg: 'rgba(16, 25, 45, 0.82)',
      cardBorder: 'rgba(208, 226, 255, 0.15)',
      ringLine: 'rgba(196, 218, 255, 0.065)',
      ringAccent: withAlpha(accent, 0.16),
      tooltipBg: 'rgba(12, 19, 36, 0.95)',
      tooltipBorder: 'rgba(210, 228, 255, 0.22)'
    }
  }

  return {
    mode: 'glass',
    dark: false,
    starsea: false,
    hasWallpaper,
    accent,
    accentDeep,
    starCore: '#fffdf9',
    dustTint: '#736558',
    label: textSecondary,
    labelStrong: text,
    labelMuted: textTertiary,
    labelHalo: 'rgba(255, 253, 249, 0.95)',
    pillBg: hasWallpaper
      ? 'rgba(255, 253, 250, 0.86)'
      : 'rgba(255, 253, 250, 0.88)',
    pillBorder: withAlpha(accent, 0.28),
    cardBg: 'rgba(255, 254, 251, 0.90)',
    cardBorder: 'rgba(84, 68, 52, 0.15)',
    ringLine: hasWallpaper
      ? 'rgba(72, 58, 44, 0.095)'
      : 'rgba(88, 70, 52, 0.085)',
    ringAccent: withAlpha(accent, 0.18),
    tooltipBg: 'rgba(255, 253, 250, 0.97)',
    tooltipBorder: 'rgba(84, 68, 52, 0.18)'
  }
}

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

export function withAlpha(color: string, alpha: number): string {
  const trimmed = color.trim()
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]},${rgbMatch[2]},${rgbMatch[3]},${alpha})`
  }
  const hex = trimmed.replace('#', '')
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((char) => char + char)
          .join('')
      : hex.slice(0, 6)
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value) || full.length !== 6) {
    return `rgba(240,192,125,${alpha})`
  }
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r},${g},${b},${alpha})`
}

/** 精密浑天星仪刻度底纹（克制极细几何线，营造瑞士腕表天象盘与古星图的精密感） */
function paintArmillaryGeometry(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  minDim: number,
  theme: GraphVisualTheme
): void {
  ctx.save()
  ctx.lineWidth = 0.85

  // 三道黄金比例天球环
  for (const [idx, ratio] of [0.17, 0.29, 0.43].entries()) {
    ctx.strokeStyle = idx === 1 ? theme.ringAccent : theme.ringLine
    if (idx === 0) ctx.setLineDash([1.5, 5])
    else ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(cx, cy, minDim * ratio, 0, TAU)
    ctx.stroke()
  }

  // 120 格天球赤道游标微刻线
  const outerR = minDim * 0.43
  ctx.setLineDash([])
  ctx.strokeStyle = theme.ringLine
  ctx.beginPath()
  for (let i = 0; i < 120; i += 1) {
    const angle = (i / 120) * TAU
    const major = i % 10 === 0
    const mid = i % 5 === 0
    const len = major ? 7.5 : mid ? 4.5 : 2.2
    const r1 = outerR - len
    const r2 = outerR + (major ? 2.5 : 0)
    ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1)
    ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2)
  }
  ctx.stroke()

  // 双交叉黄道/白道倾角椭圆弧
  ctx.setLineDash([3, 9])
  ctx.strokeStyle = theme.ringAccent
  ctx.beginPath()
  ctx.ellipse(cx, cy, minDim * 0.46, minDim * 0.17, -0.26, 0, TAU)
  ctx.stroke()

  ctx.strokeStyle = theme.ringLine
  ctx.beginPath()
  ctx.ellipse(cx, cy, minDim * 0.39, minDim * 0.14, 0.38, 0, TAU)
  ctx.stroke()

  // 极细天顶十字准星（中心留白不穿刺主星）
  ctx.setLineDash([])
  ctx.strokeStyle = withAlpha(theme.dark ? '#dce8ff' : '#5e4d3c', 0.04)
  const gap = minDim * 0.06
  const arm = minDim * 0.47
  ctx.beginPath()
  ctx.moveTo(cx - arm, cy)
  ctx.lineTo(cx - gap, cy)
  ctx.moveTo(cx + gap, cy)
  ctx.lineTo(cx + arm, cy)
  ctx.moveTo(cx, cy - arm)
  ctx.lineTo(cx, cy - gap)
  ctx.moveTo(cx, cy + gap)
  ctx.lineTo(cx, cy + arm)
  ctx.stroke()
  ctx.restore()
}

export function createBackdropLayer(
  width: number,
  height: number,
  dpr: number,
  theme: GraphVisualTheme
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.scale(dpr, dpr)

  const maxDim = Math.max(width, height)
  const minDim = Math.min(width, height)
  const cx = width * 0.5
  const cy = height * 0.5

  if (theme.starsea) {
    // 1. 天鹅绒深空基底：中心微透靛蓝光感，四周自然暗角（Vignette）聚焦视线
    const sky = ctx.createRadialGradient(
      cx,
      cy * 0.94,
      minDim * 0.04,
      cx,
      cy,
      maxDim * 0.78
    )
    sky.addColorStop(0, '#0d162c')
    sky.addColorStop(0.46, '#080e1e')
    sky.addColorStop(1, '#040710')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, width, height)

    // 2. 斜向银河尘埃光带（克制柔和，不抢前景星座）
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(-0.42)
    ctx.scale(1.6, 0.42)
    const band = ctx.createRadialGradient(0, 0, 0, 0, 0, maxDim * 0.62)
    band.addColorStop(0, 'rgba(112, 156, 224, 0.10)')
    band.addColorStop(0.48, 'rgba(146, 126, 214, 0.045)')
    band.addColorStop(1, 'rgba(8, 14, 30, 0)')
    ctx.fillStyle = band
    ctx.beginPath()
    ctx.arc(0, 0, maxDim * 0.62, 0, TAU)
    ctx.fill()
    ctx.restore()

    // 3. 暖香槟核心微光与冷冰川对角平衡晕
    const warmCore = ctx.createRadialGradient(
      width * 0.42,
      height * 0.44,
      0,
      width * 0.42,
      height * 0.44,
      maxDim * 0.48
    )
    warmCore.addColorStop(0, 'rgba(240, 184, 114, 0.095)')
    warmCore.addColorStop(0.55, 'rgba(214, 132, 86, 0.03)')
    warmCore.addColorStop(1, 'rgba(214, 132, 86, 0)')
    ctx.fillStyle = warmCore
    ctx.fillRect(0, 0, width, height)

    const coolWing = ctx.createRadialGradient(
      width * 0.72,
      height * 0.30,
      0,
      width * 0.72,
      height * 0.30,
      maxDim * 0.46
    )
    coolWing.addColorStop(0, 'rgba(92, 186, 218, 0.085)')
    coolWing.addColorStop(1, 'rgba(92, 186, 218, 0)')
    ctx.fillStyle = coolWing
    ctx.fillRect(0, 0, width, height)

    paintArmillaryGeometry(ctx, cx, cy, minDim, theme)

    // 4. 远景深空微星（极细星针，杜绝粗大圆点噪音）
    const rand = mulberry32(0x7a31c9)
    const tints = [
      '255, 250, 242',
      '208, 228, 255',
      '248, 222, 186',
      '222, 214, 252'
    ]
    const count = Math.min(260, Math.max(120, Math.round((width * height) / 5200)))
    for (let i = 0; i < count; i += 1) {
      const x = rand() * width
      const y = rand() * height
      const tint = tints[Math.floor(rand() * tints.length)]
      const roll = rand()
      const r = roll > 0.965 ? 1.25 : roll > 0.78 ? 0.8 : 0.48
      const a = roll > 0.965 ? 0.78 : 0.14 + rand() * 0.34

      ctx.fillStyle = `rgba(${tint}, ${a})`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, TAU)
      ctx.fill()

      if (roll > 0.972) {
        const ray = 5.5 + rand() * 4.5
        const gradH = ctx.createLinearGradient(x - ray, y, x + ray, y)
        gradH.addColorStop(0, `rgba(${tint}, 0)`)
        gradH.addColorStop(0.5, `rgba(${tint}, ${a * 0.55})`)
        gradH.addColorStop(1, `rgba(${tint}, 0)`)
        ctx.strokeStyle = gradH
        ctx.lineWidth = 0.7
        ctx.beginPath()
        ctx.moveTo(x - ray, y)
        ctx.lineTo(x + ray, y)
        ctx.stroke()

        const gradV = ctx.createLinearGradient(x, y - ray, x, y + ray)
        gradV.addColorStop(0, `rgba(${tint}, 0)`)
        gradV.addColorStop(0.5, `rgba(${tint}, ${a * 0.55})`)
        gradV.addColorStop(1, `rgba(${tint}, 0)`)
        ctx.strokeStyle = gradV
        ctx.beginPath()
        ctx.moveTo(x, y - ray)
        ctx.lineTo(x, y + ray)
        ctx.stroke()
      }
    }
    return canvas
  }

  // ---------- 素境透景模式：温润宋瓷水彩画境 + 通透映出全局壁纸 + 东方罗盘细金轨 ----------
  if (theme.hasWallpaper) {
    // 有壁纸时：中心保持极高通透度让山水/霞光直接透出，仅施一层微润雾纱衬托前景琉璃节点
    const veil = ctx.createRadialGradient(
      cx,
      cy,
      minDim * 0.06,
      cx,
      cy,
      maxDim * 0.78
    )
    if (theme.dark) {
      veil.addColorStop(0, 'rgba(12, 18, 34, 0.18)')
      veil.addColorStop(1, 'rgba(8, 13, 25, 0.08)')
    } else {
      veil.addColorStop(0, 'rgba(255, 253, 249, 0.26)')
      veil.addColorStop(0.65, 'rgba(255, 252, 247, 0.12)')
      veil.addColorStop(1, 'rgba(255, 252, 247, 0.04)')
    }
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, width, height)
  } else {
    // 无壁纸（默认温润素瓷）时：铺设高定宣纸水彩柔光晕染（左暖赤陶霞光、右秘色青瓷水雾），告别苍白寡淡
    const silkBase = ctx.createRadialGradient(
      cx,
      cy * 0.95,
      minDim * 0.04,
      cx,
      cy,
      maxDim * 0.76
    )
    silkBase.addColorStop(0, 'rgba(255, 253, 249, 0.78)')
    silkBase.addColorStop(0.6, 'rgba(249, 244, 236, 0.45)')
    silkBase.addColorStop(1, 'rgba(241, 234, 224, 0.55)')
    ctx.fillStyle = silkBase
    ctx.fillRect(0, 0, width, height)

    const warmBloom = ctx.createRadialGradient(
      width * 0.36,
      height * 0.42,
      0,
      width * 0.36,
      height * 0.42,
      maxDim * 0.50
    )
    warmBloom.addColorStop(0, withAlpha(theme.accent, 0.105))
    warmBloom.addColorStop(0.55, withAlpha(theme.accent, 0.035))
    warmBloom.addColorStop(1, withAlpha(theme.accent, 0))
    ctx.fillStyle = warmBloom
    ctx.fillRect(0, 0, width, height)

    const celadonMist = ctx.createRadialGradient(
      width * 0.70,
      height * 0.34,
      0,
      width * 0.70,
      height * 0.34,
      maxDim * 0.48
    )
    celadonMist.addColorStop(0, 'rgba(58, 146, 132, 0.075)')
    celadonMist.addColorStop(0.58, 'rgba(92, 132, 176, 0.028)')
    celadonMist.addColorStop(1, 'rgba(58, 146, 132, 0)')
    ctx.fillStyle = celadonMist
    ctx.fillRect(0, 0, width, height)
  }

  // 透景模式专属东方罗盘星轨（清雅纤细，绝不杂乱，去掉生硬灰点尘埃）
  ctx.save()
  ctx.lineWidth = 0.85
  for (const [idx, ratio] of [0.18, 0.31, 0.44].entries()) {
    ctx.strokeStyle = idx === 1 ? theme.ringAccent : theme.ringLine
    ctx.setLineDash(idx === 1 ? [] : [2, 7])
    ctx.beginPath()
    ctx.arc(cx, cy, minDim * ratio, 0, TAU)
    ctx.stroke()
  }
  // 72 格温润玉盘节气细刻
  const jadeOuter = minDim * 0.31
  ctx.setLineDash([])
  ctx.strokeStyle = theme.ringAccent
  ctx.beginPath()
  for (let i = 0; i < 72; i += 1) {
    const angle = (i / 72) * TAU
    const major = i % 6 === 0
    const len = major ? 6 : 2.5
    ctx.moveTo(
      cx + Math.cos(angle) * (jadeOuter - len),
      cy + Math.sin(angle) * (jadeOuter - len)
    )
    ctx.lineTo(
      cx + Math.cos(angle) * (jadeOuter + (major ? 2 : 0)),
      cy + Math.sin(angle) * (jadeOuter + (major ? 2 : 0))
    )
  }
  ctx.stroke()

  // 一道舒展斜掠天际弧线
  ctx.setLineDash([4, 10])
  ctx.strokeStyle = theme.ringLine
  ctx.beginPath()
  ctx.ellipse(cx, cy, minDim * 0.46, minDim * 0.16, -0.24, 0, TAU)
  ctx.stroke()
  ctx.restore()

  return canvas
}

let backdropCache: { key: string; layer: HTMLCanvasElement } | null = null

export function getBackdropLayer(
  width: number,
  height: number,
  dpr: number,
  theme: GraphVisualTheme
): HTMLCanvasElement {
  const key = `${Math.round(width)}x${Math.round(height)}@${dpr}|${theme.mode}|${theme.dark ? 'd' : 'l'}|${theme.hasWallpaper ? 'w' : 'n'}|${theme.accent}`
  if (backdropCache && backdropCache.key === key) return backdropCache.layer
  backdropCache = { key, layer: createBackdropLayer(width, height, dpr, theme) }
  return backdropCache.layer
}

export function paintBackdrop(
  ctx: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number
): void {
  ctx.clearRect(0, 0, width, height)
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

function createGlowSprite(
  radius: number,
  color: string,
  dark: boolean
): HTMLCanvasElement {
  const size = radius * 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const gradient = ctx.createRadialGradient(
    radius,
    radius,
    0,
    radius,
    radius,
    radius
  )
  if (dark) {
    gradient.addColorStop(0, withAlpha(color, 0.52))
    gradient.addColorStop(0.18, withAlpha(color, 0.26))
    gradient.addColorStop(0.50, withAlpha(color, 0.075))
    gradient.addColorStop(1, withAlpha(color, 0))
  } else {
    gradient.addColorStop(0, withAlpha(color, 0.34))
    gradient.addColorStop(0.34, withAlpha(color, 0.16))
    gradient.addColorStop(0.70, withAlpha(color, 0.045))
    gradient.addColorStop(1, withAlpha(color, 0))
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  return canvas
}

export function drawGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
  dark = true
): void {
  if (radius < 2 || alpha <= 0.01) return
  const bucket = Math.max(2, Math.min(160, Math.round(radius)))
  const key = `${dark ? 'd' : 'l'}|${color}|${bucket}`
  let sprite = glowCache.get(key)
  if (!sprite) {
    sprite = createGlowSprite(bucket, color, dark)
    glowCache.set(key, sprite)
  }
  if (glowCache.size > 2000) {
    glowCache.clear()
  }
  const previous = ctx.globalAlpha
  ctx.globalAlpha = previous * alpha
  ctx.drawImage(sprite, x - bucket, y - bucket, bucket * 2, bucket * 2)
  ctx.globalAlpha = previous
}
