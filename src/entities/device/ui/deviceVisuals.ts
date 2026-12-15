import pcIcon from '../../../shared/assets/pc.png'
import routerIcon from '../../../shared/assets/router.png'
import serverIcon from '../../../shared/assets/server.png'
import switchIcon from '../../../shared/assets/switch.png'
import type { DeviceKind } from '../model/types'

export const DEVICE_WIDTH = 132
export const DEVICE_HEIGHT = 112

// World coordinates are centered on (0, 0), so changing WORLD_WIDTH or
// WORLD_HEIGHT expands the world evenly in every direction instead of only
// to the right and down.
export const WORLD_WIDTH = 24000
export const WORLD_HEIGHT = 15000
export const WORLD_MIN_X = -WORLD_WIDTH / 2
export const WORLD_MIN_Y = -WORLD_HEIGHT / 2
export const WORLD_MAX_X = WORLD_WIDTH / 2
export const WORLD_MAX_Y = WORLD_HEIGHT / 2

export const DEVICE_ICONS: Record<DeviceKind, string> = {
  pc: pcIcon,
  server: serverIcon,
  switch: switchIcon,
  router: routerIcon,
}
