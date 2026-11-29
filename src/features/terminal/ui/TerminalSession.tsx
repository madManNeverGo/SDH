import { useEffect, useId, useRef } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import type { Device } from '../../../entities/device'
import type { NetworkState } from '../../../entities/network'
import { completeCommandLine } from '../../../shared/lib'
import {
  completionCandidates,
  executeCommand,
  isHostDevice,
  promptFor,
  type ShellMode,
} from '../model'
import './TerminalSession.css'

interface TerminalSessionProps {
  device: Device
  network: NetworkState
  updateNetwork: (updater: (network: NetworkState) => NetworkState) => void
  onClose: () => void
  focusRequest?: number
}

function bannerFor(device: Device): string[] {
  if (isHostDevice(device)) {
    return [
      'Microsoft Windows [Version 10.0.19045.3803]',
      '(c) Microsoft Corporation. All rights reserved.',
      '',
    ]
  }
  if (device.kind === 'router') {
    return [
      'Cisco IOS Software, ISR4331 Software (ISR4331-UNIVERSALK9-M), Version 16.9(3)',
      'Copyright (c) 1986-2019 by Cisco Systems, Inc.',
      '',
    ]
  }
  return [
    'Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE',
    'Copyright (c) 1986-2013 by Cisco Systems, Inc.',
    '',
  ]
}

