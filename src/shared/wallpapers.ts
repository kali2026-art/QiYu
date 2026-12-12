export interface WallpaperThemePalette {
  dark?: boolean
  accent: string
  accentDeep: string
  accentSoft: string
  gradFrom: string
  gradTo: string
  shadow: string
  /** 面板微染底色 (R G B) */
  tintRgb: string
}

export interface WallpaperPreset {
  id: string
  name: string
  subtitle?: string
  css: string
  overlay: string
  theme: WallpaperThemePalette
}

function svgLayer(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

// 水墨远山与日落月升剪影叠层：即使在毛玻璃模糊下也能透出深邃天际线与景深层次
const MOUNTAIN_MIST_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="880" cy="210" r="88" fill="#fff7e8" fill-opacity="0.72"/>
    <circle cx="880" cy="210" r="145" fill="#ffd9b3" fill-opacity="0.22"/>
    <path d="M0 470 Q190 365 390 430 T810 400 T1200 445 L1200 750 L0 750 Z" fill="#5b7a8c" fill-opacity="0.22"/>
    <path d="M0 545 Q260 440 520 515 T1020 485 T1200 520 L1200 750 L0 750 Z" fill="#375364" fill-opacity="0.32"/>
    <path d="M0 625 Q310 555 640 608 T1200 585 L1200 750 L0 750 Z" fill="#1f3544" fill-opacity="0.44"/>
  </svg>`
)

const DAWN_HORIZON_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="340" cy="250" r="95" fill="#fffaf0" fill-opacity="0.82"/>
    <circle cx="340" cy="250" r="190" fill="#ffd2a6" fill-opacity="0.35"/>
    <path d="M0 515 Q280 430 560 495 T1200 460 L1200 750 L0 750 Z" fill="#d97559" fill-opacity="0.24"/>
    <path d="M0 600 Q340 530 700 585 T1200 560 L1200 750 L0 750 Z" fill="#9c4836" fill-opacity="0.28"/>
  </svg>`
)

const DUSK_TWILIGHT_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="860" cy="240" r="76" fill="#ffe7d4" fill-opacity="0.76"/>
    <ellipse cx="620" cy="360" rx="520" ry="120" fill="#ff9e8a" fill-opacity="0.22"/>
    <path d="M0 520 Q230 445 490 500 T980 470 T1200 505 L1200 750 L0 750 Z" fill="#6b4468" fill-opacity="0.34"/>
    <path d="M0 610 Q360 545 730 600 T1200 580 L1200 750 L0 750 Z" fill="#3c2647" fill-opacity="0.45"/>
  </svg>`
)

const SAKURA_BOKEH_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="240" cy="190" r="110" fill="#ffffff" fill-opacity="0.48"/>
    <circle cx="940" cy="220" r="140" fill="#ffe6ee" fill-opacity="0.45"/>
    <circle cx="680" cy="480" r="95" fill="#fff2f6" fill-opacity="0.4"/>
    <circle cx="420" cy="540" r="65" fill="#ffffff" fill-opacity="0.38"/>
    <path d="M0 560 Q320 480 650 545 T1200 510 L1200 750 L0 750 Z" fill="#d97c9c" fill-opacity="0.24"/>
  </svg>`
)

const AURORA_RIBBON_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <path d="M-80 280 Q260 90 580 240 T1280 170 L1280 410 Q900 310 560 410 T-80 390 Z" fill="#4ef2c2" fill-opacity="0.32"/>
    <path d="M-60 360 Q320 180 680 320 T1260 250 L1260 480 Q860 390 520 470 T-60 450 Z" fill="#7a88ff" fill-opacity="0.30"/>
    <circle cx="920" cy="150" r="42" fill="#fff9eb" fill-opacity="0.72"/>
    <path d="M0 590 Q280 510 580 575 T1200 535 L1200 750 L0 750 Z" fill="#0d1b30" fill-opacity="0.58"/>
  </svg>`
)

const FOREST_MOSS_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="290" cy="170" r="160" fill="#f7fce8" fill-opacity="0.52"/>
    <path d="M0 490 Q250 405 530 465 T1060 430 T1200 460 L1200 750 L0 750 Z" fill="#5e8569" fill-opacity="0.26"/>
    <path d="M0 585 Q340 510 680 570 T1200 540 L1200 750 L0 750 Z" fill="#385944" fill-opacity="0.34"/>
  </svg>`
)

