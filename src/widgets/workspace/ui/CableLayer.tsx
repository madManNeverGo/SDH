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

function borderPoint(from: Point, to: Point): Point {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (dx === 0 && dy === 0) return from
  const scaleX = dx === 0 ? Number.POSITIVE_INFINITY : DEVICE_WIDTH / 2 / Math.abs(dx)
  const scaleY = dy === 0 ? Number.POSITIVE_INFINITY : DEVICE_HEIGHT / 2 / Math.abs(dy)
  const scale = Math.min(scaleX, scaleY)
  return { x: from.x + dx * scale, y: from.y + dy * scale }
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
        const fromCenter = centerOf(from.position)
        const toCenter = centerOf(to.position)
        const start = borderPoint(fromCenter, toCenter)
        const end = borderPoint(toCenter, fromCenter)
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
            <circle cx={start.x} cy={start.y} r={3} className="cable-layer__port" />
            <circle cx={end.x} cy={end.y} r={3} className="cable-layer__port" />
          </g>
        )
      })}
    </svg>
  )
}
