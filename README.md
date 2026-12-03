# bandbox

One horizontal band for every plugin's status in Claude Code.

Plugins each draw their own line: a status line here, a row above the prompt there, and the space between you and
your prompt fills up. bandbox gathers them into **one row**. Every plugin's `$.ui.status` line becomes a segment of
the band, Sawbuck's plain row folds into it too, and the segments sit side by side with a `│` between them:

```
sawbuck watching · ✓ held · steer 55% │ ci tests 312/600 │ deploy waiting on review
```

## How it looks

- **Dark grey at rest.** A segment with nothing new stays quiet.
- **Green on an uptick.** When something a segment counts goes up (a count, a run's progress, something to say where
  there was nothing), it turns green and fades back to grey. A count going down isn't an uptick.
- **One row, always.** Too much for the width: the longest texts are cut with `…` first, then the last segments are
  left out and counted as `+n`.
- **A row with buttons stays its own.** When Sawbuck asks you to decide (Fix the source, Put the test back, Accept
  it), its row is left as it drew it.

## Settings

In `/plugin`, under bandbox's options:

| Setting | Default | What it does |
|---|---|---|
| placement | `band` | `band`: one row above the prompt, in colour. `hint`: no row at all; the segments go at the end of the hint line under the prompt, plain. |
| animation | `fade` | On an uptick: `fade` (green, then back to grey), `pulse` (green and bright green in turn), `none`. |
| flashSeconds | `6` | How long a segment stays green after an uptick (60 at most). |
| idleColor | `#6e7681` | The colour at rest. |
| upColor | `#3fb950` | The colour on an uptick. |
| separator | ` │ ` | What stands between segments. |
| order | `sawbuck-reins` | Plugins or labels shown first, comma-separated. |
| hide | | Plugins or labels left out; their lines stay their own. |
| labels | `sawbuck-reins=sawbuck` | `plugin=label` pairs. A name ending in `-line`, `-status` or `-band` loses that by itself. |
| sawbuck | `on` | Fold Sawbuck's plain row into the band. |
| commands | | Segments from commands, `label=command` pairs; `{session}` is this session's id (`ci=./scripts/ci-status {session}`). No shell; the first line is the segment, a failure shows nothing. |
| commandSeconds | `120` | How often the commands run, besides as the session starts and as each turn ends. |

## Where segments come from

- **Commands** you name (`commands`): like tmux's `#(command)`.
- **Other plugins' status lines** (`$.ui.status`): a plugin above bandbox in Claude Code's chain is heard. List
  bandbox under `prependPlugins` in your settings to hear every plugin's.
- **Sawbuck**, read from its own value: its plain row above the prompt folds into the band wherever bandbox sits,
  and its status line, which says the same, isn't shown a second time.

## For plugin authors

Call `$.ui.status(text)` as you would anyway. With bandbox installed, your line is a segment of the band; without it,
it's your own status line as before. Start the text with your label and ` · ` if you like (`ci · 3 failing`):
bandbox shows the label beside the segment already and drops the repeat. Put a number in what you'd want to see go
up: that's what turns the segment green.

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install bandbox --marketplace mowens3/bandbox
```

Answer `y` to add the marketplace, then pick a scope. From a shell: `claude plugin install bandbox --marketplace
mowens3/bandbox`.

## License

MIT
