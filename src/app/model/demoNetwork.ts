import type {
  Device as DeviceModel,
  DeviceInterface,
  DevicePosition,
  DnsRecord,
  Vlan,
} from '../../entities/device'
import type { Link, NetworkState } from '../../entities/network'

type DeviceKind = DeviceModel['kind']

type PcInterfaceName = 'FastEthernet0'
type ServerInterfaceName = 'FastEthernet0'
type RouterInterfaceName = 'GigabitEthernet0/0' | 'GigabitEthernet0/1'

type SwitchPortNumber =
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 20
  | 21
  | 22
  | 23
  | 24

type SwitchInterfaceName =
  | `FastEthernet0/${SwitchPortNumber}`
  | `Vlan${number}`

type InterfaceSettings = Omit<DeviceInterface, 'id' | 'name'>
type InterfaceOverride = Partial<InterfaceSettings>
type InterfaceOverrides<N extends string> = Partial<Record<N, InterfaceOverride>>

interface DefaultInterface<N extends string> extends InterfaceSettings {
  name: N
}

interface DeviceOptions {
  vlans?: Vlan[]
  dnsRecords?: DnsRecord[]
}

const SWITCH_PORT_NUMBERS: readonly SwitchPortNumber[] = Array.from(
  { length: 24 },
  (_, index) => (index + 1) as SwitchPortNumber,
)

const PC_DEFAULT_INTERFACES: DefaultInterface<PcInterfaceName>[] = [
  { name: 'FastEthernet0', mac: '', enabled: false },
]

const SERVER_DEFAULT_INTERFACES: DefaultInterface<ServerInterfaceName>[] = [
  { name: 'FastEthernet0', mac: '', enabled: false },
]

const ROUTER_DEFAULT_INTERFACES: DefaultInterface<RouterInterfaceName>[] = [
  { name: 'GigabitEthernet0/0', mac: '', enabled: false },
  { name: 'GigabitEthernet0/1', mac: '', enabled: false },
]

const SWITCH_DEFAULT_INTERFACES: DefaultInterface<SwitchInterfaceName>[] = [
  { name: 'Vlan1', mac: '', enabled: true, vlan: 1 },
  ...SWITCH_PORT_NUMBERS.map((port) => ({
    name: `FastEthernet0/${port}` as const,
    mac: '',
    enabled: false,
    vlan: 1,
  })),
]

function toId(value: string): string {
  const id = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return id || 'interface'
}

const nextDeviceNumbers: Record<DeviceKind, number> = {
  pc: 1,
  server: 1,
  switch: 1,
  router: 1,
}

function createDeviceId(kind: DeviceKind): string {
  const number = nextDeviceNumbers[kind]
  nextDeviceNumbers[kind] = number + 1
  return `${kind}-${number}`
}

let nextLinkId = 1

