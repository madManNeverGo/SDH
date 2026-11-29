import type { Device, DeviceInterface } from '../../../entities/device'
import {
  findInterfaceByName,
  ping,
  resolveName,
  traceroute,
  type NetworkState,
} from '../../../entities/network'
import { isValidIPv4, isValidSubnetMask } from '../../../shared/lib'
import type { CommandContext, CommandResult } from './shell'

function macForDisplay(mac: string): string {
  return mac.replace(/:/g, '-').toUpperCase()
}

function ttlFor(device: Device): number {
  if (device.kind === 'router') return 255
  if (device.kind === 'server') return 64
  return 128
}

function findTargetDevice(network: NetworkState, ip: string): Device | undefined {
  return network.devices.find((device) => device.interfaces.some((iface) => iface.ip === ip))
}

export function formatIpconfig(device: Device, all: boolean): string[] {
  const lines = ['Windows IP Configuration', '']
  for (const iface of device.interfaces) {
    lines.push(`Ethernet adapter ${iface.name}:`, '')
    if (!iface.enabled) {
      lines.push('   Media State . . . . . . . . . . . : Media disconnected')
      lines.push('   Connection-specific DNS Suffix  . :')
      lines.push('')
      continue
    }
    if (all) {
      lines.push('   Connection-specific DNS Suffix  . :')
      lines.push(`   Description . . . . . . . . . . . : ${device.kind === 'server' ? 'Server Network Adapter' : 'Network Adapter'}`)
      lines.push(`   Physical Address. . . . . . . . . : ${macForDisplay(iface.mac)}`)
      lines.push('   DHCP Enabled. . . . . . . . . . . : No')
      lines.push('   Autoconfiguration Enabled . . . . : Yes')
    }
    if (iface.ip) {
      lines.push(`   IPv4 Address. . . . . . . . . . . : ${iface.ip}(Preferred)`)
      lines.push(`   Subnet Mask . . . . . . . . . . . : ${iface.mask ?? '255.255.255.0'}`)
      if (iface.gateway) lines.push(`   Default Gateway . . . . . . . . . : ${iface.gateway}`)
      if (iface.dns) lines.push(`   DNS Servers . . . . . . . . . . . : ${iface.dns}`)
    } else {
      lines.push('   Autoconfiguration IPv4 Address. . : 169.254.10.10(Preferred)')
      lines.push('   Subnet Mask . . . . . . . . . . . : 255.255.0.0')
      lines.push('   Default Gateway . . . . . . . . . :')
    }
    lines.push('')
  }
  return lines
}

function pingHeader(target: string, resolvedIp?: string): string {
  if (resolvedIp && resolvedIp !== target) {
    return `Pinging ${target} [${resolvedIp}] with 32 bytes of data:`
  }
  return `Pinging ${resolvedIp ?? target} with 32 bytes of data:`
}

export function formatPing(network: NetworkState, device: Device, target: string): string[] {
  let targetIp = target
  if (!isValidIPv4(target)) {
    const resolution = resolveName(network, device.id, target)
    if (!resolution.ok || !resolution.address) {
      return [`Ping request could not find host ${target}. Please check the name and try again.`]
    }
    targetIp = resolution.address
  }

  const result = ping(network, device.id, targetIp)
  const sourceIp = device.interfaces.find((iface) => iface.enabled && iface.ip)?.ip ?? '0.0.0.0'
  const targetDevice = findTargetDevice(network, targetIp)
  const ttl = targetDevice ? ttlFor(targetDevice) : 128
  const lines = [pingHeader(target, targetIp), '']

  if (result.ok) {
    for (let i = 0; i < 4; i += 1) {
      lines.push(`Reply from ${targetIp}: bytes=32 time<1ms TTL=${ttl}`)
    }
    lines.push('')
    lines.push(`Ping statistics for ${targetIp}:`)
    lines.push('    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss),')
    lines.push('Approximate round trip times in milli-seconds:')
    lines.push('    Minimum = 0ms, Maximum = 0ms, Average = 0ms')
    return lines
  }

  if (result.reason === 'no-source') {
    return ['PING: transmit failed. General failure.']
  }

  const failure =
    result.reason === 'unreachable'
      ? `Reply from ${sourceIp}: Destination host unreachable.`
      : 'Request timed out.'
  for (let i = 0; i < 4; i += 1) lines.push(failure)
  lines.push('')
  lines.push(`Ping statistics for ${targetIp}:`)
  lines.push('    Packets: Sent = 4, Received = 0, Lost = 4 (100% loss),')
  return lines
}

export function formatNslookup(network: NetworkState, device: Device, name: string): string[] {
  if (!name) return ['Usage: nslookup <name>']
  const result = resolveName(network, device.id, name)
  if (result.ok && result.address) {
    return [
      `Server:  ${result.server ?? 'unknown'}`,
      `Address:  ${result.dns ?? ''}`,
      '',
      `Name:    ${name}`,
      `Address:  ${result.address}`,
    ]
  }

  if (result.reason === 'no-dns') {
    return ['*** Can\'t find server name for address : No DNS servers configured']
  }
  if (result.reason === 'no-source') {
    return [`*** UnKnown can't find ${name}: No network connection`]
  }
  if (result.reason === 'not-found') {
    return [
      `Server:  ${result.server ?? 'unknown'}`,
      `Address:  ${result.dns ?? ''}`,
      '',
      `*** ${result.server ?? 'UnKnown'} can't find ${name}: Non-existent domain`,
    ]
  }
  return [
    'DNS request timed out.',
    '    timeout was 2 seconds.',
    `*** Can't find server name for address ${result.dns ?? ''}: Timed out`,
    '*** Default servers are not available',
  ]
}

