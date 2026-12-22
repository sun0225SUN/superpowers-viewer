export interface AnsiSegment {
  text: string
  fg?: string
  bg?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

interface StyleState {
  fg?: string
  bg?: string
  bold: boolean
  dim: boolean
  italic: boolean
  underline: boolean
}

const FG_COLORS: Record<number, string> = {
  30: 'text-zinc-400',
  31: 'text-red-400',
  32: 'text-emerald-400',
  33: 'text-amber-300',
  34: 'text-sky-400',
  35: 'text-fuchsia-400',
  36: 'text-cyan-400',
  37: 'text-zinc-200',
  90: 'text-zinc-500',
  91: 'text-red-300',
  92: 'text-emerald-300',
  93: 'text-amber-200',
  94: 'text-sky-300',
  95: 'text-fuchsia-300',
  96: 'text-cyan-300',
  97: 'text-white',
}

const BG_COLORS: Record<number, string> = {
  40: 'bg-zinc-900',
  41: 'bg-red-950/80',
  42: 'bg-emerald-950/80',
  43: 'bg-amber-950/80',
  44: 'bg-sky-950/80',
  45: 'bg-fuchsia-950/80',
  46: 'bg-cyan-950/80',
  47: 'bg-zinc-700',
  100: 'bg-zinc-800',
  101: 'bg-red-900/70',
  102: 'bg-emerald-900/70',
  103: 'bg-amber-900/70',
  104: 'bg-sky-900/70',
  105: 'bg-fuchsia-900/70',
  106: 'bg-cyan-900/70',
  107: 'bg-zinc-600',
}

const ESC = String.fromCharCode(27)
const BEL = String.fromCharCode(7)
const OSC_REGEX = new RegExp(
  `${ESC}\\][^\x07${ESC}]*(?:${BEL}|${ESC}\\\\)`,
  'g',
)
const SGR_REGEX = new RegExp(`${ESC}\\[([0-9;]*)m`, 'g')
const OTHER_CSI_REGEX = new RegExp(`${ESC}\\[[0-9;?]*[A-LN-Za-ln-z]`, 'g')

export function stripAnsi(input: string): string {
  return input
    .replace(OSC_REGEX, '')
    .replace(SGR_REGEX, '')
    .replace(OTHER_CSI_REGEX, '')
}

function applyCodes(state: StyleState, rawCodes: string): void {
  const parts =
    rawCodes === ''
      ? [0]
      : rawCodes.split(';').map((n) => Number.parseInt(n, 10))
  for (const code of parts) {
    if (Number.isNaN(code) || code === 0) {
      state.fg = undefined
      state.bg = undefined
      state.bold = false
      state.dim = false
      state.italic = false
      state.underline = false
    } else if (code === 1) {
      state.bold = true
    } else if (code === 2) {
      state.dim = true
    } else if (code === 3) {
      state.italic = true
    } else if (code === 4) {
      state.underline = true
    } else if (code === 22) {
      state.bold = false
      state.dim = false
    } else if (code === 23) {
      state.italic = false
    } else if (code === 24) {
      state.underline = false
    } else if (code === 39) {
      state.fg = undefined
    } else if (code === 49) {
      state.bg = undefined
    } else if (FG_COLORS[code]) {
      state.fg = FG_COLORS[code]
    } else if (BG_COLORS[code]) {
      state.bg = BG_COLORS[code]
    }
  }
}

export function parseAnsiLine(line: string): AnsiSegment[] {
  const cleaned = line.replace(OSC_REGEX, '').replace(OTHER_CSI_REGEX, '')
  const segments: AnsiSegment[] = []
  const state: StyleState = {
    bold: false,
    dim: false,
    italic: false,
    underline: false,
  }

  let lastIndex = 0
  SGR_REGEX.lastIndex = 0

  for (
    let match = SGR_REGEX.exec(cleaned);
    match !== null;
    match = SGR_REGEX.exec(cleaned)
  ) {
    if (match.index > lastIndex) {
      const text = cleaned.slice(lastIndex, match.index)
      segments.push({
        text,
        fg: state.fg,
        bg: state.bg,
        bold: state.bold || undefined,
        dim: state.dim || undefined,
        italic: state.italic || undefined,
        underline: state.underline || undefined,
      })
    }
    applyCodes(state, match[1] ?? '')
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < cleaned.length) {
    segments.push({
      text: cleaned.slice(lastIndex),
      fg: state.fg,
      bg: state.bg,
      bold: state.bold || undefined,
      dim: state.dim || undefined,
      italic: state.italic || undefined,
      underline: state.underline || undefined,
    })
  }

  if (segments.length === 0) {
    segments.push({ text: '' })
  }

  return segments
}
