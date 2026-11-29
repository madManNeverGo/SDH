export interface ParsedCommandLine {
  raw: string
  tokens: string[]
  command: string
}

/**
 * Splits a command line into tokens. Double quotes group text and are removed,
 * which keeps Windows-style input such as name="Ethernet0" easy to handle.
 */
export function tokenizeCommandLine(input: string): string[] {
  const tokens: string[] = []
  let current = ''
  let quoted = false

  for (const char of input.trim()) {
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (!quoted && /\s/.test(char)) {
      if (current) {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += char
  }

  if (current) tokens.push(current)
  return tokens
}

export function parseCommandLine(input: string): ParsedCommandLine {
  const raw = input.trim()
  const tokens = tokenizeCommandLine(raw)
  return {
    raw,
    tokens,
    command: (tokens[0] ?? '').toLowerCase(),
  }
}

export interface CompletionResult {
  value: string
  matches: string[]
  commonPrefix: string
}

/** Completes the last token while keeping the rest of the line intact. */
export function completeCommandLine(input: string, candidates: string[]): CompletionResult {
  const endsWithSpace = /\s$/.test(input)
  const tokenStart = endsWithSpace ? input.length : input.lastIndexOf(' ') + 1
  const prefix = input.slice(tokenStart).toLowerCase()
  const unique = [...new Set(candidates)].sort((a, b) => a.localeCompare(b))
  const matches = unique.filter((candidate) => candidate.toLowerCase().startsWith(prefix))

  if (matches.length === 0) {
    return { value: input, matches, commonPrefix: prefix }
  }

  let commonPrefix = matches[0]
  for (const match of matches.slice(1)) {
    let index = 0
    while (
      index < commonPrefix.length &&
      index < match.length &&
      commonPrefix[index].toLowerCase() === match[index].toLowerCase()
    ) {
      index += 1
    }
    commonPrefix = commonPrefix.slice(0, index)
  }

  const completedToken = matches.length === 1 ? `${matches[0]} ` : commonPrefix
  const value = input.slice(0, tokenStart) + completedToken
  return { value, matches, commonPrefix }
}

export function splitForDisplay(text: string, width = 28): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (!line) {
      line = word
    } else if (`${line} ${word}`.length <= width) {
      line += ` ${word}`
    } else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}
