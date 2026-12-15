export type DeviceKind = 'pc' | 'server' | 'switch' | 'router'

export interface DevicePosition {
  x: number
  y: number
}

export interface DeviceInterface {
  id: string
  name: string
  mac: string
  enabled: boolean
  ip?: string
  mask?: string
  gateway?: string
  dns?: string
  /** Access VLAN for switch ports. Defaults to VLAN 1. */
  vlan?: number
}

export interface Vlan {
  id: number
  name: string
}

export interface DnsRecord {
  name: string
  address: string
}

export interface Device {
  id: string
  name: string
  kind: DeviceKind
  position: DevicePosition
  interfaces: DeviceInterface[]
  /** IDs of the devices this device is directly cabled to. */
  connections: string[]
  vlans?: Vlan[]
  dnsRecords?: DnsRecord[]
}

export const DEVICE_KIND_LABEL: Record<DeviceKind, string> = {
  pc: 'PC',
  server: 'Server',
  switch: 'Switch',
  router: 'Router',
}
