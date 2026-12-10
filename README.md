# Obsidian plugins

Small Obsidian plugins, one folder each under `plugins/`, sharing one toolchain.

| Plugin | What it does |
|---|---|
| [AI Edit Markup](plugins/ai-edit-markup) | Highlights AI-suggested edits written as `\AIadd{…}`, `\AIdel{…}`, `\AIdelmoved{…}{…}` and `\AInote{…}`, with accept/reject buttons for each one or all at once. |
| [HTML Embeds](plugins/html-embeds) | Renders `![[figure.html\|height\|caption]]` as a live, interactive frame in Reading view and Live Preview. |

## Build and install

```bash
npm install                                   # one node_modules for every plugin
npm run build                                 # all plugins (or: npm run build -w plugins/html-embeds)
npm test
VAULT=~/path/to/vault npm run install-vault   # copy main.js, manifest.json, styles.css into the vault
```

Then enable the plugins under Settings → Community plugins.

Each plugin keeps its own git history; AI Edit Markup was previously developed in
[Flecart/obsidian-ai-markup](https://github.com/Flecart/obsidian-ai-markup).

## License

MIT
