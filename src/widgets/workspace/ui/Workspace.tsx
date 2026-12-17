import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
} from 'react'
import type { DevicePosition } from '../../../entities/device'
import {
  DEVICE_HEIGHT,
  DEVICE_WIDTH,
  DeviceNode,
  WORLD_HEIGHT,
  WORLD_MAX_X,
  WORLD_MAX_Y,
  WORLD_MIN_X,
  WORLD_MIN_Y,
  WORLD_WIDTH,
} from '../../../entities/device'
import type { NetworkState } from '../../../entities/network'
import { clamp } from '../../../shared/lib'
import { TerminalWindow, type TerminalWindowHandle } from '../../terminal-window'
import { CableLayer } from './CableLayer'
import './Workspace.css'
import { PortTag } from '../../../entities/portTag'

interface WorkspaceProps {
  network: NetworkState
  onNetworkChange: Dispatch<SetStateAction<NetworkState>>
}

interface OpenWindow {
  deviceId: string
  position: { x: number; y: number }
  size: { width: number; height: number }
  zIndex: number
}

interface View {
  x: number
  y: number
  zoom: number
}

interface PanStart {
  pointerId: number
  clientX: number
  clientY: number
  originX: number
  originY: number
}

interface SelectionMarquee {
  pointerId: number
  startClientX: number
  startClientY: number
  startWorldX: number
  startWorldY: number
  baseSelection: ReadonlySet<string>
  moved: boolean
}

interface MarqueeRect {
  x: number
  y: number
  width: number
  height: number
}

interface DeviceDrag {
  leadId: string
  startPositions: Map<string, DevicePosition>
  lastDx: number
  lastDy: number
}

const INITIAL_VIEW: View = { x: 0, y: 0, zoom: 1 }

function sameMembers(a: ReadonlySet<string>, b: ReadonlySet<string>) {
  if (a.size !== b.size) return false
  for (const value of a) {
    if (!b.has(value)) return false
  }
  return true
}