const MIST_WAVE_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="780" cy="215" r="95" fill="#ffffff" fill-opacity="0.68"/>
    <path d="M0 495 Q220 445 450 490 T900 485 T1200 475 L1200 750 L0 750 Z" fill="#5b84a8" fill-opacity="0.24"/>
    <path d="M0 585 Q260 535 530 580 T1060 575 T1200 565 L1200 750 L0 750 Z" fill="#385d80" fill-opacity="0.32"/>
  </svg>`
)

const LATTE_DUNES_SVG = svgLayer(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 750" preserveAspectRatio="none">
    <circle cx="840" cy="220" r="115" fill="#fffaf2" fill-opacity="0.65"/>
    <path d="M0 510 Q290 420 610 495 T1200 465 L1200 750 L0 750 Z" fill="#b88962" fill-opacity="0.25"/>
    <path d="M0 600 Q380 530 760 595 T1200 575 L1200 750 L0 750 Z" fill="#8c603e" fill-opacity="0.30"/>
  </svg>`
)

export const WALLPAPER_PRESETS: WallpaperPreset[] = [
  {
    id: 'dawn',
    name: '晨曦',
    subtitle: '破晓金霞',
    css: `${DAWN_HORIZON_SVG}, radial-gradient(circle at 28% 30%, #fff6e5 0%, rgba(255,212,168,0.65) 34%, transparent 68%), radial-gradient(circle at 82% 24%, #ffc2b4 0%, transparent 58%), linear-gradient(135deg, #ffe7cf 0%, #f8bfa4 48%, #e28d79 100%)`,
    overlay: '#f7cdb9',
    theme: {
      accent: '#c8603e',
      accentDeep: '#9e4326',
      accentSoft: 'rgba(200, 96, 62, 0.13)',
      gradFrom: '#d66e4a',
      gradTo: '#b04c2c',
      shadow: 'rgba(176, 76, 44, 0.48)',
      tintRgb: '255 250 246'
    }
  },
  {
    id: 'dusk',
    name: '暮色',
    subtitle: '晚照紫岚',
    css: `${DUSK_TWILIGHT_SVG}, radial-gradient(circle at 72% 30%, #ffd8be 0%, rgba(246,158,146,0.55) 38%, transparent 70%), radial-gradient(circle at 20% 22%, #c59ad8 0%, transparent 60%), linear-gradient(155deg, #d79ab8 0%, #df9b93 46%, #7d5b8c 100%)`,
    overlay: '#cf9cb0',
    theme: {
      accent: '#9a5078',
      accentDeep: '#76385a',
      accentSoft: 'rgba(154, 80, 120, 0.14)',
      gradFrom: '#b05e88',
      gradTo: '#814068',
      shadow: 'rgba(129, 64, 104, 0.48)',
      tintRgb: '253 248 251'
    }
  },
  {
    id: 'ink-mountain',
    name: '远山',
    subtitle: '烟雨青峦',
    css: `${MOUNTAIN_MIST_SVG}, radial-gradient(circle at 74% 26%, #fff5e4 0%, rgba(235,214,184,0.45) 34%, transparent 66%), radial-gradient(circle at 20% 30%, #b8d5db 0%, transparent 62%), linear-gradient(160deg, #dce8ea 0%, #9ab7c4 52%, #527385 100%)`,
    overlay: '#b8cdd4',
    theme: {
      accent: '#376d82',
      accentDeep: '#255264',
      accentSoft: 'rgba(55, 109, 130, 0.14)',
      gradFrom: '#458096',
      gradTo: '#2c5a6d',
      shadow: 'rgba(44, 90, 109, 0.46)',
      tintRgb: '247 251 252'
    }
  },
  {
    id: 'aurora',
    name: '极光',
    subtitle: '星夜琉璃',
    css: `${AURORA_RIBBON_SVG}, radial-gradient(circle at 26% 32%, rgba(86,238,194,0.52) 0%, transparent 58%), radial-gradient(circle at 76% 28%, rgba(138,132,255,0.50) 0%, transparent 58%), linear-gradient(150deg, #13223f 0%, #1d405e 48%, #15223b 100%)`,
    overlay: '#192c4a',
    theme: {
      dark: true,
      accent: '#46d4b6',
      accentDeep: '#8bf0d8',
      accentSoft: 'rgba(70, 212, 182, 0.18)',
      gradFrom: '#2fa892',
      gradTo: '#396eb8',
      shadow: 'rgba(38, 148, 162, 0.5)',
      tintRgb: '15 24 42'
    }
  },
  {
    id: 'sakura',
    name: '绯樱',
    subtitle: '落樱晴雪',
    css: `${SAKURA_BOKEH_SVG}, radial-gradient(circle at 24% 26%, #fff7fa 0%, rgba(255,214,228,0.7) 38%, transparent 68%), radial-gradient(circle at 80% 65%, #f5a9c4 0%, transparent 60%), linear-gradient(135deg, #fde4ec 0%, #f5bfd0 50%, #df95b2 100%)`,
    overlay: '#f4c6d4',
    theme: {
      accent: '#c2547c',
      accentDeep: '#99395d',
      accentSoft: 'rgba(194, 84, 124, 0.14)',
      gradFrom: '#d4648c',
      gradTo: '#ab4369',
      shadow: 'rgba(171, 67, 105, 0.46)',
      tintRgb: '255 248 251'
    }
  },
  {
    id: 'moss',
    name: '苔绿',
    subtitle: '林间晨露',
    css: `${FOREST_MOSS_SVG}, radial-gradient(circle at 25% 24%, #f8fde8 0%, rgba(214,235,192,0.65) 38%, transparent 68%), radial-gradient(circle at 82% 70%, #8eb39a 0%, transparent 62%), linear-gradient(145deg, #e3eed8 0%, #b7cfb6 50%, #7d9f88 100%)`,
    overlay: '#c4d9c2',
    theme: {
      accent: '#427858',
      accentDeep: '#2d5c40',
      accentSoft: 'rgba(66, 120, 88, 0.14)',
      gradFrom: '#518c69',
      gradTo: '#37664a',
      shadow: 'rgba(55, 102, 74, 0.46)',
      tintRgb: '248 252 248'
    }
  },
  {
    id: 'mist',
    name: '雾蓝',
    subtitle: '海天晴岚',
    css: `${MIST_WAVE_SVG}, radial-gradient(circle at 68% 26%, #f7fbff 0%, rgba(198,224,245,0.65) 36%, transparent 68%), radial-gradient(circle at 18% 72%, #8fb4d6 0%, transparent 60%), linear-gradient(155deg, #dceaf5 0%, #adc7de 52%, #7599ba 100%)`,
    overlay: '#bed5e8',
    theme: {
      accent: '#3b6ea3',
      accentDeep: '#27527f',
      accentSoft: 'rgba(59, 110, 163, 0.14)',
      gradFrom: '#4a80b8',
      gradTo: '#315c8c',
      shadow: 'rgba(49, 92, 140, 0.46)',
      tintRgb: '247 250 254'
    }
  },
  {
    id: 'latte',
    name: '拿铁',
    subtitle: '暖砂流金',
    css: `${LATTE_DUNES_SVG}, radial-gradient(circle at 70% 28%, #fff9ef 0%, rgba(242,218,186,0.65) 38%, transparent 68%), radial-gradient(circle at 20% 72%, #cfa57e 0%, transparent 60%), linear-gradient(155deg, #f5e7d4 0%, #dfc2a2 52%, #b98f6b 100%)`,
    overlay: '#e3caa8',
    theme: {
      accent: '#9c6239',
      accentDeep: '#784825',
      accentSoft: 'rgba(156, 98, 57, 0.14)',
      gradFrom: '#b27448',
      gradTo: '#88512b',
      shadow: 'rgba(136, 81, 43, 0.46)',
      tintRgb: '253 250 245'
    }
  }
]

export function findWallpaperPreset(id: string): WallpaperPreset | undefined {
  return WALLPAPER_PRESETS.find((preset) => preset.id === id)
}
