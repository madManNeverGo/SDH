import type { Device, DeviceInterface } from '../../device'
import type { NetworkState } from './types'

export interface InterfaceRef {
  device: Device
  iface: DeviceInterface
}

export function findDevice(network: NetworkState, deviceId: string): Device | undefined {
  return network.devices.find((device) => device.id === deviceId)
}

export function findInterface(
  device: Device | undefined,
  interfaceId: string,
): DeviceInterface | undefined {
  return device?.interfaces.find((iface) => iface.id === interfaceId)
}

export function findInterfaceRef(
  network: NetworkState,
  deviceId: string,
  interfaceId: string,
): InterfaceRef | undefined {
  const device = findDevice(network, deviceId)
  const iface = findInterface(device, interfaceId)
  return device && iface ? { device, iface } : undefined
}

export function findInterfaceByIp(network: NetworkState, ip: string): InterfaceRef | undefined {
  for (const device of network.devices) {
    const iface = device.interfaces.find((candidate) => candidate.ip === ip)
    if (iface) return { device, iface }
  }
  return undefined
}

export function findInterfaceByName(
  device: Device | undefined,
  name: string,
): DeviceInterface | undefined {
  if (!device) return undefined
  const wanted = name.toLowerCase()
  return device.interfaces.find(
    (iface) => iface.name.toLowerCase() === wanted || iface.id.toLowerCase() === wanted,
  )
}

export function primaryInterface(device: Device | undefined): DeviceInterface | undefined {
  if (!device) return undefined
  return (
    device.interfaces.find((iface) => iface.enabled && iface.ip) ??
    device.interfaces.find((iface) => iface.ip) ??
    device.interfaces[0]
  )
}

export function configuredInterfaces(device: Device | undefined): DeviceInterface[] {
  return device?.interfaces.filter((iface) => Boolean(iface.ip)) ?? []
}

export function dnsRecords(network: NetworkState): { name: string; address: string; server: Device }[] {
  return network.devices.flatMap((device) =>
    (device.dnsRecords ?? []).map((record) => ({ ...record, server: device })),
  )
}

export function deviceAddresses(network: NetworkState): { label: string; address: string }[] {
  const addresses: { label: string; address: string }[] = []
  for (const device of network.devices) {
    for (const iface of device.interfaces) {
      if (iface.ip) {
        addresses.push({
          label: `${device.name} ${iface.name}`,
          address: iface.ip,
        })
      }
    }
  }
  for (const record of dnsRecords(network)) {
    addresses.push({ label: record.name, address: record.address })
  }
  return addresses
}

export function isNetworkDevice(device: Device): boolean {
  return device.kind === 'router' || device.kind === 'switch'
}
