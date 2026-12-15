import type {
  Device,
  DeviceInterface,
  DeviceKind,
  DevicePosition,
  DnsRecord,
  Vlan,
} from '../../entities/device'
import type { Link, NetworkState } from '../../entities/network'

export const DEFAULT_MASK = '255.255.255.0'
export const DEFAULT_DNS = '8.8.8.8'

/** Any interface field can be overridden when a level is defined. */
export type InterfaceOptions = Partial<DeviceInterface>

function applyInterfaceOptions(
  base: DeviceInterface,
  ...overrides: Array<InterfaceOptions | undefined>
): DeviceInterface {
  const result = { ...base }
  for (const override of overrides) {
    if (!override) continue
    for (const [key, value] of Object.entries(override)) {
      if (value !== undefined) Object.assign(result, { [key]: value })
    }
  }
  return result
}

function createHostInterface(
  id: string,
  mac: string,
  ip: string,
  gateway: string,
  dns: string,
  options: InterfaceOptions,
): DeviceInterface {
  return applyInterfaceOptions(
    {
      id: `${id}-eth0`,
      name: 'Ethernet0',
      mac,
      enabled: true,
      ip,
      mask: DEFAULT_MASK,
      gateway,
      dns,
    },
    options,
  )
}

export abstract class LevelDevice implements Omit<Device, 'connections'> {
  readonly id: string
  name: string
  readonly kind: DeviceKind
  readonly position: DevicePosition
  readonly interfaces: DeviceInterface[]
  vlans?: Vlan[]
  dnsRecords?: DnsRecord[]

  protected constructor(
    id: string,
    name: string,
    kind: DeviceKind,
    position: DevicePosition,
    interfaces: DeviceInterface[],
  ) {
    this.id = id
    this.name = name
    this.kind = kind
    this.position = position
    this.interfaces = interfaces
  }
}

export class Pc extends LevelDevice {
  /**
   * @example
   * new Pc('pc1', 'PC1', 260, 200, '192.168.10.10', '192.168.10.1', '8.8.8.8', '00:01:01', {
   *   enabled: false,
   *   mask: '255.255.255.128',
   * })
   */
  constructor(
    id: string,
    name: string,
    x: number,
    y: number,
    ip: string,
    gateway: string,
    dns: string,
    mac: string,
    options: InterfaceOptions = {},
  ) {
    super(id, name, 'pc', { x, y }, [
      createHostInterface(id, mac, ip, gateway, dns, options),
    ])
  }
}

export class Server extends LevelDevice {
  /**
   * @example
   * new Server('server1', 'Server1', 260, 760, '192.168.10.53', '192.168.10.1', '8.8.8.8', '00:02:01', [
   *   { name: 'server1.local', address: '192.168.10.53' },
   * ], {
   *   enabled: false,
   * })
   */
  constructor(
    id: string,
    name: string,
    x: number,
    y: number,
    ip: string,
    gateway: string,
    dns: string,
    mac: string,
    dnsRecords: DnsRecord[] = [],
    options: InterfaceOptions = {},
  ) {
    super(id, name, 'server', { x, y }, [
      createHostInterface(id, mac, ip, gateway, dns, options),
    ])
    this.dnsRecords = dnsRecords
  }
}

export interface SwitchOptions {
  /** Overrides for the management VLAN interface. */
  management?: InterfaceOptions
  /** Number of access ports. Defaults to 24. */
  portCount?: number
  /** Overrides applied to every access port. */
  ports?: InterfaceOptions
  /** Per-port overrides keyed by 1-based port number. */
  portOverrides?: Record<number, InterfaceOptions>
  /** VLANs configured on the switch. Defaults to VLAN 1 and the access VLAN. */
  vlans?: Vlan[]
}

export class Switch extends LevelDevice {
  /**
   * @example
   * new Switch('sw1', 'SW1', 620, 380, 10, 'USERS', '192.168.10.2', '192.168.10.1', '10', {
   *   management: { mask: '255.255.255.128' },
   *   portCount: 8,
   *   ports: { enabled: true },
   *   portOverrides: {
   *     1: { enabled: false },
   *     2: { vlan: 20 },
   *   },
   * })
   */
  constructor(
    id: string,
    name: string,
    x: number,
    y: number,
    vlan: number,
    vlanName: string,
    managementIp: string,
    gateway: string,
    mac: string,
    options: SwitchOptions = {},
  ) {
    super(id, name, 'switch', { x, y }, [
      applyInterfaceOptions(
        {
          id: `vlan${vlan}`,
          name: `Vlan${vlan}`,
          mac,
          enabled: true,
          ip: managementIp,
          mask: DEFAULT_MASK,
          gateway,
          dns: DEFAULT_DNS,
          vlan,
        },
        options.management,
      ),
      ...Switch.createPorts(mac, vlan, options),
    ])
    this.vlans = options.vlans ?? [
      { id: 1, name: 'default' },
      { id: vlan, name: vlanName },
    ]
  }

