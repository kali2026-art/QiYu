import type {
  MemoryGraphEdgeType,
  MemoryGraphNode,
  MemoryGraphNodeType
} from '@shared/memory-graph'
import type { MemoryDomainId } from '@shared/memory-taxonomy'

/**
 * 高定克制天体色板（告别高饱和七彩糖豆感）：
 * - 以香槟流金、冷月冰青、绯雾琥珀、暮霭紫晶四组低饱和高明度微光色相统摄全局；
 * - 细节星尘自动收敛至温润银白/淡金微光，仅在星云晕染与主星核上展现微妙色温差。
 */
export const DOMAIN_COLOR_DARK: Record<string, string> = {
  identity: '#f2c17e',     // 香槟曜金 · 自我认知
  social: '#ea9685',       // 暖雾珊瑚 · 人际关系
  daily: '#7ad3c4',        // 冰川青玉 · 日常生活
  pursuits: '#f5d996',     // 晨星浅金 · 追求目标
  inner: '#b4a1f0',        // 暮光鸢尾 · 内心世界
  temporal: '#82c4f0',     // 极光霁蓝 · 时效信息
  unclassified: '#b8c5d9'  // 银雾月白 · 未分类
}

/** 透景东方宋瓷色板（极低饱和矿物古画釉色，与素瓷底及任意壁纸温润共生，绝不花哨抢眼） */
export const DOMAIN_COLOR_LIGHT: Record<string, string> = {
  identity: '#b46244',     // 赤陶赭石 · 自我认知
  social: '#ad6374',       // 灰粉海棠 · 人际关系
  daily: '#4a8072',        // 秘色青瓷 · 日常生活
  pursuits: '#a87b3c',     // 古铜泥金 · 追求目标
  inner: '#746698',        // 暮烟藕荷 · 内心世界
  temporal: '#4d7694',     // 霁灰天青 · 时效信息
  unclassified: '#6e7985'  // 苍烟松墨 · 未分类
}

export const DOMAIN_COLOR = DOMAIN_COLOR_DARK

export const NODE_COLOR_DARK: Record<MemoryGraphNodeType, string> = {
  domain: '#f2c17e',
  subcategory: '#9dc0eb',
  memory: '#dce6f5',
  episode: '#82c4f0',
  entity: '#b4a1f0'
}

export const NODE_COLOR_LIGHT: Record<MemoryGraphNodeType, string> = {
  domain: '#b8623c',
  subcategory: '#4f759e',
  memory: '#536273',
  episode: '#3d79a6',
  entity: '#6f5ca8'
}

export const NODE_COLOR = NODE_COLOR_DARK

export const EDGE_COLOR_DARK: Record<MemoryGraphEdgeType, string> = {
  hierarchy: 'rgba(186, 208, 242, 0.14)',
  derived: 'rgba(242, 193, 126, 0.36)',
  timeline: 'rgba(130, 196, 240, 0.28)',
  relation: 'rgba(180, 161, 240, 0.30)',
  mention: 'rgba(122, 211, 196, 0.24)'
}

export const EDGE_COLOR_LIGHT: Record<MemoryGraphEdgeType, string> = {
  hierarchy: 'rgba(104, 86, 68, 0.22)',
  derived: 'rgba(200, 96, 60, 0.44)',
  timeline: 'rgba(52, 122, 176, 0.36)',
  relation: 'rgba(117, 91, 180, 0.36)',
  mention: 'rgba(46, 139, 120, 0.32)'
}

export const EDGE_COLOR = EDGE_COLOR_DARK

export function edgeColorOf(type: MemoryGraphEdgeType, dark = true): string {
  return (dark ? EDGE_COLOR_DARK : EDGE_COLOR_LIGHT)[type]
}

export const EDGE_LABEL: Record<MemoryGraphEdgeType, string> = {
  hierarchy: '星轨归属',
  derived: '记忆凝练',
  timeline: '时光脉络',
  relation: '人物羁绊',
  mention: '印记提及'
}

export const NODE_TYPE_LABEL: Record<MemoryGraphNodeType, string> = {
  domain: '领域',
  subcategory: '子类',
  memory: '记忆',
  episode: '时间线',
  entity: '实体'
}

export const NODE_TYPE_ORDER: MemoryGraphNodeType[] = [
  'memory',
  'episode',
  'entity',
  'subcategory',
  'domain'
]

export function domainColor(
  domain: MemoryDomainId | null | undefined,
  dark = true
): string {
  const table = dark ? DOMAIN_COLOR_DARK : DOMAIN_COLOR_LIGHT
  return table[domain ?? 'unclassified'] ?? table.unclassified
}

/** 世界坐标下的节点命中与布局半径（视觉绘制采用光学星芒而非实心大圆饼） */
export function nodeRadius(node: MemoryGraphNode): number {
  switch (node.type) {
    case 'domain':
      return 18
    case 'subcategory':
      return 10.5
    case 'memory': {
      const base = node.kind === 'core' ? 7.2 : 4.2
      return base + Math.min(3.0, Math.max(0, node.weight - 1) * 1.1)
    }
    case 'episode':
      return 6.4
    case 'entity':
      return 6.8
  }
}

export function nodeColor(node: MemoryGraphNode, dark = true): string {
  if (
    node.type === 'memory' ||
    node.type === 'subcategory' ||
    node.type === 'domain'
  ) {
    return domainColor(node.domain, dark)
  }
  return (dark ? NODE_COLOR_DARK : NODE_COLOR_LIGHT)[node.type]
}

export function nodeCollideRadius(node: MemoryGraphNode): number {
  return (
    nodeRadius(node) +
    (node.type === 'domain' ? 28 : node.type === 'subcategory' ? 16 : 6)
  )
}

export function nodeTypeLabel(type: MemoryGraphNodeType): string {
  return NODE_TYPE_LABEL[type]
}