export function formatTracert(network: NetworkState, device: Device, target: string): string[] {
  let targetIp = target
  if (!isValidIPv4(target)) {
    const resolution = resolveName(network, device.id, target)
    if (!resolution.ok || !resolution.address) {
      return [`Unable to resolve target system name ${target}.`]
    }
    targetIp = resolution.address
  }

  const result = traceroute(network, device.id, targetIp)
  const lines = [`Tracing route to ${targetIp} over a maximum of 30 hops`, '']
  if (result.ok) {
    result.hops.forEach((hop, index) => {
      lines.push(`  ${String(index + 1).padStart(2, ' ')}    <1 ms    <1 ms    <1 ms  ${hop}`)
    })
    lines.push('', 'Trace complete.')
    return lines
  }

  const gateway = device.interfaces.find((iface) => iface.enabled && iface.gateway)?.gateway
  if (gateway) {
    lines.push(`   1    <1 ms    <1 ms    <1 ms  ${gateway}`)
    lines.push('   2     *        *        *     Request timed out.')
  } else {
    lines.push('   1     *        *        *     Request timed out.')
  }
  lines.push('', 'Trace complete.')
  return lines
}

function findInterfaceByNameLoose(device: Device, name: string): DeviceInterface | undefined {
  return findInterfaceByName(device, name)
}

function updateInterface(
  context: CommandContext,
  ifaceName: string,
  update: (iface: DeviceInterface) => DeviceInterface,
): string | null {
  const iface = findInterfaceByNameLoose(context.device, ifaceName)
  if (!iface) return `The filename, directory name, or volume label syntax is incorrect.`
  context.updateNetwork((network) => ({
    ...network,
    devices: network.devices.map((device) =>
      device.id === context.device.id
        ? {
            ...device,
            interfaces: device.interfaces.map((candidate) =>
              candidate.id === iface.id ? update(candidate) : candidate,
            ),
          }
        : device,
    ),
  }))
  return null
}

function extractInterfaceName(tokens: string[], start: number): string | null {
  for (let index = start; index < tokens.length; index += 1) {
    const token = tokens[index]
    if (token.toLowerCase().startsWith('name=')) return token.slice(5)
    if (token.toLowerCase().startsWith('admin=')) continue
    if (
      ['interface', 'ip', 'set', 'address', 'dns', 'static', 'dhcp', 'none'].includes(
        token.toLowerCase(),
      )
    ) {
      continue
    }
    return token
  }
  return null
}

export function executeNetsh(context: CommandContext, tokens: string[]): CommandResult {
  const lower = tokens.map((token) => token.toLowerCase())
  if (lower[1] !== 'interface') {
    return { lines: ['The following command was not found: ' + tokens.slice(1).join(' ')] }
  }

  if (lower[2] === 'ip' && lower[3] === 'set' && lower[4] === 'address') {
    const name = extractInterfaceName(tokens, 5)
    if (!name) return { lines: ['The parameter is incorrect.'] }
    const staticIndex = lower.indexOf('static', 5)
    if (staticIndex === -1) {
      return { lines: ['The parameter is incorrect.'] }
    }
    const ip = tokens[staticIndex + 1]
    const mask = tokens[staticIndex + 2]
    const gateway = tokens[staticIndex + 3]
    if (!ip || !mask || !isValidIPv4(ip) || !isValidSubnetMask(mask)) {
      return { lines: ['The parameter is incorrect.'] }
    }
    if (gateway && gateway.toLowerCase() !== 'none' && !isValidIPv4(gateway)) {
      return { lines: ['The parameter is incorrect.'] }
    }
    const error = updateInterface(context, name, (iface) => ({
      ...iface,
      ip,
      mask,
      gateway: gateway && gateway.toLowerCase() !== 'none' ? gateway : undefined,
    }))
    return { lines: error ? [error] : [] }
  }

  if (lower[2] === 'ip' && lower[3] === 'set' && lower[4] === 'dns') {
    const name = extractInterfaceName(tokens, 5)
    if (!name) return { lines: ['The parameter is incorrect.'] }
    const staticIndex = lower.indexOf('static', 5)
    if (staticIndex === -1) return { lines: ['The parameter is incorrect.'] }
    const dns = tokens[staticIndex + 1]
    if (!dns || (!isValidIPv4(dns) && dns.toLowerCase() !== 'none')) {
      return { lines: ['The parameter is incorrect.'] }
    }
    const error = updateInterface(context, name, (iface) => ({
      ...iface,
      dns: dns.toLowerCase() === 'none' ? undefined : dns,
    }))
    return { lines: error ? [error] : [] }
  }

  if (lower[2] === 'set' && lower[3] === 'interface') {
    const name = extractInterfaceName(tokens, 4)
    if (!name) return { lines: ['The parameter is incorrect.'] }
    const admin = tokens.find((token) => token.toLowerCase().startsWith('admin='))
    const adminValue = admin?.slice(6).toLowerCase()
    const fallback = tokens.find((token) => ['enable', 'disable'].includes(token.toLowerCase()))
    const enabled = adminValue ? adminValue === 'enable' : fallback?.toLowerCase() === 'enable'
    if (adminValue && adminValue !== 'enable' && adminValue !== 'disable') {
      return { lines: ['The parameter is incorrect.'] }
    }
    if (!adminValue && !fallback) return { lines: ['The parameter is incorrect.'] }
    const error = updateInterface(context, name, (iface) => ({ ...iface, enabled }))
    return { lines: error ? [error] : [] }
  }

  return { lines: ['The following command was not found: ' + tokens.slice(1).join(' ')] }
}
