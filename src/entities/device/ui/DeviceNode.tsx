import { Rnd } from 'react-rnd'
import {
  DEVICE_KIND_LABEL,
  type Device,
  type DevicePosition,
} from '../model/types'
import {
  DEVICE_HEIGHT,
  DEVICE_ICONS,
  DEVICE_WIDTH,
} from './deviceVisuals'
import './DeviceNode.css'
import { memo } from 'react'

interface DeviceNodeProps {
  device: Device
  zoom: number
  selected: boolean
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
  onSelect,
  onSelectClick,
  onDragStart,
  onDrag,
  onDragStop,
  onOpenTerminal,
}: DeviceNodeProps) {
  return (
    <Rnd
      className={`device-node${selected ? ' is-selected' : ''}`}
      position={device.position}
      size={{ width: DEVICE_WIDTH, height: DEVICE_HEIGHT }}
      scale={zoom}
      enableResizing={false}
      onDragStart={() => onDragStart(device.id)}
      onDrag={(_, data) => onDrag(device.id, { x: data.x, y: data.y })}
      onDragStop={(_, data) => onDragStop(device.id, { x: data.x, y: data.y })}
      style={{ zIndex: Math.max(0, Math.round(device.position.y)) }}
    >
      <button
        type="button"
        className="device-node__surface"
        aria-label={`Open ${device.name} terminal`}
        data-device-id={device.id}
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
    
  )
})

