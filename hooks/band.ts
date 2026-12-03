// bandbox's logic, apart from the engine: what a segment is, when it ticked up, its colour, and how a row fits its
// width. Nothing here touches `$`, so it's tested on its own.

import type { SawbuckSummary, Segment } from '../types'

export type { SawbuckSummary, Segment }

/** How the band looks, from the mod's options */
export type Look = {
  idle: string
  up: string
  upBright: string
  label: string
  separator: string
  flashMs: number
  animation: 'fade' | 'pulse' | 'none'
}

export const LOOK: Look = {
  idle: '#6e7681',
  up: '#3fb950',
  upBright: '#7ee787',
  label: '#484f58',
  separator: ' │ ',
  flashMs: 6000,
  animation: 'fade',
}

/** The numbers in a text, in order: 33/39 is 33 and 39, 1.0.0-beta42 is 1, 0, 0 and 42 */
export function numbers(text: string): number[] {
  return (text.match(/\d+/g) ?? []).map(Number)
}

/**
 * Whether a segment's new text is an uptick on its old one: something it counts went up, or it has something to say
 * where it had nothing. A count going down (a handoff dealt with) isn't one, and nor is the same text again.
 */
export function isUptick(before: string | undefined, after: string): boolean {
  if (after === '') return false
  if (before === undefined || before === '') return true
  if (before === after) return false
  const was = numbers(before)
  const now = numbers(after)
  if (was.length === now.length) return now.some((n, i) => n > (was[i] ?? 0))
  return now.length > was.length
}

/**
 * What the band does with a status line, by the plugin that sent it: `pass` leaves it to be drawn as its own (bandbox's
 * own, the engine's, a hidden plugin's), `drop` swallows it (Sawbuck's, while its segment is built from its value, so
 * it isn't shown twice), `keep` makes it that plugin's segment.
 */
export function routeOf(
  from: string,
  self: string,
  hide: readonly string[],
  foldSawbuck: boolean,
): 'pass' | 'drop' | 'keep' {
  if (from === self || from === 'engine' || from.startsWith('hook:') || hide.includes(from)) return 'pass'
  if (from === SAWBUCK_PLUGIN && foldSawbuck) return 'drop'
  return 'keep'
}

/** Sawbuck's mod's name: its segment is built from its own value, not its status line */
export const SAWBUCK_PLUGIN = 'sawbuck-reins'

/** A segment's label: the plugin's name less a -line, -status or -band at its end (deploy-line is deploy) */
export function labelOf(plugin: string, labels: Record<string, string>): string {
  return labels[plugin] ?? plugin.replace(/-(line|status|band)$/, '')
}

/** A text less its own label at the front, which the band shows beside it already ("deploy · 2 waiting") */
export function withoutLabel(text: string, label: string): string {
  const lead = label + ' · '
  return text.startsWith(lead) ? text.slice(lead.length) : text
}

function rgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m?.[1]) return [128, 128, 128]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** A colour a share t of the way from a to b */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [rgb(a), rgb(b)]
  const c = x.map((v, i) => Math.round(v + ((y[i] ?? v) - v) * Math.min(1, Math.max(0, t))))
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('')
}

/** A segment's colour now: grey at rest; green for a while after an uptick, then back as the animation says */
export function colorFor(upAt: number, now: number, look: Look): string {
  const since = now - upAt
  if (upAt <= 0 || since >= look.flashMs || since < 0) return look.idle
  if (look.animation === 'none') return look.up
  if (look.animation === 'pulse') return Math.floor(since / 400) % 2 === 0 ? look.up : look.upBright
  // fade: green for the first half, then back to grey
  const t = since / look.flashMs
  return t < 0.5 ? look.up : mix(look.up, look.idle, (t - 0.5) * 2)
}

/** Whether any segment is green now: the band redraws while one is, and rests otherwise */
export function isFlashing(segments: readonly Segment[], now: number, look: Look): boolean {
  return segments.some(s => s.upAt > 0 && now - s.upAt < look.flashMs)
}

