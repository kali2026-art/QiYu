import type {
  MemoryGraphEdgeType,
  MemoryGraphNode,
  MemoryGraphNodeType
} from '@shared/memory-graph'
import type { MemoryDomainId } from '@shared/memory-taxonomy'

/** 领域配色：深空星海下的高辨识度宝石星团色系 */
export const DOMAIN_COLOR: Record<string, string> = {
  identity: '#f79c5c',     // 鎏金琥珀
  social: '#f4789c',       // 星云绯樱
  daily: '#4ad6ad',        // 流萤翠玉
  pursuits: '#f5c75a',     // 晨星曜金
  inner: '#b18cf8',        // 幻夜紫晶
  temporal: '#5cc4f8',     // 极光冰蓝
  unclassified: '#9fb1ca'  // 星尘银灰
}

export const NODE_COLOR: Record<MemoryGraphNodeType, string> = {
  domain: '#f6b36b',
  subcategory: '#8ab4e8',
  memory: '#52d6ae',
  episode: '#62c5f8',
  entity: '#b794f6'
}

export const EDGE_COLOR: Record<MemoryGraphEdgeType, string> = {
  hierarchy: 'rgba(156, 184, 228, 0.22)',
  derived: 'rgba(246, 174, 102, 0.52)',
  timeline: 'rgba(96, 198, 248, 0.46)',
  relation: 'rgba(181, 144, 248, 0.46)',
  mention: 'rgba(78, 216, 175, 0.40)'
}

export const EDGE_LABEL: Record<MemoryGraphEdgeType, string> = {
  hierarchy: '层级',
  derived: '整合自',
  timeline: '时间线',
  relation: '实体关系',
  mention: '提及'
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

export function domainColor(domain: MemoryDomainId | null | undefined): string {
  return DOMAIN_COLOR[domain ?? 'unclassified'] ?? DOMAIN_COLOR.unclassified
}

/** 世界坐标下的节点半径；同一函数同时用于绘制、碰撞力与命中测试 */
export function nodeRadius(node: MemoryGraphNode): number {
  switch (node.type) {
    case 'domain':
      return 21
    case 'subcategory':
      return 13
    case 'memory': {
      const base = node.kind === 'core' ? 8.8 : 6.2
      return base + Math.min(4, Math.max(0, node.weight - 1) * 1.6)
    }
    case 'episode':
      return 7.8
    case 'entity':
      return 7.2
  }
}

export function nodeColor(node: MemoryGraphNode): string {
  if (node.type === 'memory' || node.type === 'subcategory' || node.type === 'domain') {
    return domainColor(node.domain)
  }
  return NODE_COLOR[node.type]
}

/** 力导向碰撞半径：在可视半径上留一点呼吸空间 */
export function nodeCollideRadius(node: MemoryGraphNode): number {
  return nodeRadius(node) + (node.type === 'domain' ? 26 : node.type === 'subcategory' ? 16 : 5)
}

export function nodeTypeLabel(type: MemoryGraphNodeType): string {
  return NODE_TYPE_LABEL[type]
}
