import type { Device, DeviceInterface } from '../../device'
import { sameSubnet } from '../../../shared/lib/ip'
import {
  findDevice,
  findInterfaceByIp,
  type InterfaceRef,
} from './selectors'
import type { NetworkState } from './types'

export type FailureReason = 'no-source' | 'no-target' | 'unreachable' | 'timeout' | 'no-dns' | 'not-found'

export interface ForwardPath {
  ok: boolean
  reason?: FailureReason
  source?: InterfaceRef
  target?: InterfaceRef
  hops: string[]
  local: boolean
}

export interface PingResult {
  ok: boolean
  targetIp: string
  reason?: FailureReason
  hops: string[]
  local: boolean
}

export interface TraceResult {
  ok: boolean
  targetIp: string
  hops: string[]
  reason?: FailureReason
}

export interface NameResolution {
  ok: boolean
  address?: string
  server?: string
  dns?: string
  reason?: FailureReason
}

const keyOf = (deviceId: string, interfaceId: string) => `${deviceId}:${interfaceId}`
const vlanOf = (iface: DeviceInterface) => iface.vlan ?? 1

function createUnionFind(keys: string[]) {
  const parent = new Map<string, string>()
  for (const key of keys) parent.set(key, key)

  const find = (key: string): string => {
    let root = key
    while (parent.get(root) !== root) {
      root = parent.get(root) ?? root
    }
    let current = key
    while (parent.get(current) !== current) {
      const next = parent.get(current) ?? current
      parent.set(current, root)
      current = next
    }
    return root
  }

  const union = (a: string, b: string) => {
    const rootA = find(a)
    const rootB = find(b)
    if (rootA !== rootB) parent.set(rootB, rootA)
  }

  return { find, union }
}

function buildSegments(network: NetworkState): Map<string, string> {
  const keys = network.devices.flatMap((device) =>
    device.interfaces.map((iface) => keyOf(device.id, iface.id)),
  )
  const unionFind = createUnionFind(keys)

  // Switch ports in the same VLAN are bridged internally.
  for (const device of network.devices) {
    if (device.kind !== 'switch') continue
    const byVlan = new Map<number, DeviceInterface[]>()
    for (const iface of device.interfaces) {
      if (!iface.enabled) continue
      const vlan = vlanOf(iface)
      const group = byVlan.get(vlan) ?? []
      group.push(iface)
      byVlan.set(vlan, group)
    }
    for (const group of byVlan.values()) {
      for (const iface of group.slice(1)) {
        unionFind.union(keyOf(device.id, group[0].id), keyOf(device.id, iface.id))
      }
    }
  }

  for (const link of network.links) {
    const fromDevice = findDevice(network, link.from.deviceId)
    const toDevice = findDevice(network, link.to.deviceId)
    const fromIface = fromDevice?.interfaces.find((iface) => iface.id === link.from.interfaceId)
    const toIface = toDevice?.interfaces.find((iface) => iface.id === link.to.interfaceId)
    if (!fromDevice || !toDevice || !fromIface || !toIface) continue
    if (!fromIface.enabled || !toIface.enabled) continue

    const fromSwitch = fromDevice.kind === 'switch'
    const toSwitch = toDevice.kind === 'switch'

    if (fromSwitch && toSwitch && vlanOf(fromIface) !== vlanOf(toIface)) continue
    unionFind.union(
      keyOf(fromDevice.id, fromIface.id),
      keyOf(toDevice.id, toIface.id),
    )
  }

  const segments = new Map<string, string>()
  for (const key of keys) segments.set(key, unionFind.find(key))
  return segments
}

function segmentOf(
  segments: Map<string, string>,
  deviceId: string,
  interfaceId: string,
): string | undefined {
  return segments.get(keyOf(deviceId, interfaceId))
}

function interfaceReady(iface: DeviceInterface): boolean {
  return Boolean(iface.enabled && iface.ip && iface.mask)
}

function chooseSourceInterface(device: Device, targetIp: string): DeviceInterface | undefined {
  const ready = device.interfaces.filter(interfaceReady)
  if (device.kind === 'router') {
    const connected = ready.find((iface) => sameSubnet(iface.ip!, targetIp, iface.mask!))
    if (connected) return connected
  }
  return ready[0]
}

interface RouterEdge {
  to: string
  hopIp: string
}