  private static createPorts(
    mac: string,
    vlan: number,
    options: SwitchOptions,
  ): DeviceInterface[] {
    return Array.from({ length: options.portCount ?? 24 }, (_, index) => {
      const number = index + 1
      return applyInterfaceOptions(
        {
          id: `port${number}`,
          name: `FastEthernet0/${number}`,
          mac,
          enabled: true,
          vlan,
        },
        options.ports,
        options.portOverrides?.[number],
      )
    })
  }
}

export class Router extends LevelDevice {
  constructor(
    id: string,
    name: string,
    x: number,
    y: number,
    interfaces: DeviceInterface[],
  ) {
    super(id, name, 'router', { x, y }, interfaces)
  }
}

export class Level {
  readonly devices: LevelDevice[] = []
  readonly links: Link[] = []
  private nextLinkId = 1

  add<T extends LevelDevice>(device: T): T {
    this.devices.push(device)
    return device
  }

  connect(
    from: LevelDevice,
    fromInterfaceId: string,
    to: LevelDevice,
    toInterfaceId: string,
  ): this {
    const fromInterface = from.interfaces.find((iface) => iface.id === fromInterfaceId)
    const toInterface = to.interfaces.find((iface) => iface.id === toInterfaceId)
    if (!fromInterface || !toInterface) {
      throw new Error(
        `Cannot connect ${from.id}:${fromInterfaceId} to ${to.id}:${toInterfaceId}: interface not found`,
      )
    }

    this.links.push({
      id: this.nextLinkId++,
      from: { deviceId: from.id, interfaceId: fromInterface.id },
      to: { deviceId: to.id, interfaceId: toInterface.id },
    })
    return this
  }

  toNetworkState(): NetworkState {
    // Cables are stored once in links; each device's connection list is a
    // derived view of that same data, so the two can never disagree.
    const connections = new Map<string, Set<string>>(
      this.devices.map((device) => [device.id, new Set<string>()]),
    )
    for (const link of this.links) {
      connections.get(link.from.deviceId)?.add(link.to.deviceId)
      connections.get(link.to.deviceId)?.add(link.from.deviceId)
    }

    return {
      devices: this.devices.map((device) => ({
        ...device,
        connections: [...(connections.get(device.id) ?? [])],
      })),
      links: this.links.map((link) => ({ ...link })),
    }
  }
}

export class DemoLevel extends Level {
  constructor() {
    super()

    const pc1 = this.add(
      new Pc('pc1', 'PC1', 260, 200, '192.168.10.10', '192.168.10.1', '8.8.8.8', '00:01:01'),
    )
    const pc2 = this.add(
      new Pc('pc2', 'PC2', 260, 480, '192.168.10.11', '192.168.10.1', '8.8.8.8', '00:01:02'),
    )
    const server1 = this.add(
      new Server(
        'server1',
        'Server1',
        260,
        760,
        '192.168.10.53',
        '192.168.10.1',
        '8.8.8.8',
        '00:02:01',
        [
          { name: 'server1.local', address: '192.168.10.53' },
          { name: 'pc1.local', address: '192.168.10.10' },
          { name: 'pc2.local', address: '192.168.10.11' },
          { name: 'pc3.local', address: '192.168.20.10' },
          { name: 'server2.local', address: '192.168.20.100' },
          { name: 'router.local', address: '192.168.10.1' },
        ],
      ),
    )
    const sw1 = this.add(
      new Switch('sw1', 'SW1', 620, 380, 10, 'USERS', '192.168.10.2', '192.168.10.1', '10'),
    )
    const router = this.add(
      new Router('r1', 'R1', 980, 380, [
        {
          id: 'r1-g0-0',
          name: 'GigabitEthernet0/0',
          mac: `00:1A:2B:00:03:01`,
          enabled: true,
          ip: '192.168.10.1',
          mask: '255.255.255.0',
        },
        {
          id: 'r1-g0-1',
          name: 'GigabitEthernet0/1',
          mac: `00:1A:2B:00:03:02`,
          enabled: true,
          ip: '192.168.20.1',
          mask: '255.255.255.0',
        },
      ]),
    )
    const sw2 = this.add(
      new Switch('sw2', 'SW2', 1340, 380, 20, 'SERVERS', '192.168.20.2', '192.168.20.1', '20'),
    )
    const pc3 = this.add(
      new Pc('pc3', 'PC3', 1700, 200, '192.168.20.10', '192.168.20.1', '8.8.8.8', '00:01:03'),
    )
    const server2 = this.add(
      new Server(
        'server2',
        'Server2',
        1700,
        560,
        '192.168.20.100',
        '192.168.20.1',
        '8.8.8.8',
        '00:02:02',
      ),
    )

    this.connect(pc1, 'pc1-eth0', sw1, 'port1')
      .connect(pc2, 'pc2-eth0', sw1, 'port2')
      .connect(server1, 'server1-eth0', sw1, 'port3')
      .connect(sw1, 'port24', router, 'r1-g0-0')
      .connect(router, 'r1-g0-1', sw2, 'port24')
      .connect(sw2, 'port1', pc3, 'pc3-eth0')
      .connect(sw2, 'port2', server2, 'server2-eth0')
  }
}
console.log(new DemoLevel());
