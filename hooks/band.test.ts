import { expect, test } from 'claude-code/testing'

import {
  LOOK,
  arrange,
  cells,
  colorFor,
  cut,
  fit,
  isFlashing,
  isInteractive,
  isUptick,
  labelOf,
  routeOf,
  sawbuckText,
  withoutLabel,
} from './band'
import type { Segment } from './band'

const seg = (plugin: string, text: string, upAt = 0): Segment => ({ plugin, label: plugin, text, at: 1, upAt })

test('an uptick is something counted going up, or something said where there was nothing', async () => {
  expect(isUptick(undefined, '2 handoffs for you')).toBe(true)
  expect(isUptick('', 'ctxtree needs you')).toBe(true)
  expect(isUptick('verify 33/39 checks', 'verify 34/39 checks')).toBe(true)
  expect(isUptick('2 handoffs for you', '1 handoff for you')).toBe(false)
  expect(isUptick('watching', 'watching')).toBe(false)
  expect(isUptick('ctxtree needs you', '2 need you: ctxtree, framework')).toBe(true)
  expect(isUptick('watching · ✓ held', 'watching · ≈ unsure')).toBe(false)
  expect(isUptick('2 caught', '')).toBe(false)
})

test('a segment is grey at rest, green after an uptick, and fades back', async () => {
  const look = { ...LOOK, flashMs: 6000 }
  expect(colorFor(0, 10_000, look)).toBe(look.idle)
  expect(colorFor(10_000, 10_500, look)).toBe(look.up)
  const halfway = colorFor(10_000, 14_500, look)
  expect(halfway).not.toBe(look.up)
  expect(halfway).not.toBe(look.idle)
  expect(colorFor(10_000, 16_000, look)).toBe(look.idle)
  expect(colorFor(10_000, 10_100, { ...look, animation: 'pulse' })).toBe(look.up)
  expect(colorFor(10_000, 10_500, { ...look, animation: 'pulse' })).toBe(look.upBright)
  expect(colorFor(10_000, 15_900, { ...look, animation: 'none' })).toBe(look.up)
  expect(isFlashing([seg('a', 'x', 10_000)], 12_000, look)).toBe(true)
  expect(isFlashing([seg('a', 'x', 10_000)], 17_000, look)).toBe(false)
})

test('labels drop -line, a text drops its own label, and order and hide arrange the band', async () => {
  expect(labelOf('deploy-line', {})).toBe('deploy')
  expect(labelOf('sawbuck-reins', { 'sawbuck-reins': 'sawbuck' })).toBe('sawbuck')
  expect(withoutLabel('deploy · 2 waiting', 'deploy')).toBe('2 waiting')
  expect(withoutLabel('2 waiting', 'deploy')).toBe('2 waiting')
  const list = [seg('b', '1'), seg('sawbuck-reins', '2'), seg('c', ''), seg('d', '4')]
  expect(arrange(list, ['sawbuck-reins'], ['d']).map(s => s.plugin)).toEqual(['sawbuck-reins', 'b'])
})

test('the band keeps to one row: long texts cut first, then the last segments counted as +n', async () => {
  const list = [seg('sawbuck', 'watching · steer 55%'), seg('ci', 'integration tests on the release branch 312/600')]
  expect(fit(list, 200, ' │ ').shown.map(s => s.text)).toEqual(list.map(s => s.text))
  const tight = fit(list, 50, ' │ ')
  expect(tight.more).toBe(0)
  expect(tight.shown[1]?.text.endsWith('…')).toBe(true)
  const narrow = fit(list, 24, ' │ ')
  expect(narrow.more).toBe(1)
  expect(narrow.shown.length).toBe(1)
  expect(cells('\u{1F6A9} gamed')).toBe(8)
  expect(cut('abcdefghijklmnop', 10)).toBe('abcdefghi…')
})

test("a status line is kept as a segment, Sawbuck's dropped while its row folds in, and the band's own passed", async () => {
  expect(routeOf('ci-line', 'bandbox', [], true)).toBe('keep')
  expect(routeOf('sawbuck-reins', 'bandbox', [], true)).toBe('drop')
  expect(routeOf('sawbuck-reins', 'bandbox', [], false)).toBe('keep')
  expect(routeOf('bandbox', 'bandbox', [], true)).toBe('pass')
  expect(routeOf('engine', 'bandbox', [], true)).toBe('pass')
  expect(routeOf('hook:Stop', 'bandbox', [], true)).toBe('pass')
  expect(routeOf('ci-line', 'bandbox', ['ci-line'], true)).toBe('pass')
})

test('a row with something to press stays its own', async () => {
  const plain = { type: 'Box', props: { children: [{ type: 'Text', props: { children: 'sawbuck · watching' } }] } }
  const asking = { type: 'Box', props: { children: [plain, { type: 'Box', props: { children: [{ type: 'Button', props: {} }] } }] } }
  expect(isInteractive(plain)).toBe(false)
  expect(isInteractive(asking)).toBe(true)
})

test("Sawbuck's line for the band says what its row says, its mark spelt out and its repo left to the folder", async () => {
  expect(sawbuckText({ repo: 'shop-api', active: true, last: 'inconclusive', steer: 55 })).toBe(
    'watching · ≈ unsure · steer 55%',
  )
  expect(sawbuckText({ repo: 'x', caught: 2, latest: { kind: 'gamed', file: 'a.test.ts' }, steer: null })).toBe(
    '2 caught · gamed on a.test.ts',
  )
  expect(sawbuckText({ noRepo: true })).toBe('no repo here')
  expect(sawbuckText({ repo: 'x' })).toBe(null)
  expect(sawbuckText(null)).toBe(null)
})
