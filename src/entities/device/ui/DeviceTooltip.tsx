import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEventHandler,
} from 'react'
import { createPortal } from 'react-dom'
import type { Device } from '../model/types'
import { deviceTooltipConfig } from '../model/deviceTooltip'
import './DeviceTooltip.css'

const VIEWPORT_MARGIN = 8
const CURSOR_OFFSET = 14

const supportsPopover =
  typeof HTMLElement !== 'undefined' &&
  typeof HTMLElement.prototype.showPopover === 'function'

export interface TooltipPoint {
  x: number
  y: number
}

interface TooltipPosition {
  top: number
  left: number
  point: TooltipPoint
}

interface DeviceTooltipProps {
  id: string
  device: Device
  connectedInterfaceIds?: ReadonlySet<string>
  point: TooltipPoint | null
  open: boolean
  onDismiss: () => void
  onPointerEnter: PointerEventHandler<HTMLDivElement>
  onPointerLeave: PointerEventHandler<HTMLDivElement>
}

export function DeviceTooltip({
  id,
  device,
  connectedInterfaceIds,
  point,
  open,
  onDismiss,
  onPointerEnter,
  onPointerLeave,
}: DeviceTooltipProps) {
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<TooltipPosition | null>(null)
  const [measureKey, setMeasureKey] = useState(0)
  const config = deviceTooltipConfig(device, connectedInterfaceIds)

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
    const tooltip = tooltipRef.current
    if (!tooltip || !supportsPopover) return
    const handleToggle = (event: Event) => {
      const { newState } = event as Event & { newState?: string }
      if (newState === 'closed') onDismiss()
    }
    tooltip.addEventListener('toggle', handleToggle)
    return () => tooltip.removeEventListener('toggle', handleToggle)
  }, [onDismiss])

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current
    if (!tooltip) return
    if (!open || !point) {
      if (supportsPopover) {
        try {
          tooltip.hidePopover()
        } catch {
          // The popover is already closed or not connected.
        }
      }
      return
    }

    if (supportsPopover) {
      try {
        tooltip.showPopover()
      } catch {
        // Ignore a popover that cannot open while disconnecting.
      }
    }

    const tooltipRect = tooltip.getBoundingClientRect()
    const viewportWidth = document.documentElement.clientWidth
    const viewportHeight = document.documentElement.clientHeight
    const maxLeft = Math.max(
      VIEWPORT_MARGIN,
      viewportWidth - VIEWPORT_MARGIN - tooltipRect.width,
    )
    const maxTop = Math.max(
      VIEWPORT_MARGIN,
      viewportHeight - VIEWPORT_MARGIN - tooltipRect.height,
    )

    let left = point.x + CURSOR_OFFSET
    if (left > maxLeft) {
      const flippedLeft = point.x - CURSOR_OFFSET - tooltipRect.width
      left = flippedLeft >= VIEWPORT_MARGIN ? flippedLeft : maxLeft
    }
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft)

    let top = point.y + CURSOR_OFFSET
    if (top > maxTop) {
      const flippedTop = point.y - CURSOR_OFFSET - tooltipRect.height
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
      ref={tooltipRef}
      id={id}
      role="tooltip"
      className="device-tooltip"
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
      <div className="device-tooltip__content">
        <div className="device-tooltip__meta">
          <div>Device Name: {config.name}</div>
          <div>Device Model: {config.model}</div>
          <div>Hostname: {config.hostname}</div>
        </div>
        <table className="device-tooltip__table">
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