function buildRouterGraph(network: NetworkState, segments: Map<string, string>) {
  const routers = network.devices.filter((device) => device.kind === 'router')
  const graph = new Map<string, RouterEdge[]>()
  for (const router of routers) graph.set(router.id, [])

  for (let i = 0; i < routers.length; i += 1) {
    for (let j = i + 1; j < routers.length; j += 1) {
      const a = routers[i]
      const b = routers[j]
      let aIface: DeviceInterface | undefined
      let bIface: DeviceInterface | undefined
      for (const iface of a.interfaces) {
        if (!interfaceReady(iface)) continue
        const segment = segmentOf(segments, a.id, iface.id)
        if (!segment) continue
        const match = b.interfaces.find(
          (candidate) =>
            interfaceReady(candidate) &&
            segmentOf(segments, b.id, candidate.id) === segment &&
            sameSubnet(iface.ip!, candidate.ip!, iface.mask!) &&
            sameSubnet(iface.ip!, candidate.ip!, candidate.mask!),
        )
        if (match) {
          aIface = iface
          bIface = match
          break
        }
      }
      if (aIface && bIface) {
        graph.get(a.id)?.push({ to: b.id, hopIp: aIface.ip! })
        graph.get(b.id)?.push({ to: a.id, hopIp: bIface.ip! })
      }
    }
  }
  return graph
}

interface RouterRoute {
  routerIds: string[]
  hopIps: string[]
}

function findRouterRoute(
  network: NetworkState,
  startRouterId: string,
  target: InterfaceRef,
  segments: Map<string, string>,
): RouterRoute | null {
  const graph = buildRouterGraph(network, segments)
  const targetDevice = target.device
  const targetSegment = segmentOf(segments, targetDevice.id, target.iface.id)
  const targetIp = target.iface.ip
  const targetMask = target.iface.mask

  if (!targetSegment || !targetIp || !targetMask) return null

  const reachesTarget = (router: Device): boolean => {
    if (targetDevice.kind === 'router') return router.id === targetDevice.id
    return router.interfaces.some((iface) => {
      if (!interfaceReady(iface)) return false
      if (segmentOf(segments, router.id, iface.id) !== targetSegment) return false
      return (
        sameSubnet(iface.ip!, targetIp, iface.mask!) &&
        sameSubnet(iface.ip!, targetIp, targetMask)
      )
    })
  }

  const queue = [startRouterId]
  const visited = new Set([startRouterId])
  const previous = new Map<string, { from: string; hopIp: string }>()
  let finalId: string | null = null

  while (queue.length > 0) {
    const currentId = queue.shift()!
    const current = findDevice(network, currentId)
    if (current && reachesTarget(current)) {
      finalId = currentId
      break
    }
    for (const edge of graph.get(currentId) ?? []) {
      if (visited.has(edge.to)) continue
      visited.add(edge.to)
      previous.set(edge.to, { from: currentId, hopIp: edge.hopIp })
      queue.push(edge.to)
    }
  }

  if (!finalId) return null

  const routerIds = [finalId]
  const hopIps: string[] = []
  let cursor = finalId
  while (previous.has(cursor)) {
    const step = previous.get(cursor)!
    hopIps.unshift(step.hopIp)
    routerIds.unshift(step.from)
    cursor = step.from
  }

  return { routerIds, hopIps }
}

