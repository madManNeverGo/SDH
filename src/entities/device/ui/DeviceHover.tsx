import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEventHandler,
} from 'react'
import { createPortal } from 'react-dom'
import type { Device } from '../model/types'
import { deviceHoverConfig } from '../model/deviceHover'
import './DeviceHover.css'

const VIEWPORT_MARGIN = 8
const CURSOR_OFFSET = 14

const supportsPopover =
  typeof HTMLElement !== 'undefined' &&
  typeof HTMLElement.prototype.showPopover === 'function'

export interface HoverPoint {
  x: number
  y: number
}

interface HoverPosition {
  top: number
  left: number
  point: HoverPoint
}

interface DeviceHoverProps {
  id: string
  device: Device
  connectedInterfaceIds?: ReadonlySet<string>
  point: HoverPoint | null
  open: boolean
  onDismiss: () => void
  onPointerEnter: PointerEventHandler<HTMLDivElement>
  onPointerLeave: PointerEventHandler<HTMLDivElement>
}

export function DeviceHover({
  id,
  device,
  connectedInterfaceIds,
  point,
  open,
  onDismiss,
  onPointerEnter,
  onPointerLeave,
}: DeviceHoverProps) {
  const HoverRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<HoverPosition | null>(null)
  const [measureKey, setMeasureKey] = useState(0)
  const config = deviceHoverConfig(device, connectedInterfaceIds)

  useEffect(() => {
    if (!open) return
    const remeasure = () => setMeasureKey((key) => key + 1)
    window.addEventListener('resize', remeasure)
    return () => window.removeEventListener('resize', remeasure)
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onDismiss()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [open, onDismiss])

  useEffect(() => {
    const Hover = HoverRef.current
    if (!Hover || !supportsPopover) return
    const handleToggle = (event: Event) => {
      const { newState } = event as Event & { newState?: string }
      if (newState === 'closed') onDismiss()
    }
    Hover.addEventListener('toggle', handleToggle)
    return () => Hover.removeEventListener('toggle', handleToggle)
  }, [onDismiss])

  useLayoutEffect(() => {
    const Hover = HoverRef.current
    if (!Hover) return
    if (!open || !point) {
      if (supportsPopover) {
        try {
          Hover.hidePopover()
        } catch {
          // The popover is already closed or not connected.
        }
      }
      return
    }

    if (supportsPopover) {
      try {
        Hover.showPopover()
      } catch {
        // Ignore a popover that cannot open while disconnecting.
      }
    }

    const HoverRect = Hover.getBoundingClientRect()
    const viewportWidth = document.documentElement.clientWidth
    const viewportHeight = document.documentElement.clientHeight
    const maxLeft = Math.max(
      VIEWPORT_MARGIN,
      viewportWidth - VIEWPORT_MARGIN - HoverRect.width,
    )
    const maxTop = Math.max(
      VIEWPORT_MARGIN,
      viewportHeight - VIEWPORT_MARGIN - HoverRect.height,
    )

    let left = point.x + CURSOR_OFFSET
    if (left > maxLeft) {
      const flippedLeft = point.x - CURSOR_OFFSET - HoverRect.width
      left = flippedLeft >= VIEWPORT_MARGIN ? flippedLeft : maxLeft
    }
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft)

    let top = point.y + CURSOR_OFFSET
    if (top > maxTop) {
      const flippedTop = point.y - CURSOR_OFFSET - HoverRect.height
      top = flippedTop >= VIEWPORT_MARGIN ? flippedTop : maxTop
    }
    top = Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop)

    setPosition({ top, left, point })
  }, [open, device, connectedInterfaceIds, point, measureKey])

  if (typeof document === 'undefined') return null

  const popoverProps = supportsPopover ? { popover: 'hint' as const } : {}
  const isPositioned = open && point !== null && position?.point === point

  return createPortal(
    <div
      ref={HoverRef}
      id={id}
      role="Hover"
      className="device-hover"
      hidden={!supportsPopover && !open}
      style={{
        top: position?.top ?? 0,
        left: position?.left ?? 0,
        visibility: isPositioned ? 'visible' : 'hidden',
      }}
      {...popoverProps}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="device-hover__content">
        <div className="device-hover__meta">
          <div>Device Name: {config.name}</div>
          <div>Device Model: {config.model}</div>
          <div>Hostname: {config.hostname}</div>
        </div>
        <table className="device-hover__table">
          <caption className="visually-hidden">Interface configuration</caption>
          <thead>
            <tr>
              <th scope="col">Port</th>
              <th scope="col">Link</th>
              <th scope="col">VLAN</th>
              <th scope="col">IP Address</th>
              <th scope="col">IPv6 Address</th>
              <th scope="col">MAC Address</th>
            </tr>
          </thead>
          <tbody>
            {config.ports.map((port, index) => (
              <tr key={`${port.port}-${index}`}>
                <td>{port.port}</td>
                <td>{port.link}</td>
                <td>{port.vlan}</td>
                <td>{port.ip}</td>
                <td>{port.ipv6}</td>
                <td>{port.mac}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>,
    document.body,
  )
}
