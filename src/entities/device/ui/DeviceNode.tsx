import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Rnd } from 'react-rnd'
import {
  DEVICE_KIND_LABEL,
  type Device,
  type DevicePosition,
} from '../model/types'
import { DeviceHover, type HoverPoint } from './DeviceHover'
import {
  DEVICE_HEIGHT,
  DEVICE_ICONS,
  DEVICE_WIDTH,
} from './deviceVisuals'
import './DeviceNode.css'


const hover_OPEN_DELAY_MS = 300
const hover_CLOSE_DELAY_MS = 180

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
  const [hoverOpen, sethoverOpen] = useState(false)
  const [hoverPoint, sethoverPoint] = useState<HoverPoint | null>(null)
  const hoverOpenTimerRef = useRef<number | null>(null)
  const hoverCloseTimerRef = useRef<number | null>(null)
  const cursorPointRef = useRef<HoverPoint | null>(null)
  const hoverId = useId()

  const cancelhoverOpen = useCallback(() => {
    if (hoverOpenTimerRef.current === null) return
    window.clearTimeout(hoverOpenTimerRef.current)
    hoverOpenTimerRef.current = null
  }, [])

  const cancelhoverClose = useCallback(() => {
    if (hoverCloseTimerRef.current === null) return
    window.clearTimeout(hoverCloseTimerRef.current)
    hoverCloseTimerRef.current = null
  }, [])

  const cancelhoverTimers = useCallback(() => {
    cancelhoverOpen()
    cancelhoverClose()
  }, [cancelhoverOpen, cancelhoverClose])

  const showhoverAt = useCallback(
    (point: HoverPoint) => {
      cancelhoverTimers()
      sethoverPoint(point)
      sethoverOpen(true)
    },
    [cancelhoverTimers],
  )

  const closehover = useCallback(() => {
    cancelhoverTimers()
    sethoverOpen(false)
  }, [cancelhoverTimers])

  const schedulehoverOpen = useCallback(() => {
    cancelhoverTimers()
    hoverOpenTimerRef.current = window.setTimeout(() => {
      hoverOpenTimerRef.current = null
      const point = cursorPointRef.current
      if (!point) return
      sethoverPoint(point)
      sethoverOpen(true)
    }, hover_OPEN_DELAY_MS)
  }, [cancelhoverTimers])

  const schedulehoverClose = useCallback(() => {
    cancelhoverTimers()
    hoverCloseTimerRef.current = window.setTimeout(() => {
      hoverCloseTimerRef.current = null
      sethoverOpen(false)
    }, hover_CLOSE_DELAY_MS)
  }, [cancelhoverTimers])

  useEffect(() => () => cancelhoverTimers(), [cancelhoverTimers])

  return (
    <>
      <Rnd
        className={`device-node${selected ? ' is-selected' : ''}`}
        position={device.position}
        size={{ width: DEVICE_WIDTH, height: DEVICE_HEIGHT }}
        scale={zoom}
        enableResizing={false}
        onDragStart={() => {
          closehover()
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
          aria-describedby={hoverId}
          data-device-id={device.id}
          onPointerEnter={(event) => {
            if (event.pointerType === 'touch') return
            cursorPointRef.current = { x: event.clientX, y: event.clientY }
            cancelhoverClose()
            if (hoverOpen) return
            schedulehoverOpen()
          }}
          onPointerMove={(event) => {
            if (event.pointerType === 'touch') return
            cursorPointRef.current = { x: event.clientX, y: event.clientY }
          }}
          onPointerLeave={() => {
            cursorPointRef.current = null
            schedulehoverClose()
          }}
          onFocus={(event) => {
            if (!event.currentTarget.matches(':focus-visible')) return
            const rect = event.currentTarget.getBoundingClientRect()
            showhoverAt({
              x: rect.left + rect.width / 2,
              y: rect.bottom,
            })
          }}
          onBlur={schedulehoverClose}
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
      <DeviceHover
        id={hoverId}
        device={device}
        connectedInterfaceIds={connectedInterfaceIds}
        point={hoverPoint}
        open={hoverOpen}
        onDismiss={closehover}
        onPointerEnter={cancelhoverTimers}
        onPointerLeave={schedulehoverClose}
      />
    </>
  )
}
