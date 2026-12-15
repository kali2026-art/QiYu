import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import type {
  MemoryGraphEdge,
  MemoryGraphEdgeType,
  MemoryGraphNode
} from '@shared/memory-graph'
import type { GraphPoint, GraphPositions } from './layout'
import type { AssociationTrace } from './association'
import { ASSOCIATION_STEP_MS } from './association'
import { projectRetention } from '@shared/memory'
import { motionBlend, coastStep, wheelPixels } from './motion'
import {
  EDGE_COLOR_DARK,
  EDGE_COLOR_LIGHT,
  NODE_TYPE_LABEL,
  nodeColor,
  nodeRadius
} from './style'
import {
  type GraphThemeMode,
  type GraphVisualTheme,
  drawGlow,
  getBackdropLayer,
  paintBackdrop,
  resolveGraphVisualTheme,
  withAlpha
} from './theme'

export interface GraphCanvasHandle {
  fit: () => void
  zoomIn: () => void
  zoomOut: () => void
  focusNode: (nodeId: string) => void
  resetTilt: () => void
}

export interface GraphCanvasProps {
  nodes: MemoryGraphNode[]
  edges: MemoryGraphEdge[]
  positions: GraphPositions
  visibleNodeIds: Set<string>
  visibleEdgeIds: Set<string>
  matchedIds: Set<string>
  selectedId: string | null
  pulse: AssociationTrace | null
  simDays: number
  layoutMode?: 'cluster' | 'force'
  themeMode?: GraphThemeMode
  dataKey: string
  onSelect: (node: MemoryGraphNode | null) => void
  onNodeMove: (nodeId: string, x: number, y: number, z: number) => void
  onBackgroundClick: () => void
}

interface Transform {
  x: number
  y: number
  k: number
}

interface Camera {
  yaw: number
  pitch: number
}

interface Projected {
  x: number
  y: number
  depth: number
  scale: number
}

interface SceneBounds {
  center: GraphPoint
  radius: number
}

const TAU = Math.PI * 2
const SCENE_MIN_DISTANCE = 1050
const SCENE_DISTANCE_RATIO = 2.85
const MAX_PITCH = 1.18
const DEFAULT_CAMERA: Camera = { yaw: 0.16, pitch: 0.14 }

function makeProjector(
  camera: Camera,
  distance: number
): (point: GraphPoint) => Projected {
  const cy = Math.cos(camera.yaw)
  const sy = Math.sin(camera.yaw)
  const cp = Math.cos(camera.pitch)
  const sp = Math.sin(camera.pitch)
  const floor = distance * 0.22
  return (point: GraphPoint): Projected => {
    const z = Number.isFinite(point.z) ? (point.z as number) : 0
    const x1 = point.x * cy + z * sy
    const z1 = -point.x * sy + z * cy
    const y2 = point.y * cp - z1 * sp
    const z2 = point.y * sp + z1 * cp
    const depth = distance + z2
    const scale = distance / Math.max(depth, floor)
    return { x: x1 * scale, y: y2 * scale, depth, scale }
  }
}

function cameraDistanceOf(scene: SceneBounds): number {
  return Math.max(SCENE_MIN_DISTANCE, scene.radius * SCENE_DISTANCE_RATIO)
}

const CANVAS_FONT =
  '"Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
const CANVAS_SERIF =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", Georgia, serif'

const EDGE_DASH: Record<MemoryGraphEdgeType, number[]> = {
  hierarchy: [],
  derived: [],
  timeline: [4, 5],
  relation: [],
  mention: [1.5, 4]
}

const EDGE_WIDTH: Record<MemoryGraphEdgeType, number> = {
  hierarchy: 0.65,
  derived: 1.15,
  timeline: 0.95,
  relation: 1.2,
  mention: 0.7
}

const MIN_SCALE = 0.06
const MAX_SCALE = 3.6
const PULSE_ANIM_MS = 1600
const PULSE_FLOW_MS = 1500
const PULSE_FLOW_MAX_EDGES = 340
const GLOW_LAYER_MAX_PIXELS = 4_000_000
const GLOW_PAD_RATIO = 0.35

interface GlowInputs {
  nodes: MemoryGraphNode[]
  positions: GraphPositions
  visibleNodeIds: Set<string>
  matchedIds: Set<string>
  emphasisId: string | null
  pulse: AssociationTrace | null
  pulseAnimating: boolean
  simDays: number
  dataKey: string
  overridesVersion: number
  k: number
  yaw: number
  pitch: number
  distance: number
  width: number
  height: number
  dpr: number
  dark: boolean
  themeMode: GraphThemeMode
  accent: string
}

function sameGlowInputs(a: GlowInputs, b: GlowInputs): boolean {
  return (
    a.nodes === b.nodes &&
    a.positions === b.positions &&
    a.visibleNodeIds === b.visibleNodeIds &&
    a.matchedIds === b.matchedIds &&
    a.emphasisId === b.emphasisId &&
    a.pulse === b.pulse &&
    a.pulseAnimating === b.pulseAnimating &&
    a.simDays === b.simDays &&
    a.dataKey === b.dataKey &&
    a.overridesVersion === b.overridesVersion &&
    a.k === b.k &&
    a.yaw === b.yaw &&
    a.pitch === b.pitch &&
    a.distance === b.distance &&
    a.width === b.width &&
    a.height === b.height &&
    a.dpr === b.dpr &&
    a.dark === b.dark &&
    a.themeMode === b.themeMode &&
    a.accent === b.accent
  )
}

interface GlowLayer {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
}

interface GlowLayerCache {
  inputs: GlowInputs
  tx: number
  ty: number
  pad: number
  cssWidth: number
  cssHeight: number
  layer: GlowLayer
}

function ensureGlowLayer(
  existing: GlowLayer | null,
  cssWidth: number,
  cssHeight: number,
  dpr: number
): GlowLayer | null {
  const canvas = existing?.canvas ?? document.createElement('canvas')
  const pixelRatio = Math.min(
    dpr,
    Math.sqrt(GLOW_LAYER_MAX_PIXELS / Math.max(1, cssWidth * cssHeight))
  )
  const deviceWidth = Math.max(1, Math.round(cssWidth * pixelRatio))
  const deviceHeight = Math.max(1, Math.round(cssHeight * pixelRatio))
  if (canvas.width !== deviceWidth) canvas.width = deviceWidth
  if (canvas.height !== deviceHeight) canvas.height = deviceHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  return { canvas, ctx }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function simulatedRetention(node: MemoryGraphNode, simDays: number): number {
  if (!(simDays > 0) || node.type !== 'memory' || node.kind === 'core') return 1
  const base = node.detailRetention
  if (typeof base !== 'number' || base <= 0) return 1
  return Math.min(1, projectRetention(base, simDays) / base)
}

function isValidTransform(transform: Transform): boolean {
  return (
    Number.isFinite(transform.x) &&
    Number.isFinite(transform.y) &&
    Number.isFinite(transform.k) &&
    transform.k > 0
  )
}

function clipText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let value = text
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) {
    value = value.slice(0, -1)
  }
  return `${value}…`
}

/** 将鲜艳领域色与纯净星光色混合，使上千颗细节星尘呈现克制高级的微光层次 */
function mixHex(hexA: string, hexB: string, weightB: number): string {
  const parse = (h: string): [number, number, number] => {
    const clean = h.replace('#', '')
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean.slice(0, 6)
    const n = Number.parseInt(full, 16)
    if (!Number.isFinite(n)) return [220, 230, 245]
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const [r1, g1, b1] = parse(hexA)
  const [r2, g2, b2] = parse(hexB)
  const w = clamp(weightB, 0, 1)
  const r = Math.round(r1 * (1 - w) + r2 * w)
  const g = Math.round(g1 * (1 - w) + g2 * w)
  const b = Math.round(b1 * (1 - w) + b2 * w)
  return `rgb(${r},${g},${b})`
}

/**
 * 透景模式专属：高定琉璃磨砂水露珠（Frosted Chameleon Crystal Dew）
 * - 专为融入全局壁纸与温润素瓷而生（绝不画高饱和红黄蓝绿七彩糖果球，也不画十字尖刺）：
 * - 半透霜白/曜黑琉璃基底 + 当前壁纸主题色的温润流光内芯 + 微距日光水滴高光弧，
 *   让整幅图谱无论切换到「远山」「绯樱」「极光」还是默认素瓷，都像生长在壁纸上的天然水晶露珠。
 */
function drawAmbientGlassOrb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  tint: string,
  dark: boolean,
  prominence: 'major' | 'core' | 'sub' = 'core'
): void {
  // 1. 外层柔雾琉璃壳（与壁纸冷暖自然拉开清透层次）
  if (prominence === 'major') {
    ctx.fillStyle = dark
      ? 'rgba(225, 240, 255, 0.14)'
      : 'rgba(255, 254, 251, 0.76)'
    ctx.beginPath()
    ctx.arc(x, y, r * 1.38, 0, TAU)
    ctx.fill()
  }

  // 2. 水滴琉璃球体渐变：左上霜白清透高光 → 中段温润壁纸主题釉彩 → 右下醇厚微影
  const grad = ctx.createRadialGradient(
    x - r * 0.34,
    y - r * 0.34,
    r * 0.06,
    x,
    y,
    r
  )
  if (dark) {
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.45, mixHex('#eef6ff', tint, 0.58))
    grad.addColorStop(1, withAlpha(tint, 0.72))
  } else {
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)')
    grad.addColorStop(
      0.52,
      withAlpha(
        mixHex('#ffffff', tint, prominence === 'sub' ? 0.46 : 0.68),
        0.92
      )
    )
    grad.addColorStop(
      1,
      withAlpha(mixHex('#3a312a', tint, 0.78), prominence === 'sub' ? 0.74 : 0.88)
    )
  }
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fill()

  // 3. 纤细高光琉璃包边
  if (r >= 2.2) {
    ctx.strokeStyle = dark
      ? 'rgba(255, 255, 255, 0.48)'
      : 'rgba(255, 255, 255, 0.82)'
    ctx.lineWidth = prominence === 'major' ? 1.0 : 0.7
    ctx.stroke()
  }

  // 4. 左上凝露反光微点
  if (r >= 2.8) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.beginPath()
    ctx.arc(x - r * 0.3, y - r * 0.3, Math.max(0.7, r * 0.24), 0, TAU)
    ctx.fill()
  }
}

/** 透景模式专属：轻盈水雾光环（仅用于主枢与核心印记的柔和呼吸晕，无尖刺、无重色） */
function drawSoftGlassHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  haloR: number,
  tint: string,
  dark: boolean
): void {
  const g = ctx.createRadialGradient(x, y, haloR * 0.15, x, y, haloR)
  g.addColorStop(0, withAlpha(tint, dark ? 0.32 : 0.24))
  g.addColorStop(0.6, withAlpha(tint, dark ? 0.10 : 0.08))
  g.addColorStop(1, withAlpha(tint, 0))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, haloR, 0, TAU)
  ctx.fill()
}

/**
 * 光学望远镜衍射星针（JWST Optical Diffraction Flare，仅深空星海模式使用）：
 * 用极细的锥形四芒/八芒光针替代同心圆环靶心（彻底消除密集恐惧感，呈现真实星辰感光质感）
 */
function drawDiffractionStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rayLen: number,
  coreR: number,
  tint: string,
  coreColor: string,
  diagonal = false
): void {
  // 锥形四芒主衍射光针
  const waist = Math.max(0.55, coreR * 0.42)
  ctx.fillStyle = withAlpha(tint, 0.72)
  ctx.beginPath()
  ctx.moveTo(x, y - rayLen)
  ctx.lineTo(x + waist, y - waist)
  ctx.lineTo(x + rayLen, y)
  ctx.lineTo(x + waist, y + waist)
  ctx.lineTo(x, y + rayLen)
  ctx.lineTo(x - waist, y + waist)
  ctx.lineTo(x - rayLen, y)
  ctx.lineTo(x - waist, y - waist)
  ctx.closePath()
  ctx.fill()

  // 一等主星叠加 45° 副光针
  if (diagonal && rayLen >= 7) {
    const dLen = rayLen * 0.52
    const dWaist = waist * 0.65
    const diag = dLen * 0.7071
    ctx.fillStyle = withAlpha(tint, 0.42)
    ctx.beginPath()
    ctx.moveTo(x - diag, y - diag)
    ctx.lineTo(x, y - dWaist)
    ctx.lineTo(x + diag, y - diag)
    ctx.lineTo(x + dWaist, y)
    ctx.lineTo(x + diag, y + diag)
    ctx.lineTo(x, y + dWaist)
    ctx.lineTo(x - diag, y + diag)
    ctx.lineTo(x - dWaist, y)
    ctx.closePath()
    ctx.fill()
  }

  // 炽白星核
  ctx.fillStyle = coreColor
  ctx.beginPath()
  ctx.arc(x, y, coreR, 0, TAU)
  ctx.fill()
}

function curveControlPoint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sign = 1,
  bend = 0.14
): { cx: number; cy: number } {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const offset = Math.min(44, len * bend) * sign
  return {
    cx: (x1 + x2) * 0.5 - (dy / len) * offset,
    cy: (y1 + y2) * 0.5 + (dx / len) * offset
  }
}

function quadPointAt(
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  t: number
): { x: number; y: number } {
  const mt = 1 - t
  return {
    x: mt * mt * x1 + 2 * mt * t * cx + t * t * x2,
    y: mt * mt * y1 + 2 * mt * t * cy + t * t * y2
  }
}

function tooltipText(node: MemoryGraphNode): {
  title: string
  body: string
  meta: string
} {
  const title = `${NODE_TYPE_LABEL[node.type]} · ${node.label}`
  let body = ''
  if (node.type === 'memory') body = node.content ?? node.label
  else if (node.type === 'episode') body = node.content ?? '会话时间线'
  else if (node.type === 'entity') body = node.content ?? node.label
  else body = `收录 ${node.count} 条记忆`

  const metaParts: string[] = []
  if (node.type === 'memory') {
    metaParts.push(node.kind === 'core' ? '核心星记' : '细节印记')
    if (!node.enabled) metaParts.push('已停用')
    if (node.sensitivity) metaParts.push('不主动提')
    if (typeof node.detailRetention === 'number') {
      metaParts.push(`留存 ${Math.round(node.detailRetention)}%`)
    }
  }
  if (node.personaName) metaParts.push(node.personaName)
  if (node.conversationTitle) metaParts.push(node.conversationTitle)
  if (node.type === 'entity') metaParts.push(`关联 ${node.count} 次`)
  return { title, body, meta: metaParts.join(' · ') }
}