export function Workspace({ network, onNetworkChange }: WorkspaceProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View>(INITIAL_VIEW)
  const panRef = useRef<PanStart | null>(null)
  const marqueeRef = useRef<SelectionMarquee | null>(null)
  const dragRef = useRef<DeviceDrag | null>(null)
  const deviceDragMovedRef = useRef(false)
  const selectedIdsRef = useRef<ReadonlySet<string>>(new Set())
  const initializedRef = useRef(false)
  const nextZRef = useRef(20)
  const windowHandlesRef = useRef(new Map<string, TerminalWindowHandle>())
  const [view, setView] = useState<View>(INITIAL_VIEW)
  const [panning, setPanning] = useState(false)
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null)
  const [openWindows, setOpenWindows] = useState<OpenWindow[]>([])

  const updateSelection = useCallback((next: ReadonlySet<string>) => {
    selectedIdsRef.current = next
    setSelectedIds(next)
  }, [])

  const connectedInterfaceIds = useMemo(() => {
    // An interface only has an active link when its cable exists and both
    // endpoint interfaces are enabled.
    const byDevice = new Map<string, Set<string>>()
    const devicesById = new Map(
      network.devices.map((device) => [device.id, device]),
    )
    const add = (deviceId: string, interfaceId: string) => {
      const ids = byDevice.get(deviceId) ?? new Set<string>()
      ids.add(interfaceId)
      byDevice.set(deviceId, ids)
    }
    for (const link of network.links) {
      const fromIface = devicesById
        .get(link.from.deviceId)
        ?.interfaces.find((iface) => iface.id === link.from.interfaceId)
      const toIface = devicesById
        .get(link.to.deviceId)
        ?.interfaces.find((iface) => iface.id === link.to.interfaceId)
      if (!fromIface?.enabled || !toIface?.enabled) continue
      add(link.from.deviceId, link.from.interfaceId)
      add(link.to.deviceId, link.to.interfaceId)
    }
    return byDevice
  }, [network.devices, network.links])

  useEffect(() => {
    viewRef.current = view
  }, [view])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport || initializedRef.current || network.devices.length === 0) return
    const rect = viewport.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return

    const minX = Math.min(...network.devices.map((device) => device.position.x)) - 80
    const minY = Math.min(...network.devices.map((device) => device.position.y)) - 80
    const maxX =
      Math.max(...network.devices.map((device) => device.position.x + DEVICE_WIDTH)) + 80
    const maxY =
      Math.max(...network.devices.map((device) => device.position.y + DEVICE_HEIGHT)) + 80
    const width = maxX - minX
    const height = maxY - minY
    const zoom = clamp(Math.min(rect.width / width, rect.height / height), 0.3, 1)
    setView({
      x: (rect.width - width * zoom) / 2 - minX * zoom,
      y: (rect.height - height * zoom) / 2 - minY * zoom,
      zoom,
    })
    initializedRef.current = true
  }, [network.devices])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    const handleWheel = (event: WheelEvent) => {
      
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      const pointerX = event.clientX - rect.left
      const pointerY = event.clientY - rect.top
      setView((current) => {
        const worldX = (pointerX - current.x) / current.zoom
        const worldY = (pointerY - current.y) / current.zoom
        const zoom = clamp(current.zoom * Math.exp(-event.deltaY * 0.0015), 0.25, 2.5)
        return {
          zoom,
          x: pointerX - worldX * zoom,
          y: pointerY - worldY * zoom,
        }
      })
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      const marquee = marqueeRef.current
      if (marquee) {
        const viewport = viewportRef.current
        if (viewport?.hasPointerCapture(marquee.pointerId)) {
          viewport.releasePointerCapture(marquee.pointerId)
        }
        marqueeRef.current = null
        setMarqueeRect(null)
        updateSelection(marquee.baseSelection)
        return
      }
      if (selectedIdsRef.current.size > 0) {
        updateSelection(new Set())
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [updateSelection])

  const handleDeviceSelect = useCallback(
    (deviceId: string, additive: boolean) => {
      deviceDragMovedRef.current = false
      const current = selectedIdsRef.current
      if (additive) {
        const next = new Set(current)
        if (next.has(deviceId)) next.delete(deviceId)
        else next.add(deviceId)
        updateSelection(next)
        return
      }
      if (!current.has(deviceId)) {
        updateSelection(new Set([deviceId]))
      }
    },
    [updateSelection],
  )

  const handleDeviceSelectClick = useCallback(
    (deviceId: string, additive: boolean) => {
      if (additive || deviceDragMovedRef.current) return
      const current = selectedIdsRef.current
      if (current.has(deviceId) && current.size > 1) {
        updateSelection(new Set([deviceId]))
      }
    },
    [updateSelection],
  )

  const handleDeviceDragStart = useCallback(
    (deviceId: string) => {
      const activeIds = selectedIdsRef.current
      const startPositions = new Map<string, DevicePosition>()
      if (activeIds.has(deviceId)) {
        for (const device of network.devices) {
          if (activeIds.has(device.id)) {
            startPositions.set(device.id, { ...device.position })
          }
        }
      }
      dragRef.current = { leadId: deviceId, startPositions, lastDx: 0, lastDy: 0 }
    },
    [network.devices],
  )

  const applyDeviceDrag = useCallback(
    (deviceId: string, position: DevicePosition) => {
      const drag = dragRef.current
      if (!drag || drag.leadId !== deviceId) return
      const leadStart = drag.startPositions.get(deviceId)
      if (!leadStart) return

      const rawDx = position.x - leadStart.x
      const rawDy = position.y - leadStart.y
      if (rawDx !== 0 || rawDy !== 0) deviceDragMovedRef.current = true

      let minDx = -Infinity
      let maxDx = Infinity
      let minDy = -Infinity
      let maxDy = Infinity
      for (const start of drag.startPositions.values()) {
        minDx = Math.max(minDx, WORLD_MIN_X - start.x)
        maxDx = Math.min(maxDx, WORLD_MAX_X - DEVICE_WIDTH - start.x)
        minDy = Math.max(minDy, WORLD_MIN_Y - start.y)
        maxDy = Math.min(maxDy, WORLD_MAX_Y - DEVICE_HEIGHT - start.y)
      }
      const dx = clamp(rawDx, minDx, maxDx)
      const dy = clamp(rawDy, minDy, maxDy)
      if (dx === drag.lastDx && dy === drag.lastDy) return
      drag.lastDx = dx
      drag.lastDy = dy

      onNetworkChange((current) => ({
        ...current,
        devices: current.devices.map((device) => {
          const start = drag.startPositions.get(device.id)
          if (!start) return device
          return {
            ...device,
            position: { x: start.x + dx, y: start.y + dy },
          }
        }),
      }))
    },
    [onNetworkChange],
  )

  const handleDeviceDragStop = useCallback(
    (deviceId: string, position: DevicePosition) => {
      applyDeviceDrag(deviceId, position)
      if (dragRef.current?.leadId === deviceId) dragRef.current = null
    },
    [applyDeviceDrag],
  )

  const openTerminal = useCallback((deviceId: string) => {
    const existingWindow = windowHandlesRef.current.get(deviceId)
    if (existingWindow) {
      existingWindow.activate()
      setOpenWindows((current) =>
        current.map((entry) =>
          entry.deviceId === deviceId
            ? { ...entry, zIndex: (nextZRef.current += 1) }
            : entry,
        ),
      )
      return
    }

    setOpenWindows((current) => {
      if (current.some((entry) => entry.deviceId === deviceId)) return current
      const index = current.length
      const width = Math.min(720, Math.max(320, window.innerWidth - 64))
      const height = Math.min(460, Math.max(260, window.innerHeight - 64))
      const offset = (index % 5) * 28
      const x = clamp(
        (window.innerWidth - width) / 2 - 70 + offset,
        12,
        Math.max(12, window.innerWidth - width - 12),
      )
      const y = clamp(
        (window.innerHeight - height) / 2 - 50 + offset,
        12,
        Math.max(12, window.innerHeight - height - 12),
      )
      return [
        ...current,
        {
          deviceId,
          position: { x, y },
          size: { width, height },
          zIndex: (nextZRef.current += 1),
        },
      ]
    })
  }, [])

  const focusWindow = useCallback((deviceId: string) => {
    setOpenWindows((current) => {
      const target = current.find((entry) => entry.deviceId === deviceId)
      if (!target) return current
      const highest = Math.max(...current.map((entry) => entry.zIndex))
      if (target.zIndex === highest) return current
      return current.map((entry) =>
        entry.deviceId === deviceId
          ? { ...entry, zIndex: (nextZRef.current += 1) }
          : entry,
      )
    })
  }, [])

  const closeTerminal = useCallback((deviceId: string) => {
    setOpenWindows((current) => current.filter((entry) => entry.deviceId !== deviceId))
    window.requestAnimationFrame(() => {
      const button = document.querySelector<HTMLButtonElement>(
        `[data-device-id="${deviceId}"]`,
      )
      button?.focus()
    })
  }, [])

  const clientToWorld = useCallback((clientX: number, clientY: number) => {
    const viewport = viewportRef.current
    const rect = viewport?.getBoundingClientRect()
    const current = viewRef.current
    return {
      x: (clientX - (rect?.left ?? 0) - current.x) / current.zoom,
      y: (clientY - (rect?.top ?? 0) - current.y) / current.zoom,
    }
  }, [])

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const isMiddleMouse = event.button === 1
    const isTouchOnBackground =
      event.pointerType !== 'mouse' &&
      event.button === 0 &&
      !(event.target as HTMLElement).closest('.device-node')

    if (isMiddleMouse || isTouchOnBackground) {
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      panRef.current = {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        originX: viewRef.current.x,
        originY: viewRef.current.y,
      }
      setPanning(true)
      return
    }

    const isMouseOnBackground =
      event.pointerType === 'mouse' &&
      event.button === 0 &&
      !(event.target as HTMLElement).closest('.device-node')
    if (!isMouseOnBackground) return

    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const start = clientToWorld(event.clientX, event.clientY)
    const additive = event.shiftKey || event.ctrlKey || event.metaKey
    const baseSelection = additive
      ? new Set(selectedIdsRef.current)
      : new Set<string>()
    if (!additive && selectedIdsRef.current.size > 0) {
      updateSelection(new Set())
    }
    marqueeRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWorldX: start.x,
      startWorldY: start.y,
      baseSelection,
      moved: false,
    }
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const marquee = marqueeRef.current
    if (marquee && marquee.pointerId === event.pointerId) {
      if (!marquee.moved) {
        const screenDistance = Math.hypot(
          event.clientX - marquee.startClientX,
          event.clientY - marquee.startClientY,
        )
        if (screenDistance < 3) return
        marquee.moved = true
      }

      const current = clientToWorld(event.clientX, event.clientY)
      const rect: MarqueeRect = {
        x: Math.min(marquee.startWorldX, current.x),
        y: Math.min(marquee.startWorldY, current.y),
        width: Math.abs(current.x - marquee.startWorldX),
        height: Math.abs(current.y - marquee.startWorldY),
      }
      setMarqueeRect(rect)

      const nextSelection = new Set(marquee.baseSelection)
      for (const device of network.devices) {
        const intersects =
          device.position.x < rect.x + rect.width &&
          device.position.x + DEVICE_WIDTH > rect.x &&
          device.position.y < rect.y + rect.height &&
          device.position.y + DEVICE_HEIGHT > rect.y
        if (intersects) nextSelection.add(device.id)
      }
      if (!sameMembers(nextSelection, selectedIdsRef.current)) {
        updateSelection(nextSelection)
      }
      return
    }

    const pan = panRef.current
    if (!pan || pan.pointerId !== event.pointerId) return
    setView((current) => ({
      ...current,
      x: pan.originX + event.clientX - pan.clientX,
      y: pan.originY + event.clientY - pan.clientY,
    }))
  }

  const endPointerInteraction = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    const marquee = marqueeRef.current
    const isActivePan = pan?.pointerId === event.pointerId
    const isActiveMarquee = marquee?.pointerId === event.pointerId
    if (!isActivePan && !isActiveMarquee) return
    if (isActivePan) {
      panRef.current = null
      setPanning(false)
    }
    if (isActiveMarquee) {
      marqueeRef.current = null
      setMarqueeRect(null)
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <main className="workspace" aria-label="Network workspace">
      <div
        ref={viewportRef}
        className={`workspace__viewport${panning ? ' is-panning' : ''}`}
        aria-describedby="workspace-instructions"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerInteraction}
        onPointerCancel={endPointerInteraction}
        onLostPointerCapture={endPointerInteraction}
        onAuxClick={(event) => {
          if (event.button === 1) event.preventDefault()
        }}
      >
        <div
          className="workspace__world"
          style={{
            width: WORLD_WIDTH,
            height: WORLD_HEIGHT,
            transform: `translate(${view.x + WORLD_MIN_X * view.zoom}px, ${
              view.y + WORLD_MIN_Y * view.zoom
            }px) scale(${view.zoom})`,
          }}
        >
          <CableLayer network={network} />
          <PortTag network={network} />
          <div
            className="workspace__devices"
            style={{ left: WORLD_WIDTH / 2, top: WORLD_HEIGHT / 2 }}
          >
            {network.devices.map((device) => (
              <DeviceNode
                key={device.id}
                device={device}
                zoom={view.zoom}
                selected={selectedIds.has(device.id)}
                connectedInterfaceIds={connectedInterfaceIds.get(device.id)}
                onSelect={handleDeviceSelect}
                onSelectClick={handleDeviceSelectClick}
                onDragStart={handleDeviceDragStart}
                onDrag={applyDeviceDrag}
                onDragStop={handleDeviceDragStop}
                onOpenTerminal={openTerminal}
              />
            ))}
          </div>
        </div>
        {marqueeRect && (
          <div
            className="workspace__marquee"
            aria-hidden="true"
            style={{
              left: view.x + marqueeRect.x * view.zoom,
              top: view.y + marqueeRect.y * view.zoom,
              width: marqueeRect.width * view.zoom,
              height: marqueeRect.height * view.zoom,
            }}
          />
        )}
      </div>
      <div className="workspace__windows">
        {openWindows.map((entry) => {
          const device = network.devices.find((candidate) => candidate.id === entry.deviceId)
          if (!device) return null
          return (
            <TerminalWindow
              key={entry.deviceId}
              ref={(handle) => {
                if (handle) windowHandlesRef.current.set(entry.deviceId, handle)
                else windowHandlesRef.current.delete(entry.deviceId)
              }}
              device={device}
              network={network}
              updateNetwork={onNetworkChange}
              zIndex={entry.zIndex}
              initialPosition={entry.position}
              initialSize={entry.size}
              onClose={() => closeTerminal(entry.deviceId)}
              onFocus={() => focusWindow(entry.deviceId)}
            />
          )
        })}
      </div>
    </main>
  )
}
