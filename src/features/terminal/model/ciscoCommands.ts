import type { Device, DeviceInterface } from '../../../entities/device'
import {
  findInterfaceByName,
  ping,
  resolveName,
  type NetworkState,
} from '../../../entities/network'
import { isValidIPv4, isValidSubnetMask } from '../../../shared/lib'
import { helpLines, type CommandContext, type CommandResult } from './shell'

function updateDevice(
  context: CommandContext,
  update: (device: Device) => Device,
): void {
  context.updateNetwork((network) => ({
    ...network,
    devices: network.devices.map((device) =>
      device.id === context.device.id ? update(device) : device,
    ),
  }))
}

function updateInterface(
  context: CommandContext,
  ifaceId: string,
  update: (iface: DeviceInterface) => DeviceInterface,
): void {
  updateDevice(context, (device) => ({
    ...device,
    interfaces: device.interfaces.map((iface) => (iface.id === ifaceId ? update(iface) : iface)),
  }))
}

function shortPortName(name: string): string {
  return name
    .replace('FastEthernet', 'Fa')
    .replace('GigabitEthernet', 'Gi')
    .replace('Ethernet', 'Eth')
}

function physicalPorts(device: Device): DeviceInterface[] {
  return device.interfaces.filter((iface) => !iface.name.toLowerCase().startsWith('vlan'))
}

export function formatIpInterfaceBrief(device: Device): string[] {
  const lines = [
    'Interface              IP-Address      OK? Method Status                Protocol',
  ]
  for (const iface of device.interfaces) {
    const ip = iface.ip ?? 'unassigned'
    const method = iface.ip ? 'manual' : 'unset'
    const status = iface.enabled ? 'up' : 'administratively down'
    const protocol = iface.enabled ? 'up' : 'down'
    lines.push(
      `${iface.name.padEnd(22)} ${ip.padEnd(15)} YES ${method.padEnd(6)} ${status.padEnd(21)} ${protocol}`,
    )
  }
  return lines
}

export function formatVlanBrief(device: Device): string[] {
  const vlans = device.vlans ?? [{ id: 1, name: 'default' }]
  const lines = [
    'VLAN Name                             Status    Ports',
    '---- -------------------------------- --------- -------------------------------',
  ]
  for (const vlan of vlans) {
    const ports = physicalPorts(device)
      .filter((iface) => (iface.vlan ?? 1) === vlan.id)
      .map((iface) => shortPortName(iface.name))
    lines.push(
      `${String(vlan.id).padEnd(4)} ${vlan.name.padEnd(32).slice(0, 32)} active    ${ports.join(', ')}`,
    )
  }
  return lines
}

export function formatRunningConfig(device: Device): string[] {
  const lines = [
    'Building configuration...',
    '',
    'Current configuration : 1280 bytes',
    '!',
    'version 15.2',
    'service timestamps debug datetime msec',
    'service timestamps log datetime msec',
    'no service password-encryption',
    '!',
    `hostname ${device.name}`,
    '!',
  ]

  if (device.kind === 'switch') {
    for (const vlan of device.vlans ?? []) {
      if (vlan.id === 1) continue
      lines.push(`vlan ${vlan.id}`, ` name ${vlan.name}`, '!')
    }
  }

  for (const iface of device.interfaces) {
    lines.push(`interface ${iface.name}`)
    if (iface.ip) lines.push(` ip address ${iface.ip} ${iface.mask ?? '255.255.255.0'}`)
    if (device.kind === 'switch' && !iface.name.toLowerCase().startsWith('vlan')) {
      lines.push(` switchport access vlan ${iface.vlan ?? 1}`)
      lines.push(' switchport mode access')
    }
    lines.push(iface.enabled ? ' no shutdown' : ' shutdown')
    lines.push('!')
  }

  lines.push('end')
  return lines
}

function formatCiscoPing(network: NetworkState, device: Device, target: string): string[] {
  let targetIp = target
  if (!isValidIPv4(target)) {
    const resolution = resolveName(network, device.id, target)
    if (!resolution.ok || !resolution.address) {
      return ['% Unrecognized host or address, or protocol not running.']
    }
    targetIp = resolution.address
  }

  const result = ping(network, device.id, targetIp)
  const lines = [
    'Type escape sequence to abort.',
    `Sending 5, 100-byte ICMP Echos to ${targetIp}, timeout is 2 seconds:`,
  ]
  if (result.ok) {
    lines.push('!!!!!')
    lines.push('Success rate is 100 percent (5/5), round-trip min/avg/max = 1/1/1 ms')
  } else if (result.reason === 'unreachable') {
    lines.push('UUUUU')
    lines.push('Success rate is 0 percent (0/5)')
  } else {
    lines.push('.....')
    lines.push('Success rate is 0 percent (0/5)')
  }
  return lines
}

function executeShow(context: CommandContext, tokens: string[]): CommandResult {
  const lower = tokens.map((token) => token.toLowerCase())
  if (lower.length === 1) {
    return { lines: ['% Incomplete command.'] }
  }
  if (lower[1] === 'ip' && lower[2] === 'interface' && lower[3] === 'brief') {
    return { lines: formatIpInterfaceBrief(context.device) }
  }
  if (lower[1] === 'vlan' && lower[2] === 'brief') {
    if (context.device.kind !== 'switch') {
      return { lines: ['% Invalid input detected at \'^\' marker.'] }
    }
    return { lines: formatVlanBrief(context.device) }
  }
  if (lower[1] === 'running-config') {
    return { lines: formatRunningConfig(context.device) }
  }
  return { lines: ['% Invalid input detected at \'^\' marker.'] }
}

