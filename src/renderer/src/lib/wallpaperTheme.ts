import { useEffect, useState } from 'react'
import type { WallpaperAsset, WallpaperSelection } from '@shared/types'
import {
  findWallpaperPreset,
  type WallpaperThemePalette
} from '@shared/wallpapers'
import { wallpaperUrl } from './wallpaper'

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v))
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return [h / 6, s, l]
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 1) + 1) % 1
  if (s === 0) {
    const gray = Math.round(l * 255)
    return [gray, gray, gray]
  }
  const hue2rgb = (p: number, q: number, t: number): number => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  return [
    Math.round(hue2rgb(p, q, hue + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hue) * 255),
    Math.round(hue2rgb(p, q, hue - 1 / 3) * 255)
  ]
}

function toHex([r, g, b]: [number, number, number]): string {
  const hex = (n: number): string => clamp(n, 0, 255).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/**
 * 从用户导入的自定义图片壁纸中采样平均亮度与主色相，自动生成协调的亮/暗毛玻璃与强调色方案。
 */
export function buildPaletteFromPixels(
  data: Uint8ClampedArray
): WallpaperThemePalette {
  let lumSum = 0
  let count = 0
  let weightedX = 0
  let weightedY = 0
  let satWeightSum = 0

  for (let i = 0; i + 3 < data.length; i += 4) {
    const a = data[i + 3]
    if (a < 128) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    lumSum += lum
    count += 1

    const [h, s, l] = rgbToHsl(r, g, b)
    // 优先提取有色彩饱和度且不过黑/过白的代表性像素
    const midTone = 1 - Math.abs(l - 0.5) * 1.6
    const weight = s * Math.max(0.05, midTone)
    const angle = h * Math.PI * 2
    weightedX += Math.cos(angle) * weight
    weightedY += Math.sin(angle) * weight
    satWeightSum += weight
  }

  const avgLum = count > 0 ? lumSum / count : 0.72
  const dark = avgLum < 0.42
  const hasColor = satWeightSum / Math.max(1, count) > 0.04
  let hue = 0.06 // 默认暖珀色相
  if (hasColor) {
    hue = Math.atan2(weightedY, weightedX) / (Math.PI * 2)
    if (hue < 0) hue += 1
  }
  const sat = hasColor ? 0.54 : 0.36

  if (dark) {
    const accentRgb = hslToRgb(hue, clamp(sat + 0.12, 0.45, 0.78), 0.64)
    const deepRgb = hslToRgb(hue, clamp(sat + 0.16, 0.5, 0.85), 0.78)
    const fromRgb = hslToRgb(hue, clamp(sat + 0.08, 0.42, 0.72), 0.46)
    const toRgb = hslToRgb(hue + 0.04, clamp(sat + 0.1, 0.42, 0.72), 0.36)
    const tint = hslToRgb(hue, 0.28, 0.11)
    return {
      dark: true,
      accent: toHex(accentRgb),
      accentDeep: toHex(deepRgb),
      accentSoft: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.18)`,
      gradFrom: toHex(fromRgb),
      gradTo: toHex(toRgb),
      shadow: `rgba(${fromRgb[0]}, ${fromRgb[1]}, ${fromRgb[2]}, 0.5)`,
      tintRgb: `${tint[0]} ${tint[1]} ${tint[2]}`
    }
  }

  const accentRgb = hslToRgb(hue, clamp(sat, 0.42, 0.66), 0.44)
  const deepRgb = hslToRgb(hue, clamp(sat + 0.06, 0.45, 0.72), 0.33)
  const fromRgb = hslToRgb(hue, clamp(sat + 0.04, 0.44, 0.68), 0.5)
  const toRgb = hslToRgb(hue + 0.02, clamp(sat + 0.06, 0.44, 0.7), 0.38)
  const tint = hslToRgb(hue, 0.25, 0.98)
  return {
    dark: false,
    accent: toHex(accentRgb),
    accentDeep: toHex(deepRgb),
    accentSoft: `rgba(${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}, 0.14)`,
    gradFrom: toHex(fromRgb),
    gradTo: toHex(toRgb),
    shadow: `rgba(${toRgb[0]}, ${toRgb[1]}, ${toRgb[2]}, 0.46)`,
    tintRgb: `${tint[0]} ${tint[1]} ${tint[2]}`
  }
}

const imagePaletteCache = new Map<string, WallpaperThemePalette>()

function sampleImagePalette(src: string): Promise<WallpaperThemePalette | null> {
  const cached = imagePaletteCache.get(src)
  if (cached) return Promise.resolve(cached)

  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 24
        canvas.height = 24
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(null)
          return
        }
        ctx.drawImage(img, 0, 0, 24, 24)
        const palette = buildPaletteFromPixels(ctx.getImageData(0, 0, 24, 24).data)
        imagePaletteCache.set(src, palette)
        resolve(palette)
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function useWallpaperTheme(
  selection: WallpaperSelection | null,
  assets: WallpaperAsset[]
): WallpaperThemePalette | null {
  const [filePalette, setFilePalette] = useState<{
    key: string
    palette: WallpaperThemePalette
  } | null>(null)

  const preset =
    selection?.source === 'preset' ? findWallpaperPreset(selection.ref) : undefined
  const asset =
    selection?.source === 'file'
      ? assets.find((item) => item.id === selection.ref)
      : undefined
  const fileKey = asset ? `${asset.id}:${asset.file}` : ''

  useEffect(() => {
    if (!asset) return
    let active = true
    const src = wallpaperUrl(asset.file)
    void sampleImagePalette(src).then((palette) => {
      if (active && palette) {
        setFilePalette({ key: fileKey, palette })
      }
    })
    return () => {
      active = false
    }
  }, [asset, fileKey])

  if (!selection) return null
  if (preset) return preset.theme
  if (asset && filePalette?.key === fileKey) return filePalette.palette
  return null
}

const MANAGED_ROOT_VARS = [
  'color-scheme',
  '--panel-alpha',
  '--accent',
  '--accent-deep',
  '--accent-soft',
  '--accent-grad-from',
  '--accent-grad-to',
  '--accent-shadow',
  '--surface-raised-rgb',
  '--surface',
  '--surface-raised',
  '--surface-card',
  '--surface-deep',
  '--border',
  '--border-strong',
  '--text',
  '--text-secondary',
  '--text-tertiary',
  '--code-bg',
  '--danger',
  '--wp-scrim-rgb',
  '--wp-scrim-scale'
] as const

/**
 * 将壁纸主题变量同步至 documentElement，确保挂载在 document.body 上的下拉菜单 Portal 同样跟随壁纸明暗与主题色。
 */
export function syncRootWallpaperVars(vars: Record<string, string>): void {
  if (typeof document === 'undefined') return
  const style = document.documentElement.style
  for (const key of MANAGED_ROOT_VARS) {
    style.removeProperty(key)
  }
  for (const [key, value] of Object.entries(vars)) {
    if (key === 'colorScheme') {
      style.setProperty('color-scheme', value)
    } else {
      style.setProperty(key, value)
    }
  }
}
export function wallpaperThemeStyle(
  hasWallpaper: boolean,
  palette: WallpaperThemePalette | null
): Record<string, string> {
  if (!hasWallpaper) return {}

  const vars: Record<string, string> = {}
  if (!palette) {
    vars['--panel-alpha'] = '0.52'
    return vars
  }

  vars['--accent'] = palette.accent
  vars['--accent-deep'] = palette.accentDeep
  vars['--accent-soft'] = palette.accentSoft
  vars['--accent-grad-from'] = palette.gradFrom
  vars['--accent-grad-to'] = palette.gradTo
  vars['--accent-shadow'] = palette.shadow
  vars['--surface-raised-rgb'] = palette.tintRgb

  if (palette.dark) {
    vars['colorScheme'] = 'dark'
    vars['--panel-alpha'] = '0.50'
    vars['--surface'] = 'rgba(18, 26, 44, 0.56)'
    vars['--surface-raised'] = 'rgba(22, 32, 54, 0.78)'
    vars['--surface-card'] = 'rgba(18, 27, 46, 0.74)'
    vars['--surface-deep'] = 'rgba(10, 16, 30, 0.62)'
    vars['--border'] = 'rgba(206, 224, 255, 0.14)'
    vars['--border-strong'] = 'rgba(220, 235, 255, 0.26)'
    vars['--text'] = '#f2f6fc'
    vars['--text-secondary'] = '#c0cde2'
    vars['--text-tertiary'] = '#8798b4'
    vars['--code-bg'] = 'rgba(10, 15, 28, 0.65)'
    vars['--danger'] = '#ff7b72'
    vars['--wp-scrim-rgb'] = '8 13 24'
    vars['--wp-scrim-scale'] = '0.62'
  } else {
    vars['--panel-alpha'] = '0.48'
    vars['--surface'] = `rgb(${palette.tintRgb} / 0.56)`
    vars['--surface-raised'] = `rgb(${palette.tintRgb} / 0.80)`
    vars['--surface-card'] = `rgb(${palette.tintRgb} / 0.74)`
    vars['--surface-deep'] = `rgb(${palette.tintRgb} / 0.44)`
    vars['--border'] = 'rgba(54, 44, 34, 0.10)'
    vars['--border-strong'] = 'rgba(54, 44, 34, 0.19)'
    vars['--wp-scrim-rgb'] = '255 253 250'
    vars['--wp-scrim-scale'] = '0.42'
  }

  return vars
}
