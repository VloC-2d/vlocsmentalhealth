import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { HoldToConfirmButton } from '../../components/MotionPrimitives'
import { useDiskFile } from '../../lib/useDiskFile'
import { Dihedral3DViewer } from './Dihedral3DViewer'
import { DihedralCanvas2D } from './DihedralCanvas2D'
import { DEMO_DIHEDRAL_SCENES, getDihedralSceneById } from './demoScenes'
import { parseAndValidateDihedralScene } from './dihedralGeometry'
import type {
  CadElement,
  DihedralCadTool,
  DihedralLine3D,
  DihedralPlane3D,
  DihedralPoint3D,
  DihedralScene,
  DihedralScenesFile,
  StrokeLayer,
  StrokeWeight,
} from './types'
import './dihedral-lab.css'

export interface DihedralLabViewProps {
  presetRequest?: {
    module: string
    params: Record<string, number | string | boolean>
    nonce: number
    sourceTitle?: string
  } | null
  onClearPresetBanner?: () => void
  onOpenWhiteboard?: () => void
}

type ViewMode = '2d' | '3d' | 'split'
type CameraPreset = 'isometric' | 'front' | 'top'
type BuilderKind = 'point' | 'line' | 'plane'

const EMPTY_DIHEDRAL_SCENES: DihedralScenesFile = {
  activeSceneId: 'demo-plano-punto',
  customScenes: [],
  drawingsByScene: {},
}

const DEMO_SCENE_IDS = new Set(DEMO_DIHEDRAL_SCENES.map((s) => s.id))
const MAX_HISTORY_PER_SCENE = 80

const CAD_TOOLS: ReadonlyArray<{ id: DihedralCadTool; label: string; keyHint: string }> = [
  { id: 'select', label: 'Select', keyHint: 'V' },
  { id: 'point', label: 'Point', keyHint: 'O' },
  { id: 'line', label: 'Line', keyHint: 'L' },
  { id: 'segment', label: 'Segment', keyHint: 'S' },
  { id: 'parallel', label: 'Parallel', keyHint: 'P' },
  { id: 'perpendicular', label: 'Perp', keyHint: 'T' },
  { id: 'compass', label: 'Compass', keyHint: 'C' },
  { id: 'measure', label: 'Measure', keyHint: 'M' },
  { id: 'eraser', label: 'Eraser', keyHint: 'E' },
]

const STROKE_WEIGHTS: ReadonlyArray<{ id: StrokeWeight; label: string }> = [
  { id: 'thin', label: 'Thin' },
  { id: 'medium', label: 'Medium' },
  { id: 'thick', label: 'Thick' },
]

function getDefaultViewMode(): ViewMode {
  if (typeof window !== 'undefined' && window.innerWidth < 900) {
    return '2d'
  }
  return 'split'
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable
}

function upsertCustomScene(list: DihedralScene[], nextScene: DihedralScene): DihedralScene[] {
  const idx = list.findIndex((s) => s.id === nextScene.id)
  if (idx === -1) return [...list, nextScene]
  const copy = [...list]
  copy[idx] = nextScene
  return copy
}

function ToolIcon({ id }: { id: DihedralCadTool }) {
  switch (id) {
    case 'select':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3.5 2.5L12.5 8L8.2 9.1L6.6 13.5L3.5 2.5Z" />
        </svg>
      )
    case 'point':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
          <circle cx="8" cy="8" r="2.6" fill="currentColor" stroke="none" />
          <circle cx="8" cy="8" r="5.5" strokeOpacity="0.45" />
        </svg>
      )
    case 'line':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" aria-hidden="true">
          <line x1="2" y1="14" x2="14" y2="2" />
          <path d="M2 14L2.8 11.4M14 2L11.4 2.8" strokeWidth="1.2" strokeOpacity="0.65" />
        </svg>
      )
    case 'segment':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" aria-hidden="true">
          <line x1="3.8" y1="12.2" x2="12.2" y2="3.8" />
          <circle cx="3" cy="13" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="13" cy="3" r="1.4" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'parallel':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" aria-hidden="true">
          <line x1="2.5" y1="10.5" x2="10.5" y2="2.5" />
          <line x1="5.5" y1="13.5" x2="13.5" y2="5.5" />
        </svg>
      )
    case 'perpendicular':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="2.5" y1="12.5" x2="13.5" y2="12.5" />
          <line x1="8" y1="12.5" x2="8" y2="3" />
          <path d="M8 9.5H11V12.5" strokeWidth="1.2" />
        </svg>
      )
    case 'compass':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" aria-hidden="true">
          <circle cx="8" cy="8" r="5.3" strokeDasharray="18 16" />
          <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
          <line x1="8" y1="8" x2="12.2" y2="4.8" strokeWidth="1.2" />
        </svg>
      )
    case 'measure':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="2.5" y1="8" x2="13.5" y2="8" />
          <line x1="2.5" y1="5" x2="2.5" y2="11" />
          <line x1="13.5" y1="5" x2="13.5" y2="11" />
          <line x1="8" y1="6.5" x2="8" y2="9.5" strokeWidth="1.2" />
        </svg>
      )
    case 'eraser':
      return (
        <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6.2 13L2.5 9.3L9.3 2.5L13.5 6.7L7.2 13H6.2Z" />
          <line x1="6.2" y1="13" x2="13.5" y2="13" />
          <line x1="6.2" y1="5.6" x2="10.4" y2="9.8" strokeWidth="1.2" />
        </svg>
      )
  }
}

