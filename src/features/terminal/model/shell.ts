import type { Device, DeviceInterface } from '../../../entities/device'
import {
  deviceAddresses,
  type NetworkState,
} from '../../../entities/network'
import { tokenizeCommandLine } from '../../../shared/lib'

export type ShellMode = 'user' | 'privileged' | 'config' | 'interface'

export interface ShellState {
  mode: ShellMode
  interfaceId?: string
}

export interface CommandContext {
  device: Device
  network: NetworkState
  mode: ShellMode
  interfaceId?: string
  updateNetwork: (updater: (network: NetworkState) => NetworkState) => void
  close: () => void
}

export interface CommandResult {
  lines: string[]
  mode?: ShellMode
  interfaceId?: string | null
  clear?: boolean
  close?: boolean
}

export function isHostDevice(device: Device): boolean {
  return device.kind === 'pc' || device.kind === 'server'
}

export function hostnameOf(device: Device): string {
  return device.name.replace(/\s+/g, '-')
}

export function promptFor(device: Device, mode: ShellMode, interfaceId?: string): string {
  if (isHostDevice(device)) return 'C:\\>'
  const host = hostnameOf(device)
  switch (mode) {
    case 'user':
      return `${host}>`
    case 'privileged':
      return `${host}#`
    case 'config':
      return `${host}(config)#`
    case 'interface': {
      const iface = device.interfaces.find((candidate) => candidate.id === interfaceId)
      const short = iface?.name.replace(/^(FastEthernet|GigabitEthernet|Ethernet)/, '') ?? ''
      return `${host}(config-if${short ? `-${short}` : ''})#`
    }
  }
}

export function interfaceNames(device: Device): string[] {
  return device.interfaces.map((iface) => iface.name)
}

export function vlanIds(device: Device): string[] {
  return (device.vlans ?? []).map((vlan) => String(vlan.id))
}

function commandNames(device: Device, mode: ShellMode): string[] {
  if (isHostDevice(device)) {
    return ['help', 'ipconfig', 'ping', 'nslookup', 'tracert', 'netsh', 'cls', 'exit']
  }
  switch (mode) {
    case 'user':
      return ['enable', 'exit', 'ping', 'help']
    case 'privileged':
      return ['configure', 'disable', 'show', 'ping', 'help', 'exit']
    case 'config':
      return ['interface', 'hostname', 'exit', 'end', 'do', 'help']
    case 'interface':
      return ['ip', 'shutdown', 'no', 'switchport', 'exit', 'end', 'do', 'help']
  }
}

function netshCandidates(device: Device, tokens: string[]): string[] {
  const lower = tokens.map((token) => token.toLowerCase())
  const adapterNames = device.interfaces.map((iface) => `name=${iface.name}`)
  if (lower.length <= 1) return ['interface']
  if (lower[1] !== 'interface') return ['interface']
  if (lower.length <= 2) return ['ip', 'set']
  if (lower[2] === 'ip') {
    if (lower.length <= 3) return ['set']
    if (lower[3] === 'set') {
      if (lower.length <= 4) return ['address', 'dns']
      if (lower[4] === 'address' || lower[4] === 'dns') {
        return [...adapterNames, 'static']
      }
    }
  }
  if (lower[2] === 'set') {
    if (lower.length <= 3) return ['interface']
    if (lower[3] === 'interface') {
      return [...adapterNames, 'admin=enable', 'admin=disable']
    }
  }
  return []
}

