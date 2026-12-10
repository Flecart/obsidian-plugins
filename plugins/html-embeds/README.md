# HTML Embeds for Obsidian

Show an HTML file from the vault as a live, interactive frame inside a note:

```markdown
![[figures/rules.html]]                       default height (480px)
![[figures/rules.html|440]]                   440px tall
![[figures/rules.html|440|**Figure 6.** Rules for changing the rules.]]   with a caption (markdown)
```

Works in Reading view and Live Preview. Relative paths inside the page (`./lib/three.module.min.js`)
resolve against the page's own folder, so keep a figure's scripts next to it. Editing the HTML file
reloads its frames. On a narrow pane the frame grows to fit the page's stacked layout.

The syntax matches [flecart.github.io](https://flecart.github.io)'s renderer, so a note looks the same
in the vault and on the site.

**The frame runs the page's scripts with Obsidian's own origin, so they could reach Obsidian and your
files. Only embed HTML you trust** (your own figures, not pages downloaded from the web).

Obsidian serves vault files without a content type, which stops ES modules from loading; the plugin
therefore reads the page and the scripts it imports by relative path and inlines them into the frame.

## Install

```bash
npm run build
VAULT=~/Desktop/old_obsidian npm run install-vault
```

Then enable **HTML Embeds** under Settings → Community plugins (reload the plugin list if it is not shown).

## Develop

`npm test` runs the embed-syntax tests; `npm run dev` rebuilds on save.