export function TerminalSession({
  device,
  network,
  updateNetwork,
  onClose,
  focusRequest = 0,
}: TerminalSessionProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const deviceRef = useRef(device)
  const networkRef = useRef(network)
  const updateNetworkRef = useRef(updateNetwork)
  const onCloseRef = useRef(onClose)
  const inputRef = useRef('')
  const cursorRef = useRef(0)
  const historyRef = useRef<string[]>([])
  const historyIndexRef = useRef(0)
  const modeRef = useRef<ShellMode>('user')
  const interfaceIdRef = useRef<string | undefined>(undefined)
  const instructionsId = useId()

  useEffect(() => {
    deviceRef.current = device
    networkRef.current = network
    updateNetworkRef.current = updateNetwork
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const term = new Terminal({
      convertEol: true,
      cursorBlink: true,
      fontFamily: '"Cascadia Mono", "Consolas", "Courier New", monospace',
      fontSize: 14,
      lineHeight: 1.2,
      scrollback: 5000,
      screenReaderMode: true,
      theme: {
        background: '#ffffff',
        foreground: '#111111',
        cursor: '#111111',
        cursorAccent: '#ffffff',
        selectionBackground: '#d4d4d4',
        selectionForeground: '#111111',
      },
    })
    const fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    term.open(container)
    term.textarea?.setAttribute('aria-label', `${deviceRef.current.name} terminal input`)
    term.textarea?.setAttribute('aria-describedby', instructionsId)
    terminalRef.current = term
    fitAddonRef.current = fitAddon

    const prompt = () => promptFor(deviceRef.current, modeRef.current, interfaceIdRef.current)

    const writePrompt = () => {
      term.write(`${prompt()} `)
    }

    const redraw = (clearLine: boolean) => {
      if (clearLine) term.write('\r\x1b[K')
      term.write(prompt() + inputRef.current)
      const back = inputRef.current.length - cursorRef.current
      if (back > 0) term.write(`\x1b[${back}D`)
    }

    const writeOutput = (lines: string[]) => {
      for (const line of lines) term.writeln(line)
    }

    const submit = () => {
      const value = inputRef.current
      term.write('\r\n')
      inputRef.current = ''
      cursorRef.current = 0
      historyIndexRef.current = historyRef.current.length

      if (!value.trim()) {
        writePrompt()
        return
      }

      historyRef.current.push(value)
      historyIndexRef.current = historyRef.current.length
      const result = executeCommand(
        {
          device: deviceRef.current,
          network: networkRef.current,
          mode: modeRef.current,
          interfaceId: interfaceIdRef.current,
          updateNetwork: updateNetworkRef.current,
          close: () => onCloseRef.current(),
        },
        value,
      )

      if (result.clear) {
        term.clear()
      }
      if (result.lines.length > 0) {
        writeOutput(result.lines)
      }
      if (result.mode) modeRef.current = result.mode
      if (result.interfaceId !== undefined) {
        interfaceIdRef.current = result.interfaceId ?? undefined
      }
      if (result.close) {
        onCloseRef.current()
        return
      }

      // Let React apply any network change (for example a new hostname) before
      // printing the next prompt.
      window.requestAnimationFrame(() => {
        if (!terminalRef.current) return
        writePrompt()
      })
    }

    const handleTab = () => {
      const candidates = completionCandidates(
        deviceRef.current,
        networkRef.current,
        modeRef.current,
        interfaceIdRef.current,
        inputRef.current,
      )
      const completion = completeCommandLine(inputRef.current, candidates)
      if (completion.matches.length === 0) {
        term.write('\x07')
        return
      }
      if (completion.matches.length === 1) {
        inputRef.current = completion.value
        cursorRef.current = inputRef.current.length
        redraw(true)
        return
      }

      term.write('\r\n')
      term.writeln(completion.matches.join('  '))
      inputRef.current = completion.value
      cursorRef.current = inputRef.current.length
      redraw(false)
    }

    const handleData = (raw: string) => {
      const data = raw.replace(/\r\n/g, '\r')
      for (const char of data) {
        if (char === '\r' || char === '\n') {
          submit()
          continue
        }
        if (char === '\t') {
          handleTab()
          continue
        }
        if (char === '\x7f') {
          if (cursorRef.current > 0) {
            const atEnd = cursorRef.current === inputRef.current.length
            inputRef.current =
              inputRef.current.slice(0, cursorRef.current - 1) +
              inputRef.current.slice(cursorRef.current)
            cursorRef.current -= 1
            if (atEnd) {
              term.write('\b \b')
            } else {
              redraw(true)
            }
          }
          continue
        }
        if (char === '\x03') {
          term.write('^C\r\n')
          inputRef.current = ''
          cursorRef.current = 0
          writePrompt()
          continue
        }
        if (char === '\x0c') {
          term.clear()
          redraw(false)
          continue
        }
        if (char === '\x15') {
          inputRef.current = ''
          cursorRef.current = 0
          redraw(true)
          continue
        }
        if (char === '\x1b') {
          continue
        }
        if (char >= ' ') {
          if (cursorRef.current === inputRef.current.length) {
            inputRef.current += char
            cursorRef.current += 1
            term.write(char)
          } else {
            inputRef.current =
              inputRef.current.slice(0, cursorRef.current) +
              char +
              inputRef.current.slice(cursorRef.current)
            cursorRef.current += 1
            redraw(true)
          }
        }
      }
    }

    const handleEscapeSequence = (sequence: string) => {
      if (sequence === '\x1b[A' || sequence === '\x1bOA') {
        if (historyIndexRef.current > 0) {
          historyIndexRef.current -= 1
          inputRef.current = historyRef.current[historyIndexRef.current] ?? ''
          cursorRef.current = inputRef.current.length
          redraw(true)
        }
        return true
      }
      if (sequence === '\x1b[B' || sequence === '\x1bOB') {
        if (historyIndexRef.current < historyRef.current.length - 1) {
          historyIndexRef.current += 1
          inputRef.current = historyRef.current[historyIndexRef.current] ?? ''
        } else {
          historyIndexRef.current = historyRef.current.length
          inputRef.current = ''
        }
        cursorRef.current = inputRef.current.length
        redraw(true)
        return true
      }
      if (sequence === '\x1b[C' || sequence === '\x1bOC') {
        if (cursorRef.current < inputRef.current.length) {
          cursorRef.current += 1
          term.write('\x1b[C')
        }
        return true
      }
      if (sequence === '\x1b[D' || sequence === '\x1bOD') {
        if (cursorRef.current > 0) {
          cursorRef.current -= 1
          term.write('\x1b[D')
        }
        return true
      }
      if (sequence === '\x1b[H' || sequence === '\x1bOH') {
        cursorRef.current = 0
        redraw(true)
        return true
      }
      if (sequence === '\x1b[F' || sequence === '\x1bOF') {
        cursorRef.current = inputRef.current.length
        redraw(true)
        return true
      }
      if (sequence === '\x1b[3~') {
        if (cursorRef.current < inputRef.current.length) {
          inputRef.current =
            inputRef.current.slice(0, cursorRef.current) +
            inputRef.current.slice(cursorRef.current + 1)
          redraw(true)
        }
        return true
      }
      return false
    }

    // xterm delivers escape sequences as one data chunk. The generic handler
    // above ignores ESC, so intercept known sequences before it sees them.
    const dataDisposable = term.onData((data) => {
      if (data.startsWith('\x1b') && handleEscapeSequence(data)) return
      handleData(data)
    })

    const resizeObserver = new ResizeObserver(() => {
      if (!container.isConnected) return
      if (container.clientWidth === 0 || container.clientHeight === 0) return
      try {
        fitAddon.fit()
      } catch {
        // The terminal can be between layout passes while a window is resized.
      }
    })
    resizeObserver.observe(container)

    for (const line of bannerFor(deviceRef.current)) term.writeln(line)
    writePrompt()
    window.requestAnimationFrame(() => {
      try {
        fitAddon.fit()
      } catch {
        // Ignore a fit attempted before layout is ready.
      }
      term.focus()
    })

    return () => {
      resizeObserver.disconnect()
      dataDisposable.dispose()
      term.dispose()
      terminalRef.current = null
      fitAddonRef.current = null
    }
  }, [instructionsId])

  useEffect(() => {
    terminalRef.current?.textarea?.setAttribute(
      'aria-label',
      `${device.name} terminal input`,
    )
  }, [device.name])

  useEffect(() => {
    if (focusRequest > 0) {
      terminalRef.current?.focus()
    }
  }, [focusRequest])

  return (
    <div className="terminal-session">
      <p id={instructionsId} className="visually-hidden">
        {device.name} terminal. Type help to list commands. Press Tab to complete a
        command. Use the up and down arrow keys for command history.
      </p>
      <div ref={containerRef} className="terminal-session__screen" />
    </div>
  )
}
