import pcIcon from '../../../shared/assets/Pc.png'
import routerIcon from '../../../shared/assets/Router.png'
import serverIcon from '../../../shared/assets/server.png'
import switchIcon from '../../../shared/assets/Switch.png'
import type { DeviceKind } from '../model/types'

export const DEVICE_WIDTH = 132
export const DEVICE_HEIGHT = 112
export const WORLD_WIDTH = 2400
export const WORLD_HEIGHT = 1500

export const DEVICE_ICONS: Record<DeviceKind, string> = {
  pc: pcIcon,
  server: serverIcon,
  switch: switchIcon,
  router: routerIcon,
}