export const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(
  function GraphCanvas(props, ref) {
    const {
      nodes,
      edges,
      positions,
      visibleNodeIds,
      visibleEdgeIds,
      matchedIds,
      selectedId,
      pulse,
      simDays,
      layoutMode = 'cluster',
      themeMode = 'starsea',
      dataKey,
      onSelect,
      onNodeMove,
      onBackgroundClick
    } = props

    const pulseAnchorRef = useRef<string | null>(null)
    const pulseStartedAtRef = useRef(0)
    if (pulseAnchorRef.current !== (pulse?.anchorId ?? null)) {
      pulseAnchorRef.current = pulse?.anchorId ?? null
      pulseStartedAtRef.current = performance.now()
    }

    const containerRef = useRef<HTMLDivElement | null>(null)
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const transformRef = useRef<Transform>({ x: 0, y: 0, k: 1 })
    const sizeRef = useRef({ width: 0, height: 0, dpr: 1 })
    const [viewport, setViewport] = useState({ width: 0, height: 0 })
    const frameRef = useRef(0)
    const drawRef = useRef<() => void>(() => {})
    const fittedKeyRef = useRef<string | null>(null)
    const animationRef = useRef(0)
    const reducedMotionRef = useRef(false)
    const motionRef = useRef<{
      transform: Transform
      camera: Camera
      kind: 'rotate' | 'pan' | 'zoom'
      vx: number
      vy: number
      lastX: number
      lastY: number
      sampledAt: number
    } | null>(null)
    const fitRef = useRef<((animate?: boolean) => void) | null>(null)
    const recoveryRef = useRef<{ key: string; attempts: number }>({
      key: '',
      attempts: 0
    })
    const overridesRef = useRef<Map<string, GraphPoint>>(new Map())
    const hoverRef = useRef<{ id: string; sx: number; sy: number } | null>(null)
    const cameraRef = useRef<Camera>({ ...DEFAULT_CAMERA })
    const dragRef = useRef<{
      id: string
      startX: number
      startY: number
      origin: GraphPoint
      screenScale: number
      moved: boolean
    } | null>(null)
    const panRef = useRef<{
      startX: number
      startY: number
      originX: number
      originY: number
      moved: boolean
    } | null>(null)
    const rotateRef = useRef<{
      startX: number
      startY: number
      yaw: number
      pitch: number
      moved: boolean
    } | null>(null)

    const glowLayerRef = useRef<GlowLayer | null>(null)
    const glowCacheRef = useRef<GlowLayerCache | null>(null)
    const glowLastInputsRef = useRef<GlowInputs | null>(null)
    const overridesVersionRef = useRef(0)

    const nodeById = useMemo(
      () => new Map(nodes.map((node) => [node.id, node])),
      [nodes]
    )

    // 为同领域的相邻核心记忆生成轻量星座几何折线（像真实天文星图一样把亮星连成星座）
    const constellationLinks = useMemo(() => {
      const byDomain = new Map<string, string[]>()
      for (const node of nodes) {
        if (node.type !== 'memory' || node.kind !== 'core') continue
        const key = `${node.personaId ?? 'none'}:${node.domain ?? 'none'}`
        const list = byDomain.get(key)
        if (list) list.push(node.id)
        else byDomain.set(key, [node.id])
      }
      const pairs: [string, string][] = []
      for (const list of byDomain.values()) {
        for (let i = 0; i + 1 < Math.min(list.length, 14); i += 1) {
          pairs.push([list[i], list[i + 1]])
        }
      }
      return pairs
    }, [nodes])

    const stateRef = useRef({
      nodes,
      edges,
      nodeById,
      constellationLinks,
      positions,
      visibleNodeIds,
      visibleEdgeIds,
      matchedIds,
      selectedId,
      pulse,
      simDays,
      layoutMode,
      themeMode,
      dataKey
    })
    stateRef.current = {
      nodes,
      edges,
      nodeById,
      constellationLinks,
      positions,
      visibleNodeIds,
      visibleEdgeIds,
      matchedIds,
      selectedId,
      pulse,
      simDays,
      layoutMode,
      themeMode,
      dataKey
    }

    const scene = useMemo((): SceneBounds => {
      let minX = Number.POSITIVE_INFINITY
      let minY = Number.POSITIVE_INFINITY
      let minZ = Number.POSITIVE_INFINITY
      let maxX = Number.NEGATIVE_INFINITY
      let maxY = Number.NEGATIVE_INFINITY
      let maxZ = Number.NEGATIVE_INFINITY
      let count = 0
      for (const node of nodes) {
        if (!visibleNodeIds.has(node.id)) continue
        const point = positions.get(node.id)
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          continue
        }
        const z = Number.isFinite(point.z) ? (point.z as number) : 0
        const radius = nodeRadius(node)
        minX = Math.min(minX, point.x - radius)
        maxX = Math.max(maxX, point.x + radius)
        minY = Math.min(minY, point.y - radius)
        maxY = Math.max(maxY, point.y + radius)
        minZ = Math.min(minZ, z - radius)
        maxZ = Math.max(maxZ, z + radius)
        count += 1
      }
      if (count === 0) return { center: { x: 0, y: 0, z: 0 }, radius: 1 }
      return {
        center: {
          x: (minX + maxX) / 2,
          y: (minY + maxY) / 2,
          z: (minZ + maxZ) / 2
        },
        radius: Math.max(
          130,
          Math.hypot((maxX - minX) / 2, (maxY - minY) / 2, (maxZ - minZ) / 2)
        )
      }
    }, [nodes, visibleNodeIds, positions])

    const sceneRef = useRef(scene)
    sceneRef.current = scene

    const draw = useCallback(() => {
      frameRef.current = 0
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      const { width, height, dpr } = sizeRef.current
      if (width === 0 || height === 0) return

      const state = stateRef.current
      const theme = resolveGraphVisualTheme(
        containerRef.current,
        state.themeMode
      )
      const edgePalette = theme.dark ? EDGE_COLOR_DARK : EDGE_COLOR_LIGHT
      const moving = motionRef.current !== null || dragRef.current !== null

      if (!isValidTransform(transformRef.current)) {
        transformRef.current = { x: 0, y: 0, k: 1 }
        fittedKeyRef.current = null
        fitRef.current?.(false)
      }

      const transform = transformRef.current
      const { k } = transform
      const camera = cameraRef.current
      const distance = cameraDistanceOf(sceneRef.current)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      paintBackdrop(
        ctx,
        getBackdropLayer(width, height, dpr, theme),
        width,
        height,
        transform.x * 0.055,
        transform.y * 0.055
      )

      const projector = makeProjector(camera, distance)
      const projectedCache = new Map<string, Projected>()
      const posOf = (id: string): Projected | undefined => {
        const cached = projectedCache.get(id)
        if (cached) return cached
        const point = overridesRef.current.get(id) ?? state.positions.get(id)
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
          return undefined
        }
        const next = projector(point)
        projectedCache.set(id, next)
        return next
      }

      const viewLeft = -transform.x / k - 120
      const viewTop = -transform.y / k - 120
      const viewRight = (width - transform.x) / k + 120
      const viewBottom = (height - transform.y) / k + 120
      const inView = (point: Projected, radius = 0): boolean =>
        point.x + radius >= viewLeft &&
        point.x - radius <= viewRight &&
        point.y + radius >= viewTop &&
        point.y - radius <= viewBottom

      // 计算各人格星系中心
      const personaCenters = new Map<
        string,
        {
          sx: number
          sy: number
          domainSumR: number
          domainCount: number
          memCount: number
          name: string
        }
      >()
      {
        const rawSums = new Map<
          string,
          {
            wx: number
            wy: number
            wz: number
            n: number
            memCount: number
            name: string
            domains: GraphPoint[]
          }
        >()
        for (const node of state.nodes) {
          if (node.type === 'entity' || !state.visibleNodeIds.has(node.id)) {
            continue
          }
          const pt =
            overridesRef.current.get(node.id) ?? state.positions.get(node.id)
          if (!pt) continue
          const key = node.personaId ?? 'none'
          let entry = rawSums.get(key)
          if (!entry) {
            entry = {
              wx: 0,
              wy: 0,
              wz: 0,
              n: 0,
              memCount: 0,
              name: node.personaName ?? '栖语星核',
              domains: []
            }
            rawSums.set(key, entry)
          }
          if (node.personaName) entry.name = node.personaName
          if (node.type === 'memory') entry.memCount += 1
          if (node.type === 'domain') {
            entry.domains.push(pt)
            entry.wx += pt.x
            entry.wy += pt.y
            entry.wz += pt.z ?? 0
            entry.n += 1
          }
        }
        const totalPersonas = rawSums.size
        for (const [key, entry] of rawSums) {
          if (entry.n === 0 && entry.memCount === 0) continue
          // 力导向或单领域极简星图时不画冗余的人格主恒星，让单星座主星纯粹发光
          if (entry.domains.length <= 1) {
            continue
          }
          const useOrigin =
            state.layoutMode === 'cluster' &&
            totalPersonas === 1 &&
            overridesRef.current.size === 0
          const cxWorld = useOrigin ? 0 : entry.n > 0 ? entry.wx / entry.n : 0
          const cyWorld = useOrigin ? 0 : entry.n > 0 ? entry.wy / entry.n : 0
          const czWorld = useOrigin ? 0 : entry.n > 0 ? entry.wz / entry.n : 0
          const centerProj = projector({ x: cxWorld, y: cyWorld, z: czWorld })
          const sx = centerProj.x * k + transform.x
          const sy = centerProj.y * k + transform.y
          let domainSumR = 0
          for (const dpt of entry.domains) {
            const dp = projector(dpt)
            domainSumR += Math.hypot(
              dp.x * k + transform.x - sx,
              dp.y * k + transform.y - sy
            )
          }
          personaCenters.set(key, {
            sx,
            sy,
            domainSumR,
            domainCount: entry.domains.length,
            memCount: entry.memCount,
            name: entry.name
          })
        }
      }

      const hover = hoverRef.current
      const emphasisId = dragRef.current?.id ?? selectedId ?? hover?.id ?? null
      const emphasisNeighbors = new Set<string>()
      if (emphasisId) {
        for (const edge of state.edges) {
          if (edge.source === emphasisId) emphasisNeighbors.add(edge.target)
          else if (edge.target === emphasisId) emphasisNeighbors.add(edge.source)
        }
      }
      const queryActive = state.matchedIds.size > 0
      const pulse = state.pulse
      const now = performance.now()
      const pulseElapsed = pulse ? now - pulseStartedAtRef.current : 0
      const pulsePhase = pulseElapsed / ASSOCIATION_STEP_MS
      const pulseAnimating = pulse !== null && pulseElapsed < PULSE_ANIM_MS
      const hopReveal = (hop: number): number =>
        hop <= 0 ? 1 : clamp(pulsePhase - hop + 1, 0, 1)
      const emphasisActive = emphasisId !== null && pulse === null

      const simRatioById = new Map<string, number>()
      if (state.simDays > 0) {
        for (const node of state.nodes) {
          if (node.type !== 'memory') continue
          simRatioById.set(node.id, simulatedRetention(node, state.simDays))
        }
      }

      // ---------- 第一层：随星系移动的世界坐标体积星云雾团（Volumetric Nebulas） ----------
      const compositeOp: GlobalCompositeOperation = theme.dark
        ? 'lighter'
        : 'source-over'
      const paintGlows = (
        target: CanvasRenderingContext2D,
        originX: number,
        originY: number,
        worldMargin = 0
      ): void => {
        const left = viewLeft - worldMargin
        const right = viewRight + worldMargin
        const top = viewTop - worldMargin
        const bottom = viewBottom + worldMargin
        target.save()
        target.globalAlpha = 1
        target.globalCompositeOperation = compositeOp

        // 1. 人格主恒星核心暖云
        for (const center of personaCenters.values()) {
          const sunCloudR = clamp(85 * Math.sqrt(k), 38, 155)
          drawGlow(
            target,
            center.sx - originX,
            center.sy - originY,
            sunCloudR,
            theme.accent,
            theme.dark ? 0.34 : 0.24,
            theme.dark
          )
        }

        // 2. 各领域星座星云晕团 + 亮星光冕
        for (const node of state.nodes) {
          if (!state.visibleNodeIds.has(node.id)) continue
          const isDomain = node.type === 'domain'
          const isCore = node.type === 'memory' && node.kind === 'core'
          if (moving && !isDomain && !isCore && node.id !== state.selectedId) {
            continue
          }

          const point = posOf(node.id)
          if (!point) continue
          const simRetention = simRatioById.get(node.id) ?? 1
          const radius = nodeRadius(node) * (0.58 + 0.42 * simRetention)
          const worldRadius = radius * point.scale
          if (
            point.x + worldRadius < left - 80 ||
            point.x - worldRadius > right + 80 ||
            point.y + worldRadius < top - 80 ||
            point.y - worldRadius > bottom + 80
          ) {
            continue
          }

          const sx = point.x * k + transform.x - originX
          const sy = point.y * k + transform.y - originY
          const rawDomainColor = nodeColor(node, theme.dark)
          // 星海模式保留各星座星云原色；透景模式收敛为 80% 壁纸/UI 主色调 + 20% 微妙领域冷暖偏色，整幅画卷瞬间高级统一！
          const color = theme.starsea
            ? rawDomainColor
            : mixHex(theme.accent, rawDomainColor, 0.22)

          const dimmedByQuery = queryActive && !state.matchedIds.has(node.id)
          const dimmedByFocus =
            emphasisActive &&
            node.id !== emphasisId &&
            !emphasisNeighbors.has(node.id)
          const hop = pulse ? pulse.hops.get(node.id) : undefined
          const revealed = hop === undefined ? 0 : hopReveal(hop)
          const pulseLit = pulse !== null && hop !== undefined && revealed > 0.02
          const glowing = pulse ? pulseLit : !(dimmedByQuery || dimmedByFocus)
          if (!glowing) continue

          // 领域锚点投射大片体积星云团，把旗下散落的微星包裹在柔和云雾里
          if (isDomain) {
            const nebulaR = clamp(128 * Math.sqrt(k) * point.scale, 46, 160)
            drawGlow(
              target,
              sx,
              sy,
              nebulaR,
              color,
              theme.dark ? 0.26 : 0.18,
              theme.dark
            )
          }

          const screenRadius = Math.max(1.5, radius * k * point.scale)
          const glowRadius =
            screenRadius *
            (isDomain ? 3.2 : isCore ? 4.0 : node.type === 'memory' ? 2.8 : 2.5)
          if (k <= 0.1 || glowRadius < 3.5) continue

          const alpha = pulse
            ? pulseLit
              ? revealed * (1 - Math.min(0.55, hop! * 0.15))
              : 0.1
            : 1
          drawGlow(
            target,
            sx,
            sy,
            glowRadius,
            color,
            alpha *
              (0.38 + 0.62 * simRetention) *
              (isDomain ? 0.62 : isCore ? 0.56 : 0.22),
            theme.dark
          )
        }
        target.restore()
      }

      const glowInputs: GlowInputs = {
        nodes: state.nodes,
        positions: state.positions,
        visibleNodeIds: state.visibleNodeIds,
        matchedIds: state.matchedIds,
        emphasisId,
        pulse,
        pulseAnimating,
        simDays: state.simDays,
        dataKey: state.dataKey,
        overridesVersion: overridesVersionRef.current,
        k,
        yaw: camera.yaw,
        pitch: camera.pitch,
        distance,
        width,
        height,
        dpr,
        dark: theme.dark,
        themeMode: theme.mode,
        accent: theme.accent
      }
      const previousGlowInputs = glowLastInputsRef.current
      glowLastInputsRef.current = glowInputs
      const glowStable =
        previousGlowInputs !== null &&
        sameGlowInputs(previousGlowInputs, glowInputs)

      const reuseCache = glowCacheRef.current
      const cacheMatches =
        reuseCache !== null &&
        sameGlowInputs(reuseCache.inputs, glowInputs) &&
        Math.abs(transform.x - reuseCache.tx) <= reuseCache.pad &&
        Math.abs(transform.y - reuseCache.ty) <= reuseCache.pad

      if (cacheMatches) {
        const layerScaleX = reuseCache.layer.canvas.width / reuseCache.cssWidth
        const layerScaleY = reuseCache.layer.canvas.height / reuseCache.cssHeight
        const sourceX =
          (transform.x - (reuseCache.tx - reuseCache.pad)) * layerScaleX
        const sourceY =
          (transform.y - (reuseCache.ty - reuseCache.pad)) * layerScaleY
        ctx.save()
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = compositeOp
        ctx.drawImage(
          reuseCache.layer.canvas,
          sourceX,
          sourceY,
          width * layerScaleX,
          height * layerScaleY,
          0,
          0,
          width,
          height
        )
        ctx.restore()
      } else if (glowStable) {
        const pad = Math.max(
          24,
          Math.round(Math.min(width, height) * GLOW_PAD_RATIO)
        )
        const cssWidth = width + pad * 2
        const cssHeight = height + pad * 2
        const layer = ensureGlowLayer(
          glowLayerRef.current,
          cssWidth,
          cssHeight,
          dpr
        )
        if (layer) {
          glowLayerRef.current = layer
          const layerCtx = layer.ctx
          const scaleX = layer.canvas.width / cssWidth
          const scaleY = layer.canvas.height / cssHeight
          layerCtx.setTransform(1, 0, 0, 1, 0, 0)
          layerCtx.globalAlpha = 1
          layerCtx.globalCompositeOperation = 'source-over'
          layerCtx.clearRect(0, 0, layer.canvas.width, layer.canvas.height)
          layerCtx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
          paintGlows(layerCtx, transform.x - pad, transform.y - pad, pad / k)
          glowCacheRef.current = {
            inputs: glowInputs,
            tx: transform.x,
            ty: transform.y,
            pad,
            cssWidth,
            cssHeight,
            layer
          }
          ctx.save()
          ctx.globalAlpha = 1
          ctx.globalCompositeOperation = compositeOp
          ctx.drawImage(
            layer.canvas,
            transform.x - pad,
            transform.y - pad,
            cssWidth,
            cssHeight
          )
          ctx.restore()
        }
      } else {
        glowCacheRef.current = null
        paintGlows(ctx, 0, 0)
      }
      ctx.globalAlpha = 1

      // ---------- 第二层：星系天球骨架轨线 & 核心星座连线 ----------
      if (
        state.layoutMode === 'cluster' &&
        personaCenters.size > 0 &&
        k >= 0.14
      ) {
        ctx.save()
        for (const [key, center] of personaCenters) {
          const avgR =
            center.domainCount > 1
              ? center.domainSumR / center.domainCount
              : Math.max(52, 128 * k * 0.72)
          if (avgR > 20 && avgR < Math.max(width, height) * 1.5) {
            ctx.beginPath()
            ctx.setLineDash([2, 8])
            ctx.strokeStyle = theme.ringAccent
            ctx.lineWidth = 0.85
            ctx.arc(center.sx, center.sy, avgR, 0, TAU)
            ctx.stroke()
          }
          ctx.setLineDash([])
          ctx.strokeStyle = withAlpha(theme.accent, theme.dark ? 0.22 : 0.16)
          ctx.lineWidth = 0.95
          ctx.beginPath()
          for (const node of state.nodes) {
            if (
              node.type !== 'domain' ||
              (node.personaId ?? 'none') !== key ||
              !state.visibleNodeIds.has(node.id)
            ) {
              continue
            }
            const dp = posOf(node.id)
            if (!dp) continue
            const dx = dp.x * k + transform.x
            const dy = dp.y * k + transform.y
            const ctrl = curveControlPoint(center.sx, center.sy, dx, dy, 1, 0.12)
            ctx.moveTo(center.sx, center.sy)
            ctx.quadraticCurveTo(ctrl.cx, ctrl.cy, dx, dy)
          }
          ctx.stroke()
        }
        ctx.restore()
      }

      // 核心记忆之间的星座/水墨几何连线
      if (!emphasisActive && !pulse && state.constellationLinks.length > 0) {
        ctx.save()
        ctx.strokeStyle = theme.starsea
          ? 'rgba(232, 214, 184, 0.14)'
          : theme.dark
            ? 'rgba(206, 224, 250, 0.16)'
            : withAlpha(theme.accent, 0.18)
        ctx.lineWidth = theme.starsea ? 0.75 : 0.85
        ctx.beginPath()
        for (const [idA, idB] of state.constellationLinks) {
          if (
            !state.visibleNodeIds.has(idA) ||
            !state.visibleNodeIds.has(idB)
          ) {
            continue
          }
          const a = posOf(idA)
          const b = posOf(idB)
          if (!a || !b) continue
          const ax = a.x * k + transform.x
          const ay = a.y * k + transform.y
          const bx = b.x * k + transform.x
          const by = b.y * k + transform.y
          if (Math.hypot(bx - ax, by - ay) > 180) continue
          ctx.moveTo(ax, ay)
          ctx.lineTo(bx, by)
        }
        ctx.stroke()
        ctx.restore()
      }

      // ---------- 第三层：游丝级弧形关联脉络 ----------
      ctx.lineCap = 'round'
      const edgeBatches = new Map<
        string,
        {
          color: string
          width: number
          dash: number[]
          alpha: number
          coords: number[]
        }
      >()
      const flowBatches = new Map<number, number[]>()
      const flowAllowed = pulse !== null && pulseAnimating

      for (const edge of state.edges) {
        if (!state.visibleEdgeIds.has(edge.id)) continue
        const hop = pulse ? pulse.edgeHops.get(edge.id) : undefined
        const revealed = hop === undefined ? 0 : hopReveal(hop)
        const lit = pulse !== null && hop !== undefined && revealed > 0.02
        // 远景下隐藏通向细节星尘的杂乱毛细边，只留星系主干脉络，画面瞬间干净十倍
        if (!lit && edge.type === 'hierarchy' && k < 0.52) {
          const target = state.nodeById.get(edge.target)
          if (target?.type === 'memory' && target.kind !== 'core') continue
        }
        const a = posOf(edge.source)
        const b = posOf(edge.target)
        if (!a || !b) continue
        if (!inView(a) && !inView(b)) continue

        let color: string
        let widthPx: number
        let dash: number[]
        let alpha: number
        if (pulse) {
          if (lit) {
            color = theme.accent
            widthPx = Math.max(0.9, EDGE_WIDTH[edge.type] + 1.25 - hop! * 0.38)
            dash = []
            alpha = (1 - Math.min(0.68, hop! * 0.2)) * (0.3 + 0.7 * revealed)
          } else {
            color = edgePalette[edge.type]
            widthPx = EDGE_WIDTH[edge.type]
            dash = EDGE_DASH[edge.type]
            alpha = 0.06
          }
        } else {
          const emphasized =
            emphasisActive &&
            (edge.source === emphasisId || edge.target === emphasisId)
          const zoomFade = k < 0.36 ? 0.46 : 1
          alpha = emphasized
            ? 0.94
            : (emphasisActive ? 0.12 : queryActive ? 0.42 : 0.82) * zoomFade
          if (!emphasized && k < 0.55 && edge.type !== 'hierarchy') alpha *= 0.42
           color = emphasized
             ? theme.accent
             : theme.starsea
               ? edgePalette[edge.type]
               : edge.type === 'hierarchy'
                 ? theme.dark
                   ? 'rgba(218, 234, 255, 0.16)'
                   : withAlpha(mixHex('#6e6256', theme.accent, 0.35), 0.18)
                 : withAlpha(theme.accent, theme.dark ? 0.30 : 0.26)
          widthPx = emphasized ? 1.75 : EDGE_WIDTH[edge.type]
          dash = emphasized ? [] : EDGE_DASH[edge.type]
          if (state.simDays > 0 && !emphasized) {
            const sourceRatio = simRatioById.get(edge.source) ?? 1
            const targetRatio = simRatioById.get(edge.target) ?? 1
            alpha *= 0.3 + 0.7 * ((sourceRatio + targetRatio) / 2)
          }
        }

        const batchAlpha = Math.round(alpha * 20) / 20
        const batchWidth = Math.round(widthPx * 4) / 4
        const key = `${color}|${batchWidth}|${dash.join(',')}|${batchAlpha}`
        let batch = edgeBatches.get(key)
        if (!batch) {
          batch = {
            color,
            width: batchWidth,
            dash,
            alpha: batchAlpha,
            coords: []
          }
          edgeBatches.set(key, batch)
        }
        const ax = a.x * k + transform.x
        const ay = a.y * k + transform.y
        const bx = b.x * k + transform.x
        const by = b.y * k + transform.y
        const sign = (edge.id.charCodeAt(edge.id.length - 1) & 1) === 0 ? 1 : -1
        const bend = edge.type === 'hierarchy' ? 0.12 : 0.18
        const ctrl = curveControlPoint(ax, ay, bx, by, sign, bend)
        batch.coords.push(ax, ay, ctrl.cx, ctrl.cy, bx, by)

        if (flowAllowed && lit && hop! <= 2) {
          const bucket = flowBatches.get(hop!)
          if (!bucket) flowBatches.set(hop!, [ax, ay, ctrl.cx, ctrl.cy, bx, by])
          else if (bucket.length < PULSE_FLOW_MAX_EDGES * 6) {
            bucket.push(ax, ay, ctrl.cx, ctrl.cy, bx, by)
          }
        }
      }

      for (const batch of edgeBatches.values()) {
        if (batch.coords.length === 0) continue
        ctx.globalAlpha = batch.alpha
        ctx.strokeStyle = batch.color
        ctx.lineWidth = batch.width
        ctx.setLineDash(batch.dash)
        ctx.beginPath()
        for (let index = 0; index < batch.coords.length; index += 6) {
          ctx.moveTo(batch.coords[index], batch.coords[index + 1])
          ctx.quadraticCurveTo(
            batch.coords[index + 2],
            batch.coords[index + 3],
            batch.coords[index + 4],
            batch.coords[index + 5]
          )
        }
        ctx.stroke()
      }
      ctx.setLineDash([])
      ctx.globalAlpha = 1

      // 联想彗星流光珠
      if (flowBatches.size > 0) {
        const flowTime = (now % PULSE_FLOW_MS) / PULSE_FLOW_MS
        ctx.save()
        if (theme.dark) ctx.globalCompositeOperation = 'lighter'
        for (const [hop, coords] of flowBatches) {
          ctx.globalAlpha = 0.92 * (1 - hop * 0.18)
          for (let index = 0; index < coords.length; index += 6) {
            const x1 = coords[index]
            const y1 = coords[index + 1]
            const cx = coords[index + 2]
            const cy = coords[index + 3]
            const x2 = coords[index + 4]
            const y2 = coords[index + 5]
            const t = (flowTime + hop * 0.23 + (index / 6) * 0.031) % 1
            const pHead = quadPointAt(x1, y1, cx, cy, x2, y2, t)
            const pTail = quadPointAt(
              x1,
              y1,
              cx,
              cy,
              x2,
              y2,
              Math.max(0, t - 0.14)
            )
            ctx.strokeStyle = theme.dark ? '#fffdf8' : theme.accent
            ctx.lineWidth = 2.1
            ctx.beginPath()
            ctx.moveTo(pTail.x, pTail.y)
            ctx.lineTo(pHead.x, pHead.y)
            ctx.stroke()

            ctx.fillStyle = theme.starCore
            ctx.beginPath()
            ctx.arc(pHead.x, pHead.y, 2.0, 0, TAU)
            ctx.fill()
          }
        }
        ctx.restore()
      }

      // ---------- 第四层：主心锚点（星海：浑天八芒恒星 / 透景：宋瓷海棠金石罗盘） ----------
      if (
        state.layoutMode === 'cluster' &&
        personaCenters.size > 0 &&
        k >= 0.16
      ) {
        ctx.save()
        for (const center of personaCenters.values()) {
          if (
            center.sx < -80 ||
            center.sx > width + 80 ||
            center.sy < -80 ||
            center.sy > height + 80
          ) {
            continue
          }
          const sunR = clamp(12 * Math.sqrt(k), 7, 17)
          if (theme.starsea) {
            // 星海模式（保持原样不动）：断裂式天球仪半月弧 + 八芒光学主恒星光针
            ctx.strokeStyle = withAlpha(theme.accent, 0.48)
            ctx.lineWidth = 0.95
            ctx.beginPath()
            ctx.arc(center.sx, center.sy, sunR * 1.65, -0.75, 0.75)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(
              center.sx,
              center.sy,
              sunR * 1.65,
              Math.PI - 0.75,
              Math.PI + 0.75
            )
            ctx.stroke()

            drawDiffractionStar(
              ctx,
              center.sx,
              center.sy,
              sunR * 2.3,
              sunR * 0.46,
              theme.accent,
              theme.starCore,
              true
            )
          } else {
            // 透景模式：变色龙磨砂琉璃主枢（跟随全局壁纸主色的清透玉盘）
            drawSoftGlassHalo(
              ctx,
              center.sx,
              center.sy,
              sunR * 2.2,
              theme.accent,
              theme.dark
            )
            ctx.strokeStyle = withAlpha(theme.accent, theme.dark ? 0.52 : 0.42)
            ctx.lineWidth = 1.0
            ctx.beginPath()
            ctx.arc(center.sx, center.sy, sunR * 1.48, -0.82, 0.82)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(
              center.sx,
              center.sy,
              sunR * 1.48,
              Math.PI - 0.82,
              Math.PI + 0.82
            )
            ctx.stroke()

            drawAmbientGlassOrb(
              ctx,
              center.sx,
              center.sy,
              clamp(sunR * 0.54, 4.2, 8.4),
              theme.accent,
              theme.dark,
              'major'
            )
          }
        }
        ctx.restore()
      }

      // ---------- 第五层：无靶心光学星辰节点（零白边煎蛋圈、零密集恐惧） ----------
      interface DrawableNode {
        node: MemoryGraphNode
        point: Projected
        radius: number
        retention: number
      }
      const drawables: DrawableNode[] = []
      for (const node of state.nodes) {
        if (!state.visibleNodeIds.has(node.id)) continue
        if ((node.type === 'episode' || node.type === 'entity') && k < 0.15) {
          continue
        }
        const point = posOf(node.id)
        if (!point) continue
        const simRetention = simRatioById.get(node.id) ?? 1
        const radius = nodeRadius(node) * (0.58 + 0.42 * simRetention)
        if (!inView(point, radius * point.scale + 16)) continue
        drawables.push({ node, point, radius, retention: simRetention })
      }
      drawables.sort((a, b) => b.point.depth - a.point.depth)
      const drawnNodes = drawables.length

      for (const item of drawables) {
        const { node, point, radius } = item
        const simRetention = item.retention
        const sx = point.x * k + transform.x
        const sy = point.y * k + transform.y
        const screenRadius = Math.max(
          node.type === 'memory' ? 1.5 : 2.2,
          radius * k * point.scale
        )

        const dimmedByQuery = queryActive && !state.matchedIds.has(node.id)
        const dimmedByFocus =
          emphasisActive &&
          node.id !== emphasisId &&
          !emphasisNeighbors.has(node.id)
        const hop = pulse ? pulse.hops.get(node.id) : undefined
        const revealed = hop === undefined ? 0 : hopReveal(hop)
        const pulseLit = pulse !== null && hop !== undefined && revealed > 0.02
        let alpha: number
        if (pulse) {
          alpha = pulseLit ? revealed * (1 - Math.min(0.55, hop! * 0.15)) : 0.12
        } else {
          alpha = dimmedByQuery ? 0.12 : dimmedByFocus ? 0.18 : 1
        }
        ctx.globalAlpha = alpha * (0.38 + 0.62 * simRetention)

        const rawColor = nodeColor(node, theme.dark)
        const isCore = node.type === 'memory' && node.kind === 'core'
        const isSelected = selectedId === node.id
        const isHovered = hover?.id === node.id

        if (theme.starsea) {
          // ==================== 星海模式（保持原样不动） ====================
          if (node.type === 'domain') {
            const arcR = clamp(screenRadius * 0.92, 6, 18)
            ctx.strokeStyle = withAlpha(rawColor, 0.52)
            ctx.lineWidth = 0.95
            ctx.beginPath()
            ctx.arc(sx, sy, arcR, -0.65, 0.65)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(sx, sy, arcR, Math.PI - 0.65, Math.PI + 0.65)
            ctx.stroke()

            drawDiffractionStar(
              ctx,
              sx,
              sy,
              clamp(screenRadius * 1.45, 7, 24),
              clamp(screenRadius * 0.28, 2.2, 4.6),
              rawColor,
              theme.starCore,
              true
            )
          } else if (isCore) {
            const ray = clamp(screenRadius * 1.9, 5.2, 16)
            const core = clamp(screenRadius * 0.34, 1.6, 3.4)
            drawDiffractionStar(
              ctx,
              sx,
              sy,
              ray,
              core,
              rawColor,
              theme.starCore,
              false
            )
          } else if (node.type === 'subcategory') {
            const ray = clamp(screenRadius * 1.15, 3.8, 10)
            const core = clamp(screenRadius * 0.32, 1.5, 2.8)
            drawDiffractionStar(
              ctx,
              sx,
              sy,
              ray,
              core,
              rawColor,
              theme.starCore,
              false
            )
          } else if (node.type === 'episode') {
            const r = clamp(screenRadius * 0.62, 2.0, 5.2)
            ctx.fillStyle = withAlpha(rawColor, 0.86)
            ctx.beginPath()
            ctx.moveTo(sx, sy - r)
            ctx.lineTo(sx + r * 0.78, sy)
            ctx.lineTo(sx, sy + r)
            ctx.lineTo(sx - r * 0.78, sy)
            ctx.closePath()
            ctx.fill()
          } else if (node.type === 'entity') {
            const r = clamp(screenRadius * 0.42, 1.35, 3.4)
            ctx.fillStyle = mixHex('#dce6f7', rawColor, 0.48)
            ctx.beginPath()
            ctx.arc(sx, sy, r, 0, TAU)
            ctx.fill()
          } else {
            const magBoost = 0.72 + Math.min(0.62, (node.weight - 1) * 0.24)
            const pearlR = clamp(screenRadius * 0.44 * magBoost, 1.05, 3.3)
            if (!node.enabled) {
              ctx.globalAlpha *= 0.35
              ctx.fillStyle = theme.dustTint
            } else {
              ctx.fillStyle = mixHex('#eef3fc', rawColor, 0.36)
            }
            ctx.beginPath()
            ctx.arc(sx, sy, pearlR, 0, TAU)
            ctx.fill()
          }
        } else {
          // ==================== 透景模式：变色龙同色系磨砂琉璃水滴（与全局壁纸浑然一体） ====================
          // 核心美学秘诀：78% 跟随当前壁纸/软件主题色 (theme.accent)，仅保留 22% 极微弱的领域冷暖韵味，彻底根除五颜六色糖果杂乱感！
          const glassTint = mixHex(theme.accent, rawColor, 0.22)

          if (node.type === 'domain') {
            const arcR = clamp(screenRadius * 0.86, 6.2, 15.5)
            drawSoftGlassHalo(ctx, sx, sy, arcR * 1.65, glassTint, theme.dark)

            ctx.strokeStyle = withAlpha(glassTint, theme.dark ? 0.50 : 0.44)
            ctx.lineWidth = 0.95
            ctx.beginPath()
            ctx.arc(sx, sy, arcR, -0.72, 0.72)
            ctx.stroke()
            ctx.beginPath()
            ctx.arc(sx, sy, arcR, Math.PI - 0.72, Math.PI + 0.72)
            ctx.stroke()

            drawAmbientGlassOrb(
              ctx,
              sx,
              sy,
              clamp(screenRadius * 0.40, 3.5, 6.8),
              glassTint,
              theme.dark,
              'major'
            )
          } else if (isCore) {
            // 核心记忆：同色系凝露琉璃水珠（比细节水雾更晶莹温润，绝不突兀抢色）
            const jewelR = clamp(screenRadius * 0.46, 2.2, 4.5)
            drawSoftGlassHalo(ctx, sx, sy, jewelR * 2.3, glassTint, theme.dark)
            drawAmbientGlassOrb(
              ctx,
              sx,
              sy,
              jewelR,
              glassTint,
              theme.dark,
              'core'
            )
          } else if (node.type === 'subcategory') {
            // 子类节点：清透半磨砂小玉珠
            const jewelR = clamp(screenRadius * 0.38, 1.9, 3.8)
            drawAmbientGlassOrb(
              ctx,
              sx,
              sy,
              jewelR,
              glassTint,
              theme.dark,
              'sub'
            )
          } else if (node.type === 'episode') {
            // 时间线：同色系轻透菱形水芯片
            const r = clamp(screenRadius * 0.54, 1.9, 4.4)
            ctx.fillStyle = withAlpha(glassTint, theme.dark ? 0.76 : 0.62)
            ctx.beginPath()
            ctx.moveTo(sx, sy - r)
            ctx.lineTo(sx + r * 0.76, sy)
            ctx.lineTo(sx, sy + r)
            ctx.lineTo(sx - r * 0.76, sy)
            ctx.closePath()
            ctx.fill()
          } else if (node.type === 'entity') {
            // 跨人格实体：轻雾微尘点
            const r = clamp(screenRadius * 0.38, 1.2, 2.8)
            const inkBase = theme.dark ? '#dce8f8' : '#5e5349'
            ctx.fillStyle = withAlpha(
              mixHex(inkBase, theme.accent, 0.32),
              theme.dark ? 0.68 : 0.38
            )
            ctx.beginPath()
            ctx.arc(sx, sy, r, 0, TAU)
            ctx.fill()
          } else {
            // 细节记忆：同色系薄雾水珠（亮壁纸下如淡墨水彩微雾，暗壁纸下如霜白微露）
            const magBoost = 0.72 + Math.min(0.55, (node.weight - 1) * 0.22)
            const dewR = clamp(screenRadius * 0.40 * magBoost, 1.15, 3.0)
            if (!node.enabled) {
              ctx.globalAlpha *= 0.28
              ctx.fillStyle = theme.dustTint
            } else if (theme.dark) {
              ctx.fillStyle = withAlpha(
                mixHex('#eef5ff', glassTint, 0.38),
                0.68 + Math.min(0.24, (node.weight - 1) * 0.08)
              )
            } else {
              const ambientInk = mixHex('#564c43', glassTint, 0.56)
              ctx.fillStyle = withAlpha(
                ambientInk,
                0.44 + Math.min(0.28, (node.weight - 1) * 0.1)
              )
            }
            ctx.beginPath()
            ctx.arc(sx, sy, dewR, 0, TAU)
            ctx.fill()
          }
        }

        // 敏感记忆微朱砂点（仅近景提示）
        if (node.type === 'memory' && node.sensitivity && k > 0.65) {
          ctx.beginPath()
          ctx.arc(sx + 3.5, sy - 3.5, 1.4, 0, TAU)
          ctx.fillStyle = '#e26254'
          ctx.fill()
        }

        // 仅在真正悬停或选中单颗星时，才浮现天文望远镜锁定准星环
        if (isSelected || isHovered) {
          const lockR = clamp(screenRadius + (isSelected ? 6 : 4.5), 7, 22)
          ctx.beginPath()
          ctx.arc(sx, sy, lockR, 0, TAU)
          ctx.strokeStyle = withAlpha(theme.accent, isSelected ? 0.92 : 0.62)
          ctx.lineWidth = isSelected ? 1.4 : 1.0
          ctx.stroke()
        }

        if (pulseLit && pulseAnimating && hop! <= 2) {
          const breathe = 0.5 + 0.5 * Math.sin(now / 360 + hop! * 1.1)
          ctx.beginPath()
          ctx.arc(sx, sy, clamp(screenRadius + 3 + breathe * 3, 5, 18), 0, TAU)
          ctx.strokeStyle = withAlpha(
            theme.accent,
            0.5 * breathe * (1 - hop! * 0.22)
          )
          ctx.lineWidth = 1.0
          ctx.stroke()
        }
      }
      ctx.globalAlpha = 1

      // ---------- 第六层：高定杂志级星图排版（克制留白、无贴纸感、严格防重叠） ----------
      ctx.textBaseline = 'middle'
      ctx.lineJoin = 'round'
      const visibleCount = state.visibleNodeIds.size
      const smallGraph = visibleCount <= 38
      const compact = visibleCount <= 95
      const heavy = visibleCount > 450

      const placedBoxes: { l: number; t: number; r: number; b: number }[] = []
      const occupyBox = (
        left: number,
        top: number,
        w: number,
        h: number,
        pad = 8
      ): boolean => {
        const l = left - pad
        const t = top - pad
        const r = left + w + pad
        const b = top + h + pad
        for (let i = 0; i < placedBoxes.length; i += 1) {
          const box = placedBoxes[i]
          if (l < box.r && r > box.l && t < box.b && b > box.t) return false
        }
        placedBoxes.push({ l, t, r, b })
        return true
      }

      // 1. 人格星系主铭牌（衬线典雅字重，轻薄半透如浮空星铭）
      if (personaCenters.size > 0 && k >= 0.16) {
        ctx.save()
        ctx.font = `600 12.5px ${CANVAS_SERIF}`
        for (const center of personaCenters.values()) {
          if (
            center.sx < -40 ||
            center.sx > width + 40 ||
            center.sy < -40 ||
            center.sy > height + 40
          ) {
            continue
          }
          const offsetR =
            state.layoutMode === 'cluster'
              ? clamp(12 * Math.sqrt(k), 7, 17) * 1.7 + 12
              : 0
          const title =
            personaCenters.size > 1
              ? `${center.name}  ·  ${center.memCount}`
              : center.name
          const tw = ctx.measureText(title).width
          const pillW = tw + 20
          const pillH = 22
          const px = center.sx - pillW / 2
          const py = center.sy + offsetR - pillH / 2
          if (!occupyBox(px, py, pillW, pillH, 6)) continue

          ctx.fillStyle = theme.pillBg
          ctx.strokeStyle = theme.pillBorder
          ctx.lineWidth = 0.85
          ctx.beginPath()
          ctx.roundRect(px, py, pillW, pillH, 11)
          ctx.fill()
          ctx.stroke()

          ctx.textAlign = 'center'
          ctx.fillStyle = theme.labelStrong
          ctx.fillText(title, center.sx, py + pillH / 2 + 0.5)
        }
        ctx.restore()
      }

      let labelCount = 0
      const labelCap = heavy ? 56 : 160

      // 2. 分级渲染标签：领域星座名（无厚重白框贴纸，改用极简光学引线铭文） → 子类 → 语义记忆签
      for (let pass = 0; pass < 3; pass += 1) {
        for (const node of state.nodes) {
          if (pass === 0 && node.type !== 'domain') continue
          if (pass === 1 && node.type !== 'subcategory') continue
          if (
            pass === 2 &&
            (node.type === 'domain' || node.type === 'subcategory')
          ) {
            continue
          }
          if (!state.visibleNodeIds.has(node.id)) continue

          const isEmphasisNode = emphasisId === node.id
          const hop = pulse ? pulse.hops.get(node.id) : undefined
          const hopVisible = hop !== undefined ? hopReveal(hop) : 0
          const pulseLabel =
            pulse !== null && node.id === pulse.anchorId && hopVisible > 0.3
          if (
            pulse &&
            node.type !== 'domain' &&
            node.type !== 'subcategory' &&
            !pulseLabel
          ) {
            continue
          }

          const forced =
            isEmphasisNode || state.matchedIds.has(node.id) || pulseLabel
          const isCore = node.type === 'memory' && node.kind === 'core'

          if (heavy && pass === 2 && !forced && !(isCore && k >= 1.25)) continue
          // 千星远景下：星图模式每个旋臂星系精选前 3 枚主星座铭牌（weight >= 4.2），力导向模式更克制只留核心主星座（weight >= 5.2）
          if (
            heavy &&
            pass === 0 &&
            k < 0.65 &&
            !forced &&
            node.weight < (state.layoutMode === 'cluster' ? 4.2 : 5.2)
          ) {
            continue
          }
          if (heavy && pass === 1 && k < 0.72 && !forced) continue
          if (!smallGraph && !compact && pass === 1 && k < 0.52 && !forced) {
            continue
          }
          if (
            node.type === 'memory' &&
            !smallGraph &&
            !forced &&
            k < (isCore ? 0.72 : compact ? 0.82 : 1.05)
          ) {
            continue
          }
          if (
            (node.type === 'episode' || node.type === 'entity') &&
            !smallGraph &&
            k < (compact ? 0.52 : 0.85) &&
            !forced
          ) {
            continue
          }
          if (labelCount >= labelCap && !forced) continue

          const point = posOf(node.id)
          if (!point || !inView(point)) continue

          const sx = point.x * k + transform.x
          const sy = point.y * k + transform.y
          const screenRadius = Math.max(
            1.5,
            nodeRadius(node) * k * point.scale
          )
          const rawNodeColor = nodeColor(node, theme.dark)
          const color = theme.starsea
            ? rawNodeColor
            : mixHex(theme.accent, rawNodeColor, 0.22)

          const dimmedByQuery = queryActive && !state.matchedIds.has(node.id)
          const dimmedByFocus =
            emphasisActive &&
            node.id !== emphasisId &&
            !emphasisNeighbors.has(node.id)
          let alpha = 1
          if (pulse) {
            alpha =
              hop === undefined
                ? node.type === 'domain'
                  ? 0.3
                  : 0.14
                : hopVisible * (hop! <= 2 ? 1 : 0.65)
          } else {
            alpha = dimmedByQuery ? 0.14 : dimmedByFocus ? 0.2 : 1
          }
          alpha *= 0.48 + 0.52 * (simRatioById.get(node.id) ?? 1)
          if (alpha < 0.1) continue

          if (node.type === 'domain') {
            // 极简天图星座名：轻薄雾透胶囊 + 微光色点，大间距呼吸排布
            ctx.font = `500 11px ${CANVAS_FONT}`
            const text = clipText(ctx, node.label, 92)
            const tw = ctx.measureText(text).width
            const pillW = tw + 21
            const pillH = 20
            const personaCenter = personaCenters.get(node.personaId ?? 'none')
            const refX = personaCenter ? personaCenter.sx : width / 2
            const onLeft = sx < refX - 4
            const gap = Math.max(9, screenRadius * 0.85 + 6)
            const candidates: [number, number][] = [
              [onLeft ? sx - gap - pillW : sx + gap, sy - pillH / 2],
              [sx - pillW / 2, sy - gap - pillH],
              [sx - pillW / 2, sy + gap]
            ]
            let chosen: [number, number] | null = null
            for (const cand of candidates) {
              if (occupyBox(cand[0], cand[1], pillW, pillH, 10)) {
                chosen = cand
                break
              }
            }
            if (!chosen && !forced) continue
            const [px, py] = chosen ?? candidates[0]

            ctx.globalAlpha = alpha
            ctx.fillStyle = theme.pillBg
            ctx.strokeStyle = withAlpha(color, theme.dark ? 0.32 : 0.26)
            ctx.lineWidth = 0.8
            ctx.beginPath()
            ctx.roundRect(px, py, pillW, pillH, 10)
            ctx.fill()
            ctx.stroke()

            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(px + 8.5, py + pillH / 2, 2.4, 0, TAU)
            ctx.fill()

            ctx.textAlign = 'left'
            ctx.fillStyle = theme.labelStrong
            ctx.fillText(text, px + 15, py + pillH / 2 + 0.5)
            labelCount += 1
            continue
          }

          // 少量记忆或放大视角：展示纤巧高定玻璃引线铭牌（Editorial Memory Plaque）
          const showMemoryCard =
            node.type === 'memory' && (smallGraph || k >= 1.15 || forced)
          if (showMemoryCard) {
            ctx.font = `${isCore ? '500 ' : ''}11px ${CANVAS_FONT}`
            const rawText = (node.content ?? node.label).replace(/\s+/g, ' ')
            const text = clipText(ctx, rawText, smallGraph ? 188 : 158)
            const tw = ctx.measureText(text).width
            const cardW = tw + 18
            const cardH = 22
            const personaCenter = personaCenters.get(node.personaId ?? 'none')
            const refX = personaCenter ? personaCenter.sx : sx - 10
            const onLeft = sx < refX - 4
            const lead = 12
            const px = onLeft ? sx - lead - cardW : sx + lead
            const py = sy - cardH / 2
            if (!forced && !occupyBox(px, py, cardW, cardH, 6)) continue
            if (forced) occupyBox(px, py, cardW, cardH, 3)

            ctx.globalAlpha = alpha
            // 极细光学引线连接星点与铭牌
            ctx.strokeStyle = withAlpha(color, theme.dark ? 0.42 : 0.34)
            ctx.lineWidth = 0.75
            ctx.beginPath()
            ctx.moveTo(onLeft ? sx - 3 : sx + 3, sy)
            ctx.lineTo(onLeft ? px + cardW : px, sy)
            ctx.stroke()

            ctx.fillStyle = theme.cardBg
            ctx.strokeStyle = isCore
              ? withAlpha(theme.accent, 0.38)
              : theme.cardBorder
            ctx.lineWidth = 0.85
            ctx.beginPath()
            ctx.roundRect(px, py, cardW, cardH, 7)
            ctx.fill()
            ctx.stroke()

            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(px + 7.5, py + cardH / 2, 2.0, 0, TAU)
            ctx.fill()

            ctx.textAlign = 'left'
            ctx.fillStyle = isCore ? theme.labelStrong : theme.label
            ctx.fillText(text, px + 13.5, py + cardH / 2 + 0.5)
            labelCount += 1
            continue
          }

          ctx.font =
            node.type === 'subcategory'
              ? `500 10.5px ${CANVAS_FONT}`
              : `10px ${CANVAS_FONT}`
          const text = clipText(ctx, node.label, 122)
          const tw = ctx.measureText(text).width
          const offset = Math.max(6, screenRadius * 0.7 + 4)
          const onLeft = sx < width / 2
          const lx = onLeft ? sx - offset - tw : sx + offset
          const ly = sy - 8
          if (!forced && !occupyBox(lx, ly, tw, 16, 6)) continue
          if (forced) occupyBox(lx, ly, tw, 16, 2)

          ctx.globalAlpha = alpha
          ctx.textAlign = 'left'
          ctx.strokeStyle = theme.labelHalo
          ctx.lineWidth = 3
          ctx.strokeText(text, lx, sy)
          ctx.fillStyle =
            node.type === 'subcategory' ? theme.labelStrong : theme.label
          ctx.fillText(text, lx, sy)
          labelCount += 1
        }
      }
      ctx.textAlign = 'left'
      ctx.globalAlpha = 1

      if (hover && !dragRef.current) {
        const node = state.nodeById.get(hover.id)
        if (node && state.visibleNodeIds.has(node.id)) {
          drawTooltip(ctx, node, hover.sx, hover.sy, width, height, theme)
        }
      }

      if (
        drawnNodes === 0 &&
        state.visibleNodeIds.size > 0 &&
        !dragRef.current &&
        !panRef.current &&
        !rotateRef.current &&
        !animationRef.current
      ) {
        if (recoveryRef.current.key !== state.dataKey) {
          recoveryRef.current = { key: state.dataKey, attempts: 0 }
        }
        if (recoveryRef.current.attempts < 2) {
          recoveryRef.current.attempts += 1
          fittedKeyRef.current = null
          fitRef.current?.(false)
        }
      }

      if (pulseAnimating && !frameRef.current) {
        frameRef.current = window.requestAnimationFrame(() => drawRef.current())
      }
    }, [])
    drawRef.current = draw

    const scheduleDraw = useCallback(() => {
      if (frameRef.current) return
      frameRef.current = window.requestAnimationFrame(draw)
    }, [draw])

    useEffect(() => {
      if (typeof MutationObserver === 'undefined') return
      const observer = new MutationObserver(() => scheduleDraw())
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style', 'class']
      })
      return () => observer.disconnect()
    }, [scheduleDraw])

    useEffect(() => {
      return () => {
        if (frameRef.current) {
          window.cancelAnimationFrame(frameRef.current)
          frameRef.current = 0
        }
        if (animationRef.current) {
          window.cancelAnimationFrame(animationRef.current)
          animationRef.current = 0
        }
      }
    }, [])

    useEffect(() => {
      scheduleDraw()
    })

    const stopMotion = useCallback(() => {
      if (animationRef.current) window.cancelAnimationFrame(animationRef.current)
      animationRef.current = 0
      motionRef.current = null
    }, [])

    useEffect(() => {
      const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
      const update = (): void => {
        reducedMotionRef.current = preference.matches
        if (preference.matches) stopMotion()
      }
      update()
      preference.addEventListener('change', update)
      return () => preference.removeEventListener('change', update)
    }, [stopMotion])

    const runMotion = useCallback(() => {
      if (animationRef.current) return
      let previous = performance.now()
      const step = (now: number): void => {
        const motion = motionRef.current
        if (!motion) {
          animationRef.current = 0
          return
        }
        const dt = Math.min(40, Math.max(1, now - previous))
        previous = now
        const held = rotateRef.current !== null || panRef.current !== null
        if (!held && motion.kind !== 'zoom') {
          const x = coastStep(motion.vx, dt)
          const y = coastStep(motion.vy, dt)
          motion.vx = x.velocity
          motion.vy = y.velocity
          if (motion.kind === 'rotate') {
            motion.camera.yaw += x.distance * 0.0045
            motion.camera.pitch = clamp(
              motion.camera.pitch + y.distance * 0.0035,
              -MAX_PITCH,
              MAX_PITCH
            )
          } else {
            motion.transform.x += x.distance
            motion.transform.y += y.distance
          }
        }
        const blend = reducedMotionRef.current
          ? 1
          : motionBlend(dt, motion.kind === 'zoom' ? 65 : 35)
        const from = transformRef.current
        const camera = cameraRef.current
        transformRef.current = {
          x: from.x + (motion.transform.x - from.x) * blend,
          y: from.y + (motion.transform.y - from.y) * blend,
          k: from.k + (motion.transform.k - from.k) * blend
        }
        cameraRef.current = {
          yaw: camera.yaw + (motion.camera.yaw - camera.yaw) * blend,
          pitch: camera.pitch + (motion.camera.pitch - camera.pitch) * blend
        }
        const remaining =
          Math.abs(motion.transform.x - transformRef.current.x) +
          Math.abs(motion.transform.y - transformRef.current.y) +
          Math.abs(Math.log(motion.transform.k / transformRef.current.k)) * 300 +
          (Math.abs(motion.camera.yaw - cameraRef.current.yaw) +
            Math.abs(motion.camera.pitch - cameraRef.current.pitch)) *
            300
        if (
          remaining > 0.12 ||
          (!held && Math.hypot(motion.vx, motion.vy) > 0.015)
        ) {
          animationRef.current = window.requestAnimationFrame(step)
        } else {
          transformRef.current = { ...motion.transform }
          cameraRef.current = { ...motion.camera }
          animationRef.current = 0
          if (!held) motionRef.current = null
        }
        scheduleDraw()
      }
      animationRef.current = window.requestAnimationFrame(step)
    }, [scheduleDraw])

    const animateTo = useCallback(
      (target: Transform, targetCamera?: Camera) => {
        stopMotion()
        if (reducedMotionRef.current) {
          transformRef.current = target
          if (targetCamera) cameraRef.current = { ...targetCamera }
          scheduleDraw()
          return
        }
        const current = transformRef.current
        const from = isValidTransform(current) ? { ...current } : { ...target }
        const fromCam = { ...cameraRef.current }
        const toCam = targetCamera ? { ...targetCamera } : fromCam
        const start = performance.now()
        const duration = 340
        const step = (now: number): void => {
          const progress = Math.min(1, (now - start) / duration)
          const eased = 1 - Math.pow(1 - progress, 3)
          transformRef.current = {
            x: from.x + (target.x - from.x) * eased,
            y: from.y + (target.y - from.y) * eased,
            k: from.k * Math.pow(target.k / from.k, eased)
          }
          cameraRef.current = {
            yaw: fromCam.yaw + (toCam.yaw - fromCam.yaw) * eased,
            pitch: fromCam.pitch + (toCam.pitch - fromCam.pitch) * eased
          }
          scheduleDraw()
          if (progress < 1) {
            animationRef.current = window.requestAnimationFrame(step)
          } else {
            animationRef.current = 0
          }
        }
        animationRef.current = window.requestAnimationFrame(step)
      },
      [scheduleDraw, stopMotion]
    )

    const fit = useCallback(
      (animate = true) => {
        const { width, height } = sizeRef.current
        if (width === 0 || height === 0) return
        const bounds = sceneRef.current
        if (bounds.radius <= 0) return
        const distance = cameraDistanceOf(bounds)
        const projector = makeProjector(cameraRef.current, distance)
        let minX = Infinity
        let minY = Infinity
        let maxX = -Infinity
        let maxY = -Infinity
        let visibleCount = 0
        for (const node of stateRef.current.nodes) {
          if (!stateRef.current.visibleNodeIds.has(node.id)) continue
          const point = stateRef.current.positions.get(node.id)
          if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
            continue
          }
          visibleCount += 1
          const projected = projector(point)
          const padding = nodeRadius(node) * projected.scale + 28
          minX = Math.min(minX, projected.x - padding)
          maxX = Math.max(maxX, projected.x + padding)
          minY = Math.min(minY, projected.y - padding)
          maxY = Math.max(maxY, projected.y + padding)
        }
        // 单人格少量记忆时，把原点 (0,0) 的主恒星一起纳入视框，构图天然居中平衡
        if (
          visibleCount > 0 &&
          visibleCount <= 24 &&
          stateRef.current.layoutMode === 'cluster'
        ) {
          const originProj = projector({ x: 0, y: 0, z: 0 })
          minX = Math.min(minX, originProj.x - 90)
          maxX = Math.max(maxX, originProj.x + 90)
          minY = Math.min(minY, originProj.y - 70)
          maxY = Math.max(maxY, originProj.y + 90)
        }
        if (!Number.isFinite(minX)) return
        const padX = 148
        const padTop = 78
        const padBottom = 78
        const availW = Math.max(120, width - padX)
        const availH = Math.max(120, height - padTop - padBottom)
        const scale = clamp(
          Math.min(
            availW / Math.max(160, maxX - minX),
            availH / Math.max(160, maxY - minY)
          ),
          MIN_SCALE,
          1.22
        )
        const centerY = padTop + availH * 0.5
        const target: Transform = {
          x: width / 2 - (minX + maxX) * 0.5 * scale,
          y: centerY - (minY + maxY) * 0.5 * scale,
          k: scale
        }
        if (!isValidTransform(target)) return
        if (animate) {
          animateTo(target)
          return
        }
        stopMotion()
        transformRef.current = target
        scheduleDraw()
      },
      [animateTo, scheduleDraw, stopMotion]
    )
    fitRef.current = fit

    const zoomAt = useCallback(
      (px: number, py: number, factor: number) => {
        if (!isValidTransform(transformRef.current)) {
          transformRef.current = { x: 0, y: 0, k: 1 }
          fitRef.current?.(false)
          return
        }
        const pending = motionRef.current
        const current =
          pending?.kind === 'zoom' ? pending.transform : transformRef.current
        const nextScale = clamp(current.k * factor, MIN_SCALE, MAX_SCALE)
        if (nextScale === current.k) return
        const worldX = (px - current.x) / current.k
        const worldY = (py - current.y) / current.k
        const target = {
          k: nextScale,
          x: px - worldX * nextScale,
          y: py - worldY * nextScale
        }
        if (reducedMotionRef.current) {
          stopMotion()
          transformRef.current = target
          scheduleDraw()
          return
        }
        if (pending?.kind !== 'zoom') stopMotion()
        hoverRef.current = null
        motionRef.current = {
          transform: target,
          camera: { ...cameraRef.current },
          kind: 'zoom',
          vx: 0,
          vy: 0,
          lastX: px,
          lastY: py,
          sampledAt: performance.now()
        }
        runMotion()
      },
      [scheduleDraw, stopMotion, runMotion]
    )

    const focusNode = useCallback(
      (nodeId: string) => {
        const point = stateRef.current.positions.get(nodeId)
        if (!point) return
        const distance = cameraDistanceOf(sceneRef.current)
        const projected = makeProjector(cameraRef.current, distance)(point)
        const { width, height } = sizeRef.current
        const scale = clamp(
          Math.max(transformRef.current.k, 1.18),
          MIN_SCALE,
          MAX_SCALE
        )
        animateTo({
          x: width / 2 - projected.x * scale,
          y: height / 2 - projected.y * scale,
          k: scale
        })
      },
      [animateTo]
    )

    const resetTilt = useCallback(() => {
      cameraRef.current = { ...DEFAULT_CAMERA }
      fit(true)
    }, [fit])

    useImperativeHandle(
      ref,
      () => ({
        fit,
        zoomIn: () => {
          const { width, height } = sizeRef.current
          zoomAt(width / 2, height / 2, 1.25)
        },
        zoomOut: () => {
          const { width, height } = sizeRef.current
          zoomAt(width / 2, height / 2, 0.8)
        },
        focusNode,
        resetTilt
      }),
      [fit, focusNode, resetTilt, zoomAt]
    )

    useEffect(() => {
      const element = containerRef.current
      if (!element) return
      const observer = new ResizeObserver(() => {
        const rect = element.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        sizeRef.current = { width: rect.width, height: rect.height, dpr }
        const canvas = canvasRef.current
        if (canvas) {
          canvas.width = Math.max(1, Math.round(rect.width * dpr))
          canvas.height = Math.max(1, Math.round(rect.height * dpr))
          canvas.style.width = `${rect.width}px`
          canvas.style.height = `${rect.height}px`
        }
        setViewport((prev) =>
          Math.abs(prev.width - rect.width) < 0.5 &&
          Math.abs(prev.height - rect.height) < 0.5
            ? prev
            : { width: rect.width, height: rect.height }
        )
        scheduleDraw()
      })
      observer.observe(element)
      return () => observer.disconnect()
    }, [scheduleDraw])

    useEffect(() => {
      if (positions.size === 0) return
      if (viewport.width === 0 || viewport.height === 0) return
      const key = `${dataKey}@${Math.round(viewport.width)}x${Math.round(viewport.height)}`
      if (fittedKeyRef.current === key) return
      fittedKeyRef.current = key
      fit()
    }, [dataKey, positions, viewport, fit])

    useEffect(() => {
      if (dragRef.current) return
      if (overridesRef.current.size > 0) overridesVersionRef.current += 1
      overridesRef.current.clear()
    }, [positions])

    useEffect(() => {
      const element = containerRef.current
      if (!element) return
      const handler = (event: WheelEvent): void => {
        event.preventDefault()
        if (dragRef.current || rotateRef.current || panRef.current) return
        const rect = element.getBoundingClientRect()
        zoomAt(
          event.clientX - rect.left,
          event.clientY - rect.top,
          Math.exp(-wheelPixels(event.deltaY, event.deltaMode, rect.height) * 0.0015)
        )
      }
      element.addEventListener('wheel', handler, { passive: false })
      return () => element.removeEventListener('wheel', handler)
    }, [zoomAt])

    const hitTest = useCallback((px: number, py: number): MemoryGraphNode | null => {
      const state = stateRef.current
      const transform = transformRef.current
      const distance = cameraDistanceOf(sceneRef.current)
      const projector = makeProjector(cameraRef.current, distance)
      const tolerance = 6
      let best: MemoryGraphNode | null = null
      let bestDepth = Number.POSITIVE_INFINITY
      for (const node of state.nodes) {
        if (!state.visibleNodeIds.has(node.id)) continue
        const point =
          overridesRef.current.get(node.id) ?? state.positions.get(node.id)
        if (!point) continue
        const projected = projector(point)
        const sx = projected.x * transform.k + transform.x
        const sy = projected.y * transform.k + transform.y
        const dx = sx - px
        const dy = sy - py
        const radius =
          nodeRadius(node) * transform.k * projected.scale + tolerance
        if (dx * dx + dy * dy > radius * radius) continue
        if (projected.depth < bestDepth) {
          bestDepth = projected.depth
          best = node
        }
      }
      return best
    }, [])

    const handlePointerDown = (
      event: ReactPointerEvent<HTMLCanvasElement>
    ): void => {
      if (event.button !== 0 && event.button !== 1 && event.button !== 2) return
      event.preventDefault()
      stopMotion()
      const canvas = event.currentTarget
      const rect = canvas.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top
      canvas.setPointerCapture(event.pointerId)

      const canDragNode = event.button === 0 && !event.shiftKey && !event.altKey
      const node = canDragNode ? hitTest(px, py) : null
      if (node && canDragNode) {
        hoverRef.current = null
        const point =
          overridesRef.current.get(node.id) ??
          stateRef.current.positions.get(node.id)
        if (point) {
          const transform = transformRef.current
          const projected = makeProjector(
            cameraRef.current,
            cameraDistanceOf(sceneRef.current)
          )(point)
          dragRef.current = {
            id: node.id,
            startX: px,
            startY: py,
            origin: { x: point.x, y: point.y, z: point.z ?? 0 },
            screenScale: Math.max(1e-4, transform.k * projected.scale),
            moved: false
          }
        }
        canvas.style.cursor = 'grabbing'
        scheduleDraw()
        return
      }

      const shouldRotate =
        event.button === 2 ||
        (event.button === 0 && (event.shiftKey || event.altKey))
      if (shouldRotate) {
        rotateRef.current = {
          startX: px,
          startY: py,
          yaw: cameraRef.current.yaw,
          pitch: cameraRef.current.pitch,
          moved: false
        }
      } else {
        panRef.current = {
          startX: px,
          startY: py,
          originX: transformRef.current.x,
          originY: transformRef.current.y,
          moved: false
        }
      }
      motionRef.current = {
        transform: { ...transformRef.current },
        camera: { ...cameraRef.current },
        kind: panRef.current ? 'pan' : 'rotate',
        vx: 0,
        vy: 0,
        lastX: px,
        lastY: py,
        sampledAt: performance.now()
      }
      hoverRef.current = null
      canvas.style.cursor = 'grabbing'
      scheduleDraw()
    }

    const handlePointerMove = (
      event: ReactPointerEvent<HTMLCanvasElement>
    ): void => {
      const canvas = event.currentTarget
      const rect = canvas.getBoundingClientRect()
      const px = event.clientX - rect.left
      const py = event.clientY - rect.top

      const drag = dragRef.current
      if (drag) {
        if (!drag.moved && Math.hypot(px - drag.startX, py - drag.startY) < 3) {
          return
        }
        drag.moved = true
        const yaw = cameraRef.current.yaw
        const pitch = cameraRef.current.pitch
        const cy = Math.cos(yaw)
        const sy = Math.sin(yaw)
        const cp = Math.cos(pitch)
        const sp = Math.sin(pitch)
        const dx1 = (px - drag.startX) / drag.screenScale
        const dy2 = (py - drag.startY) / drag.screenScale
        overridesRef.current.set(drag.id, {
          x: drag.origin.x + dx1 * cy + dy2 * sy * sp,
          y: drag.origin.y + dy2 * cp,
          z: (drag.origin.z ?? 0) + dx1 * sy - dy2 * cy * sp
        })
        overridesVersionRef.current += 1
        scheduleDraw()
        return
      }

      const motion = motionRef.current
      if (motion && (rotateRef.current || panRef.current)) {
        const now = performance.now()
        const elapsed = Math.max(8, now - motion.sampledAt)
        const mix = elapsed > 90 ? 1 : 0.55
        motion.vx =
          motion.vx * (1 - mix) +
          clamp((px - motion.lastX) / elapsed, -2.5, 2.5) * mix
        motion.vy =
          motion.vy * (1 - mix) +
          clamp((py - motion.lastY) / elapsed, -2.5, 2.5) * mix
        motion.lastX = px
        motion.lastY = py
        motion.sampledAt = now
      }
      const rotate = rotateRef.current
      if (rotate && motion) {
        const dx = px - rotate.startX
        const dy = py - rotate.startY
        if (!rotate.moved && Math.hypot(dx, dy) < 3) return
        rotate.moved = true
        motion.camera = {
          yaw: rotate.yaw + dx * 0.0045,
          pitch: clamp(rotate.pitch + dy * 0.0035, -MAX_PITCH, MAX_PITCH)
        }
        runMotion()
        return
      }

      const pan = panRef.current
      if (pan && motion) {
        const dx = px - pan.startX
        const dy = py - pan.startY
        if (!pan.moved && Math.hypot(dx, dy) < 3) return
        pan.moved = true
        motion.transform = {
          ...transformRef.current,
          x: pan.originX + dx,
          y: pan.originY + dy
        }
        runMotion()
        return
      }

      const node = hitTest(px, py)
      if (node) {
        hoverRef.current = { id: node.id, sx: px, sy: py }
        canvas.style.cursor = 'pointer'
        scheduleDraw()
      } else if (hoverRef.current) {
        hoverRef.current = null
        canvas.style.cursor = 'grab'
        scheduleDraw()
      }
    }

    const endPointer = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
      const canvas = event.currentTarget
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId)
      }

      const drag = dragRef.current
      if (drag) {
        dragRef.current = null
        if (drag.moved) {
          const point = overridesRef.current.get(drag.id)
          if (point) onNodeMove(drag.id, point.x, point.y, point.z ?? 0)
        } else if (event.type !== 'pointercancel') {
          onSelect(stateRef.current.nodeById.get(drag.id) ?? null)
        }
      }

      const rotate = rotateRef.current
      if (rotate) {
        rotateRef.current = null
        if (
          !rotate.moved &&
          event.type !== 'pointercancel' &&
          event.button === 0
        ) {
          onBackgroundClick()
        }
      }

      const pan = panRef.current
      if (pan) {
        panRef.current = null
        if (
          !pan.moved &&
          event.type !== 'pointercancel' &&
          event.button === 0
        ) {
          onBackgroundClick()
        }
      }

      const motion = motionRef.current
      if (motion) {
        if (
          event.type === 'pointercancel' ||
          reducedMotionRef.current ||
          performance.now() - motion.sampledAt > 90 ||
          (!rotate?.moved && !pan?.moved)
        ) {
          motion.vx = 0
          motion.vy = 0
        }
        runMotion()
      }
      canvas.style.cursor = 'grab'
      scheduleDraw()
    }

    return (
      <div ref={containerRef} className="relative h-full w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-label="记忆图谱画布"
          className="block"
          style={{ touchAction: 'none', cursor: 'grab' }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onPointerLeave={() => {
            if (hoverRef.current) {
              hoverRef.current = null
              scheduleDraw()
            }
          }}
          onDoubleClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const node = hitTest(
              event.clientX - rect.left,
              event.clientY - rect.top
            )
            if (node) focusNode(node.id)
          }}
          onContextMenu={(event) => event.preventDefault()}
        />
      </div>
    )
  }
)

