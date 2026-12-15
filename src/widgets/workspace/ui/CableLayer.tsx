import type { NetworkState } from "../../../entities/network";
import {
  DEVICE_HEIGHT,
  DEVICE_WIDTH,
  WORLD_HEIGHT,
  WORLD_MIN_X,
  WORLD_MIN_Y,
  WORLD_WIDTH,
} from "../../../entities/device";

interface Point {
  x: number;
  y: number;
}

function centerOf(position: { x: number; y: number }): Point {
  return {
    x: position.x + DEVICE_WIDTH / 2 ,
    y: position.y + DEVICE_HEIGHT / 2 - 16, // -16 potomucto potomu
  };
}

function pointAlongLine(from: Point, to: Point, gap: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length <= gap * 2)
    return {
      x: (from.x + to.x) * 0.5,
      y: (from.y + to.y) * 0.5,
    };

  return {
    x: from.x + (dx / length) * gap,
    y: from.y + (dy / length) * gap,
  };
}


export function CableLayer({ network }: { network: NetworkState }) {
  return (
    <svg
      className="cable-layer"
      width={WORLD_WIDTH}
      height={WORLD_HEIGHT}
      viewBox={`${WORLD_MIN_X} ${WORLD_MIN_Y} ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
      aria-hidden="true"
      focusable="false"
    >
      {network.links.map((link) => {
        const from = network.devices.find(
          (device) => device.id === link.from.deviceId,
        );
        const to = network.devices.find(
          (device) => device.id === link.to.deviceId,
        );
        if (!from || !to) return null;

        const start = centerOf(from.position);
        const end = centerOf(to.position);
        const cordi1 = pointAlongLine(start, end, 90);
        const cordi2 = pointAlongLine(end, start, 90);

        return (
          <g key={link.id}>
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              className="cable-layer__line"
              vectorEffect="non-scaling-stroke"
            />
            <circle r={4} cx={cordi1.x} cy={cordi1.y} fill="black" />
            <circle r={4} cx={cordi2.x} cy={cordi2.y} fill="black" />
          </g>
        );
      })}
    </svg>
  );
}