export function completionCandidates(
  device: Device,
  network: NetworkState,
  mode: ShellMode,
  _interfaceId: string | undefined,
  input: string,
): string[] {
  const endsWithSpace = /\s$/.test(input)
  const allTokens = tokenizeCommandLine(input)
  const completed = endsWithSpace ? allTokens : allTokens.slice(0, -1)
  const lower = completed.map((token) => token.toLowerCase())

  if (completed.length === 0) return commandNames(device, mode)

  const first = lower[0]
  if (first === 'netsh' && isHostDevice(device)) return netshCandidates(device, completed)

  if (isHostDevice(device)) {
    if (first === 'ipconfig') return completed.length === 1 ? ['/all'] : []
    if (first === 'ping' || first === 'tracert') {
      if (completed.length > 1) return []
      return deviceAddresses(network).flatMap((entry) => [entry.address, entry.label.split(' ')[0]])
    }
    if (first === 'nslookup') {
      if (completed.length > 1) return []
      return deviceAddresses(network).map((entry) => entry.label.split(' ')[0])
    }
    return []
  }

  if (first === 'configure') return ['terminal']
  if (first === 'show') {
    if (completed.length === 1) return ['ip', 'vlan', 'running-config']
    if (lower[1] === 'ip') {
      if (completed.length === 2) return ['interface']
      if (lower[2] === 'interface') return ['brief']
    }
    if (lower[1] === 'vlan') return ['brief']
    return []
  }
  if (first === 'interface') return interfaceNames(device)
  if (first === 'hostname') return []
  if (first === 'no') return ['shutdown']
  if (first === 'do') return commandNames(device, 'privileged').filter((name) => name !== 'exit')
  if (first === 'switchport') {
    if (completed.length === 1) return ['access']
    if (lower[1] !== 'access') return []
    if (completed.length === 2) return ['vlan']
    if (lower[2] === 'vlan' && completed.length === 3) return vlanIds(device)
    return []
  }
  if (first === 'ip') return ['address']
  if (first === 'ping') {
    return deviceAddresses(network).flatMap((entry) => [entry.address, entry.label.split(' ')[0]])
  }
  return []
}

export function helpLines(device: Device, mode: ShellMode): string[] {
  if (isHostDevice(device)) {
    return [
      'Available commands:',
      '  help                          Show this help',
      '  ipconfig [/all]               Show the adapter IP configuration',
      '  ping <ip|name>                Test connectivity to a host',
      '  nslookup <name>               Resolve a DNS name',
      '  tracert <ip|name>             Trace the route to a host',
      '  netsh ...                     Change adapter settings (training shell)',
      '  cls                           Clear the screen',
      '  exit                          Close this terminal',
      '',
      'Network settings:',
      '  netsh interface ip set address "Ethernet0" static <ip> <mask> [gateway]',
      '  netsh interface ip set dns "Ethernet0" static <ip>',
      '  netsh interface set interface "Ethernet0" enable|disable',
    ]
  }

  switch (mode) {
    case 'user':
      return [
        'Available commands:',
        '  enable            Enter privileged EXEC mode',
        '  ping <ip>         Test connectivity',
        '  help              Show this help',
        '  exit              Close this terminal',
      ]
    case 'privileged':
      return [
        'Available commands:',
        '  configure terminal     Enter global configuration mode',
        '  show ip interface brief',
        '  show vlan brief',
        '  show running-config',
        '  ping <ip>',
        '  disable                Return to user EXEC mode',
        '  exit                   Close this terminal',
      ]
    case 'config':
      return [
        'Available commands:',
        '  interface <name>       Enter interface configuration mode',
        '  hostname <name>        Set the device hostname',
        '  do <command>           Run a privileged command',
        '  end                    Return to privileged EXEC mode',
        '  exit                   Return to privileged EXEC mode',
      ]
    case 'interface':
      return [
        'Available commands:',
        '  ip address <ip> <mask>     Set the interface address',
        '  shutdown / no shutdown     Disable or enable the interface',
        '  switchport access vlan <id>',
        '  do <command>               Run a privileged command',
        '  end                        Return to privileged EXEC mode',
        '  exit                       Return to global configuration mode',
      ]
  }
}

export function interfaceSummary(iface: DeviceInterface): string {
  return iface.ip ? `${iface.ip}/${iface.mask ?? ''}` : 'unassigned'
}
