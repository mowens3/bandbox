import { expect, test } from 'claude-code/testing'

import { LOOK } from './band'

// The test kit raises what the engine raises; another plugin's own `$.ui.status` call isn't one of those, so the
// band is fed here through Sawbuck's value, which bandbox reads at session start as it does in a session.

const BAND = {
  plugin: 'bandbox',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const SAWBUCK = { repo: 'shop-api', active: true, last: 'verified', steer: 55 }

test("Sawbuck's line is a segment of the band, labelled, green when new and grey once it has settled", async ($, on) => {
  let now = 1_000
  on('clock.now', () => ({ value: now }))
  on('clock.every', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'session-1' }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('state.get', (_, e: any, next: any) =>
    e.plugin === 'sawbuck-reins' ? { value: { value: SAWBUCK, version: 1 } } : next(e),
  )
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface } as never)
    expect((await ui.find({ type: 'Text', text: /^sawbuck $/ }))?.text).toBe('sawbuck ')
    const line = await ui.find({ type: 'Text', text: /watching/ })
    expect(line?.text).toBe('watching · ✓ held · steer 55%')
    expect((line?.props as { color?: string } | undefined)?.color).toBe(LOOK.up)
    await ui.unmount()
  }
  now += LOOK.flashMs + 1
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' } as never)
  const line = await ui.find({ type: 'Text', text: /watching/ })
  expect((line?.props as { color?: string } | undefined)?.color).toBe(LOOK.idle)
  await ui.unmount()
})

const COMMANDS = { options: { commands: 'ci=ci-status {session}' } }

test("a command's first line is a segment, its own label dropped", COMMANDS, async ($, on) => {
  const asked: string[][] = []
  on('clock.now', () => ({ value: 1_000 }))
  on('clock.every', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'session-1' }))
  on('process.run', (_, e: any) => {
    asked.push([...e.argv])
    return { value: { exitCode: 0, stdout: 'ci \u00b7 tests 312/600\n', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  // The commands run beside the session's start, not before it: wait for the round to land
  for (let i = 0; i < 500 && asked.length === 0; i++) await Promise.resolve()
  for (let i = 0; i < 500; i++) await Promise.resolve()
  expect(asked).toEqual([['ci-status', 'session-1']])
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' } as never)
  expect((await ui.find({ type: 'Text', text: /^ci $/ }))?.text).toBe('ci ')
  expect((await ui.find({ type: 'Text', text: /tests/ }))?.text).toBe('tests 312/600')
  await ui.unmount()
})

test("Sawbuck's plain row folds into the band; a row with buttons stays its own", async ($, on) => {
  on('clock.now', () => ({ value: 1_000 }))
  on('clock.every', () => ({ value: undefined }))
  on('session.id', () => ({ value: 'session-1' }))
  on('process.run', () => ({ value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('state.get', (_, e: any, next: any) =>
    e.plugin === 'sawbuck-reins' ? { value: { value: SAWBUCK, version: 1 } } : next(e),
  )
  const seen: string[][] = []
  on('ui.render', { component: 'AbovePromptList' } as never, (_, e: any) => {
    seen.push(e.props.rows.map((r: { plugin: string }) => r.plugin))
    return { type: 'Box', props: {} } as never
  })
  const plain = { type: 'Box', props: {}, children: [{ type: 'Text', props: {}, children: ['sawbuck · watching'] }] }
  const asking = { type: 'Box', props: {}, children: [{ type: 'Button', props: { key: 'sawbuck-fix' } }] }
  const list = (rows: unknown[]) =>
    ({ plugin: 'bandbox', surface: 'terminal', component: 'AbovePromptList', props: { ...BAND.props, rows } }) as never
  await $.ui.render(list([{ plugin: 'sawbuck-reins', tree: plain }, { plugin: 'blast-radius', tree: plain }]))
  await $.ui.render(list([{ plugin: 'sawbuck-reins', tree: asking }]))
  expect(seen).toEqual([['blast-radius'], ['sawbuck-reins']])
})
