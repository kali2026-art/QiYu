import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  MemoryGraphDataset,
  MemoryGraphEdgeType,
  MemoryGraphNode,
  MemoryGraphNodeType
} from '@shared/memory-graph'
import { memoryItemIdFromNodeId } from '@shared/memory-graph'
import { projectRetention } from '@shared/memory'
import type {
  MemoryAddInput,
  MemoryItemInput
} from '@shared/types'
import type {
  MemoryDomainId,
  MemorySubcategoryId
} from '@shared/memory-taxonomy'
import {
  MEMORY_DOMAINS,
  UNCATEGORIZED_LABEL
} from '@shared/memory-taxonomy'
import {
  buildDemoMemoryGraph,
  DEMO_GRAPH_LABEL
} from '../../lib/memory-graph-demo'
import GlassSelect from '../GlassSelect'
import type { GlassSelectOption } from '../GlassSelect'
import {
  CloseIcon,
  GraphNodesIcon,
  PlusIcon,
  RefreshIcon,
  SlidersSettingsIcon
} from '../Icons'
import AddMemoryDialog from './AddMemoryDialog'
import { buildAssociation } from './association'
import { GraphCanvas } from './GraphCanvas'
import type { GraphCanvasHandle } from './GraphCanvas'
import NodeDetailsPanel from './NodeDetailsPanel'
import {
  DEFAULT_GRAPH_FILTER,
  TIME_RANGE_LABEL,
  filterGraph,
  isGraphFilterActive
} from './filter'
import type {
  GraphDomainFilter,
  GraphFilterState,
  GraphTimeRange
} from './filter'
import { personaClusterLayout, startForceLayout } from './layout'
import type { GraphLayoutMode, GraphPositions } from './layout'
import {
  EDGE_COLOR_DARK,
  EDGE_COLOR_LIGHT,
  EDGE_LABEL,
  NODE_COLOR_DARK,
  NODE_COLOR_LIGHT,
  NODE_TYPE_LABEL,
  NODE_TYPE_ORDER
} from './style'
import type { GraphThemeMode } from './theme'

export interface MemoryGraphViewProps {
  onClose: () => void
  onOpenConversation?: (conversationId: string) => void
}

const EMPTY_SET = new Set<string>()
const SIM_MAX_DAYS = 720
const SIM_DAYS_PER_SEC = 45

const DOMAIN_OPTIONS: GlassSelectOption[] = [
  { value: '', label: '全部领域' },
  ...MEMORY_DOMAINS.map((domain) => ({
    value: domain.id,
    label: domain.label
  })),
  { value: 'unclassified', label: UNCATEGORIZED_LABEL }
]

const RANGE_OPTIONS: GlassSelectOption[] = (
  Object.keys(TIME_RANGE_LABEL) as GraphTimeRange[]
).map((value) => ({ value, label: TIME_RANGE_LABEL[value] }))

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function ToolbarButton({
  label,
  title,
  onClick,
  disabled = false,
  active = false,
  accent = false
}: {
  label: React.ReactNode
  title: string
  onClick: () => void
  disabled?: boolean
  active?: boolean
  accent?: boolean
}): JSX.Element {
  return (
    <button
      type="button"
      aria-label={title}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={`interactive inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors duration-150 disabled:opacity-40 ${
        accent
          ? 'btn-accent'
          : active
            ? 'border border-accent bg-accent-soft text-accent-deep'
            : 'glass-field text-ink-secondary hover:text-ink'
      }`}
    >
      {label}
    </button>
  )
}

const GRAPH_THEME_STORAGE_KEY = 'qiyu:graph-theme-v2'

function readSavedGraphTheme(): GraphThemeMode {
  try {
    const saved = window.localStorage?.getItem(GRAPH_THEME_STORAGE_KEY)
    return saved === 'glass' ? 'glass' : 'starsea'
  } catch {
    return 'starsea'
  }
}

