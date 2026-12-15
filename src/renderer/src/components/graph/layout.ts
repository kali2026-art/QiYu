import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum
} from 'd3-force'
import type {
  MemoryGraphEdge,
  MemoryGraphEdgeType,
  MemoryGraphNode
} from '@shared/memory-graph'
import {
  domainGraphNodeId,
  subcategoryGraphNodeId
} from '@shared/memory-graph'
import { nodeCollideRadius } from './style'

export interface GraphPoint {
  x: number
  y: number
  z?: number
}

export type GraphPositions = Map<string, GraphPoint>

export type GraphLayoutMode = 'cluster' | 'force'

const TAU = Math.PI * 2
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

function polar(radius: number, angle: number, z = 0): GraphPoint {
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    z
  }
}

function hashOf(value: string): number {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function jitterOf(value: string): number {
  return (hashOf(value) % 1000) / 1000 - 0.5
}

/** 近似高斯分布抖动（中心密集、两侧轻盈羽化），让旋臂呈现真实银河尘埃脊线质感 */
function gaussianJitter(seed: string): number {
  const a = jitterOf(`${seed}:g1`)
  const b = jitterOf(`${seed}:g2`)
  const c = jitterOf(`${seed}:g3`)
  return (a + b + c) * 0.66
}

function familyOf(node: MemoryGraphNode): string {
  if (node.type !== 'memory') return node.id
  return node.subcategory
    ? subcategoryGraphNodeId(node.personaId, node.domain, node.subcategory)
    : domainGraphNodeId(node.personaId, node.domain)
}

function personaKeyOf(node: MemoryGraphNode): string {
  return node.personaId ?? 'none'
}

/**
 * 对数旋臂星系布局（Whirlpool Logarithmic Spiral Galaxy）：
 * - 彻底摒弃圆环空洞（甜甜圈/培养皿感）：每条领域化为一条从主恒星旋转舒展而出的对数旋臂；
 * - 核心记忆沿明亮的旋臂脊线排布，细节星尘在旋臂拖尾处呈高斯羽化弥散；
 * - 少量记忆（1~20 条）自动采用黄金新月星盘排布，舒朗雅致。
 */
function placeSpiralGalaxy(
  nodes: MemoryGraphNode[],
  center: GraphPoint,
  spread: number,
  positions: GraphPositions
): number {
  const domainNodes = nodes.filter((node) => node.type === 'domain')
  const subcategoryNodes = nodes.filter((node) => node.type === 'subcategory')
  const memoryNodes = nodes.filter((node) => node.type === 'memory')

  const memByFamily = new Map<string, MemoryGraphNode[]>()
  for (const mem of memoryNodes) {
    const fam = familyOf(mem)
    const list = memByFamily.get(fam)
    if (list) list.push(mem)
    else memByFamily.set(fam, [mem])
  }

  const offset = (point: GraphPoint): GraphPoint => ({
    x: center.x + point.x,
    y: center.y + point.y,
    z: (center.z ?? 0) + (point.z ?? 0)
  })

  // 按每个领域的总记忆数分配旋臂起始方位，同时加入自然非对称错落感
  const arms = domainNodes.map((domain) => {
    const subs = subcategoryNodes.filter((sub) => sub.domain === domain.domain)
    const directMems = memByFamily.get(domain.id) ?? []
    let totalMems = directMems.length
    for (const sub of subs) {
      totalMems += (memByFamily.get(sub.id) ?? []).length
    }
    return { domain, subs, directMems, totalMems }
  })

  const armCount = Math.max(1, arms.length)
  const weights = arms.map((arm) => Math.sqrt(arm.totalMems + 1) + 1.1)
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1

  // 单领域少量节点时取右上黄金仰角 (-38°)，构图比正上方呆板垂线灵动得多
  let angleCursor = armCount === 1 ? -0.68 : -Math.PI * 0.72
  let maxRadius = 180 * spread
  // 旋臂旋转曲率：节点越多旋臂弧度越修长优美
  const swirlStrength = memoryNodes.length > 120 ? 0.82 : 0.56

  arms.forEach((arm, armIdx) => {
    const sectorSpan = (TAU * weights[armIdx]) / weightSum
    const baseAngle =
      armCount === 1
        ? angleCursor
        : angleCursor + sectorSpan * 0.5 + jitterOf(arm.domain.id) * 0.08
    angleCursor += sectorSpan

    // 领域主星：错落分布在恒星内侧轨道（108 ~ 152），形成不对称天然星座骨骼
    const domainR =
      (114 + (armIdx % 3) * 20 + jitterOf(`${arm.domain.id}:dr`) * 14) * spread
    const domainZ = Math.sin(armIdx * 1.9 + 0.3) * 38 * spread
    positions.set(arm.domain.id, offset(polar(domainR, baseAngle, domainZ)))
    maxRadius = Math.max(maxRadius, domainR + 28)

    // 收集该旋臂下的全部分支（直接记忆 + 各子类记忆）
    const branches: {
      sub: MemoryGraphNode | null
      memories: MemoryGraphNode[]
    }[] = []
    if (arm.directMems.length > 0 || arm.subs.length === 0) {
      branches.push({ sub: null, memories: arm.directMems })
    }
    for (const sub of arm.subs) {
      branches.push({ sub, memories: memByFamily.get(sub.id) ?? [] })
    }

    const branchCount = Math.max(1, branches.length)
    const maxArmSpan = Math.min(1.05, sectorSpan * 0.78)

    branches.forEach((branch, bIdx) => {
      const branchFrac =
        branchCount === 1 ? 0 : (bIdx / (branchCount - 1) - 0.5) * 0.76
      const branchBaseAngle = baseAngle + branchFrac * maxArmSpan

      if (branch.sub) {
        const subProgress = 0.28 + (bIdx % 2) * 0.11
        const subR = domainR + (78 + (bIdx % 3) * 24) * spread
        const subTheta =
          branchBaseAngle + swirlStrength * Math.log(1 + subProgress * 1.6)
        const subZ = domainZ * 0.7 + jitterOf(`${branch.sub.id}:sz`) * 64 * spread
        positions.set(branch.sub.id, offset(polar(subR, subTheta, subZ)))
        maxRadius = Math.max(maxRadius, subR + 20)
      }

      if (branch.memories.length === 0) return

      // 核心记忆排在旋臂内侧高光段，细节星尘顺旋臂向外延展羽化
      const sorted = [...branch.memories].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'core' ? -1 : 1
        return b.weight - a.weight
      })

      const startR = branch.sub
        ? domainR + 108 * spread
        : domainR + 76 * spread
      const count = sorted.length
      const armReach =
        Math.min(390, 68 + Math.sqrt(count) * 44) * spread

      sorted.forEach((mem, mIdx) => {
        const t = count === 1 ? 0.25 : (mIdx + 0.4) / count
        // 幂次映射 + 充裕高斯径向羽化，彻底消除外边缘生硬圆圈感，呈现真实旋臂彗尾流散
        const radialFrac = Math.pow(t, 0.74)
        const radialBlur = (22 + radialFrac * 58) * spread
        const r = Math.max(
          domainR + 36 * spread,
          startR + radialFrac * armReach + gaussianJitter(`${mem.id}:mr`) * radialBlur
        )

        // 对数螺旋角 + 随半径渐宽的高斯羽化散射
        const spiralAngle =
          branchBaseAngle +
          swirlStrength * Math.log(1 + ((r - domainR) / Math.max(1, 145 * spread)))
        const featherWidth =
          (mem.kind === 'core' ? 0.08 : 0.16 + radialFrac * 0.24) *
          Math.min(1.18, maxArmSpan + 0.26)
        const crossScatter = gaussianJitter(mem.id) * featherWidth
        const angle = spiralAngle + crossScatter

        // 3D 银河盘厚度：越靠近旋臂中心脊线越凝实，外围星尘上下轻盈飘散
        const discThickness = (mem.kind === 'core' ? 55 : 155) * spread
        const z = domainZ * 0.4 + gaussianJitter(`${mem.id}:mz`) * discThickness

        maxRadius = Math.max(maxRadius, r)
        positions.set(mem.id, offset(polar(r, angle, z)))
      })
    })
  })

  // 孤立子类/记忆兜底（无对应 domain 节点时）
  for (const node of nodes) {
    if (node.type === 'entity' || node.type === 'episode') continue
    if (positions.has(node.id)) continue
    const idx = positions.size
    const r = (150 + Math.sqrt(idx + 1) * 34) * spread
    positions.set(node.id, offset(polar(r, idx * GOLDEN_ANGLE, jitterOf(node.id) * 80)))
    maxRadius = Math.max(maxRadius, r)
  }

  // 时间线情节：化作外层稀疏优雅的天球纪年星弧
  const episodes = nodes.filter((node) => node.type === 'episode')
  if (episodes.length > 0) {
    const epBaseR = maxRadius + 46 * spread
    episodes.forEach((ep, index) => {
      const angle =
        -Math.PI * 0.65 +
        (index / Math.max(1, episodes.length)) * TAU * 0.92 +
        jitterOf(ep.id) * 0.05
      const r = epBaseR + jitterOf(`${ep.id}:er`) * 22 * spread
      const z = gaussianJitter(`${ep.id}:ez`) * 95 * spread
      positions.set(ep.id, offset(polar(r, angle, z)))
      maxRadius = Math.max(maxRadius, r)
    })
  }

  return maxRadius + 44 * spread
}

