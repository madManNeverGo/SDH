import type { Device } from '../../device'

export interface LinkEndpoint {
  deviceId: string
  interfaceId: string
}

export interface Link {
  id: string
  from: LinkEndpoint
  to: LinkEndpoint
}

export interface NetworkState {
  devices: Device[]
  links: Link[]
}