export default function MemoryGraphView({
  onClose,
  onOpenConversation
}: MemoryGraphViewProps): JSX.Element {
  const [themeMode, setThemeMode] = useState<GraphThemeMode>(readSavedGraphTheme)
  const [demo, setDemo] = useState(false)
  const [dataset, setDataset] = useState<MemoryGraphDataset | null>(null)
  const [pending, setPending] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [filter, setFilter] = useState<GraphFilterState>(DEFAULT_GRAPH_FILTER)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [layoutMode, setLayoutMode] = useState<GraphLayoutMode>('cluster')
  const [userPositions, setUserPositions] = useState<GraphPositions>(new Map())
  const [forceState, setForceState] = useState<{
    key: string
    positions: GraphPositions
  } | null>(null)
  const [layoutBusy, setLayoutBusy] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [simDays, setSimDays] = useState(0)
  const [playing, setPlaying] = useState(false)

  const canvasRef = useRef<GraphCanvasHandle | null>(null)
  const simDaysRef = useRef(0)
  simDaysRef.current = simDays

  const demoRef = useRef(demo)
  demoRef.current = demo

  useEffect(() => {
    setLoadError(null)
    setPending(true)
    let active = true

    const task = demo
      ? Promise.resolve(buildDemoMemoryGraph())
      : window.api.getMemoryGraph()

    task
      .then((next) => {
        if (!active) return
        setDataset(next)
        setPending(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(errorText(error))
        setPending(false)
      })

    return () => {
      active = false
    }
  }, [demo, reloadKey])

  useEffect(() => {
    return window.api.onMemoryUpdated(() => {
      if (demoRef.current) return
      setReloadKey((value) => value + 1)
    })
  }, [])

  const nodeById = useMemo(
    () => new Map((dataset?.nodes ?? []).map((node) => [node.id, node])),
    [dataset]
  )

  const filtered = useMemo(
    () => (dataset ? filterGraph(dataset, filter) : null),
    [dataset, filter]
  )

  const visibleNodeIds = filtered?.visibleNodeIds ?? EMPTY_SET
  const visibleEdgeIds = filtered?.visibleEdgeIds ?? EMPTY_SET
  const matchedIds = filtered?.matchedIds ?? EMPTY_SET

  const basePositions = useMemo(
    () => (dataset ? personaClusterLayout(dataset.nodes) : new Map()),
    [dataset]
  )

  const topologyKey = useMemo(
    () =>
      JSON.stringify([
        dataset?.nodes.map((node) => [
          node.id,
          node.type,
          node.personaId,
          node.domain,
          node.subcategory
        ]),
        dataset?.edges.map((edge) => [
          edge.id,
          edge.source,
          edge.target,
          edge.type
        ])
      ]),
    [dataset]
  )
  const structureKey = `${demo ? 'demo' : 'real'}:${layoutMode}:${topologyKey}`

  const basePositionsRef = useRef(basePositions)
  basePositionsRef.current = basePositions
  const datasetRef = useRef(dataset)
  datasetRef.current = dataset

  useEffect(() => {
    if (layoutMode !== 'force') {
      setLayoutBusy(false)
      return
    }
    const current = datasetRef.current
    if (!current || current.nodes.length === 0) {
      setLayoutBusy(false)
      return
    }

    let active = true
    setLayoutBusy(true)
    const cancel = startForceLayout({
      nodes: current.nodes,
      edges: current.edges,
      initial: basePositionsRef.current,
      onTick: (positions) => {
        if (!active) return
        setForceState({ key: structureKey, positions })
      },
      onDone: () => {
        if (active) setLayoutBusy(false)
      }
    })

    return () => {
      active = false
      cancel()
      setLayoutBusy(false)
    }
  }, [structureKey, layoutMode])

  const layoutPositions =
    layoutMode === 'force' && forceState && forceState.key === structureKey
      ? forceState.positions
      : basePositions

  const forceBusyRef = useRef(false)
  useEffect(() => {
    if (forceBusyRef.current && !layoutBusy) {
      const timer = window.setTimeout(() => canvasRef.current?.fit(), 160)
      return () => window.clearTimeout(timer)
    }
    forceBusyRef.current = layoutBusy
    return undefined
  }, [layoutBusy])

  const positions = useMemo(() => {
    if (userPositions.size === 0) return layoutPositions
    const next = new Map(layoutPositions)
    for (const [id, point] of userPositions) {
      if (next.has(id)) next.set(id, point)
    }
    return next
  }, [layoutPositions, userPositions])

  useEffect(() => {
    setUserPositions(new Map())
    setSelectedId((current) =>
      current && nodeById.has(current) ? current : null
    )
    simDaysRef.current = 0
    setSimDays(0)
    setPlaying(false)
  }, [nodeById])

  useEffect(() => {
    setUserPositions(new Map())
  }, [layoutMode])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number): void => {
      const delta = Math.min(0.25, (now - last) / 1000)
      last = now
      const next = Math.min(
        SIM_MAX_DAYS,
        simDaysRef.current + delta * SIM_DAYS_PER_SEC
      )
      simDaysRef.current = next
      setSimDays(next)
      if (next >= SIM_MAX_DAYS) {
        setPlaying(false)
        return
      }
      raf = window.requestAnimationFrame(tick)
    }
    raf = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(raf)
  }, [playing])

  useEffect(() => {
    if (!selectedId) return
    if (!nodeById.has(selectedId)) {
      setSelectedId(null)
      return
    }
    if (!visibleNodeIds.has(selectedId)) setSelectedId(null)
  }, [selectedId, nodeById, visibleNodeIds])

  const selectedNode = selectedId ? nodeById.get(selectedId) ?? null : null

  const association = useMemo(
    () =>
      dataset
        ? buildAssociation(
            dataset.nodes,
            dataset.edges,
            selectedId,
            visibleNodeIds,
            visibleEdgeIds
          )
        : null,
    [dataset, selectedId, visibleNodeIds, visibleEdgeIds]
  )

  const filterKey = [
    filter.query.trim().toLowerCase(),
    filter.types.join(','),
    filter.onlyEnabled ? 'enabled' : 'all',
    filter.range,
    filter.domain ?? '',
    filter.subcategory ?? '',
    filter.persona ?? ''
  ].join('|')
  const dataKey = `${structureKey}:${filterKey}`

  const updateFilter = useCallback((patch: Partial<GraphFilterState>) => {
    setFilter((prev) => ({ ...prev, ...patch }))
  }, [])

  const personaOptions = useMemo((): GlassSelectOption[] => {
    const totals = new Map<string, { name: string; count: number }>()
    for (const scope of dataset?.scopes ?? []) {
      const key = scope.personaId ?? 'none'
      const current = totals.get(key)
      if (current) {
        current.count += scope.memoryCount
      } else {
        totals.set(key, {
          name: scope.personaName,
          count: scope.memoryCount
        })
      }
    }
    const options: GlassSelectOption[] = [{ value: '', label: '全部人格' }]
    return options.concat(
      [...totals.entries()]
        .sort((a, b) => b[1].count - a[1].count)
        .map(([value, meta]) => ({
          value,
          label: `${meta.name} · ${meta.count}`
        }))
    )
  }, [dataset])

  const subcategoryOptions = useMemo((): GlassSelectOption[] => {
    const options: GlassSelectOption[] = [{ value: '', label: '全部子类' }]
    if (filter.domain === 'unclassified') return options
    for (const domain of MEMORY_DOMAINS) {
      if (filter.domain && domain.id !== filter.domain) continue
      for (const sub of domain.subcategories) {
        options.push({
          value: sub.id,
          label: `${domain.label} · ${sub.label}`,
          group: filter.domain ? undefined : domain.label
        })
      }
    }
    return options
  }, [filter.domain])

  const handleSelect = useCallback((node: MemoryGraphNode | null) => {
    setSelectedId(node ? node.id : null)
  }, [])

  const handleBackgroundClick = useCallback(() => {
    setSelectedId(null)
  }, [])

  const handleTogglePlaying = useCallback(() => {
    if (playing) {
      setPlaying(false)
      return
    }
    if (simDaysRef.current >= SIM_MAX_DAYS) {
      simDaysRef.current = 0
      setSimDays(0)
    }
    setPlaying(true)
  }, [playing])

  const handleSimChange = useCallback((days: number) => {
    setPlaying(false)
    simDaysRef.current = days
    setSimDays(days)
  }, [])

  const handleResetSim = useCallback(() => {
    setPlaying(false)
    simDaysRef.current = 0
    setSimDays(0)
  }, [])

  const handleNodeMove = useCallback(
    (nodeId: string, x: number, y: number, z: number) => {
      setUserPositions((prev) => {
        const next = new Map(prev)
        next.set(nodeId, { x, y, z })
        return next
      })
    },
    []
  )

  const memoryItemIdOf = useCallback((node: MemoryGraphNode): string | null => {
    if (!node.conversationId) return null
    return memoryItemIdFromNodeId(
      node.conversationId,
      node.personaId,
      node.id
    )
  }, [])

  const handleSaveMemory = useCallback(
    async (
      node: MemoryGraphNode,
      patch: MemoryItemInput
    ): Promise<string | null> => {
      if (demoRef.current) return '演示数据不可编辑'
      const itemId = memoryItemIdOf(node)
      if (!itemId || !node.conversationId) return '无法定位这条记忆'
      try {
        const result = await window.api.updateMemory({
          conversationId: node.conversationId,
          personaId: node.personaId,
          item: { ...patch, id: itemId }
        })
        if (!result.ok) return result.message ?? '保存失败'
        setReloadKey((value) => value + 1)
        return null
      } catch (error) {
        return errorText(error)
      }
    },
    [memoryItemIdOf]
  )

  const handleUpdateRelations = useCallback(
    async (
      node: MemoryGraphNode,
      derivedFrom: string[]
    ): Promise<string | null> => {
      if (demoRef.current) return '演示数据不可编辑'
      const itemId = memoryItemIdOf(node)
      if (!itemId || !node.conversationId) return '无法定位这条记忆'
      try {
        const result = await window.api.updateMemory({
          conversationId: node.conversationId,
          personaId: node.personaId,
          item: {
            id: itemId,
            kind: node.kind ?? 'detail',
            content: node.content ?? node.label,
            enabled: node.enabled,
            derivedFrom
          }
        })
        if (!result.ok) return result.message ?? '更新关联失败'
        setReloadKey((value) => value + 1)
        return null
      } catch (error) {
        return errorText(error)
      }
    },
    [memoryItemIdOf]
  )

  const handleDelete = useCallback(
    async (node: MemoryGraphNode): Promise<string | null> => {
      if (demoRef.current) return '演示数据不可编辑'
      const itemId = memoryItemIdOf(node)
      if (!itemId || !node.conversationId) return '无法定位这条记忆'
      try {
        await window.api.deleteMemory({
          conversationId: node.conversationId,
          personaId: node.personaId,
          id: itemId
        })
        setSelectedId((current) => (current === node.id ? null : current))
        setReloadKey((value) => value + 1)
        return null
      } catch (error) {
        return errorText(error)
      }
    },
    [memoryItemIdOf]
  )

  const handleAddMemory = useCallback(
    async (input: MemoryAddInput): Promise<string | null> => {
      if (demoRef.current) return '演示数据不可编辑'
      try {
        const result = await window.api.addMemory(input)
        if (!result.ok) return result.message ?? '新增记忆失败'
        setReloadKey((value) => value + 1)
        return null
      } catch (error) {
        return errorText(error)
      }
    },
    []
  )

  const handleFocus = useCallback((nodeId: string) => {
    canvasRef.current?.focusNode(nodeId)
  }, [])

  const filterActive = isGraphFilterActive(filter)
  const advancedFilterActive = Boolean(
    filter.persona ||
      filter.domain ||
      filter.subcategory ||
      filter.range !== 'all' ||
      filter.onlyEnabled ||
      filter.types.length !== DEFAULT_GRAPH_FILTER.types.length
  )
  const stats = dataset?.stats
  const hiddenCount = filtered?.hiddenNodeCount ?? 0

  const simReadout = useMemo(() => {
    if (!dataset || simDays <= 0) return null
    let baseSum = 0
    let projectedSum = 0
    for (const node of dataset.nodes) {
      if (node.type !== 'memory' || node.kind === 'core') continue
      if (!visibleNodeIds.has(node.id)) continue
      const base = node.detailRetention
      if (typeof base !== 'number' || base <= 0) continue
      baseSum += base
      projectedSum += projectRetention(base, simDays)
    }
    if (baseSum <= 0) return null
    return Math.round((projectedSum / baseSum) * 100)
  }, [dataset, simDays, visibleNodeIds])

  const handleChangeThemeMode = useCallback((mode: GraphThemeMode) => {
    setThemeMode(mode)
    try {
      window.localStorage?.setItem(GRAPH_THEME_STORAGE_KEY, mode)
    } catch {
      // ignore storage write failures
    }
  }, [])

  const starsea = themeMode === 'starsea'
  const nodeColorPalette = starsea ? NODE_COLOR_DARK : NODE_COLOR_LIGHT
  const edgeColorPalette = starsea ? EDGE_COLOR_DARK : EDGE_COLOR_LIGHT

  return (
    <div
      data-graph-theme={themeMode}
      className={`graph-stage animate-fade-in relative h-full min-h-0 w-full overflow-hidden ${
        starsea ? 'graph-theme-starsea' : ''
      }`}
    >
      {/* 100% 全画幅星盘画布 */}
      <GraphCanvas
        ref={canvasRef}
        nodes={dataset?.nodes ?? []}
        edges={dataset?.edges ?? []}
        positions={positions}
        visibleNodeIds={visibleNodeIds}
        visibleEdgeIds={visibleEdgeIds}
        matchedIds={matchedIds}
        selectedId={selectedId}
        pulse={association}
        simDays={simDays}
        layoutMode={layoutMode}
        themeMode={themeMode}
        dataKey={dataKey}
        onSelect={handleSelect}
        onNodeMove={handleNodeMove}
        onBackgroundClick={handleBackgroundClick}
      />

      {/* 左上角无框天文星图题跋与行内观测铭牌：零边框遮挡，尽显深空呼吸感 */}
      <div className="graph-editorial-head pointer-events-none absolute left-4 top-3.5 z-10 max-w-[240px]">
        <div className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent)]"
          >
            <GraphNodesIcon width={11} height={11} />
          </span>
          <h2 className="serif shrink-0 text-[16px] font-semibold tracking-[0.06em] text-ink">
            栖语 · 记忆星图
          </h2>
        </div>

        {stats && (
          <div className="graph-map-stats mt-1 text-[10.5px] leading-[1.45] text-ink-secondary">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="graph-eyebrow">图谱概览</span>
              {demo ? (
                <span className="rounded-full border border-line-strong bg-accent-soft px-1.5 py-px text-[9.5px] font-medium tracking-wide text-accent-deep">
                  {DEMO_GRAPH_LABEL}
                </span>
              ) : (
                <span className="text-[9px] tracking-[0.22em] text-ink-tertiary opacity-65">
                  CELESTIAL ATLAS
                </span>
              )}
              {pending && dataset && (
                <span className="text-[10px] text-ink-tertiary">刷新中…</span>
              )}
              {layoutBusy && (
                <span className="text-[10px] font-medium text-accent">
                  布局计算中…
                </span>
              )}
            </div>
            <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
              <span>
                <strong className="text-[12.5px]">{stats.nodeCount}</strong>{' '}
                <span className="text-[10px] text-ink-tertiary">星辰</span>
              </span>
              <span className="text-ink-tertiary opacity-40">/</span>
              <span>
                <strong className="text-[12.5px]">{stats.edgeCount}</strong>{' '}
                <span className="text-[10px] text-ink-tertiary">脉络</span>
              </span>
              <span className="text-ink-tertiary opacity-40">·</span>
              <span className="text-[10px]">
                记忆 {stats.memoryCount}
                <span className="text-ink-tertiary">
                  （核心 {stats.coreCount} / 细节 {stats.detailCount}）
                </span>
              </span>
            </p>
            <p className="text-[9.5px] tracking-wide text-ink-tertiary">
              时间线 {stats.episodeCount} · 实体 {stats.entityCount} · 关系{' '}
              {stats.tripleCount}
              {filterActive && (
                <span className="ml-1.5 rounded-full border border-line-strong bg-accent-soft px-1.5 py-0.5 font-medium text-accent-deep">
                  可见 {visibleNodeIds.size} · 隐藏 {hiddenCount}
                </span>
              )}
            </p>
          </div>
        )}
      </div>

      {/* 右上角一体式悬浮琉璃指令舱 */}
      <header className="pointer-events-none absolute right-3.5 top-3 z-20 flex max-w-[calc(100%-24px)] flex-wrap items-center justify-end gap-1">
        <div className="graph-hud-capsule pointer-events-auto flex flex-wrap items-center gap-1 rounded-full px-1.5 py-1">
          <input
            type="search"
            aria-label="搜索记忆"
            value={filter.query}
            onChange={(event) => updateFilter({ query: event.target.value })}
            placeholder="检索星辰…"
            className="glass-sunken h-7 w-24 rounded-full px-2.5 text-[11.5px] outline-none transition-all duration-200 focus:w-36"
          />

          <button
            type="button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((prev) => !prev)}
            className={`interactive inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-medium ${
              filtersOpen || advancedFilterActive
                ? 'border border-accent bg-accent-soft text-accent-deep'
                : 'glass-field text-ink-secondary hover:text-ink'
            }`}
          >
            <SlidersSettingsIcon width={12} height={12} />
            <span>筛选</span>
            {advancedFilterActive && (
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            )}
          </button>

          {filterActive && (
            <button
              type="button"
              onClick={() => setFilter(DEFAULT_GRAPH_FILTER)}
              className="interactive shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-deep hover:underline"
            >
              清除筛选
            </button>
          )}

          <div className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--border-strong)]" />

          <div
            role="group"
            aria-label="图谱视觉主题"
            className="glass-sunken flex items-center gap-0.5 rounded-full p-0.5"
          >
            {(['starsea', 'glass'] as GraphThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-label={mode === 'glass' ? '透景琉璃主题' : '深空星海主题'}
                title={
                  mode === 'glass'
                    ? '透景琉璃：跟随全局壁纸与素瓷主题'
                    : '深空星海：高定天文星云与浑天仪主题'
                }
                aria-pressed={themeMode === mode}
                onClick={() => handleChangeThemeMode(mode)}
                className={`interactive rounded-full px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                  themeMode === mode
                    ? 'bg-[var(--surface-raised)] text-accent-deep shadow-sm'
                    : 'text-ink-tertiary hover:text-ink'
                }`}
              >
                {mode === 'glass' ? '透景' : '星海'}
              </button>
            ))}
          </div>

          <div className="glass-sunken flex items-center gap-0.5 rounded-full p-0.5">
            {(['cluster', 'force'] as GraphLayoutMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-label={mode === 'cluster' ? '人格棱体布局' : '力导向布局'}
                aria-pressed={layoutMode === mode}
                onClick={() => setLayoutMode(mode)}
                className={`interactive rounded-full px-2 py-1 text-[11px] font-medium transition-colors duration-150 ${
                  layoutMode === mode
                    ? 'bg-[var(--surface-raised)] text-accent-deep shadow-sm'
                    : 'text-ink-tertiary hover:text-ink'
                }`}
              >
                {mode === 'cluster' ? '星图' : '力导向'}
              </button>
            ))}
          </div>

          <ToolbarButton
            accent
            label={
              <>
                <PlusIcon width={12} height={12} strokeWidth={2.2} />
                <span>新增记忆</span>
              </>
            }
            title="新增记忆"
            disabled={demo || pending || !dataset}
            onClick={() => setAddOpen(true)}
          />
          <ToolbarButton
            label={demo ? '退出演示' : '千星演示'}
            title={demo ? '退出演示数据' : '加载 1000+ 节点的演示数据'}
            active={demo}
            onClick={() => {
              setSelectedId(null)
              setAddOpen(false)
              setDataset(null)
              setDemo((value) => !value)
            }}
          />
          <ToolbarButton
            label={<RefreshIcon width={12.5} height={12.5} />}
            title="重新加载图谱"
            onClick={() => setReloadKey((value) => value + 1)}
          />
          <button
            type="button"
            aria-label="关闭记忆图谱"
            title="关闭记忆图谱"
            onClick={onClose}
            className="glass-field interactive inline-flex h-7 w-7 items-center justify-center rounded-full text-xs text-ink-secondary hover:text-ink"
          >
            <CloseIcon width={13} height={13} />
          </button>
        </div>
      </header>

      {/* 按需展开的悬浮高级筛选抽屉：自右上指令舱下方优雅垂落 */}
      {filtersOpen && (
        <div
          aria-label="筛选条件"
          className="graph-hud-capsule animate-pop-in absolute right-4 top-14 z-20 flex max-w-[calc(100%-32px)] flex-wrap items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs"
        >
          <GlassSelect
            ariaLabel="按人格筛选"
            value={filter.persona ?? ''}
            onChange={(value) => updateFilter({ persona: value || null })}
            options={personaOptions}
            size="xs"
          />
          <GlassSelect
            ariaLabel="按领域筛选"
            value={filter.domain ?? ''}
            onChange={(value) =>
              updateFilter({
                domain: (value as GraphDomainFilter) || null,
                subcategory: null
              })
            }
            options={DOMAIN_OPTIONS}
            size="xs"
          />
          <GlassSelect
            ariaLabel="按子类筛选"
            value={filter.subcategory ?? ''}
            onChange={(value) =>
              updateFilter({
                subcategory: (value as MemorySubcategoryId) || null
              })
            }
            options={subcategoryOptions}
            size="xs"
            disabled={filter.domain === 'unclassified'}
          />
          <GlassSelect
            ariaLabel="按时间范围筛选"
            value={filter.range}
            onChange={(value) =>
              updateFilter({ range: value as GraphTimeRange })
            }
            options={RANGE_OPTIONS}
            size="xs"
          />

          <div
            role="group"
            aria-label="节点类型筛选"
            className="glass-sunken flex items-center gap-0.5 rounded-full p-0.5"
          >
            {NODE_TYPE_ORDER.map((type) => {
              const checked = filter.types.includes(type)
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => {
                    const next: MemoryGraphNodeType[] = checked
                      ? filter.types.filter((item) => item !== type)
                      : [...filter.types, type]
                    updateFilter({ types: next })
                  }}
                  className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] transition-colors ${
                    checked
                      ? 'bg-[var(--surface-raised)] font-medium text-ink shadow-sm'
                      : 'text-ink-tertiary hover:text-ink-secondary'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: nodeColorPalette[type],
                      opacity: checked ? 1 : 0.35
                    }}
                  />
                  {NODE_TYPE_LABEL[type]}
                </button>
              )
            })}
          </div>

          <label className="flex cursor-pointer select-none items-center gap-1.5 px-1 text-[11px] text-ink-secondary">
            <input
              type="checkbox"
              className="glass-check"
              checked={filter.onlyEnabled}
              onChange={(event) =>
                updateFilter({ onlyEnabled: event.target.checked })
              }
            />
            仅启用
          </label>
        </div>
      )}

      {/* 加载错误横幅 */}
      {loadError && (
        <div
          role="alert"
          className="glass-strong absolute left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-danger px-3.5 py-1.5 text-xs text-danger"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="font-medium underline"
          >
            重试
          </button>
        </div>
      )}

      {/* 底部居中一体式悬浮星盘坞站：融合时光流速、镜头控制与向上展开图例，释放四角整片深空 */}
      <div className="graph-dock graph-hud-capsule absolute bottom-4 left-1/2 z-10 flex max-w-[calc(100%-32px)] -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1.5">
        {/* 时光推演 */}
        <div
          title="时间流速：向后推演，细节记忆逐渐变淡，核心记忆恒久常亮"
          className="flex items-center gap-2"
        >
          <button
            type="button"
            aria-label={playing ? '暂停时间' : '播放时间'}
            title={playing ? '暂停时间' : '播放时间'}
            onClick={handleTogglePlaying}
            className="glass-field interactive flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] text-accent hover:text-accent-deep"
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <input
            type="range"
            min={0}
            max={SIM_MAX_DAYS}
            step={1}
            value={Math.round(simDays)}
            aria-label="模拟时间（天）"
            onChange={(event) => handleSimChange(Number(event.target.value))}
            className="glass-range w-28 sm:w-36"
          />
          <span className="min-w-[3.25rem] shrink-0 text-right text-[11px] font-medium tabular-nums text-accent-deep">
            {simDays > 0 ? `+${Math.round(simDays)} 天` : '此刻'}
          </span>
          {simReadout !== null && (
            <span
              title="细节记忆微光留存率"
              className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-accent-deep"
            >
              留存 {simReadout}%
            </span>
          )}
          <button
            type="button"
            aria-label="重置时间"
            title="重置时间"
            onClick={handleResetSim}
            disabled={simDays === 0 && !playing}
            className="glass-field interactive flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs text-ink-secondary hover:text-ink disabled:opacity-30"
          >
            ↺
          </button>
        </div>

        <div className="h-3.5 w-px shrink-0 bg-[var(--border-strong)]" />

        {/* 镜头控制 */}
        <div className="graph-navigation flex items-center gap-1">
          <button
            type="button"
            aria-label="适应视图"
            title="适应视图"
            onClick={() => canvasRef.current?.fit()}
            className="glass-field interactive flex h-6 w-6 items-center justify-center rounded-full text-xs text-ink-secondary hover:text-ink"
          >
            ⤢
          </button>
          <button
            type="button"
            aria-label="复位 3D 视角"
            title="复位 3D 视角"
            onClick={() => canvasRef.current?.resetTilt()}
            className="glass-field interactive flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-ink-secondary hover:text-ink"
          >
            3D
          </button>
          <button
            type="button"
            aria-label="放大"
            title="放大"
            onClick={() => canvasRef.current?.zoomIn()}
            className="glass-field interactive flex h-6 w-6 items-center justify-center rounded-full text-xs text-ink-secondary hover:text-ink"
          >
            ＋
          </button>
          <button
            type="button"
            aria-label="缩小"
            title="缩小"
            onClick={() => canvasRef.current?.zoomOut()}
            className="glass-field interactive flex h-6 w-6 items-center justify-center rounded-full text-xs text-ink-secondary hover:text-ink"
          >
            －
          </button>
        </div>

        <div className="h-3.5 w-px shrink-0 bg-[var(--border-strong)]" />

        {/* 向上浮现的微缩星图图例 */}
        <details className="graph-legend relative shrink-0">
          <summary className="cursor-pointer select-none whitespace-nowrap px-1.5 text-[11px] font-medium text-ink-secondary hover:text-ink">
            图例
          </summary>
          <div className="graph-hud-capsule absolute bottom-10 right-0 z-30 w-64 rounded-2xl p-3 text-[11px] leading-5 text-ink-tertiary">
            <p className="mb-1 text-[10px] font-medium tracking-wide text-ink-secondary">
              天体层级
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {NODE_TYPE_ORDER.map((type) => (
                <span key={type} className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className={`inline-block h-1.5 w-1.5 ${
                      type === 'episode'
                        ? 'rotate-45 rounded-[1px]'
                        : type === 'entity'
                          ? 'rounded-[2px]'
                          : 'rounded-full'
                    }`}
                    style={{ backgroundColor: nodeColorPalette[type] }}
                  />
                  {NODE_TYPE_LABEL[type]}
                </span>
              ))}
            </div>
            <p className="mb-1 mt-2 border-t border-line pt-1.5 text-[10px] font-medium tracking-wide text-ink-secondary">
              星轨脉络
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              {(Object.keys(EDGE_LABEL) as MemoryGraphEdgeType[]).map((type) => (
                <span key={type} className="flex items-center gap-1">
                  <span
                    aria-hidden="true"
                    className="inline-block h-[1.5px] w-3.5 rounded"
                    style={{ background: edgeColorPalette[type] }}
                  />
                  {EDGE_LABEL[type]}
                </span>
              ))}
            </div>
            <p className="mt-2 border-t border-line pt-1.5 text-[10px] text-ink-tertiary">
              左键平移 · 右键或 Shift 3D 旋转 · 滚轮缩放 · 双击聚焦
            </p>
          </div>
        </details>
      </div>

      {/* 状态空态提示浮卡 */}
      {!dataset && pending && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="graph-hud-capsule rounded-full px-5 py-2.5 text-xs tracking-wide text-ink-secondary">
            正在校准深空记忆星盘…
          </p>
        </div>
      )}

      {dataset && dataset.stats.nodeCount === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
          <div className="graph-hud-capsule pointer-events-auto max-w-sm rounded-3xl px-7 py-6 text-center text-sm text-ink-secondary">
            <p className="graph-eyebrow mb-1.5">CELESTIAL MEMORY ATLAS</p>
            <p className="serif text-base font-medium text-ink">
              还没有可展示的记忆。
            </p>
            <p className="mt-1.5 text-xs leading-5 text-ink-tertiary">
              在对话中自然沉淀长期印记，或立即点亮千星旋臂星系预览。
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null)
                  setAddOpen(false)
                  setDataset(null)
                  setDemo(true)
                }}
                className="btn-accent interactive rounded-full px-4 py-1.5 text-xs font-medium"
              >
                预览千星星系
              </button>
            </div>
          </div>
        </div>
      )}

      {dataset &&
        dataset.stats.nodeCount > 0 &&
        visibleNodeIds.size === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6">
            <div className="graph-hud-capsule pointer-events-auto max-w-sm rounded-3xl px-6 py-5 text-center text-sm text-ink-secondary">
              <p className="serif font-medium text-ink">
                没有符合筛选条件的记忆。
              </p>
              <button
                type="button"
                onClick={() => setFilter(DEFAULT_GRAPH_FILTER)}
                className="interactive mt-2.5 rounded-full bg-accent-soft px-3.5 py-1 text-xs font-medium text-accent-deep hover:underline"
              >
                清空条件重试
              </button>
            </div>
          </div>
        )}

      {/* 右侧悬浮磨砂琉璃节点详情卡 */}
      {dataset && selectedNode && (
        <NodeDetailsPanel
          node={selectedNode}
          dataset={dataset}
          association={association}
          simDays={simDays}
          readOnly={demo}
          onClose={() => setSelectedId(null)}
          onSelect={(nodeId) => setSelectedId(nodeId)}
          onFocus={handleFocus}
          onSave={handleSaveMemory}
          onUpdateRelations={handleUpdateRelations}
          onDelete={handleDelete}
          onOpenConversation={onOpenConversation}
        />
      )}

      <AddMemoryDialog
        open={addOpen && !demo}
        scopes={dataset?.scopes ?? []}
        defaultScopeId={selectedNode?.scopeId ?? dataset?.scopes[0]?.id ?? null}
        starsea={starsea}
        onClose={() => setAddOpen(false)}
        onSubmit={handleAddMemory}
      />
    </div>
  )
}
