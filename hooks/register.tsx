import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import {
  LOOK,
  arrange,
  colorFor,
  fit,
  isFlashing,
  isInteractive,
  isUptick,
  labelOf,
  routeOf,
  SAWBUCK_PLUGIN,
  sawbuckText,
  withoutLabel,
} from './band'
import type { Look, Segment } from './band'

// bandbox: one horizontal band for every plugin's status. Each plugin's `$.ui.status` line becomes a segment of one
// row above the prompt instead of a line of its own, and Sawbuck's plain row folds into it too, so the band never
// takes more than a row. Dark grey at rest; a segment goes green when something in it goes up, and fades back.

const segments = atom({ plugin: 'bandbox', key: 'segments' } as const, {})
const tick = atom({ plugin: 'bandbox', key: 'tick' } as const, 0)
// Sawbuck's own value, read only (its mod writes it); its plain row folds into the band
const SAWBUCK = { plugin: 'sawbuck-reins', key: 'summary' } as const
const TICK_MS = 250
// Until when a segment is green: the band redraws until then, and rests after (a reload starts this over)
let flashUntil = 0

/** A command whose output is a segment: its label, and its words ({session} is this session's id) */
type Command = { label: string; argv: string[] }

/** What the mod's options say, read once at each load */
type Config = {
  commands: Command[]
  commandMs: number
  look: Look
  order: string[]
  hide: string[]
  labels: Record<string, string>
  placement: 'band' | 'hint'
  foldSawbuck: boolean
}

function list(value: unknown): string[] {
  return String(value ?? '')
    .split(',')
    .map(s => s.trim())
    .filter(s => s !== '')
}

function pairs(value: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of list(value)) {
    const [k, v] = p.split('=').map(s => s.trim())
    if (k && v) out[k] = v
  }
  return out
}

function colour(value: unknown, fallback: string): string {
  const v = String(value ?? '').trim()
  return /^#[0-9a-f]{6}$/i.test(v) ? v : fallback
}

function lookOf(o: Record<string, unknown>): Look {
  const seconds = Number(o.flashSeconds)
  const animation = o.animation === 'pulse' || o.animation === 'none' ? o.animation : 'fade'
  const sep = typeof o.separator === 'string' && o.separator !== '' ? o.separator : LOOK.separator
  return {
    ...LOOK,
    idle: colour(o.idleColor, LOOK.idle),
    up: colour(o.upColor, LOOK.up),
    separator: sep,
    flashMs: Number.isFinite(seconds) && seconds > 0 ? Math.min(60, seconds) * 1000 : LOOK.flashMs,
    animation,
  }
}

/** `label=command words, label=command words`: no shell, words split on spaces */
function commandsOf(value: unknown): Command[] {
  return list(value).flatMap(p => {
    const at = p.indexOf('=')
    const label = at > 0 ? p.slice(0, at).trim() : ''
    const argv = (at > 0 ? p.slice(at + 1) : '').trim().split(/\s+/).filter(w => w !== '')
    return label && argv.length > 0 ? [{ label, argv }] : []
  })
}

function configOf(options: unknown): Config {
  const o = (options ?? {}) as Record<string, unknown>
  const seconds = Number(o.commandSeconds)
  return {
    commands: commandsOf(o.commands),
    commandMs: Number.isFinite(seconds) && seconds >= 10 ? seconds * 1000 : 120_000,
    look: lookOf(o),
    order: list(o.order),
    hide: list(o.hide),
    labels: pairs(o.labels),
    placement: o.placement === 'hint' ? 'hint' : 'band',
    foldSawbuck: o.sawbuck !== 'off',
  }
}

/** A segment's new text, kept: an uptick if something it counts went up */
async function keep($: EngineInterface, c: Config, plugin: string, text: string, named?: string): Promise<void> {
  const now = await $.clock.now()
  const label = named ?? labelOf(plugin, c.labels)
  let up = false
  await update($, segments, all => {
    const was = (all as Record<string, Segment>)[plugin]
    if (was && was.text === text) return all
    up = isUptick(was?.text, text)
    const seg: Segment = { plugin, label, text, at: now, upAt: up ? now : (was?.upAt ?? 0) }
    return { ...all, [plugin]: seg }
  })
  if (up) flashUntil = Math.max(flashUntil, now + c.look.flashMs)
}

// One round of the commands at a time
let running = false

/** Each command run once, its first line its segment's text (nothing, where it fails or says nothing) */
async function runCommands($: EngineInterface, c: Config): Promise<void> {
  if (running || c.commands.length === 0) return
  running = true
  try {
    const session = await $.session.id().catch(() => '')
    for (const cmd of c.commands) {
      let text = ''
      try {
        const ran = await $.process.run(
          cmd.argv.map(w => (w === '{session}' ? session : w)),
          { timeoutMs: 20_000 },
        )
        text = ran.exitCode === 0 ? (ran.stdout.trim().split('\n')[0] ?? '').trim() : ''
      } catch {
        text = '' // not installed here, or too slow: nothing rather than something stale
      }
      await keep($, c, 'command:' + cmd.label, withoutLabel(text, cmd.label), cmd.label)
    }
  } catch {
    // The band failing to ask never breaks the session: the segments keep what they last said
  } finally {
    running = false
  }
}