function drawTooltip(
  ctx: CanvasRenderingContext2D,
  node: MemoryGraphNode,
  pointerX: number,
  pointerY: number,
  width: number,
  height: number,
  theme: GraphVisualTheme
): void {
  const { title, body, meta } = tooltipText(node)
  const padding = 11
  const maxTextWidth = 256

  ctx.save()
  ctx.font = `600 11.5px ${CANVAS_FONT}`
  const clippedTitle = clipText(ctx, title, maxTextWidth)
  let boxWidth = ctx.measureText(clippedTitle).width

  ctx.font = `11px ${CANVAS_FONT}`
  const bodyLines: string[] = []
  let current = ''
  for (const ch of Array.from(body)) {
    const next = current + ch
    if (ctx.measureText(next).width > maxTextWidth && current.length > 0) {
      bodyLines.push(current)
      current = ch
      if (bodyLines.length >= 2) break
    } else {
      current = next
    }
  }
  if (current && bodyLines.length < 3) {
    bodyLines.push(
      bodyLines.length === 2 ? clipText(ctx, current, maxTextWidth) : current
    )
  }
  for (const line of bodyLines) {
    boxWidth = Math.max(boxWidth, ctx.measureText(line).width)
  }

  ctx.font = `10px ${CANVAS_FONT}`
  const clippedMeta = meta ? clipText(ctx, meta, maxTextWidth) : ''
  if (clippedMeta) {
    boxWidth = Math.max(boxWidth, ctx.measureText(clippedMeta).width)
  }

  const totalW = boxWidth + padding * 2
  const totalH =
    padding * 2 + 16 + bodyLines.length * 16 + (clippedMeta ? 18 : 0)

  let x = pointerX + 14
  let y = pointerY + 14
  if (x + totalW > width - 12) x = Math.max(12, pointerX - totalW - 14)
  if (y + totalH > height - 12) y = Math.max(12, pointerY - totalH - 14)

  ctx.shadowColor = theme.dark
    ? 'rgba(0, 0, 0, 0.52)'
    : 'rgba(38, 28, 18, 0.14)'
  ctx.shadowBlur = 22
  ctx.shadowOffsetY = 6
  ctx.fillStyle = theme.tooltipBg
  ctx.strokeStyle = theme.tooltipBorder
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.roundRect(x, y, totalW, totalH, 13)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.stroke()

  const dotColor = nodeColor(node, theme.dark)
  ctx.fillStyle = dotColor
  ctx.beginPath()
  ctx.arc(x + padding + 3.2, y + padding + 7, 3.0, 0, TAU)
  ctx.fill()

  ctx.textBaseline = 'top'
  ctx.font = `600 11.5px ${CANVAS_FONT}`
  ctx.fillStyle = theme.labelStrong
  ctx.fillText(
    clipText(ctx, title, maxTextWidth - 14),
    x + padding + 11,
    y + padding
  )

  let cursorY = y + padding + 19
  ctx.font = `11px ${CANVAS_FONT}`
  ctx.fillStyle = theme.label
  for (const line of bodyLines) {
    ctx.fillText(line, x + padding, cursorY)
    cursorY += 16
  }

  if (clippedMeta) {
    cursorY += 3
    ctx.font = `10px ${CANVAS_FONT}`
    ctx.fillStyle = theme.labelMuted
    ctx.fillText(clippedMeta, x + padding, cursorY)
  }
  ctx.restore()
}
