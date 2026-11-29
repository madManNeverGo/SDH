import { Rnd } from 'react-rnd'
import { clamp } from '../../../shared/lib'
import {
  DEVICE_KIND_LABEL,
  type Device,
  type DevicePosition,
} from '../model/types'
import {
  DEVICE_HEIGHT,
  DEVICE_ICONS,
  DEVICE_WIDTH,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './deviceVisuals'
import './DeviceNode.css'

interface DeviceNodeProps {
  device: Device
  zoom: number
  onMove: (deviceId: string, position: DevicePosition) => void
  onOpenTerminal: (deviceId: string) => void
}

export function DeviceNode({ device, zoom, onMove, onOpenTerminal }: DeviceNodeProps) {
  const move = (x: number, y: number) => {
    onMove(device.id, {
      x: clamp(x, 0, WORLD_WIDTH - DEVICE_WIDTH),
      y: clamp(y, 0, WORLD_HEIGHT - DEVICE_HEIGHT),
    })
  }

  return (
    <Rnd
      className="device-node"
      position={device.position}
      size={{ width: DEVICE_WIDTH, height: DEVICE_HEIGHT }}
      scale={zoom}
      enableResizing={false}
      onDrag={(_, data) => move(data.x, data.y)}
      onDragStop={(_, data) => move(data.x, data.y)}
      style={{ zIndex: Math.round(device.position.y) }}
    >
      <button
        type="button"
        className="device-node__surface"
        aria-label={`Open ${device.name} terminal`}
        data-device-id={device.id}
        onDoubleClick={() => onOpenTerminal(device.id)}
        onClick={(event) => {
          if (event.detail === 0) onOpenTerminal(device.id)
        }}
        
      >
        <img
          className="device-node__icon"
          src={DEVICE_ICONS[device.kind]}
          alt=""
          draggable={false}
        />
        {/* <span className="device-node__name">{device.name}</span>
        <span className="device-node__kind">{DEVICE_KIND_LABEL[device.kind]}</span> */}
      </button>
    </Rnd>
  )
}
