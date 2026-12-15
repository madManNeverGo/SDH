import "./PortTag.css";
import type { NetworkState } from "../network";
import {
  DEVICE_HEIGHT,
  DEVICE_WIDTH,
  WORLD_HEIGHT,
  WORLD_MIN_X,
  WORLD_MIN_Y,
  WORLD_WIDTH,
} from "../device";

interface Point {
  x: number;
  y: number;
}
const GAP = 90;

function centerOf(position: { x: number; y: number }): Point {
  return {
    x: position.x + DEVICE_WIDTH / 2,
    y: position.y + DEVICE_HEIGHT / 2 - 16,// -16 potomucto potomu
  };
}

function pointAlongLine(from: Point, to: Point, gap: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length <= gap * 2)
    return {
      x: WORLD_WIDTH + 99999999999999,
      y: WORLD_HEIGHT + 99999999999999,
    };

  return {
    x: from.x + (dx / length) * gap,
    y: from.y + (dy / length) * gap,
  };
}

function MoveToNotBlock(from: Point, to: Point): Point {
  const center = pointAlongLine(from, to, GAP);
  if (center.x >= to.x && center.y >= to.y) {
    return {
      x: center.x - 16,
      y: center.y +16
    };
  } else if (center.x <= to.x && center.y >= to.y) {
    return {
      x: center.x +16,
      y: center.y +16
    };
  } else if (center.x >= to.x && center.y <= to.y) {
    return {
      x: center.x +16,
      y: center.y -16
    };
  } else if (center.x <= to.x && center.y <= to.y) {
    return {
      x: center.x -16,
      y: center.y -16
    };
  }
  return center;
}

export const PortTag = ({ network }: { network: NetworkState }) => {
  return (
    <svg
      className="porttag-layer"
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
        const cordi1 = MoveToNotBlock(start,end);
        const cordi2 = MoveToNotBlock(end, start);


        return (
          <g key={link.id}>
            <rect
              x={cordi1.x - 15}
              y={cordi1.y - 7}
              fill="white"
              stroke="black"
              width={30}
              height={17}
            />
            <rect
              x={cordi2.x - 15}
              y={cordi2.y - 9}
              fill="white"
              stroke="black"
              width={40}
              height={20}
            />
            <text
              x={cordi1.x}
              y={cordi1.y}
              className="text"
              dominantBaseline="central"
              textAnchor="middle"
            >
              test
            </text>
            <text
              x={cordi2.x}
              y={cordi2.y}
              className="text"
              textAnchor="middle"
              dominantBaseline="central"
            >
              test
            </text>
          </g>
        );
      })}
    </svg>
  );
};