function buildInterfaces<N extends string>(
  deviceId: string,
  defaults: DefaultInterface<N>[],
  overrides: InterfaceOverrides<N>,
): DeviceInterface[] {
  const entries: { name: N; settings: InterfaceOverride }[] = []
  const defaultNames = new Set<N>()

  for (const entry of defaults) {
    const { name, ...defaultSettings } = entry
    defaultNames.add(name)
    entries.push({
      name,
      settings: { ...defaultSettings, ...(overrides[name] ?? {}) },
    })
  }

  for (const name of Object.keys(overrides) as N[]) {
    if (defaultNames.has(name)) continue
    entries.push({ name, settings: overrides[name] ?? {} })
  }

  const usedIds = new Set<string>()
  return entries.map(({ name, settings }) => {
    const base = `${deviceId}-${toId(name)}`
    let id = base
    let suffix = 2
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`
      suffix += 1
    }
    usedIds.add(id)

    const merged: InterfaceSettings = {
      mac: '',
      enabled: true,
      ...settings,
    }
    return { ...merged, id, name }
  })
}

function connect<FromName extends string, ToName extends string>(
  fromDevice: Device<FromName>,
  fromInterfaceName: FromName,
  toDevice: Device<ToName>,
  toInterfaceName: ToName,
): Link {
  const findInterface = (device: DeviceModel, name: string) =>
    device.interfaces.find(
      (iface) => iface.name.toLowerCase() === name.toLowerCase(),
    )

  const fromInterface = findInterface(fromDevice, fromInterfaceName)
  if (!fromInterface) {
    throw new Error(
      `Interface "${fromInterfaceName}" not found on ${fromDevice.name}`,
    )
  }

  const toInterface = findInterface(toDevice, toInterfaceName)
  if (!toInterface) {
    throw new Error(
      `Interface "${toInterfaceName}" not found on ${toDevice.name}`,
    )
  }

  return {
    id: nextLinkId++,
    from: { deviceId: fromDevice.id, interfaceId: fromInterface.id },
    to: { deviceId: toDevice.id, interfaceId: toInterface.id },
  }
}

abstract class Device<N extends string> implements DeviceModel {
  id: string
  name: string
  abstract kind: DeviceKind
  position: DevicePosition
  interfaces: DeviceInterface[]
  vlans?: Vlan[]
  dnsRecords?: DnsRecord[]

  constructor(
    kind: DeviceKind,
    name: string,
    position: DevicePosition,
    defaultInterfaces: DefaultInterface<N>[],
    interfaces: InterfaceOverrides<N> = {},
    options: DeviceOptions = {},
  ) {
    this.id = createDeviceId(kind)
    this.name = name
    this.position = position
    this.vlans = options.vlans
    this.dnsRecords = options.dnsRecords
    this.interfaces = buildInterfaces(
      this.id,
      defaultInterfaces,
      interfaces,
    )
  }
}

class Pc extends Device<PcInterfaceName> {
  kind = 'pc' as const

  constructor(
    name: string,
    position: DevicePosition,
    interfaces: InterfaceOverrides<PcInterfaceName> = {},
    options?: DeviceOptions,
  ) {
    super('pc', name, position, PC_DEFAULT_INTERFACES, interfaces, options)
  }
}

class Router extends Device<RouterInterfaceName> {
  kind = 'router' as const

  constructor(
    name: string,
    position: DevicePosition,
    interfaces: InterfaceOverrides<RouterInterfaceName> = {},
    options?: DeviceOptions,
  ) {
    super('router', name, position, ROUTER_DEFAULT_INTERFACES, interfaces, options)
  }
}

class Switch extends Device<SwitchInterfaceName> {
  kind = 'switch' as const

  constructor(
    name: string,
    position: DevicePosition,
    interfaces: InterfaceOverrides<SwitchInterfaceName> = {},
    options?: DeviceOptions,
  ) {
    super('switch', name, position, SWITCH_DEFAULT_INTERFACES, interfaces, options)
  }
}

class Server extends Device<ServerInterfaceName> {
  kind = 'server' as const

  constructor(
    name: string,
    position: DevicePosition,
    interfaces: InterfaceOverrides<ServerInterfaceName> = {},
    options?: DeviceOptions,
  ) {
    super('server', name, position, SERVER_DEFAULT_INTERFACES, interfaces, options)
  }
}

const pc1 = new Pc('PC1', { x: 260, y: 200 }, {
  
  FastEthernet0: {
    mac: '00:01:01',
    enabled: true,
    ip: '192.168.10.10',
    mask: '255.255.255.0',
    gateway: '192.168.10.1',
  },
})

const pc2 = new Pc('PC2', { x: 260, y: 480 }, {
  FastEthernet0: {
    mac: '00:01:02',
    enabled: true,
    ip: '192.168.10.11',
    mask: '255.255.255.0',
    gateway: '192.168.10.1',
  },
})



const sw1 = new Switch(
  'SW1',
  { x: 620, y: 380 },
  {
    Vlan10: {
      mac: '10',
      enabled: true,
      ip: '192.168.10.2',
      mask: '255.255.255.0',
      gateway: '192.168.10.1',
      vlan: 10,
    },
    'FastEthernet0/1': {
      mac: '10',
      enabled: true,
      vlan: 10,
    },
    'FastEthernet0/2': {
      mac: '10',
      enabled: true,
      vlan: 10,
    },
    'FastEthernet0/3': {
      mac: '10',
      enabled: true,
      vlan: 10,
    },
    'FastEthernet0/24': {
      mac: '10',
      enabled: true,
      vlan: 10,
    },
  },
  {
    vlans: [
      { id: 1, name: 'default' },
      { id: 10, name: 'USERS' },
    ],
  },
)

const r1 = new Router('R1', { x: 980, y: 380 }, {
  'GigabitEthernet0/0': {
    mac: '00:1A:2B:00:03:01',
    enabled: true,
    ip: '192.168.10.1',
    mask: '255.255.255.0',
  },
  'GigabitEthernet0/1': {
    mac: '00:1A:2B:00:03:02',
    enabled: true,
    ip: '192.168.20.1',
    mask: '255.255.255.0',
  },
})

const sw2 = new Switch(
  'SW2',
  { x: 1340, y: 380 },
  {
    Vlan20: {
      mac: '20',
      enabled: true,
      ip: '192.168.20.2',
      mask: '255.255.255.0',
      gateway: '192.168.20.1',
      vlan: 20,
    },
    'FastEthernet0/1': {
      mac: '20',
      enabled: true,
      vlan: 20,
    },
    'FastEthernet0/2': {
      mac: '20',
      enabled: true,
      vlan: 20,
    },
    'FastEthernet0/24': {
      mac: '20',
      enabled: true,
      vlan: 20,
    },
  },
  {
    vlans: [
      { id: 1, name: 'default' },
      { id: 20, name: 'SERVERS' },
    ],
  },
)

const pc3 = new Pc('PC3', { x: 1700, y: 200 }, {
  FastEthernet0: {
    mac: '00:01:03',
    enabled: true,
    ip: '192.168.20.10',
    mask: '255.255.255.0',
    gateway: '192.168.20.1',
  },
})



export const demoNetwork: NetworkState = {
  devices: [pc1, pc2, sw1, r1, sw2, pc3],
  links: [
    connect(pc1, 'FastEthernet0', sw1, 'FastEthernet0/1'),
    connect(pc2, 'FastEthernet0', sw1, 'FastEthernet0/2'),
    
    connect(sw1, 'FastEthernet0/24', r1, 'GigabitEthernet0/0'),
    connect(r1, 'GigabitEthernet0/1', sw2, 'FastEthernet0/24'),
    connect(sw2, 'FastEthernet0/1', pc3, 'FastEthernet0'),
   
  ],
}
console.log(demoNetwork)