export function personaClusterLayout(nodes: MemoryGraphNode[]): GraphPositions {
  const positions: GraphPositions = new Map()
  if (nodes.length === 0) return positions

  const memoryCount = nodes.reduce(
    (sum, node) => (node.type === 'memory' ? sum + 1 : sum),
    0
  )
  const spread = memoryCount <= 18 ? 0.68 : memoryCount <= 120 ? 0.82 : 0.94

  const clusters = new Map<string, MemoryGraphNode[]>()
  for (const node of nodes) {
    if (node.type === 'entity') continue
    const key = personaKeyOf(node)
    const list = clusters.get(key)
    if (list) list.push(node)
    else clusters.set(key, [node])
  }

  const keys = [...clusters.keys()].sort((a, b) => {
    const diff = (clusters.get(b)?.length ?? 0) - (clusters.get(a)?.length ?? 0)
    return diff !== 0 ? diff : a.localeCompare(b)
  })

  const localGalaxies = keys.map((key) => {
    const localMap: GraphPositions = new Map()
    const radius = placeSpiralGalaxy(
      clusters.get(key) ?? [],
      { x: 0, y: 0, z: 0 },
      spread,
      localMap
    )
    return { key, map: localMap, radius }
  })

  if (localGalaxies.length === 1) {
    for (const [id, point] of localGalaxies[0].map) {
      positions.set(id, point)
    }
  } else if (localGalaxies.length > 1) {
    const maxGalaxyRadius = Math.max(...localGalaxies.map((g) => g.radius), 240)
    const count = localGalaxies.length
    // 多星系采用黄金倾角椭圆星群排布，比呆板等边三角形更具宇宙自然构图感
    const orbitR =
      count === 2
        ? maxGalaxyRadius * 0.98
        : (maxGalaxyRadius * 1.04) / Math.sin(Math.PI / count)

    localGalaxies.forEach((galaxy, index) => {
      const baseA = -Math.PI * 0.78 + (index / count) * TAU
      const radiusJitter = 1 + (index % 2 === 0 ? 0.04 : -0.05)
      const gx = Math.cos(baseA) * orbitR * radiusJitter
      const gy = Math.sin(baseA) * orbitR * 0.80 * radiusJitter
      const gz = Math.sin(baseA * 1.4 + 0.5) * 160 * spread
      for (const [id, point] of galaxy.map) {
        positions.set(id, {
          x: gx + point.x,
          y: gy + point.y,
          z: gz + (point.z ?? 0)
        })
      }
    })
  }

  // 跨人格实体：化作横贯星系之间的柔和星桥云雾流带，自然散落在星系缝隙中
  const entities = nodes.filter((node) => node.type === 'entity')
  if (entities.length > 0) {
    const multi = localGalaxies.length > 1
    entities.forEach((node, index) => {
      const t = (index + 0.5) / entities.length
      if (multi) {
        const bridgeSpan = 370 * spread
        const bx = (t - 0.5) * 2 * bridgeSpan + gaussianJitter(`${node.id}:bx`) * 115 * spread
        const by =
          Math.sin((t - 0.5) * Math.PI * 1.25) * 155 * spread +
          gaussianJitter(`${node.id}:by`) * 110 * spread
        const bz = gaussianJitter(`${node.id}:bz`) * 155 * spread
        positions.set(node.id, { x: bx, y: by, z: bz })
      } else {
        const r = (74 + Math.sqrt(index + 0.6) * 22) * spread
        const theta = index * GOLDEN_ANGLE
        positions.set(node.id, polar(r, theta, jitterOf(`${node.id}:ez`) * 90 * spread))
      }
    })
  }

  return positions
}

