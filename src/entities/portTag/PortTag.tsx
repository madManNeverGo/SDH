import { useLayoutEffect, useRef, useState } from "react";
import "./PortTag.css";
import { findInterfaceRef, type NetworkState } from "../network";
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

const GAP = 116;
const LABEL_OFFSET = 20;
const LABEL_HEIGHT = 30;
const LABEL_PADDING_X = 8;

function centerOf(position: { x: number; y: number }): Point {
  return {
    x: position.x + DEVICE_WIDTH / 2,
    y: position.y + DEVICE_HEIGHT / 2 - 16, // -16 potomucto potomu
  };
}

function shortPortName(name: string): string {
  return name
    .replace(/^FastEthernet/, "Fa")
    .replace(/^GigabitEthernet/, "Gi")
    .replace(/^Ethernet/, "Eth");
}

function estimateLabelWidth(label: string): number {
  return label.length * 12 + LABEL_PADDING_X * 2;
}

function labelPoints(from: Point, to: Point): [Point, Point] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);

  if (length === 0) {
    return [
      { x: from.x, y: from.y - LABEL_OFFSET },
      { x: from.x, y: from.y + LABEL_OFFSET },
    ];
  }

  const ux = dx / length;
  const uy = dy / length;
  const nx = uy;
  const ny = -ux;
  const gap = Math.min(GAP, length * 0.35);

  return [
    {
      x: from.x + ux * gap + nx * LABEL_OFFSET,
      y: from.y + uy * gap + ny * LABEL_OFFSET,
    },
    {
      x: to.x - ux * gap + nx * LABEL_OFFSET,
      y: to.y - uy * gap + ny * LABEL_OFFSET,
    },
  ];
}

function PortLabel({ x, y, label }: Point & { label: string }) {
  const textRef = useRef<SVGTextElement>(null);
  const [width, setWidth] = useState(() => estimateLabelWidth(label));

  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return;
    const measured = text.getComputedTextLength();
    if (measured > 0) setWidth(measured + LABEL_PADDING_X * 2);
  }, [label]);

  return (
    <>
      <rect
        x={x - width / 2}
        y={y - LABEL_HEIGHT / 2}
        fill="white"
        stroke="black"
        width={width}
        height={LABEL_HEIGHT}
      />
      <text
        ref={textRef}
        x={x}
        y={y}
        className="text"
        dominantBaseline="central"
        textAnchor="middle"
      >
        {label}
      </text>
    </>
  );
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
        const fromRef = findInterfaceRef(
          network,
          link.from.deviceId,
          link.from.interfaceId,
        );
        const toRef = findInterfaceRef(
          network,
          link.to.deviceId,
          link.to.interfaceId,
        );
        if (!fromRef || !toRef) return null;

        const [fromPoint, toPoint] = labelPoints(
          centerOf(fromRef.device.position),
          centerOf(toRef.device.position),
        );

        return (
          <g key={link.id}>
            <PortLabel
              x={fromPoint.x}
              y={fromPoint.y}
              label={shortPortName(fromRef.iface.name)}
            />
            <PortLabel
              x={toPoint.x}
              y={toPoint.y}
              label={shortPortName(toRef.iface.name)}
            />
          </g>
        );
      })}
    </svg>
  );
};
