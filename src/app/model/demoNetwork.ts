import type { Device, DeviceInterface } from '../../entities/device'
import type { NetworkState } from '../../entities/network'

const mac = (suffix: string) => `00:1A:2B:${suffix}`

function pc(
  id: string,
  name: string,
  x: number,
  y: number,
  ip: string,
  gateway: string,
  dns: string,
  macSuffix: string,
): Device {
  return {
    id,
    name,
    kind: 'pc',
    position: { x, y },
    interfaces: [
      {
        id: `${id}-eth0`,
        name: 'Ethernet0',
        mac: mac(macSuffix),
        enabled: true,
        ip,
        mask: '255.255.255.0',
        gateway,
        dns,
      },
    ],
  }
}

function switchPorts(prefix: string): DeviceInterface[] {
  return Array.from({ length: 24 }, (_, index) => {
    const number = index + 1
    return {
      id: `port${number}`,
      name: `FastEthernet0/${number}`,
      mac: mac(`${prefix}:00:${number.toString(16).padStart(2, '0')}`),
      enabled: true,
      vlan: 1,
    }
  })
}

function switchDevice(
  id: string,
  name: string,
  x: number,
  y: number,
  vlan: number,
  vlanName: string,
  managementIp: string,
): Device {
  const ports = switchPorts(id === 'sw1' ? '10' : '20').map((port) => ({ ...port, vlan }))
  return {
    id,
    name,
    kind: 'switch',
    position: { x, y },
    interfaces: [
      {
        id: `vlan${vlan}`,
        name: `Vlan${vlan}`,
        mac: mac(`FF:FF:${vlan.toString(16).padStart(2, '0')}`),
        enabled: true,
        ip: managementIp,
        mask: '255.255.255.0',
        gateway: vlan === 10 ? '192.168.10.1' : '192.168.20.1',
        dns: '192.168.10.53',
        vlan,
      },
      ...ports,
    ],
    vlans: [
      { id: 1, name: 'default' },
      { id: vlan, name: vlanName },
    ],
  }
}

export function createDemoNetwork(): NetworkState {
  const pc1 = pc('pc1', 'PC1', 260, 200, '192.168.10.10', '192.168.10.1', '192.168.10.53', '00:01:01')
  const pc2 = pc('pc2', 'PC2', 260, 480, '192.168.10.11', '192.168.10.1', '192.168.10.53', '00:01:02')
  const server1: Device = {
    id: 'server1',
    name: 'Server1',
    kind: 'server',
    position: { x: 260, y: 760 },
    interfaces: [
      {
        id: 'server1-eth0',
        name: 'Ethernet0',
        mac: mac('00:02:01'),
        enabled: true,
        ip: '192.168.10.53',
        mask: '255.255.255.0',
        gateway: '192.168.10.1',
        dns: '192.168.10.53',
      },
    ],
    dnsRecords: [
      { name: 'server1.local', address: '192.168.10.53' },
      { name: 'pc1.local', address: '192.168.10.10' },
      { name: 'pc2.local', address: '192.168.10.11' },
      { name: 'pc3.local', address: '192.168.20.10' },
      { name: 'server2.local', address: '192.168.20.100' },
      { name: 'router.local', address: '192.168.10.1' },
    ],
  }
  const sw1 = switchDevice('sw1', 'SW1', 620, 380, 10, 'USERS', '192.168.10.2')
  const router: Device = {
    id: 'r1',
    name: 'R1',
    kind: 'router',
    position: { x: 980, y: 380 },
    interfaces: [
      {
        id: 'r1-g0-0',
        name: 'GigabitEthernet0/0',
        mac: mac('00:03:01'),
        enabled: true,
        ip: '192.168.10.1',
        mask: '255.255.255.0',
      },
      {
        id: 'r1-g0-1',
        name: 'GigabitEthernet0/1',
        mac: mac('00:03:02'),
        enabled: true,
        ip: '192.168.20.1',
        mask: '255.255.255.0',
      },
    ],
  }
  const sw2 = switchDevice('sw2', 'SW2', 1340, 380, 20, 'SERVERS', '192.168.20.2')
  const pc3 = pc('pc3', 'PC3', 1700, 200, '192.168.20.10', '192.168.20.1', '192.168.10.53', '00:01:03')
  const server2: Device = {
    id: 'server2',
    name: 'Server2',
    kind: 'server',
    position: { x: 1700, y: 560 },
    interfaces: [
      {
        id: 'server2-eth0',
        name: 'Ethernet0',
        mac: mac('00:02:02'),
        enabled: true,
        ip: '192.168.20.100',
        mask: '255.255.255.0',
        gateway: '192.168.20.1',
        dns: '192.168.10.53',
      },
    ],
  }

  return {
    devices: [pc1, pc2, server1, sw1, router, sw2, pc3, server2],
    links: [
      { id: 'l1', from: { deviceId: 'pc1', interfaceId: 'pc1-eth0' }, to: { deviceId: 'sw1', interfaceId: 'port1' } },
      { id: 'l2', from: { deviceId: 'pc2', interfaceId: 'pc2-eth0' }, to: { deviceId: 'sw1', interfaceId: 'port2' } },
      { id: 'l3', from: { deviceId: 'server1', interfaceId: 'server1-eth0' }, to: { deviceId: 'sw1', interfaceId: 'port3' } },
      { id: 'l4', from: { deviceId: 'sw1', interfaceId: 'port24' }, to: { deviceId: 'r1', interfaceId: 'r1-g0-0' } },
      { id: 'l5', from: { deviceId: 'r1', interfaceId: 'r1-g0-1' }, to: { deviceId: 'sw2', interfaceId: 'port24' } },
      { id: 'l6', from: { deviceId: 'sw2', interfaceId: 'port1' }, to: { deviceId: 'pc3', interfaceId: 'pc3-eth0' } },
      { id: 'l7', from: { deviceId: 'sw2', interfaceId: 'port2' }, to: { deviceId: 'server2', interfaceId: 'server2-eth0' } },
    ],
  }
}