export function DihedralLabView({
  presetRequest,
  onClearPresetBanner,
  onOpenWhiteboard,
}: DihedralLabViewProps) {
  const dihedralFile = useDiskFile<DihedralScenesFile>(
    'dihedral-scenes',
    'json',
    EMPTY_DIHEDRAL_SCENES,
  )

  const [viewMode, setViewMode] = useState<ViewMode>(getDefaultViewMode)
  const [tool, setTool] = useState<DihedralCadTool>('segment')
  const [strokeWeight, setStrokeWeight] = useState<StrokeWeight>('medium')
  const [dashed, setDashed] = useState(false)
  const [layer, setLayer] = useState<StrokeLayer>('construction')

  const [show2DSolution, setShow2DSolution] = useState(false)
  const [show3DSolution, setShow3DSolution] = useState(false)
  const [showProjectionLines, setShowProjectionLines] = useState(true)

  const [recenterNonce, setRecenterNonce] = useState(0)
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: CameraPreset
    nonce: number
  } | null>(null)
  const cameraNonceRef = useRef(0)

  // Undo / Redo per-scene history stacks (refs mirror state synchronously for StrictMode-safe 1-click updates)
  const [pastByScene, setPastByScene] = useState<Record<string, CadElement[][]>>({})
  const [futureByScene, setFutureByScene] = useState<Record<string, CadElement[][]>>({})
  const pastBySceneRef = useRef<Record<string, CadElement[][]>>({})
  const futureBySceneRef = useRef<Record<string, CadElement[][]>>({})

  // Preset banner state
  const [presetBanner, setPresetBanner] = useState<{ text: string; isError?: boolean } | null>(null)
  const lastPresetNonceRef = useRef<number | null>(null)

  // Import/Export JSON modal state
  const [jsonModalOpen, setJsonModalOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [copiedJson, setCopiedJson] = useState(false)

  // Free Mode / 3D Object Builder state (closed by default)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [builderKind, setBuilderKind] = useState<BuilderKind>('point')
  const [builderError, setBuilderError] = useState<string | null>(null)
  const builderAnchorRef = useRef<HTMLDivElement | null>(null)

  // Stroke popover state
  const [strokeOpen, setStrokeOpen] = useState(false)
  const strokeAnchorRef = useRef<HTMLDivElement | null>(null)

  // Tooltip skip-delay state for CAD tool icons (300ms initial, 0ms within 500ms)
  const [hoveredToolId, setHoveredToolId] = useState<DihedralCadTool | null>(null)
  const tooltipTimerRef = useRef<number | null>(null)
  const lastTooltipCloseRef = useRef<number>(0)

  const handleToolPointerEnter = useCallback((id: DihedralCadTool) => {
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current)
      tooltipTimerRef.current = null
    }
    const elapsed = Date.now() - lastTooltipCloseRef.current
    if (lastTooltipCloseRef.current > 0 && elapsed < 500) {
      setHoveredToolId(id)
    } else {
      tooltipTimerRef.current = window.setTimeout(() => {
        tooltipTimerRef.current = null
        setHoveredToolId(id)
      }, 300)
    }
  }, [])

  const handleToolPointerLeave = useCallback(() => {
    if (tooltipTimerRef.current !== null) {
      window.clearTimeout(tooltipTimerRef.current)
      tooltipTimerRef.current = null
    }
    setHoveredToolId((prev) => {
      if (prev !== null) {
        lastTooltipCloseRef.current = Date.now()
      }
      return null
    })
  }, [])

  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current !== null) {
        window.clearTimeout(tooltipTimerRef.current)
      }
    }
  }, [])

  const [ptId, setPtId] = useState('A')
  const [ptX, setPtX] = useState('15')
  const [ptY, setPtY] = useState('30')
  const [ptZ, setPtZ] = useState('40')

  const [lineId, setLineId] = useState('r')
  const [lineP1X, setLineP1X] = useState('-20')
  const [lineP1Y, setLineP1Y] = useState('35')
  const [lineP1Z, setLineP1Z] = useState('15')
  const [lineP2X, setLineP2X] = useState('30')
  const [lineP2Y, setLineP2Y] = useState('10')
  const [lineP2Z, setLineP2Z] = useState('45')

  const [planeId, setPlaneId] = useState('alpha')
  const [planeOriginX, setPlaneOriginX] = useState('-30')
  const [planeHAngle, setPlaneHAngle] = useState('45')
  const [planeVAngle, setPlaneVAngle] = useState('60')

  const customScenes = dihedralFile.data.customScenes ?? []
  const drawingsByScene = dihedralFile.data.drawingsByScene ?? {}
  const activeSceneId = dihedralFile.data.activeSceneId || 'demo-plano-punto'

  const activeScene = useMemo(
    () => getDihedralSceneById(activeSceneId, customScenes),
    [activeSceneId, customScenes],
  )

  const activeElements = useMemo(
    () => drawingsByScene[activeScene.id] ?? [],
    [drawingsByScene, activeScene.id],
  )

  const latestElementsRef = useRef<Record<string, CadElement[]>>(drawingsByScene)
  latestElementsRef.current = drawingsByScene

  const customDropdownScenes = useMemo(
    () => customScenes.filter((s) => !DEMO_SCENE_IDS.has(s.id)),
    [customScenes],
  )

  const isCustomOnlyScene = useMemo(
    () => !DEMO_SCENE_IDS.has(activeScene.id) && customScenes.some((s) => s.id === activeScene.id),
    [activeScene.id, customScenes],
  )

  const canBuild3DObjects = activeScene.mode === 'free' || isCustomOnlyScene

  // Reset builder popover & error when switching scenes (never auto-open)
  const prevSceneIdRef = useRef<string>(activeScene.id)
  useEffect(() => {
    if (prevSceneIdRef.current !== activeScene.id) {
      prevSceneIdRef.current = activeScene.id
      setBuilderOpen(false)
      setBuilderError(null)
    }
  }, [activeScene.id])

  // Close 3D Builder popover on Escape or outside click
  useEffect(() => {
    if (!builderOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (builderAnchorRef.current && !builderAnchorRef.current.contains(e.target as Node)) {
        setBuilderOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setBuilderOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [builderOpen])

  // Close Stroke popover on Escape or outside click
  useEffect(() => {
    if (!strokeOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (strokeAnchorRef.current && !strokeAnchorRef.current.contains(e.target as Node)) {
        setStrokeOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setStrokeOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [strokeOpen])

  // Process PAU preset requests once disk storage is ready
  useEffect(() => {
    if (!presetRequest) return
    if (dihedralFile.status !== 'ready') return
    if (lastPresetNonceRef.current === presetRequest.nonce) return
    lastPresetNonceRef.current = presetRequest.nonce

    const rawSceneJson = presetRequest.params.sceneJson
    const rawSceneId = presetRequest.params.sceneId

    if (typeof rawSceneJson === 'string' && rawSceneJson.trim().length > 0) {
      const parsed = parseAndValidateDihedralScene(rawSceneJson)
      if (!parsed.ok) {
        setPresetBanner({
          text: `Failed to load preset scene: ${parsed.error}`,
          isError: true,
        })
        return
      }

      const incoming = parsed.scene
      const targetScene: DihedralScene = DEMO_SCENE_IDS.has(incoming.id)
        ? { ...incoming, id: `${incoming.id}-pau-${presetRequest.nonce}` }
        : incoming

      dihedralFile.update((prev) => ({
        ...prev,
        activeSceneId: targetScene.id,
        customScenes: upsertCustomScene(prev.customScenes ?? [], targetScene),
      }))
      setShow2DSolution(false)
      setShow3DSolution(false)
      setPresetBanner({
        text: `Preset loaded: ${presetRequest.sourceTitle ?? targetScene.title}`,
      })
      return
    }

    if (typeof rawSceneId === 'string' && rawSceneId.trim().length > 0) {
      const resolved = getDihedralSceneById(rawSceneId, dihedralFile.data.customScenes ?? [])
      dihedralFile.update((prev) => ({
        ...prev,
        activeSceneId: resolved.id,
      }))
      setShow2DSolution(false)
      setShow3DSolution(false)
      setPresetBanner({
        text: `Preset loaded: ${presetRequest.sourceTitle ?? resolved.title}`,
      })
      return
    }

    setPresetBanner({
      text: `Preset loaded${presetRequest.sourceTitle ? `: ${presetRequest.sourceTitle}` : ''}`,
    })
  }, [presetRequest, dihedralFile])

  // Escape capture handler for JSON modal
  useEffect(() => {
    if (!jsonModalOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setJsonModalOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [jsonModalOpen])

  const handleSelectScene = (nextId: string) => {
    dihedralFile.update((prev) => ({
      ...prev,
      activeSceneId: nextId,
    }))
    setShow2DSolution(false)
    setShow3DSolution(false)
    setBuilderError(null)
  }

  const handleDeleteCustomScene = () => {
    if (!isCustomOnlyScene) return
    const deletingId = activeScene.id
    dihedralFile.update((prev) => {
      const nextCustom = (prev.customScenes ?? []).filter((s) => s.id !== deletingId)
      const nextDrawings = { ...(prev.drawingsByScene ?? {}) }
      delete nextDrawings[deletingId]
      return {
        ...prev,
        activeSceneId: 'demo-plano-punto',
        customScenes: nextCustom,
        drawingsByScene: nextDrawings,
      }
    })
    const nextPast = { ...pastBySceneRef.current }
    delete nextPast[deletingId]
    pastBySceneRef.current = nextPast
    setPastByScene(nextPast)

    const nextFuture = { ...futureBySceneRef.current }
    delete nextFuture[deletingId]
    futureBySceneRef.current = nextFuture
    setFutureByScene(nextFuture)
  }

  const handleElementsChange = useCallback(
    (next: CadElement[]) => {
      const sceneKey = activeScene.id
      const previous = latestElementsRef.current[sceneKey] ?? []
      latestElementsRef.current = {
        ...latestElementsRef.current,
        [sceneKey]: next,
      }

      const prevStack = pastBySceneRef.current[sceneKey] ?? []
      const nextPastStack = [...prevStack, previous].slice(-MAX_HISTORY_PER_SCENE)
      const nextPast = { ...pastBySceneRef.current, [sceneKey]: nextPastStack }
      pastBySceneRef.current = nextPast
      setPastByScene(nextPast)

      if (futureBySceneRef.current[sceneKey]?.length) {
        const nextFuture = { ...futureBySceneRef.current, [sceneKey]: [] }
        futureBySceneRef.current = nextFuture
        setFutureByScene(nextFuture)
      }

      dihedralFile.update((prev) => ({
        ...prev,
        drawingsByScene: {
          ...(prev.drawingsByScene ?? {}),
          [sceneKey]: next,
        },
      }))
    },
    [activeScene.id, dihedralFile],
  )

  const pastStack = pastByScene[activeScene.id] ?? []
  const futureStack = futureByScene[activeScene.id] ?? []

  const handleUndo = useCallback(() => {
    const sceneKey = activeScene.id
    const stack = pastBySceneRef.current[sceneKey] ?? []
    if (stack.length === 0) return

    const snapshot = stack[stack.length - 1]!
    const current = latestElementsRef.current[sceneKey] ?? []
    const nextPastStack = stack.slice(0, -1)
    const nextFutureStack = [...(futureBySceneRef.current[sceneKey] ?? []), current].slice(
      -MAX_HISTORY_PER_SCENE,
    )

    latestElementsRef.current = {
      ...latestElementsRef.current,
      [sceneKey]: snapshot,
    }
    const nextPast = { ...pastBySceneRef.current, [sceneKey]: nextPastStack }
    const nextFuture = { ...futureBySceneRef.current, [sceneKey]: nextFutureStack }
    pastBySceneRef.current = nextPast
    futureBySceneRef.current = nextFuture

    setPastByScene(nextPast)
    setFutureByScene(nextFuture)
    dihedralFile.update((prev) => ({
      ...prev,
      drawingsByScene: {
        ...(prev.drawingsByScene ?? {}),
        [sceneKey]: snapshot,
      },
    }))
  }, [activeScene.id, dihedralFile])

  const handleRedo = useCallback(() => {
    const sceneKey = activeScene.id
    const stack = futureBySceneRef.current[sceneKey] ?? []
    if (stack.length === 0) return

    const snapshot = stack[stack.length - 1]!
    const current = latestElementsRef.current[sceneKey] ?? []
    const nextFutureStack = stack.slice(0, -1)
    const nextPastStack = [...(pastBySceneRef.current[sceneKey] ?? []), current].slice(
      -MAX_HISTORY_PER_SCENE,
    )

    latestElementsRef.current = {
      ...latestElementsRef.current,
      [sceneKey]: snapshot,
    }
    const nextPast = { ...pastBySceneRef.current, [sceneKey]: nextPastStack }
    const nextFuture = { ...futureBySceneRef.current, [sceneKey]: nextFutureStack }
    pastBySceneRef.current = nextPast
    futureBySceneRef.current = nextFuture

    setPastByScene(nextPast)
    setFutureByScene(nextFuture)
    dihedralFile.update((prev) => ({
      ...prev,
      drawingsByScene: {
        ...(prev.drawingsByScene ?? {}),
        [sceneKey]: snapshot,
      },
    }))
  }, [activeScene.id, dihedralFile])

  const handleClearMyStrokes = () => {
    if (activeElements.length === 0) return
    handleElementsChange([])
  }

  const show2DPane = viewMode === '2d' || viewMode === 'split'
  const show3DPane = viewMode === '3d' || viewMode === 'split'

  // Global keyboard shortcuts for Undo / Redo (delegated to DihedralCanvas2D when 2D pane is mounted)
  useEffect(() => {
    if (show2DPane || jsonModalOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target)) return
      if (!(e.metaKey || e.ctrlKey)) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
      } else if (key === 'y') {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [show2DPane, jsonModalOpen, handleUndo, handleRedo])

  const handleToggle2DSolution = () => {
    setShow2DSolution((prev) => {
      const next = !prev
      setShow3DSolution(next)
      return next
    })
  }

  const triggerCameraPreset = (preset: CameraPreset) => {
    cameraNonceRef.current += 1
    setCameraPresetRequest({ preset, nonce: cameraNonceRef.current })
  }

  // Update active scene givens (used by Free Mode / Custom 3D Object Builder)
  const updateActiveSceneGivens = (updater: (scene: DihedralScene) => DihedralScene) => {
    dihedralFile.update((prev) => {
      const list = prev.customScenes ?? []
      const current = getDihedralSceneById(activeScene.id, list)
      const updated = updater(current)
      return {
        ...prev,
        activeSceneId: updated.id,
        customScenes: upsertCustomScene(list, updated),
      }
    })
  }

  const handleAdd3DPoint = () => {
    const cleanId = ptId.trim()
    const x = Number(ptX)
    const y = Number(ptY)
    const z = Number(ptZ)
    if (!cleanId) {
      setBuilderError('Point ID is required.')
      return
    }
    if (![x, y, z].every(Number.isFinite)) {
      setBuilderError('Point coordinates x, y, z must be finite numbers.')
      return
    }
    setBuilderError(null)
    const newPt: DihedralPoint3D = { id: cleanId, x, y, z, label: cleanId }
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        points: [...scene.givens.points.filter((p) => p.id !== cleanId), newPt],
      },
    }))
    setPtId(`P${activeScene.givens.points.length + 2}`)
  }

  const handleAdd3DLine = () => {
    const cleanId = lineId.trim()
    const x1 = Number(lineP1X)
    const y1 = Number(lineP1Y)
    const z1 = Number(lineP1Z)
    const x2 = Number(lineP2X)
    const y2 = Number(lineP2Y)
    const z2 = Number(lineP2Z)
    if (!cleanId) {
      setBuilderError('Line ID is required.')
      return
    }
    if (![x1, y1, z1, x2, y2, z2].every(Number.isFinite)) {
      setBuilderError('All line coordinates must be finite numbers.')
      return
    }
    if (x1 === x2 && y1 === y2 && z1 === z2) {
      setBuilderError('Line endpoints P1 and P2 must be distinct.')
      return
    }
    setBuilderError(null)
    const newLine: DihedralLine3D = {
      id: cleanId,
      p1: { x: x1, y: y1, z: z1 },
      p2: { x: x2, y: y2, z: z2 },
      label: cleanId,
    }
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        lines: [...scene.givens.lines.filter((l) => l.id !== cleanId), newLine],
      },
    }))
    setLineId(`r${activeScene.givens.lines.length + 2}`)
  }

  const handleAdd3DPlane = () => {
    const cleanId = planeId.trim()
    const originX = Number(planeOriginX)
    const hAngleDeg = Number(planeHAngle)
    const vAngleDeg = Number(planeVAngle)
    if (!cleanId) {
      setBuilderError('Plane ID is required.')
      return
    }
    if (![originX, hAngleDeg, vAngleDeg].every(Number.isFinite)) {
      setBuilderError('Origin X and trace angles must be finite numbers.')
      return
    }
    setBuilderError(null)
    const newPlane: DihedralPlane3D = {
      id: cleanId,
      originX,
      hAngleDeg,
      vAngleDeg,
      label: cleanId,
    }
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        planes: [...scene.givens.planes.filter((p) => p.id !== cleanId), newPlane],
      },
    }))
    setPlaneId(`beta${activeScene.givens.planes.length + 1}`)
  }

  const handleRemoveGivenPoint = (id: string) => {
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        points: scene.givens.points.filter((p) => p.id !== id),
      },
    }))
  }

  const handleRemoveGivenLine = (id: string) => {
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        lines: scene.givens.lines.filter((l) => l.id !== id),
      },
    }))
  }

  const handleRemoveGivenPlane = (id: string) => {
    updateActiveSceneGivens((scene) => ({
      ...scene,
      givens: {
        ...scene.givens,
        planes: scene.givens.planes.filter((p) => p.id !== id),
      },
    }))
  }

  const handleResetFreeModeObjects = () => {
    if (activeScene.id !== 'free-mode') return
    dihedralFile.update((prev) => ({
      ...prev,
      customScenes: (prev.customScenes ?? []).filter((s) => s.id !== 'free-mode'),
    }))
  }

  // Modal export/import helpers
  const activeSceneJson = useMemo(() => JSON.stringify(activeScene, null, 2), [activeScene])

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(activeSceneJson)
      setCopiedJson(true)
      window.setTimeout(() => setCopiedJson(false), 1600)
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  }

  const handleDownloadJson = () => {
    const blob = new Blob([activeSceneJson], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${activeScene.id}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const handleUploadJsonFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result)
        setImportError(null)
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleLoadSampleJson = () => {
    const base = DEMO_DIHEDRAL_SCENES[0]!
    const sample: DihedralScene = {
      ...base,
      id: `custom-sample-${Date.now().toString(36).slice(-4)}`,
      title: 'Custom: Point-to-Plane Study',
    }
    setImportText(JSON.stringify(sample, null, 2))
    setImportError(null)
  }

  const handleImportScene = () => {
    const result = parseAndValidateDihedralScene(importText)
    if (!result.ok) {
      setImportError(result.error)
      return
    }
    const incoming = result.scene
    const finalScene: DihedralScene = DEMO_SCENE_IDS.has(incoming.id)
      ? { ...incoming, id: `${incoming.id}-custom-${Date.now().toString(36).slice(-4)}` }
      : incoming

    dihedralFile.update((prev) => ({
      ...prev,
      activeSceneId: finalScene.id,
      customScenes: upsertCustomScene(prev.customScenes ?? [], finalScene),
    }))
    setShow2DSolution(false)
    setShow3DSolution(false)
    setImportError(null)
    setJsonModalOpen(false)
  }

  const hasGivenObjects =
    activeScene.givens.points.length > 0 ||
    activeScene.givens.lines.length > 0 ||
    activeScene.givens.planes.length > 0

  return (
    <section className="dlab-dihedral" aria-label="Dihedral Studio">
      {/* Single Clean Top Bar */}
      <header className="dlab-dihedral__topbar">
        <div className="dlab-dihedral__topbar-left">
          <div className="dlab-dihedral__mode-group" role="group" aria-label="Workspace view mode">
            <button
              type="button"
              className={`dlab-dihedral__mode-btn${viewMode === '2d' ? ' is-active' : ''}`}
              onClick={() => setViewMode('2d')}
            >
              2D
            </button>
            <button
              type="button"
              className={`dlab-dihedral__mode-btn${viewMode === '3d' ? ' is-active' : ''}`}
              onClick={() => setViewMode('3d')}
            >
              3D
            </button>
            <button
              type="button"
              className={`dlab-dihedral__mode-btn${viewMode === 'split' ? ' is-active' : ''}`}
              onClick={() => setViewMode('split')}
            >
              Split
            </button>
          </div>

          <div className="dlab-dihedral__scene-wrap">
            <select
              className="dlab-dihedral__select"
              aria-label="Select dihedral scene"
              value={activeScene.id}
              onChange={(e) => handleSelectScene(e.target.value)}
            >
              <optgroup label="Demo Scenes">
                {DEMO_DIHEDRAL_SCENES.map((scene) => (
                  <option key={scene.id} value={scene.id}>
                    {scene.title}
                  </option>
                ))}
              </optgroup>
              {customDropdownScenes.length > 0 && (
                <optgroup label="Custom Scenes">
                  {customDropdownScenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.title}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {isCustomOnlyScene && (
              <button
                type="button"
                className="dlab-dihedral__icon-action dlab-dihedral__icon-action--danger"
                onClick={handleDeleteCustomScene}
                title="Delete selected custom scene"
                aria-label="Delete selected custom scene"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M2.5 4.2h11M6 4.2V2.8h4v1.4M4.5 4.2l.7 9h5.6l.7-9" />
                </svg>
              </button>
            )}
          </div>
        </div>

        <div className="dlab-dihedral__topbar-right">
          {canBuild3DObjects && (
            <div className="dlab-dihedral__popover-anchor" ref={builderAnchorRef}>
              <button
                type="button"
                className={`dlab-dihedral__btn${builderOpen ? ' is-active' : ''}`}
                aria-expanded={builderOpen}
                onClick={() => setBuilderOpen((v) => !v)}
              >
                + 3D Object
              </button>

              {builderOpen && (
                <div
                  className="dlab-dihedral__builder-popover dos-popover-enter"
                  role="dialog"
                  aria-label="3D Object Builder"
                >
                  <div className="dlab-dihedral__builder-head">
                    <div className="dlab-dihedral__pill-group" role="group" aria-label="Object type">
                      <button
                        type="button"
                        className={`dlab-dihedral__pill${builderKind === 'point' ? ' is-active' : ''}`}
                        onClick={() => {
                          setBuilderKind('point')
                          setBuilderError(null)
                        }}
                      >
                        3D Point
                      </button>
                      <button
                        type="button"
                        className={`dlab-dihedral__pill${builderKind === 'line' ? ' is-active' : ''}`}
                        onClick={() => {
                          setBuilderKind('line')
                          setBuilderError(null)
                        }}
                      >
                        3D Line
                      </button>
                      <button
                        type="button"
                        className={`dlab-dihedral__pill${builderKind === 'plane' ? ' is-active' : ''}`}
                        onClick={() => {
                          setBuilderKind('plane')
                          setBuilderError(null)
                        }}
                      >
                        3D Plane
                      </button>
                    </div>

                    {activeScene.id === 'free-mode' && hasGivenObjects && (
                      <button
                        type="button"
                        className="dlab-dihedral__btn dlab-dihedral__btn--danger dlab-dihedral__btn--sm"
                        onClick={handleResetFreeModeObjects}
                      >
                        Reset Objects
                      </button>
                    )}
                  </div>

                  {builderKind === 'point' && (
                    <div className="dlab-dihedral__builder-form">
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">ID</span>
                        <input
                          type="text"
                          className="dlab-dihedral__input dlab-dihedral__input--id"
                          value={ptId}
                          onChange={(e) => setPtId(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">X (LT)</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={ptX}
                          onChange={(e) => setPtX(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">Y (Depth)</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={ptY}
                          onChange={(e) => setPtY(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">Z (Height)</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={ptZ}
                          onChange={(e) => setPtZ(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="dlab-dihedral__btn dlab-dihedral__btn--accent"
                        onClick={handleAdd3DPoint}
                      >
                        Add Point
                      </button>
                    </div>
                  )}

                  {builderKind === 'line' && (
                    <div className="dlab-dihedral__builder-form">
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">ID</span>
                        <input
                          type="text"
                          className="dlab-dihedral__input dlab-dihedral__input--id"
                          value={lineId}
                          onChange={(e) => setLineId(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P1 X</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP1X}
                          onChange={(e) => setLineP1X(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P1 Y</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP1Y}
                          onChange={(e) => setLineP1Y(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P1 Z</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP1Z}
                          onChange={(e) => setLineP1Z(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P2 X</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP2X}
                          onChange={(e) => setLineP2X(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P2 Y</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP2Y}
                          onChange={(e) => setLineP2Y(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">P2 Z</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={lineP2Z}
                          onChange={(e) => setLineP2Z(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="dlab-dihedral__btn dlab-dihedral__btn--accent"
                        onClick={handleAdd3DLine}
                      >
                        Add Line
                      </button>
                    </div>
                  )}

                  {builderKind === 'plane' && (
                    <div className="dlab-dihedral__builder-form">
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">ID</span>
                        <input
                          type="text"
                          className="dlab-dihedral__input dlab-dihedral__input--id"
                          value={planeId}
                          onChange={(e) => setPlaneId(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">Origin X</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={planeOriginX}
                          onChange={(e) => setPlaneOriginX(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">H Angle (°)</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={planeHAngle}
                          onChange={(e) => setPlaneHAngle(e.target.value)}
                        />
                      </label>
                      <label className="dlab-dihedral__field">
                        <span className="dlab-dihedral__field-label">V Angle (°)</span>
                        <input
                          type="number"
                          className="dlab-dihedral__input"
                          value={planeVAngle}
                          onChange={(e) => setPlaneVAngle(e.target.value)}
                        />
                      </label>
                      <button
                        type="button"
                        className="dlab-dihedral__btn dlab-dihedral__btn--accent"
                        onClick={handleAdd3DPlane}
                      >
                        Add Plane
                      </button>
                    </div>
                  )}

                  {builderError && <div className="dlab-dihedral__builder-error">{builderError}</div>}

                  {hasGivenObjects && (
                    <div className="dlab-dihedral__givens-list">
                      {activeScene.givens.points.map((pt) => (
                        <span key={`pt-${pt.id}`} className="dlab-dihedral__given-chip">
                          Pt {pt.label ?? pt.id} ({pt.x}, {pt.y}, {pt.z})
                          <button
                            type="button"
                            className="dlab-dihedral__given-remove"
                            aria-label={`Remove point ${pt.id}`}
                            onClick={() => handleRemoveGivenPoint(pt.id)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {activeScene.givens.lines.map((ln) => (
                        <span key={`ln-${ln.id}`} className="dlab-dihedral__given-chip">
                          Line {ln.label ?? ln.id}
                          <button
                            type="button"
                            className="dlab-dihedral__given-remove"
                            aria-label={`Remove line ${ln.id}`}
                            onClick={() => handleRemoveGivenLine(ln.id)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      {activeScene.givens.planes.map((pl) => (
                        <span key={`pl-${pl.id}`} className="dlab-dihedral__given-chip">
                          Plane {pl.label ?? pl.id} ({pl.originX}, {pl.hAngleDeg}°, {pl.vAngleDeg}°)
                          <button
                            type="button"
                            className="dlab-dihedral__given-remove"
                            aria-label={`Remove plane ${pl.id}`}
                            onClick={() => handleRemoveGivenPlane(pl.id)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="dlab-dihedral__btn dlab-dihedral__btn--accent"
            onClick={() => {
              setImportError(null)
              setJsonModalOpen(true)
            }}
          >
            Import / Export
          </button>

          {onOpenWhiteboard && (
            <button
              type="button"
              className="dlab-dihedral__btn dlab-dihedral__btn--ghost"
              onClick={onOpenWhiteboard}
            >
              Whiteboard ↗
            </button>
          )}
        </div>
      </header>

      {/* PAU Preset Banner */}
      {presetBanner && (
        <div
          className={`dlab-dihedral__preset-banner${presetBanner.isError ? ' is-error' : ''}`}
          role="status"
        >
          <span className="dlab-dihedral__preset-text">{presetBanner.text}</span>
          <button
            type="button"
            className="dlab-dihedral__preset-dismiss"
            aria-label="Dismiss preset banner"
            onClick={() => {
              setPresetBanner(null)
              onClearPresetBanner?.()
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Compact Single-Line 2D CAD Toolbar */}
      {show2DPane && (
        <div className="dlab-dihedral__cad-bar" role="toolbar" aria-label="2D CAD Drafting Toolbar">
          <div className="dlab-dihedral__cad-left">
            <div className="dlab-dihedral__icon-strip" role="group" aria-label="CAD Tools">
              {CAD_TOOLS.map((item) => (
                <div
                  key={item.id}
                  className="dlab-dihedral__tool-wrap"
                  onPointerEnter={() => handleToolPointerEnter(item.id)}
                  onPointerLeave={handleToolPointerLeave}
                >
                  <button
                    type="button"
                    className={`dlab-dihedral__tool-btn${tool === item.id ? ' is-active' : ''}`}
                    aria-label={`${item.label} (${item.keyHint})`}
                    aria-pressed={tool === item.id}
                    onClick={() => setTool(item.id)}
                    onFocus={() => setHoveredToolId(item.id)}
                    onBlur={handleToolPointerLeave}
                  >
                    <ToolIcon id={item.id} />
                  </button>
                  {hoveredToolId === item.id && (
                    <span className="dlab-dihedral__tooltip" role="tooltip">
                      {item.label} · {item.keyHint}
                    </span>
                  )}
                </div>
              ))}
            </div>

            <span className="dlab-dihedral__toolbar-sep" aria-hidden="true" />

            <div className="dlab-dihedral__popover-anchor" ref={strokeAnchorRef}>
              <button
                type="button"
                className={`dlab-dihedral__btn dlab-dihedral__btn--sm${strokeOpen ? ' is-active' : ''}`}
                aria-expanded={strokeOpen}
                onClick={() => setStrokeOpen((v) => !v)}
              >
                <span
                  className={`dlab-dihedral__stroke-dot is-${layer}${dashed ? ' is-dashed' : ''}`}
                  aria-hidden="true"
                />
                <span>Stroke</span>
              </button>

              {strokeOpen && (
                <div
                  className="dlab-dihedral__stroke-popover dos-popover-enter"
                  role="dialog"
                  aria-label="Stroke settings"
                >
                  <div className="dlab-dihedral__stroke-row">
                    <span className="dlab-dihedral__stroke-label">Weight</span>
                    <div className="dlab-dihedral__pill-group" role="group" aria-label="Stroke weight">
                      {STROKE_WEIGHTS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          className={`dlab-dihedral__pill${strokeWeight === w.id ? ' is-active' : ''}`}
                          onClick={() => setStrokeWeight(w.id)}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="dlab-dihedral__stroke-row">
                    <span className="dlab-dihedral__stroke-label">Style</span>
                    <button
                      type="button"
                      className={`dlab-dihedral__btn dlab-dihedral__btn--sm${dashed ? ' is-active' : ''}`}
                      aria-pressed={dashed}
                      onClick={() => setDashed((d) => !d)}
                    >
                      {dashed ? 'Dashed' : 'Solid'}
                    </button>
                  </div>

                  <div className="dlab-dihedral__stroke-row">
                    <span className="dlab-dihedral__stroke-label">Layer</span>
                    <div className="dlab-dihedral__pill-group" role="group" aria-label="Stroke layer">
                      <button
                        type="button"
                        className={`dlab-dihedral__pill${layer === 'construction' ? ' is-active' : ''}`}
                        onClick={() => setLayer('construction')}
                      >
                        Construction
                      </button>
                      <button
                        type="button"
                        className={`dlab-dihedral__pill${layer === 'result' ? ' is-active' : ''}`}
                        onClick={() => setLayer('result')}
                      >
                        Result
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="dlab-dihedral__cad-right">
            <button
              type="button"
              className="dlab-dihedral__btn dlab-dihedral__btn--sm"
              disabled={pastStack.length === 0}
              onClick={handleUndo}
              title="Undo (Cmd/Ctrl+Z)"
            >
              Undo
            </button>
            <button
              type="button"
              className="dlab-dihedral__btn dlab-dihedral__btn--sm"
              disabled={futureStack.length === 0}
              onClick={handleRedo}
              title="Redo (Cmd/Ctrl+Shift+Z)"
            >
              Redo
            </button>
            <button
              type="button"
              className="dlab-dihedral__btn dlab-dihedral__btn--sm"
              onClick={() => setRecenterNonce((n) => n + 1)}
              title="Recenter 2D sheet"
            >
              Recenter
            </button>
            <HoldToConfirmButton
              onConfirm={handleClearMyStrokes}
              holdMs={750}
              label="Clear"
              holdingLabel="Clearing…"
              ariaLabel="Hold to clear all strokes"
              title="Hold to clear all strokes"
              disabled={activeElements.length === 0}
              compact
              className="dlab-dihedral__clear-btn"
            />
            <button
              type="button"
              className={`dlab-dihedral__btn dlab-dihedral__btn--sm dlab-dihedral__btn--accent${show2DSolution ? ' is-active' : ''}`}
              aria-pressed={show2DSolution}
              onClick={handleToggle2DSolution}
            >
              {show2DSolution ? 'Hide Solution' : 'Show Solution'}
            </button>
          </div>
        </div>
      )}

      {/* Workspace Stage */}
      <div className={`dlab-dihedral__workspace${viewMode === 'split' ? ' is-split' : ''}`}>
        {show2DPane && (
          <div className="dlab-dihedral__pane">
            <div className="dlab-dihedral__pane-body">
              <span className="dlab-dihedral__float-badge">
                {activeElements.length} {activeElements.length === 1 ? 'stroke' : 'strokes'}
              </span>
              <DihedralCanvas2D
                scene={activeScene}
                elements={activeElements}
                onElementsChange={handleElementsChange}
                tool={tool}
                onToolChange={setTool}
                strokeWeight={strokeWeight}
                dashed={dashed}
                layer={layer}
                showSolution={show2DSolution}
                showProjectionLines={showProjectionLines}
                onUndo={handleUndo}
                onRedo={handleRedo}
                recenterNonce={recenterNonce}
              />
            </div>
          </div>
        )}

        {show3DPane && (
          <div className="dlab-dihedral__pane">
            <div className="dlab-dihedral__pane-body">
              <div className="dlab-dihedral__3d-hud" role="group" aria-label="3D viewport controls">
                <button
                  type="button"
                  className="dlab-dihedral__hud-btn"
                  onClick={() => triggerCameraPreset('isometric')}
                >
                  Isometric
                </button>
                <button
                  type="button"
                  className="dlab-dihedral__hud-btn"
                  onClick={() => triggerCameraPreset('front')}
                >
                  Front
                </button>
                <button
                  type="button"
                  className="dlab-dihedral__hud-btn"
                  onClick={() => triggerCameraPreset('top')}
                >
                  Top
                </button>
                <span className="dlab-dihedral__hud-sep" aria-hidden="true" />
                <button
                  type="button"
                  className={`dlab-dihedral__hud-btn${showProjectionLines ? ' is-active' : ''}`}
                  aria-pressed={showProjectionLines}
                  onClick={() => setShowProjectionLines((v) => !v)}
                >
                  Projection Lines
                </button>
                <button
                  type="button"
                  className={`dlab-dihedral__hud-btn dlab-dihedral__hud-btn--accent${show3DSolution ? ' is-active' : ''}`}
                  aria-pressed={show3DSolution}
                  onClick={() => setShow3DSolution((v) => !v)}
                >
                  3D Solution
                </button>
              </div>
              <Dihedral3DViewer
                scene={activeScene}
                showProjectionLines={showProjectionLines}
                showSolution={show3DSolution}
                cameraPresetRequest={cameraPresetRequest}
              />
            </div>
          </div>
        )}
      </div>

      {/* Import / Export JSON Modal */}
      {jsonModalOpen && (
        <div
          className="dlab-dihedral__modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setJsonModalOpen(false)
            }
          }}
        >
          <div
            className="dlab-dihedral__modal dos-modal-enter"
            role="dialog"
            aria-modal="true"
            aria-label="Import or Export Dihedral Scene JSON"
          >
            <div className="dlab-dihedral__modal-head">
              <h3 className="dlab-dihedral__modal-title">Import / Export Dihedral Scene JSON</h3>
              <button
                type="button"
                className="dlab-dihedral__preset-dismiss"
                aria-label="Close modal"
                onClick={() => setJsonModalOpen(false)}
              >
                ×
              </button>
            </div>

            <div className="dlab-dihedral__modal-section">
              <div className="dlab-dihedral__modal-section-head">
                <span className="dlab-dihedral__section-label">Current Scene Export</span>
                <div className="dlab-dihedral__modal-actions">
                  <button
                    type="button"
                    className="dlab-dihedral__btn"
                    onClick={handleCopyJson}
                  >
                    {copiedJson ? 'Copied!' : 'Copy JSON'}
                  </button>
                  <button
                    type="button"
                    className="dlab-dihedral__btn"
                    onClick={handleDownloadJson}
                  >
                    Download .json
                  </button>
                </div>
              </div>
              <textarea
                className="dlab-dihedral__textarea"
                readOnly
                value={activeSceneJson}
                aria-label="Current scene JSON"
              />
            </div>

            <div className="dlab-dihedral__modal-section">
              <div className="dlab-dihedral__modal-section-head">
                <span className="dlab-dihedral__section-label">Import Scene JSON</span>
                <div className="dlab-dihedral__modal-actions">
                  <label className="dlab-dihedral__btn">
                    Upload .json
                    <input
                      type="file"
                      accept=".json,application/json"
                      className="dlab-dihedral__file-input"
                      onChange={handleUploadJsonFile}
                    />
                  </label>
                  <button
                    type="button"
                    className="dlab-dihedral__btn"
                    onClick={handleLoadSampleJson}
                  >
                    Load Sample Demo JSON
                  </button>
                </div>
              </div>

              <textarea
                className="dlab-dihedral__textarea"
                placeholder="Paste a valid DihedralScene JSON payload here..."
                value={importText}
                onChange={(e) => {
                  setImportText(e.target.value)
                  if (importError) setImportError(null)
                }}
                aria-label="Paste scene JSON to import"
              />

              {importError && <div className="dlab-dihedral__modal-error">{importError}</div>}

              <div className="dlab-dihedral__modal-actions">
                <button
                  type="button"
                  className="dlab-dihedral__btn dlab-dihedral__btn--accent"
                  disabled={importText.trim().length === 0}
                  onClick={handleImportScene}
                >
                  Import Scene
                </button>
                <button
                  type="button"
                  className="dlab-dihedral__btn"
                  onClick={() => setJsonModalOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
