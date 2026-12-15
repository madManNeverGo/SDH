import {
  useCallback,
  useEffect,
  useLayoutEffect,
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

const INITIAL_VIEW: View = { x: 0, y: 0, zoom: 1 }

export function Workspace({ network, onNetworkChange }: WorkspaceProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View>(INITIAL_VIEW)
  const panRef = useRef<PanStart | null>(null)
  const initializedRef = useRef(false)
  const nextZRef = useRef(20)
  const windowHandlesRef = useRef(new Map<string, TerminalWindowHandle>())
  const [view, setView] = useState<View>(INITIAL_VIEW)
  const [panning, setPanning] = useState(false)
  const [openWindows, setOpenWindows] = useState<OpenWindow[]>([])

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

  const handleDeviceMove = useCallback(
    (deviceId: string, position: DevicePosition) => {
      onNetworkChange((current) => ({
        ...current,
        devices: current.devices.map((device) =>
          device.id === deviceId ? { ...device, position } : device,
        ),
      }))
    },
    [onNetworkChange],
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

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const isMiddleMouse = event.button === 1
    const isTouchOnBackground =
      event.pointerType !== 'mouse' &&
      event.button === 0 &&
      !(event.target as HTMLElement).closest('.device-node')
    if (!isMiddleMouse && !isTouchOnBackground) return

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
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== event.pointerId) return
    setView((current) => ({
      ...current,
      x: pan.originX + event.clientX - pan.clientX,
      y: pan.originY + event.clientY - pan.clientY,
    }))
  }

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    panRef.current = null
    setPanning(false)
  }

  return (
    <main className="workspace" aria-label="Network workspace">
      <div
        ref={viewportRef}
        className={`workspace__viewport${panning ? ' is-panning' : ''}`}
        aria-describedby="workspace-instructions"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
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
                onMove={handleDeviceMove}
                onOpenTerminal={openTerminal}
              />
            ))}
          </div>
        </div>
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
