// HTML Embeds: show ![[figure.html|height|caption]] as a live frame.
//
// Obsidian renders an embed of a file type it does not know as an empty
// `.internal-embed` element carrying the link in `src` and the text after the
// first `|` in `alt` — in Reading view and in Live Preview alike, and
// re-creates it whenever the editor redraws. So instead of a markdown
// post-processor (Reading view only), one MutationObserver finds every such
// element in the workspace and fills it: an <iframe> holding the page with its
// scripts inlined (see frame.ts for why), plus an optional caption rendered as
// markdown.
//
// The frame is NOT sandboxed: the page runs with Obsidian's own origin, so its
// scripts could reach Obsidian and, through it, your files. Embed only HTML you
// trust. (A sandboxed, opaque-origin frame was tried first: Chromium then never
// reports the frame's content as visible, and figures that start WebGL only
// when on screen stay blank.)

import { MarkdownRenderer, MarkdownView, Plugin, TFile } from 'obsidian';
import { HEIGHT_REPORTER, htmlScriptRefs, joinPath, relativeSpecifiers, replaceSpecifiers, rewriteHtml } from './frame';
import { fittedHeight, isHtmlLink, parseEmbed } from './spec';

/** Below this frame width the page's own phone layout takes over: fit the frame to it. */
const NARROW = 700;

const DONE = 'htmlEmbedDone';

export default class HtmlEmbedsPlugin extends Plugin {
	private pending = false;
	/** vault path → data: URL of the script with its own relative imports inlined. */
	private scripts = new Map<string, Promise<string>>();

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
			if (f instanceof TFile && /\.(html?|m?js)$/i.test(f.path)) this.refresh();
		}));
		// Height reports from inside the frames, so a frame can grow to its
		// content when the page switches to a narrow, stacked layout.
		this.registerDomEvent(window, 'message', (e: MessageEvent) => {
			const h = (e.data as { htmlEmbedsHeight?: unknown } | null)?.htmlEmbedsHeight;
			if (typeof h !== 'number' || !(h > 0)) return;
			document.querySelectorAll<HTMLIFrameElement>('iframe.html-embeds-frame').forEach((f) => {
				if (f.contentWindow === e.source) {
					f.dataset.contentHeight = String(h);
					this.fit(f);
				}
			});
		});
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
		frame.dataset.height = String(spec.height);
		frame.setAttribute('title', file.name);
		frame.style.height = `${spec.height}px`;
		this.loadFrame(frame, file);

		if (spec.caption) {
			const cap = figure.createEl('figcaption', { cls: 'html-embeds-caption' });
			void MarkdownRenderer.render(this.app, spec.caption, cap, sourcePath, this);
		}
	}

	/** Fill a frame with its page; on failure, say why in place of the figure. */
	private loadFrame(frame: HTMLIFrameElement, file: TFile): void {
		this.srcdoc(file).then(
			(doc) => frame.setAttribute('srcdoc', doc),
			(err: unknown) => {
				const box = createDiv({ cls: 'html-embeds-missing', text: `Could not load ${file.path}: ${String(err)}` });
				frame.replaceWith(box);
			},
		);
	}

	/** The page as one document: relative scripts inlined, a <base> for the rest. */
	private async srcdoc(file: TFile): Promise<string> {
		const html = await this.app.vault.read(file);
		const dir = file.parent && file.parent.path !== '/' ? file.parent.path : '';
		const urls: Record<string, string> = {};
		for (const ref of htmlScriptRefs(html)) {
			const path = joinPath(dir, ref);
			if (path) urls[ref] = await this.scriptUrl(path, new Set());
		}
		// The folder's app:// URL, for images and stylesheets the page links relatively.
		const base = this.app.vault.getResourcePath(file).replace(/[?#].*$/, '').replace(/[^/]*$/, '');
		return rewriteHtml(html, urls, base, HEIGHT_REPORTER);
	}

	/** A script as a data: URL with the right type, its own relative imports inlined too. */
	private scriptUrl(path: string, seen: Set<string>): Promise<string> {
		const cached = this.scripts.get(path);
		if (cached) return cached;
		const p = (async () => {
			if (!(await this.app.vault.adapter.exists(path))) throw new Error(`script not found: ${path}`);
			let code = await this.app.vault.adapter.read(path);
			const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
			const urls: Record<string, string> = {};
			seen.add(path);
			for (const spec of relativeSpecifiers(code)) {
				const dep = joinPath(dir, spec);
				// An import cycle cannot be expressed with data: URLs; leave that edge as is.
				if (dep && !seen.has(dep)) urls[spec] = await this.scriptUrl(dep, seen);
			}
			code = replaceSpecifiers(code, urls);
			return dataUrl(code, 'text/javascript');
		})();
		this.scripts.set(path, p);
		p.catch(() => this.scripts.delete(path));
		return p;
	}

	/** Authored height on wide panes; the content's own height once the page goes narrow. */
	private fit(frame: HTMLIFrameElement): void {
		const content = Number(frame.dataset.contentHeight);
		const narrow = frame.clientWidth > 0 && frame.clientWidth <= NARROW;
		const target = narrow && content > 0 ? content : Number(frame.dataset.height);
		frame.style.height = `${fittedHeight(frame.getBoundingClientRect().height, target)}px`;
	}

	/** A page or script changed on disk: rebuild every frame. */
	private refresh(): void {
		this.scripts.clear();
		document.querySelectorAll<HTMLIFrameElement>('iframe.html-embeds-frame').forEach((f) => {
			const file = this.app.vault.getAbstractFileByPath(f.dataset.path ?? '');
			if (file instanceof TFile) this.loadFrame(f, file);
		});
	}
}

/** Text as a base64 data: URL (FileReader handles large files and any Unicode). */
function dataUrl(text: string, type: string): Promise<string> {
	return new Promise((resolve, reject) => {
		const r = new FileReader();
		r.onload = () => resolve(String(r.result).replace(/^data:[^;,]*/, `data:${type}`));
		r.onerror = () => reject(r.error);
		r.readAsDataURL(new Blob([text], { type }));
	});
}
