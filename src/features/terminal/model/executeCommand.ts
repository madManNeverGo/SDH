import { parseCommandLine } from '../../../shared/lib'
import { executeCiscoCommand } from './ciscoCommands'
import {
  executeNetsh,
  formatIpconfig,
  formatNslookup,
  formatPing,
  formatTracert,
} from './pcCommands'
import {
  completionCandidates,
  helpLines,
  isHostDevice,
  type CommandContext,
  type CommandResult,
} from './shell'

function executeHostCommand(context: CommandContext, tokens: string[]): CommandResult {
  const command = tokens[0]?.toLowerCase()
  switch (command) {
    case 'help':
      return { lines: helpLines(context.device, context.mode) }
    case 'ipconfig':
      return { lines: formatIpconfig(context.device, tokens[1]?.toLowerCase() === '/all') }
    case 'ping': {
      const target = tokens[1]
      if (!target) return { lines: ['Usage: ping <ip | name>'] }
      return { lines: formatPing(context.network, context.device, target) }
    }
    case 'nslookup': {
      const name = tokens[1]
      if (!name) return { lines: ['Usage: nslookup <name>'] }
      return { lines: formatNslookup(context.network, context.device, name) }
    }
    case 'tracert': {
      const target = tokens[1]
      if (!target) return { lines: ['Usage: tracert <ip | name>'] }
      return { lines: formatTracert(context.network, context.device, target) }
    }
    case 'netsh':
      return executeNetsh(context, tokens)
    case 'cls':
      return { lines: [], clear: true }
    case 'exit' :
      return { lines: [], close: true }
    default:
      return {
        lines: [
          `'${tokens[0] ?? ''}' is not recognized as an internal or external command,`,
          'operable program or batch file.',
        ],
      }
  }
}

export function executeCommand(context: CommandContext, input: string): CommandResult {
  const parsed = parseCommandLine(input)
  if (parsed.tokens.length === 0) return { lines: [] }

  if (parsed.raw === '?') {
    return { lines: helpLines(context.device, context.mode) }
  }

  if (parsed.raw.endsWith('?')) {
    const prefix = parsed.raw.slice(0, -1).trimEnd()
    const candidates = completionCandidates(
      context.device,
      context.network,
      context.mode,
      context.interfaceId,
      `${prefix} `,
    )
    return { lines: candidates.length > 0 ? candidates : ['% No completions found.'] }
  }

  if (isHostDevice(context.device)) {
    return executeHostCommand(context, parsed.tokens)
  }

  return executeCiscoCommand(context, parsed.tokens)
}
