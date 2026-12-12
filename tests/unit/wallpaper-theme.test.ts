import { describe, expect, it } from 'vitest'
import { WALLPAPER_PRESETS } from '@shared/wallpapers'
import {
  buildPaletteFromPixels,
  wallpaperThemeStyle
} from '../../src/renderer/src/lib/wallpaperTheme'

function fillRgba(r: number, g: number, b: number, pixels = 16): Uint8ClampedArray {
  const arr = new Uint8ClampedArray(pixels * 4)
  for (let i = 0; i < pixels; i++) {
    arr[i * 4] = r
    arr[i * 4 + 1] = g
    arr[i * 4 + 2] = b
    arr[i * 4 + 3] = 255
  }
  return arr
}

describe('wallpaperTheme', () => {
  it('all presets carry a valid theme palette', () => {
    expect(WALLPAPER_PRESETS.length).toBeGreaterThanOrEqual(8)
    for (const preset of WALLPAPER_PRESETS) {
      expect(preset.theme.accent).toMatch(/^#[0-9a-f]{6}$/i)
      expect(preset.theme.gradFrom).toMatch(/^#[0-9a-f]{6}$/i)
      expect(preset.theme.gradTo).toMatch(/^#[0-9a-f]{6}$/i)
    }
    const aurora = WALLPAPER_PRESETS.find((p) => p.id === 'aurora')
    expect(aurora?.theme.dark).toBe(true)
  })

  it('extracts dark glass palette for low-luminance night images', () => {
    const palette = buildPaletteFromPixels(fillRgba(12, 24, 58))
    expect(palette.dark).toBe(true)
    const vars = wallpaperThemeStyle(true, palette)
    expect(vars.colorScheme).toBe('dark')
    expect(vars['--text']).toBe('#f2f6fc')
    expect(vars['--accent']).toBe(palette.accent)
  })

  it('extracts translucent light glass palette for bright scenic images', () => {
    const palette = buildPaletteFromPixels(fillRgba(210, 236, 224))
    expect(palette.dark).toBe(false)
    const vars = wallpaperThemeStyle(true, palette)
    expect(vars.colorScheme).toBeUndefined()
    expect(vars['--panel-alpha']).toBe('0.48')
    expect(vars['--accent-grad-from']).toBe(palette.gradFrom)
  })

  it('returns empty overrides when no wallpaper is active', () => {
    expect(wallpaperThemeStyle(false, WALLPAPER_PRESETS[0].theme)).toEqual({})
  })
})
