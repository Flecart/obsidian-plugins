# AI Edit Markup for Obsidian

Review AI-suggested edits in your notes the way you review tracked changes: every suggestion is
highlighted with ✓ / ✗ buttons in front of it, and a toolbar above the note accepts or rejects them
all at once.

The markup is the same as in [Lightleaf](https://github.com/Flecart/lightleaf)'s LaTeX and Markdown
editor. An AI (or anyone) writes suggestions straight into the note:

| Markup | Accept | Reject |
|---|---|---|
| `\AIadd[tag]{text}` | keeps `text` | removes it |
| `\AIdel[tag]{text}` | removes `text` | keeps it |
| `\AIdelmoved[tag]{where}{text}` | removes `text` (it was moved to `where`) | keeps it |
| `\AInote[tag]{text}` | removes the note | removes the note |

`[tag]` is optional and names who made the edit (`\AIadd[claude]{…}`). The text may contain any
Markdown, including other marks and several paragraphs. A doubled backslash (`\\AIadd{x}`) is plain
text, and `%` is ordinary text (unlike in LaTeX). When an edit is removed, one neighbouring space
goes with it, so `a \AIdel{b} c` becomes `a c`.

## Features

- **Highlighting** in Source mode and Live Preview: additions green, deletions struck through in red
  (moved text with a double line), notes yellow and italic.
- **✓ / ✗ buttons** before each edit, with a label showing its kind and tag.
- **Toolbar** above notes that contain edits: count, previous / next, *Accept all*, *Reject all*.
  "All" also resolves edits nested inside other edits.
- **Clean Live Preview**: the `\AIadd[tag]{` and `}` around the text are hidden unless the cursor is
  inside the edit.
- **Status bar** count for the active note.
- Every change is a normal edit: it can be undone and works with sync.

### Commands

Bind any of these to hotkeys in *Settings → Hotkeys*:

- Accept AI edit at cursor / Reject AI edit at cursor
- Accept all AI edits in this note / Reject all AI edits in this note
- Go to next AI edit / Go to previous AI edit

### Settings

Hide macro syntax in Live Preview, show the toolbar, show the status-bar count.

## Limitations

- Reading view shows the raw markup. Use Live Preview or Source mode to review.
- Only the outermost edit of a nested group gets buttons; the inner ones become reviewable once the
  outer one is resolved (*Accept all* / *Reject all* handle the whole group).
- Lightleaf's reviewer comments (`\AI[agent, severity]{…}`) are not handled.

## Install

**With [BRAT](https://github.com/TfTHacker/obsidian42-brat):** *Add beta plugin* →
`Flecart/obsidian-ai-markup`, then enable *AI Edit Markup*.

**Manually:** download `main.js`, `manifest.json` and `styles.css` from the latest
[release](https://github.com/Flecart/obsidian-ai-markup/releases) into
`<vault>/.obsidian/plugins/ai-edit-markup/`, reload Obsidian, and enable the plugin under
*Community plugins*.

## Development

```bash
npm install
npm test          # parser and editor-state tests (node:test via tsx)
npm run build     # type-check + bundle main.js
npm run dev       # rebuild on change
```

To try it, symlink or copy `main.js`, `manifest.json` and `styles.css` into a test vault's
`.obsidian/plugins/ai-edit-markup/`. `src/aiMarkup.ts` is shared with Lightleaf's editor; keep the two
in step.

## License

MIT. `src/aiMarkup.ts` comes from Lightleaf (AGPL-3.0-only) and is relicensed here
under MIT by its author.
