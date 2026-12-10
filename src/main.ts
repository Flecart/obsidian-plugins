// HTML Embeds: show ![[figure.html|height|caption]] as a live frame.
//
// Obsidian renders an embed of a file type it does not know as an empty
// `.internal-embed` element carrying the link in `src` and the text after the
// first `|` in `alt` — in Reading view and in Live Preview alike, and
// re-creates it whenever the editor redraws. So instead of a markdown
// post-processor (Reading view only), one MutationObserver finds every such
// element in the workspace and fills it: an <iframe> on the file's resource
// URL, plus an optional caption rendered as markdown. The page's relative
// imports (./lib/x.js) resolve because the resource URL keeps the vault's
// folder layout.
//
// The frame runs the page's scripts: embed only HTML you trust.

import { MarkdownRenderer, MarkdownView, Plugin, TFile } from 'obsidian';
import { isHtmlLink, parseEmbed } from './spec';

const DONE = 'htmlEmbedDone';

export default class HtmlEmbedsPlugin extends Plugin {
	private pending = false;

	onload(): void {
		const observer = new MutationObserver(() => this.schedule());
		this.app.workspace.onLayoutReady(() => {
			observer.observe(document.body, { childList: true, subtree: true });
			this.schedule();
		});
		this.register(() => observer.disconnect());
		// A note opened or switched to re-renders its embeds.
		this.registerEvent(this.app.workspace.on('layout-change', () => this.schedule()));
		this.registerEvent(this.app.vault.on('modify', (f) => {
			if (f instanceof TFile && isHtmlLink(f.path)) this.refresh(f);
		}));
	}

	onunload(): void {
		document.querySelectorAll<HTMLElement>('.html-embeds-figure').forEach((el) => el.remove());
		document.querySelectorAll<HTMLElement>('.internal-embed').forEach((el) => delete el.dataset[DONE]);
	}

	/** Batch a burst of DOM mutations into one scan per frame. */
	private schedule(): void {
		if (this.pending) return;
		this.pending = true;
		requestAnimationFrame(() => {
			this.pending = false;
			this.scan();
		});
	}

	private scan(): void {
		document.querySelectorAll<HTMLElement>('.internal-embed[src]').forEach((el) => {
			if (!isHtmlLink(el.getAttribute('src'))) return;
			const key = `${el.getAttribute('src')}|${el.getAttribute('alt') ?? ''}`;
			// Obsidian may empty and reuse the element: render again when our frame is gone.
			if (el.dataset[DONE] === key && el.querySelector(':scope > .html-embeds-figure')) return;
			this.render(el, key);
		});
	}

	/** The note an embed sits in, so a relative link resolves against it. */
	private sourcePathOf(el: HTMLElement): string {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			const view = leaf.view;
			if (view instanceof MarkdownView && view.file && view.containerEl.contains(el)) return view.file.path;
		}
		return this.app.workspace.getActiveFile()?.path ?? '';
	}

	private render(el: HTMLElement, key: string): void {
		const spec = parseEmbed(el.getAttribute('src') ?? '', el.getAttribute('alt'), el.getAttribute('width'));
		const sourcePath = this.sourcePathOf(el);
		const file = this.app.metadataCache.getFirstLinkpathDest(spec.linkpath, sourcePath);

		el.dataset[DONE] = key;
		el.empty();
		el.addClass('html-embeds-host');
		const figure = el.createEl('figure', { cls: 'html-embeds-figure' });
		// Clicks inside the figure must not open the linked file, which is what
		// clicking an embed does by default.
		figure.addEventListener('click', (e) => e.stopPropagation());
		figure.addEventListener('mousedown', (e) => e.stopPropagation());

		if (!file) {
			figure.createDiv({ cls: 'html-embeds-missing', text: `HTML file not found: ${spec.linkpath}` });
			return;
		}
		const frame = figure.createEl('iframe', { cls: 'html-embeds-frame' });
		frame.dataset.path = file.path;
		frame.setAttribute('src', this.app.vault.getResourcePath(file));
		frame.setAttribute('title', file.name);
		frame.setAttribute('loading', 'lazy');
		frame.style.height = `${spec.height}px`;

		if (spec.caption) {
			const cap = figure.createEl('figcaption', { cls: 'html-embeds-caption' });
			void MarkdownRenderer.render(this.app, spec.caption, cap, sourcePath, this);
		}
	}

	/** Reload the frames showing a file that changed on disk. */
	private refresh(file: TFile): void {
		const src = this.app.vault.getResourcePath(file);
		document.querySelectorAll<HTMLIFrameElement>('iframe.html-embeds-frame').forEach((f) => {
			if (f.dataset.path === file.path) f.setAttribute('src', src);
		});
	}
}
