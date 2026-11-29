import {
  useEffect,
  useId,
  useImperativeHandle,
  useState,
  type KeyboardEvent,
  type Ref,
} from 'react'
import { Rnd } from 'react-rnd'
import type { Device } from '../../../entities/device'
import { DEVICE_ICONS, DEVICE_KIND_LABEL } from '../../../entities/device'
import type { NetworkState } from '../../../entities/network'
import { TerminalSession } from '../../../features/terminal'
import { clamp } from '../../../shared/lib'
import './TerminalWindow.css'

const TITLEBAR_HEIGHT = 38
const WINDOW_BORDER = 2
const MINIMIZED_HEIGHT = TITLEBAR_HEIGHT + WINDOW_BORDER

interface TerminalWindowProps {
  device: Device
  network: NetworkState
  updateNetwork: (updater: (network: NetworkState) => NetworkState) => void
  zIndex: number
  initialPosition: { x: number; y: number }
  initialSize: { width: number; height: number }
  onClose: () => void
  onFocus: () => void
  ref?: Ref<TerminalWindowHandle>
}

export interface TerminalWindowHandle {
  /** Bring a minimized window back and put the cursor in its terminal. */
  activate: () => void
}

type Bounds = {
  position: { x: number; y: number }
  size: { width: number; height: number }
}

function MinimizeIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="M2 8.5h8" />
    </svg>
  )
}

function MaximizeIcon({ restored }: { restored: boolean }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      {restored ? (
        <>
          <path d="M3.5 3.5V2h6.5v6.5H8.5" />
          <path d="M2 5.5h6.5V12H2z" />
        </>
      ) : (
        <path d="M2 2h8v8H2z" />
      )}
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true">
      <path d="m2.5 2.5 7 7m0-7-7 7" />
    </svg>
  )
}

export function TerminalWindow({
  device,
  network,
  updateNetwork,
  zIndex,
  initialPosition,
  initialSize,
  onClose,
  onFocus,
  ref,
}: TerminalWindowProps) {
  const [position, setPosition] = useState(initialPosition)
  const [size, setSize] = useState(initialSize)
  const [restoreBounds, setRestoreBounds] = useState<Bounds>({
    position: initialPosition,
    size: initialSize,
  })
  const [minimized, setMinimized] = useState(false)
  const [maximized, setMaximized] = useState(false)
  const [focusRequest, setFocusRequest] = useState(1)
  const [announcement, setAnnouncement] = useState('')
  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  const titleId = useId()
  const bodyId = useId()

  useEffect(() => {
    const onViewportResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onViewportResize)
    return () => window.removeEventListener('resize', onViewportResize)
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      activate() {
        setMinimized(false)
        setFocusRequest((current) => current + 1)
      },
    }),
    [],
  )

  const toggleMinimize = () => {
    setMinimized((current) => !current)
    setFocusRequest((current) => current + 1)
    onFocus()
  }

  const toggleMaximize = () => {
    if (maximized) {
      setPosition(restoreBounds.position)
      setSize(restoreBounds.size)
      setMaximized(false)
    } else {
      setRestoreBounds({ position, size })
      setMaximized(true)
      setMinimized(false)
    }
    setFocusRequest((current) => current + 1)
    onFocus()
  }

  const moveBy = (dx: number, dy: number) => {
    if (maximized) return
    const currentHeight = minimized ? MINIMIZED_HEIGHT : size.height
    const maxX = Math.max(0, viewport.width - size.width)
    const maxY = Math.max(0, viewport.height - currentHeight)
    setPosition((current) => ({
      x: clamp(current.x + dx, 0, maxX),
      y: clamp(current.y + dy, 0, maxY),
    }))
    const direction = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down'
    setAnnouncement(`Moved ${direction}.`)
  }

  const handleGripKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = 16
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      moveBy(-step, 0)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      moveBy(step, 0)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveBy(0, -step)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveBy(0, step)
    }
  }

  return (
    <Rnd
      className="terminal-window"
      position={maximized ? { x: 0, y: 0 } : position}
      size={
        maximized
          ? { width: viewport.width, height: viewport.height }
          : { width: size.width, height: minimized ? MINIMIZED_HEIGHT : size.height }
      }
      minWidth={360}
      minHeight={minimized ? MINIMIZED_HEIGHT : 220}
      bounds="parent"
      dragHandleClassName="terminal-window__titlebar"
      cancel=".terminal-window__control"
      disableDragging={maximized}
      enableResizing={!maximized && !minimized}
      onDrag={(_, data) => setPosition({ x: data.x, y: data.y })}
      onResize={(_, __, ref, ___, nextPosition) => {
        setPosition(nextPosition)
        setSize({ width: ref.offsetWidth, height: ref.offsetHeight })
      }}
      onDragStart={onFocus}
      onResizeStart={onFocus}
      style={{ zIndex }}
    >
      <section
        className={`terminal-window__frame${minimized ? ' is-minimized' : ''}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        tabIndex={-1}
        onPointerDownCapture={(event) => {
          onFocus()
          if (!(event.target as HTMLElement).closest('.terminal-session')) {
            event.currentTarget.focus({ preventScroll: true })
          }
        }}
      >
        <header
          className="terminal-window__titlebar"
          onDoubleClick={(event) => {
            if ((event.target as HTMLElement).closest('button')) return
            toggleMaximize()
          }}
        >
          <button
            type="button"
            className="terminal-window__grip"
            aria-label={`Move ${device.name} terminal window. Use the arrow keys to move it.`}
            onKeyDown={handleGripKeyDown}
            onClick={() => setFocusRequest((current) => current + 1)}
          >
            <svg viewBox="0 0 8 16" aria-hidden="true">
              <circle cx="2" cy="3" r="1" />
              <circle cx="6" cy="3" r="1" />
              <circle cx="2" cy="8" r="1" />
              <circle cx="6" cy="8" r="1" />
              <circle cx="2" cy="13" r="1" />
              <circle cx="6" cy="13" r="1" />
            </svg>
          </button>
          <img className="terminal-window__icon" src={DEVICE_ICONS[device.kind]} alt="" />
          <div className="terminal-window__titles">
            <h2 id={titleId} className="terminal-window__title">
              {device.name}
            </h2>
            <span className="terminal-window__subtitle">
              {DEVICE_KIND_LABEL[device.kind]} terminal
            </span>
          </div>
          <div className="terminal-window__controls">
            <button
              type="button"
              className="terminal-window__control"
              aria-label={
                minimized ? `Restore ${device.name} terminal` : `Minimize ${device.name} terminal`
              }
              aria-controls={bodyId}
              aria-expanded={!minimized}
              onClick={toggleMinimize}
            >
              <MinimizeIcon />
            </button>
            <button
              type="button"
              className="terminal-window__control"
              aria-label={
                maximized ? `Restore ${device.name} terminal` : `Maximize ${device.name} terminal`
              }
              onClick={toggleMaximize}
            >
              <MaximizeIcon restored={maximized} />
            </button>
            <button
              type="button"
              className="terminal-window__control terminal-window__control--close"
              aria-label={`Close ${device.name} terminal`}
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
        </header>
        <div id={bodyId} className="terminal-window__body" hidden={minimized}>
          <TerminalSession
            device={device}
            network={network}
            updateNetwork={updateNetwork}
            onClose={onClose}
            focusRequest={focusRequest}
          />
        </div>
        
        <span className="visually-hidden" aria-live="polite">
          {announcement}
        </span>
      </section>
    </Rnd>
  )
}
