import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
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

  // Free Mode / 3D Object Builder state
  const [builderOpen, setBuilderOpen] = useState(false)
  const [builderKind, setBuilderKind] = useState<BuilderKind>('point')
  const [builderError, setBuilderError] = useState<string | null>(null)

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

  // Auto-open builder bar when entering Free Mode
  const prevSceneIdRef = useRef<string>(activeScene.id)
  useEffect(() => {
    if (prevSceneIdRef.current !== activeScene.id) {
      prevSceneIdRef.current = activeScene.id
      setBuilderOpen(activeScene.mode === 'free')
      setBuilderError(null)
    }
  }, [activeScene.id, activeScene.mode])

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
      {/* Top Workspace Header */}
      <header className="dlab-dihedral__header">
        <div className="dlab-dihedral__title-block">
          <h2 className="dlab-dihedral__title">Dihedral Studio</h2>
          <p className="dlab-dihedral__subtitle">
            {activeScene.description ?? 'Descriptive geometry 2D projection sheet & 3D spatial viewer.'}
          </p>
        </div>

        <div className="dlab-dihedral__header-controls">
          <div className="dlab-dihedral__mode-group" role="group" aria-label="Workspace view mode">
            <button
              type="button"
              className={`dlab-dihedral__mode-btn${viewMode === '2d' ? ' is-active' : ''}`}
              onClick={() => setViewMode('2d')}
            >
              2D Sheet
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
              Split 2D+3D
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
                className="dlab-dihedral__btn dlab-dihedral__btn--danger"
                onClick={handleDeleteCustomScene}
                title="Delete selected custom scene"
              >
                Delete
              </button>
            )}
          </div>

          {canBuild3DObjects && (
            <button
              type="button"
              className={`dlab-dihedral__btn${builderOpen ? ' is-active' : ''}`}
              onClick={() => setBuilderOpen((v) => !v)}
            >
              + Add 3D Object
            </button>
          )}

          <button
            type="button"
            className="dlab-dihedral__btn dlab-dihedral__btn--violet"
            onClick={() => {
              setImportError(null)
              setJsonModalOpen(true)
            }}
          >
            + Import / Export JSON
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

      {/* Free Mode / Custom 3D Object Builder */}
      {canBuild3DObjects && builderOpen && (
        <div className="dlab-dihedral__builder" aria-label="3D Object Builder">
          <div className="dlab-dihedral__builder-head">
            <div className="dlab-dihedral__cad-group">
              <span className="dlab-dihedral__group-label">3D Builder</span>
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
            </div>

            {activeScene.id === 'free-mode' && hasGivenObjects && (
              <button
                type="button"
                className="dlab-dihedral__btn dlab-dihedral__btn--danger"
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
                className="dlab-dihedral__btn dlab-dihedral__btn--violet"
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
                className="dlab-dihedral__btn dlab-dihedral__btn--violet"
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
                className="dlab-dihedral__btn dlab-dihedral__btn--violet"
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

      {/* 2D CAD Toolbar */}
      {show2DPane && (
        <div className="dlab-dihedral__cad-bar" role="toolbar" aria-label="2D CAD Drafting Toolbar">
          <div className="dlab-dihedral__cad-row">
            <div className="dlab-dihedral__cad-group" role="group" aria-label="CAD Tools">
              <span className="dlab-dihedral__group-label">Tools</span>
              {CAD_TOOLS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`dlab-dihedral__tool-btn${tool === item.id ? ' is-active' : ''}`}
                  onClick={() => setTool(item.id)}
                >
                  <span>{item.label}</span>
                  <span className="dlab-dihedral__tool-key">({item.keyHint})</span>
                </button>
              ))}
            </div>
          </div>

          <div className="dlab-dihedral__cad-row">
            <div className="dlab-dihedral__cad-group">
              <span className="dlab-dihedral__group-label">Stroke</span>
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

              <button
                type="button"
                className={`dlab-dihedral__btn${dashed ? ' is-active' : ''}`}
                aria-pressed={dashed}
                onClick={() => setDashed((d) => !d)}
              >
                Dashed
              </button>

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

            <div className="dlab-dihedral__cad-group">
              <button
                type="button"
                className="dlab-dihedral__btn"
                disabled={pastStack.length === 0}
                onClick={handleUndo}
              >
                Undo
              </button>
              <button
                type="button"
                className="dlab-dihedral__btn"
                disabled={futureStack.length === 0}
                onClick={handleRedo}
              >
                Redo
              </button>
              <button
                type="button"
                className="dlab-dihedral__btn"
                onClick={() => setRecenterNonce((n) => n + 1)}
              >
                Recenter
              </button>
              <button
                type="button"
                className="dlab-dihedral__btn dlab-dihedral__btn--danger"
                disabled={activeElements.length === 0}
                onClick={handleClearMyStrokes}
              >
                Clear My Strokes
              </button>
              <button
                type="button"
                className={`dlab-dihedral__btn dlab-dihedral__btn--violet${show2DSolution ? ' is-active' : ''}`}
                aria-pressed={show2DSolution}
                onClick={handleToggle2DSolution}
              >
                {show2DSolution ? 'Hide Solution' : 'Show Solution'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Stage */}
      <div className={`dlab-dihedral__workspace${viewMode === 'split' ? ' is-split' : ''}`}>
        {show2DPane && (
          <div className="dlab-dihedral__pane">
            <div className="dlab-dihedral__pane-head">
              <span className="dlab-dihedral__pane-title">2D Dihedral Sheet (PV / LT / PH)</span>
              <span className="dlab-dihedral__pane-meta">
                {activeElements.length} {activeElements.length === 1 ? 'stroke' : 'strokes'}
              </span>
            </div>
            <div className="dlab-dihedral__pane-body">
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
            <div className="dlab-dihedral__pane-head">
              <span className="dlab-dihedral__pane-title">3D Spatial View</span>
              <div className="dlab-dihedral__3d-controls">
                <button
                  type="button"
                  className="dlab-dihedral__btn"
                  onClick={() => triggerCameraPreset('isometric')}
                >
                  Isometric
                </button>
                <button
                  type="button"
                  className="dlab-dihedral__btn"
                  onClick={() => triggerCameraPreset('front')}
                >
                  Front / PV
                </button>
                <button
                  type="button"
                  className="dlab-dihedral__btn"
                  onClick={() => triggerCameraPreset('top')}
                >
                  Top / PH
                </button>
                <button
                  type="button"
                  className={`dlab-dihedral__btn${showProjectionLines ? ' is-active' : ''}`}
                  aria-pressed={showProjectionLines}
                  onClick={() => setShowProjectionLines((v) => !v)}
                >
                  Projection Lines
                </button>
                <button
                  type="button"
                  className={`dlab-dihedral__btn dlab-dihedral__btn--violet${show3DSolution ? ' is-active' : ''}`}
                  aria-pressed={show3DSolution}
                  onClick={() => setShow3DSolution((v) => !v)}
                >
                  3D Solution
                </button>
              </div>
            </div>
            <div className="dlab-dihedral__pane-body">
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
            className="dlab-dihedral__modal"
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
                <span className="dlab-dihedral__group-label">Current Scene Export</span>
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
                <span className="dlab-dihedral__group-label">Import Scene JSON</span>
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
                  className="dlab-dihedral__btn dlab-dihedral__btn--violet"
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
