import type { NetworkState } from '../../../entities/network'
import {
  DEVICE_HEIGHT,
  DEVICE_WIDTH,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../../../entities/device'

interface Point {
  x: number
  y: number
}

function centerOf(position: { x: number; y: number }): Point {
  return {
    x: position.x + DEVICE_WIDTH / 2,
    y: position.y + DEVICE_HEIGHT / 2,
  }
}


export function CableLayer({ network }: { network: NetworkState }) {
  return (
    <svg
      className="cable-layer"
      width={WORLD_WIDTH}
      height={WORLD_HEIGHT}
      viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
      aria-hidden="true"
      focusable="false"
    >
      {network.links.map((link) => {
        const from = network.devices.find((device) => device.id === link.from.deviceId)
        const to = network.devices.find((device) => device.id === link.to.deviceId)
        if (!from || !to) return null
        
        const start = centerOf(from.position)
        const end =centerOf(to.position) 
        return (
          <g key={link.id} className="cable-layer__link">
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              className="cable-layer__line"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}
    </svg>
  )
}