/** The segments to show now, in their order */
async function shown($: EngineInterface, c: Config): Promise<Segment[]> {
  const all = Object.values((await read($, segments)) as Record<string, Segment>)
  const live = c.foldSawbuck ? all : all.filter(s => s.plugin !== SAWBUCK_PLUGIN)
  return arrange(live, c.order, c.hide)
}

export const register: Register = (on, options) => {
  const c = configOf(options)
  const { look, labels, hide, placement, foldSawbuck } = c

  // Every other plugin's status line becomes its segment, and isn't drawn as a line of its own. Sawbuck's is swallowed
  // while its row folds in: its segment comes from its value, and its line would say the same thing a second time.
  on('ui.status', async ($, e, next) => {
    const from = next.origin.plugin
    const route = routeOf(from, $.plugin.name, hide, foldSawbuck)
    if (route === 'pass') return next(e)
    if (route === 'drop') return { value: undefined }
    const label = labelOf(from, labels)
    const text = e.text === undefined ? '' : withoutLabel((e.text.split('\n')[0] ?? '').trim(), label)
    await keep($, c, from, text)
    return { value: undefined }
  }).catch(($, e, next) => next(e)) // the band failing, a status line is drawn as its own

  // Sawbuck's value as its mod writes it: an uptick in what it says turns its segment green too
  on('state.set', { plugin: 'sawbuck-reins', key: 'summary' }, async ($, e, next) => {
    const out = await next(e)
    if (foldSawbuck) await keep($, c, SAWBUCK_PLUGIN, sawbuckText(e.value as never) ?? '')
    return out
  }).catch(($, e, next) => next(e)) // never in the way of Sawbuck's own write

  on('session.start', async ($, e, next) => {
    const out = await next(e)
    if (foldSawbuck) {
      const { value } = await $.state.get(SAWBUCK as never)
      const text = sawbuckText(value as never)
      if (text !== null) await keep($, c, SAWBUCK_PLUGIN, text)
    }
    // The commands: now, every couple of minutes, and as each turn ends (below)
    void runCommands($, c)
    $.clock.every(c.commandMs, () => {
      void runCommands($, c)
    })
    // The band's clock: while a segment is green it redraws four times a second for the fade; at rest it doesn't
    $.clock.every(TICK_MS, () => {
      if (flashUntil === 0) return
      void (async () => {
        const now = await $.clock.now()
        await update($, tick, () => now)
        if (now > flashUntil + TICK_MS) flashUntil = 0
      })()
    })
    return out
  })

  // The main thread's turn ending (not a subagent's): what it did may have changed what the commands say
  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId === undefined) void runCommands($, c)
    return out
  })

  // The band: one row above the prompt, every segment on it
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (placement !== 'band' || e.props.hasSurvey) return next(e)
    await read($, tick) // drawn again as the clock ticks, while something is green
    const list = await shown($, c)
    if (list.length === 0) return next(e)
    const now = await $.clock.now()
    const { shown: fitted, more } = fit(list, e.props.bodyColumns, look.separator)
    const { Box, Text } = $.ui.resolve(e)
    const parts = fitted.flatMap((s, i) => [
      ...(i > 0 ? [<Text color={look.label}>{look.separator}</Text>] : []),
      <Text color={look.label}>{s.label} </Text>,
      <Text color={colorFor(s.upAt, now, look)}>{s.text}</Text>,
    ])
    if (more > 0) parts.push(<Text color={look.label}>{`${look.separator}+${more}`}</Text>)
    const beneath = await next(e)
    return (
      <Box flexDirection="column">
        {beneath}
        <Box flexDirection="row">{parts}</Box>
      </Box>
    )
  })

  // Sawbuck's own row, folded into the band while it's a plain line; one with something to press stays as it drew it
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    if (!foldSawbuck) return next(e)
    const { value } = await $.state.get(SAWBUCK as never)
    if (sawbuckText(value as never) === null) return next(e)
    const rows = e.props.rows.filter(r => r.plugin !== SAWBUCK_PLUGIN || isInteractive(r.tree))
    return rows.length === e.props.rows.length ? next(e) : next({ ...e, props: { ...e.props, rows } })
  })

  // Or no row at all: the segments at the end of the hint line under the prompt, plain
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (placement !== 'hint') return next(e)
    const list = await shown($, c)
    if (list.length === 0) return next(e)
    const tail = list.map(s => `${s.label} ${s.text}`).join(look.separator)
    return next({ ...e, props: { ...e.props, tail } })
  })
}