export function findForwardPath(
  network: NetworkState,
  sourceDeviceId: string,
  targetIp: string,
): ForwardPath {
  const sourceDevice = findDevice(network, sourceDeviceId)
  if (!sourceDevice) return { ok: false, reason: 'no-source', hops: [], local: false }

  const sourceIface = chooseSourceInterface(sourceDevice, targetIp)
  if (!sourceIface) return { ok: false, reason: 'no-source', hops: [], local: false }

  if (sourceIface.ip === targetIp) {
    return {
      ok: true,
      source: { device: sourceDevice, iface: sourceIface },
      target: { device: sourceDevice, iface: sourceIface },
      hops: [],
      local: true,
    }
  }

  const target = findInterfaceByIp(network, targetIp)
  if (!target || !target.iface.enabled || !target.iface.ip || !target.iface.mask) {
    return {
      ok: false,
      reason: 'no-target',
      source: { device: sourceDevice, iface: sourceIface },
      hops: [],
      local: false,
    }
  }

  const segments = buildSegments(network)
  const sourceSegment = segmentOf(segments, sourceDevice.id, sourceIface.id)
  const targetSegment = segmentOf(segments, target.device.id, target.iface.id)
  const local = sameSubnet(sourceIface.ip!, targetIp, sourceIface.mask!)

  if (local) {
    const connected = Boolean(sourceSegment && sourceSegment === targetSegment)
    return {
      ok: connected,
      reason: connected ? undefined : 'unreachable',
      source: { device: sourceDevice, iface: sourceIface },
      target,
      hops: connected ? [targetIp] : [],
      local: true,
    }
  }

  let route: RouterRoute | null
  const hops: string[] = []

  if (sourceDevice.kind === 'router') {
    route = findRouterRoute(network, sourceDevice.id, target, segments)
    if (route) hops.push(...route.hopIps, targetIp)
  } else {
    const gatewayIp = sourceIface.gateway
    if (!gatewayIp || !sameSubnet(sourceIface.ip!, gatewayIp, sourceIface.mask!)) {
      return {
        ok: false,
        reason: 'unreachable',
        source: { device: sourceDevice, iface: sourceIface },
        target,
        hops: [],
        local: false,
      }
    }
    const gateway = findInterfaceByIp(network, gatewayIp)
    const gatewaySegment = gateway
      ? segmentOf(segments, gateway.device.id, gateway.iface.id)
      : undefined
    if (
      !gateway ||
      gateway.device.kind !== 'router' ||
      !gateway.iface.enabled ||
      !gatewaySegment ||
      gatewaySegment !== sourceSegment
    ) {
      return {
        ok: false,
        reason: 'unreachable',
        source: { device: sourceDevice, iface: sourceIface },
        target,
        hops: [],
        local: false,
      }
    }
    route = findRouterRoute(network, gateway.device.id, target, segments)
    if (route) hops.push(gatewayIp, ...route.hopIps, targetIp)
  }

  if (!route) {
    return {
      ok: false,
      reason: 'timeout',
      source: { device: sourceDevice, iface: sourceIface },
      target,
      hops: [],
      local: false,
    }
  }

  return {
    ok: true,
    source: { device: sourceDevice, iface: sourceIface },
    target,
    hops,
    local: false,
  }
}

function needsReplyRoute(device: Device): boolean {
  return device.kind === 'pc' || device.kind === 'server'
}

export function ping(network: NetworkState, sourceDeviceId: string, targetIp: string): PingResult {
  const forward = findForwardPath(network, sourceDeviceId, targetIp)
  if (!forward.ok || !forward.source || !forward.target) {
    return {
      ok: false,
      targetIp,
      reason: forward.reason ?? 'timeout',
      hops: forward.hops,
      local: forward.local,
    }
  }

  if (!forward.local && needsReplyRoute(forward.target.device)) {
    const reply = findForwardPath(network, forward.target.device.id, forward.source.iface.ip!)
    if (!reply.ok) {
      return {
        ok: false,
        targetIp,
        reason: 'timeout',
        hops: forward.hops,
        local: false,
      }
    }
  }

  return {
    ok: true,
    targetIp,
    hops: forward.hops,
    local: forward.local,
  }
}

export function traceroute(
  network: NetworkState,
  sourceDeviceId: string,
  targetIp: string,
): TraceResult {
  const forward = findForwardPath(network, sourceDeviceId, targetIp)
  return {
    ok: forward.ok,
    targetIp,
    hops: forward.hops,
    reason: forward.reason,
  }
}

export function resolveName(
  network: NetworkState,
  sourceDeviceId: string,
  name: string,
): NameResolution {
  const sourceDevice = findDevice(network, sourceDeviceId)
  if (!sourceDevice) return { ok: false, reason: 'no-source' }
  const sourceIface = sourceDevice.interfaces.find(interfaceReady)
  if (!sourceIface) return { ok: false, reason: 'no-source' }
  const dns = sourceIface.dns
  if (!dns) return { ok: false, reason: 'no-dns', dns }

  const dnsServer = network.devices.find(
    (device) =>
      (device.dnsRecords?.length ?? 0) > 0 &&
      device.interfaces.some((iface) => iface.ip === dns),
  )
  if (!dnsServer) return { ok: false, reason: 'timeout', dns }

  const reachable = ping(network, sourceDeviceId, dns)
  if (!reachable.ok) return { ok: false, reason: 'timeout', dns, server: dnsServer.name }

  const record = dnsServer.dnsRecords?.find(
    (candidate) => candidate.name.toLowerCase() === name.toLowerCase(),
  )
  if (!record) return { ok: false, reason: 'not-found', dns, server: dnsServer.name }

  return {
    ok: true,
    address: record.address,
    server: dnsServer.name,
    dns,
  }
}