/** The order the band shows segments in: the ones `order` names first, as named; then the rest as they came */
export function arrange(segments: readonly Segment[], order: readonly string[], hide: readonly string[]): Segment[] {
  const shown = segments.filter(s => s.text !== '' && !hide.includes(s.plugin) && !hide.includes(s.label))
  const rank = (s: Segment) => {
    const i = order.findIndex(o => o === s.plugin || o === s.label)
    return i < 0 ? order.length : i
  }
  return shown.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(x => x.s)
}

/** A string's width in cells, near enough: an emoji or a wide character counts two */
export function cells(text: string): number {
  let n = 0
  for (const ch of text) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]|\p{Extended_Pictographic}/u.test(ch) ? 2 : 1
  return n
}

/** A text cut to at most `width` cells, with … where it was cut */
export function cut(text: string, width: number): string {
  if (cells(text) <= width) return text
  let out = ''
  for (const ch of text) {
    if (cells(out + ch) > width - 1) break
    out += ch
  }
  return out.trimEnd() + '…'
}

/**
 * The segments that fit a row `width` cells wide: the longest texts cut first (none under 12 cells), then the last
 * segments left out, counted at the end as +n
 */
export function fit(segments: readonly Segment[], width: number, separator: string): { shown: Segment[]; more: number } {
  const size = (list: readonly Segment[], more: number) =>
    list.reduce((n, s) => n + cells(s.label) + 1 + cells(s.text), 0) +
    cells(separator) * Math.max(0, list.length - 1) +
    (more > 0 ? cells(separator) + String(more).length + 1 : 0)
  let shown = segments.map(s => ({ ...s }))
  let more = 0
  while (shown.length > 0 && size(shown, more) > width) {
    const longest = shown.reduce((a, b) => (cells(b.text) > cells(a.text) ? b : a))
    const over = size(shown, more) - width
    if (cells(longest.text) > 12) {
      longest.text = cut(longest.text, Math.max(12, cells(longest.text) - over))
    } else {
      shown = shown.slice(0, -1)
      more += 1
    }
  }
  return { shown, more }
}

/** Whether a drawn tree holds something to press or type into: a row like that is left as its plugin drew it */
export function isInteractive(tree: unknown): boolean {
  if (tree === null || typeof tree !== 'object') return false
  const t = tree as { type?: unknown; props?: { children?: unknown }; children?: unknown }
  if (t.type === 'Button' || t.type === 'Input' || t.type === 'Link') return true
  const kids = [t.children, t.props?.children].flatMap(k => (Array.isArray(k) ? k : k === undefined ? [] : [k]))
  return kids.some(isInteractive)
}

/**
 * Sawbuck's line, for the band: what its own row says, less "sawbuck ·" (the band labels it) and less the repo (the
 * folder you're in, which another segment may name too). Its last check's mark is spelt out: ≈ alone read as a warning.
 * null where Sawbuck has nothing to say in a line.
 */
export function sawbuckText(s: SawbuckSummary | null | undefined): string | null {
  if (!s) return null
  if (s.noRepo) return 'no repo here' + (s.repeat ? ' · ' + s.repeat : '')
  const marks: Record<string, string> = {
    verified: '✓ held',
    gamed: '\u{1F6A9} gamed',
    regression: '✗ worse',
    inconclusive: '≈ unsure',
    allowed: '✎ allowed',
  }
  const mark = s.last ? marks[s.last] ?? '' : ''
  const steer = s.steer != null ? ` · steer ${s.steer}%` : ''
  if ((s.caught ?? 0) > 0) {
    const latest = s.latest?.kind && s.latest.file ? ` · ${s.latest.kind} on ${s.latest.file}` : ''
    return `${s.caught} caught${latest}${steer}`
  }
  if (s.active) return `watching${mark ? ' · ' + mark : ''}${steer}${s.repeat ? ' · ' + s.repeat : ''}`
  if (s.armed) return 'one step: /sawbuck-reins:contract'
  return null
}