interface SimNode extends SimulationNodeDatum {
  id: string
  node: MemoryGraphNode
  z: number
}

interface SimLink {
  source: string | SimNode
  target: string | SimNode
  type: MemoryGraphEdgeType
}

const LINK_DISTANCE: Record<MemoryGraphEdgeType, number> = {
  hierarchy: 64,
  derived: 124,
  timeline: 112,
  relation: 142,
  mention: 96
}

const LINK_STRENGTH: Record<MemoryGraphEdgeType, number> = {
  hierarchy: 0.74,
  derived: 0.3,
  timeline: 0.12,
  relation: 0.55,
  mention: 0.18
}

export interface ForceLayoutOptions {
  nodes: MemoryGraphNode[]
  edges: MemoryGraphEdge[]
  initial?: GraphPositions
  onTick: (positions: GraphPositions) => void
  onDone?: () => void
  maxTicks?: number
}

export function startForceLayout(options: ForceLayoutOptions): () => void {
  const { nodes, edges, initial, onTick, onDone } = options
  if (nodes.length === 0) {
    onDone?.()
    return () => undefined
  }

  const simNodes: SimNode[] = nodes.map((node, index) => {
    const point = initial?.get(node.id)
    const fallbackAngle = index * GOLDEN_ANGLE
    const fallbackR = 45 * Math.sqrt(index + 1)
    return {
      id: node.id,
      node,
      x: point?.x ?? Math.cos(fallbackAngle) * fallbackR,
      y: point?.y ?? Math.sin(fallbackAngle) * fallbackR,
      z: point?.z ?? 0
    }
  })
  const byId = new Map(simNodes.map((node) => [node.id, node]))

  const links: SimLink[] = []
  for (const edge of edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target)) continue
    links.push({ source: edge.source, target: edge.target, type: edge.type })
  }

  const compact = simNodes.length > 800 ? 0.56 : simNodes.length > 300 ? 0.74 : 1

  const simulation = forceSimulation<SimNode>(simNodes)
    .force(
      'link',
      forceLink<SimNode, SimLink>(links)
        .id((node) => node.id)
        .distance((link) => LINK_DISTANCE[link.type] * compact)
        .strength((link) => LINK_STRENGTH[link.type])
    )
    .force(
      'charge',
      forceManyBody<SimNode>()
        .strength(
          (node) =>
            (node.node.type === 'domain'
              ? -380
              : node.node.type === 'subcategory'
                ? -220
                : -90) * compact
        )
        .distanceMax(540 * compact)
        .theta(0.9)
    )
    .force(
      'collide',
      forceCollide<SimNode>((node) => nodeCollideRadius(node.node)).iterations(1)
    )
    .force('center', forceCenter(0, 0))
    .force('x', forceX<SimNode>(0).strength(0.016 / compact))
    .force('y', forceY<SimNode>(0).strength(0.016 / compact))
    .alpha(1)
    .alphaDecay(0.024)
    .stop()

  const maxTicks = options.maxTicks ?? 200
  let ticks = 0
  let cancelled = false
  let frame = 0

  const step = (): void => {
    if (cancelled) return
    const maxChunk = simNodes.length > 800 ? 6 : ticks < 48 ? 5 : 7
    const minChunk = simNodes.length > 800 ? 2 : 3
    const deadline =
      typeof performance !== 'undefined' ? performance.now() + 9 : 0
    let ran = 0
    while (
      ran < maxChunk &&
      ticks < maxTicks &&
      simulation.alpha() >= 0.015 &&
      (ran < minChunk || deadline === 0 || performance.now() < deadline)
    ) {
      simulation.tick(1)
      ticks += 1
      ran += 1
    }

    const next: GraphPositions = new Map()
    for (const node of simNodes) {
      next.set(node.id, { x: node.x ?? 0, y: node.y ?? 0, z: node.z })
    }
    onTick(next)

    if (ticks >= maxTicks || simulation.alpha() < 0.015) {
      onDone?.()
      return
    }
    frame = window.requestAnimationFrame(step)
  }

  frame = window.requestAnimationFrame(step)

  return () => {
    cancelled = true
    window.cancelAnimationFrame(frame)
    simulation.stop()
  }
}

export function translateLayout(
  positions: GraphPositions,
  dx: number,
  dy: number
): GraphPositions {
  const next: GraphPositions = new Map()
  for (const [id, point] of positions) {
    next.set(id, { x: point.x + dx, y: point.y + dy, z: point.z })
  }
  return next
}
