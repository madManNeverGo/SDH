const IPV4_PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

export function isValidIPv4(value: string): boolean {
  const match = IPV4_PATTERN.exec(value)
  if (!match) return false
  return match.slice(1).every((octet) => Number(octet) <= 255)
}

export function ipToInt(value: string): number | null {
  if (!isValidIPv4(value)) return null
  const [a, b, c, d] = value.split('.').map(Number)
  return ((a << 24) | (b << 16) | (c << 8) | d) >>> 0
}

export function intToIp(value: number): string {
  const n = value >>> 0
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

export function isValidSubnetMask(value: string): boolean {
  const mask = ipToInt(value)
  if (mask === null) return false
  // A valid mask is a run of ones followed by a run of zeroes.
  const inverted = (~mask) >>> 0
  return ((inverted + 1) & inverted) === 0
}

export function maskToPrefix(mask: string): number | null {
  if (!isValidSubnetMask(mask)) return null
  const value = ipToInt(mask)
  if (value === null) return null
  let prefix = 0
  for (let bit = 31; bit >= 0; bit -= 1) {
    if ((value & (1 << bit)) !== 0) prefix += 1
    else break
  }
  return prefix
}

export function prefixToMask(prefix: number): string {
  const safe = Math.max(0, Math.min(32, prefix))
  const mask = safe === 0 ? 0 : (0xffffffff << (32 - safe)) >>> 0
  return intToIp(mask)
}

export function networkAddress(ip: string, mask: string): string | null {
  const ipValue = ipToInt(ip)
  const maskValue = ipToInt(mask)
  if (ipValue === null || maskValue === null || !isValidSubnetMask(mask)) return null
  return intToIp((ipValue & maskValue) >>> 0)
}

export function broadcastAddress(ip: string, mask: string): string | null {
  const ipValue = ipToInt(ip)
  const maskValue = ipToInt(mask)
  if (ipValue === null || maskValue === null || !isValidSubnetMask(mask)) return null
  return intToIp(((ipValue & maskValue) | (~maskValue >>> 0)) >>> 0)
}

export function sameSubnet(a: string, b: string, mask: string): boolean {
  const aValue = ipToInt(a)
  const bValue = ipToInt(b)
  const maskValue = ipToInt(mask)
  if (aValue === null || bValue === null || maskValue === null) return false
  return (aValue & maskValue) === (bValue & maskValue)
}

export function ipInSubnet(ip: string, networkIp: string, mask: string): boolean {
  const ipValue = ipToInt(ip)
  const networkValue = ipToInt(networkIp)
  const maskValue = ipToInt(mask)
  if (ipValue === null || networkValue === null || maskValue === null) return false
  return (ipValue & maskValue) === (networkValue & maskValue)
}

export function ipToBroadcast(ip: string, mask: string): string | null {
  return broadcastAddress(ip, mask)
}

export function isUsableHostAddress(ip: string, mask: string): boolean {
  const network = networkAddress(ip, mask)
  const broadcast = broadcastAddress(ip, mask)
  if (!network || !broadcast) return false
  return ip !== network && ip !== broadcast
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
