import { DEVICE_MODEL, type Device, type DeviceInterface } from './types'

const NOT_SET = '<not set>'
const NOT_APPLICABLE = '--'
const NO_CONNECTIONS: ReadonlySet<string> = new Set()

export interface DeviceTooltipPort {
  port: string
  link: string
  vlan: string
  ip: string
  ipv6: string
  mac: string
}

export interface DeviceTooltipConfig {
  name: string
  model: string
  hostname: string
  ports: DeviceTooltipPort[]
}

function formatMac(mac: string | undefined): string {
  if (!mac) return NOT_SET
  const hex = mac.replace(/[^0-9a-f]/gi, '').toUpperCase()
  if (hex.length !== 12) return mac
  return `${hex.slice(0, 4)}.${hex.slice(4, 8)}.${hex.slice(8, 12)}`
}

function linkState(
  iface: DeviceInterface,
  connectedInterfaceIds: ReadonlySet<string>,
): string {
  // The set only contains interfaces whose link is present and enabled on both ends.
  return iface.enabled && connectedInterfaceIds.has(iface.id) ? 'Up' : 'Down'
}

export function deviceTooltipConfig(
  device: Device,
  connectedInterfaceIds: ReadonlySet<string> = NO_CONNECTIONS,
): DeviceTooltipConfig {
  return {
    name: device.name,
    model: DEVICE_MODEL[device.kind],
    hostname: device.name.replace(/\s+/g, '-'),
    ports: device.interfaces.map((iface) => ({
      port: iface.name,
      link: linkState(iface, connectedInterfaceIds),
      vlan: iface.vlan === undefined ? NOT_APPLICABLE : String(iface.vlan),
      ip: iface.ip ?? NOT_SET,
      ipv6: NOT_SET,
      mac: formatMac(iface.mac),
    })),
  }
}