function executeInterfaceCommand(context: CommandContext, tokens: string[]): CommandResult {
  const iface = context.device.interfaces.find((candidate) => candidate.id === context.interfaceId)
  if (!iface) {
    return { lines: ['% Interface not found.'] }
  }
  const lower = tokens.map((token) => token.toLowerCase())

  if (lower[0] === 'ip' && lower[1] === 'address') {
    const ip = tokens[2]
    const mask = tokens[3]
    if (!ip || !mask) return { lines: ['% Incomplete command.'] }
    if (!isValidIPv4(ip) || !isValidSubnetMask(mask)) {
      return { lines: ['% Invalid input detected at \'^\' marker.'] }
    }
    updateInterface(context, iface.id, (current) => ({ ...current, ip, mask }))
    return { lines: [] }
  }

  if (lower[0] === 'shutdown') {
    updateInterface(context, iface.id, (current) => ({ ...current, enabled: false }))
    return { lines: [] }
  }

  if (lower[0] === 'no' && lower[1] === 'shutdown') {
    updateInterface(context, iface.id, (current) => ({ ...current, enabled: true }))
    return { lines: [] }
  }

  if (lower[0] === 'switchport' && lower[1] === 'access' && lower[2] === 'vlan') {
    if (context.device.kind !== 'switch') {
      return { lines: ['% Invalid input detected at \'^\' marker.'] }
    }
    const vlan = Number(tokens[3])
    if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094) {
      return { lines: ['% Invalid input detected at \'^\' marker.'] }
    }
    updateDevice(context, (device) => ({
      ...device,
      interfaces: device.interfaces.map((candidate) =>
        candidate.id === iface.id ? { ...candidate, vlan } : candidate,
      ),
      vlans: device.vlans?.some((entry) => entry.id === vlan)
        ? device.vlans
        : [...(device.vlans ?? [{ id: 1, name: 'default' }]), { id: vlan, name: `VLAN${vlan}` }],
    }))
    return { lines: [] }
  }

  if (lower[0] === 'exit') return { lines: [], mode: 'config', interfaceId: null }
  if (lower[0] === 'end') return { lines: [], mode: 'privileged', interfaceId: null }
  if (lower[0] === 'do') {
    return executePrivileged(context, tokens.slice(1))
  }
  if (lower[0] === 'help') return { lines: helpLines(context.device, 'interface') }

  return { lines: ['% Invalid input detected at \'^\' marker.'] }
}

function executeConfig(context: CommandContext, tokens: string[]): CommandResult {
  const lower = tokens.map((token) => token.toLowerCase())

  if (lower[0] === 'interface') {
    const name = tokens[1]
    if (!name) return { lines: ['% Incomplete command.'] }
    const iface = findInterfaceByName(context.device, name)
    if (!iface) return { lines: ['% Invalid interface name.'] }
    return { lines: [], mode: 'interface', interfaceId: iface.id }
  }

  if (lower[0] === 'hostname') {
    const name = tokens[1]?.replace(/[^A-Za-z0-9-]/g, '')
    if (!name) return { lines: ['% Incomplete command.'] }
    updateDevice(context, (device) => ({ ...device, name }))
    return { lines: [] }
  }

  if (lower[0] === 'exit' || lower[0] === 'end') {
    return { lines: [], mode: 'privileged', interfaceId: null }
  }

  if (lower[0] === 'do') {
    return executePrivileged(context, tokens.slice(1))
  }

  if (lower[0] === 'help') return { lines: helpLines(context.device, 'config') }

  return { lines: ['% Invalid input detected at \'^\' marker.'] }
}

function executePrivileged(context: CommandContext, tokens: string[]): CommandResult {
  const lower = tokens.map((token) => token.toLowerCase())

  if (lower[0] === 'configure' && lower[1] === 'terminal') {
    return { lines: ['Enter configuration commands, one per line.  End with CNTL/Z.'], mode: 'config', interfaceId: null }
  }
  if (lower[0] === 'configure' && !lower[1]) return { lines: ['% Incomplete command.'] }
  if (lower[0] === 'show') return executeShow(context, tokens)
  if (lower[0] === 'ping') {
    const target = tokens[1]
    if (!target) return { lines: ['% Incomplete command.'] }
    return { lines: formatCiscoPing(context.network, context.device, target) }
  }
  if (lower[0] === 'disable') return { lines: [], mode: 'user' }
  if (lower[0] === 'exit') return { lines: [], close: true }
  if (lower[0] === 'help') return { lines: helpLines(context.device, 'privileged') }
  return { lines: ['% Invalid input detected at \'^\' marker.'] }
}

function executeUser(context: CommandContext, tokens: string[]): CommandResult {
  const lower = tokens.map((token) => token.toLowerCase())
  if (lower[0] === 'enable') return { lines: [], mode: 'privileged' }
  if (lower[0] === 'ping') {
    const target = tokens[1]
    if (!target) return { lines: ['% Incomplete command.'] }
    return { lines: formatCiscoPing(context.network, context.device, target) }
  }
  if (lower[0] === 'exit') return { lines: [], close: true }
  if (lower[0] === 'help') return { lines: helpLines(context.device, 'user') }
  return { lines: ['% Invalid input detected at \'^\' marker.'] }
}

export function executeCiscoCommand(context: CommandContext, tokens: string[]): CommandResult {
  switch (context.mode) {
    case 'user':
      return executeUser(context, tokens)
    case 'privileged':
      return executePrivileged(context, tokens)
    case 'config':
      return executeConfig(context, tokens)
    case 'interface':
      return executeInterfaceCommand(context, tokens)
  }
}
