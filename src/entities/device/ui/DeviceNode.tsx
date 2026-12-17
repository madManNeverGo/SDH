import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Rnd } from 'react-rnd'
import {
  DEVICE_KIND_LABEL,
  type Device,
  type DevicePosition,
} from '../model/types'
import { DeviceTooltip, type TooltipPoint } from './DeviceTooltip'
import {
  DEVICE_HEIGHT,
  DEVICE_ICONS,
  DEVICE_WIDTH,
} from './deviceVisuals'
import './DeviceNode.css'


const TOOLTIP_OPEN_DELAY_MS = 300
const TOOLTIP_CLOSE_DELAY_MS = 180

interface DeviceNodeProps {
  device: Device
  zoom: number
  selected: boolean
  connectedInterfaceIds?: ReadonlySet<string>
  onSelect: (deviceId: string, additive: boolean) => void
  onSelectClick: (deviceId: string, additive: boolean) => void
  onDragStart: (deviceId: string) => void
  onDrag: (deviceId: string, position: DevicePosition) => void
  onDragStop: (deviceId: string, position: DevicePosition) => void
  onOpenTerminal: (deviceId: string) => void
}

export function DeviceNode({
  device,
  zoom,
  selected,
  connectedInterfaceIds,
  onSelect,
  onSelectClick,
  onDragStart,
  onDrag,
  onDragStop,
  onOpenTerminal,
}: DeviceNodeProps) {
  const [tooltipOpen, setTooltipOpen] = useState(false)
  const [tooltipPoint, setTooltipPoint] = useState<TooltipPoint | null>(null)
  const tooltipOpenTimerRef = useRef<number | null>(null)
  const tooltipCloseTimerRef = useRef<number | null>(null)
  const cursorPointRef = useRef<TooltipPoint | null>(null)
  const tooltipId = useId()

  const cancelTooltipOpen = useCallback(() => {
    if (tooltipOpenTimerRef.current === null) return
    window.clearTimeout(tooltipOpenTimerRef.current)
    tooltipOpenTimerRef.current = null
  }, [])

  const cancelTooltipClose = useCallback(() => {
    if (tooltipCloseTimerRef.current === null) return
    window.clearTimeout(tooltipCloseTimerRef.current)
    tooltipCloseTimerRef.current = null
  }, [])

  const cancelTooltipTimers = useCallback(() => {
    cancelTooltipOpen()
    cancelTooltipClose()
  }, [cancelTooltipOpen, cancelTooltipClose])

  const showTooltipAt = useCallback(
    (point: TooltipPoint) => {
      cancelTooltipTimers()
      setTooltipPoint(point)
      setTooltipOpen(true)
    },
    [cancelTooltipTimers],
  )

  const closeTooltip = useCallback(() => {
    cancelTooltipTimers()
    setTooltipOpen(false)
  }, [cancelTooltipTimers])

  const scheduleTooltipOpen = useCallback(() => {
    cancelTooltipTimers()
    tooltipOpenTimerRef.current = window.setTimeout(() => {
      tooltipOpenTimerRef.current = null
      const point = cursorPointRef.current
      if (!point) return
      setTooltipPoint(point)
      setTooltipOpen(true)
    }, TOOLTIP_OPEN_DELAY_MS)
  }, [cancelTooltipTimers])

  const scheduleTooltipClose = useCallback(() => {
    cancelTooltipTimers()
    tooltipCloseTimerRef.current = window.setTimeout(() => {
      tooltipCloseTimerRef.current = null
      setTooltipOpen(false)
    }, TOOLTIP_CLOSE_DELAY_MS)
  }, [cancelTooltipTimers])

  useEffect(() => () => cancelTooltipTimers(), [cancelTooltipTimers])

  return (
    <>
      <Rnd
        className={`device-node${selected ? ' is-selected' : ''}`}
        position={device.position}
        size={{ width: DEVICE_WIDTH, height: DEVICE_HEIGHT }}
        scale={zoom}
        enableResizing={false}
        onDragStart={() => {
          closeTooltip()
          onDragStart(device.id)
        }}
        onDrag={(_, data) => onDrag(device.id, { x: data.x, y: data.y })}
        onDragStop={(_, data) => onDragStop(device.id, { x: data.x, y: data.y })}
        style={{ zIndex: Math.max(0, Math.round(device.position.y)) }}
      >
        <button
          type="button"
          className="device-node__surface"
          aria-label={`Open ${device.name} terminal`}
          aria-describedby={tooltipId}
          data-device-id={device.id}
          onPointerEnter={(event) => {
            if (event.pointerType === 'touch') return
            cursorPointRef.current = { x: event.clientX, y: event.clientY }
            cancelTooltipClose()
            if (tooltipOpen) return
            scheduleTooltipOpen()
          }}
          onPointerMove={(event) => {
            if (event.pointerType === 'touch') return
            cursorPointRef.current = { x: event.clientX, y: event.clientY }
          }}
          onPointerLeave={() => {
            cursorPointRef.current = null
            scheduleTooltipClose()
          }}
          onFocus={(event) => {
            if (!event.currentTarget.matches(':focus-visible')) return
            const rect = event.currentTarget.getBoundingClientRect()
            showTooltipAt({
              x: rect.left + rect.width / 2,
              y: rect.bottom,
            })
          }}
          onBlur={scheduleTooltipClose}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            onSelect(device.id, event.shiftKey || event.ctrlKey || event.metaKey)
          }}
          onDoubleClick={() => onOpenTerminal(device.id)}
          onClick={(event) => {
            if (event.detail === 0) {
              onOpenTerminal(device.id)
              return
            }
            onSelectClick(device.id, event.shiftKey || event.ctrlKey || event.metaKey)
          }}
        >
          <img
            className="device-node__icon"
            src={DEVICE_ICONS[device.kind]}
            alt=""
            draggable={false}
          />
          <span className="device-node__name">{device.name}</span>
          <span className="device-node__name">{DEVICE_KIND_LABEL[device.kind]}</span>
        </button>
      </Rnd>
      <DeviceTooltip
        id={tooltipId}
        device={device}
        connectedInterfaceIds={connectedInterfaceIds}
        point={tooltipPoint}
        open={tooltipOpen}
        onDismiss={closeTooltip}
        onPointerEnter={cancelTooltipTimers}
        onPointerLeave={scheduleTooltipClose}
      />
    </>
  )
}
