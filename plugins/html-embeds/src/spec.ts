// What an embed asks for, read from Obsidian's rendering of ![[target|extra]].
//
//   ![[dir/fig.html]]               → default height, no caption
//   ![[dir/fig.html|440]]           → 440px tall
//   ![[dir/fig.html|440|caption]]   → 440px tall, caption below (markdown)
//   ![[dir/fig.html|caption]]       → default height, caption below
//
// Same syntax and meaning as the flecart.github.io site, so a note renders the
// same in the vault and on the web.

export const DEFAULT_HEIGHT = 480;

export interface EmbedSpec {
	/** Link path without any #heading/^block part, e.g. "dir/fig.html". */
	linkpath: string;
	height: number;
	caption: string;
}

/** True for a link to an .html/.htm file (ignoring a #fragment). */
export function isHtmlLink(src: string | null | undefined): boolean {
	return !!src && /\.html?$/i.test(src.split('#')[0].trim());
}

/**
 * `src` is the embed's target, `alt` the text after the first `|` (Obsidian
 * puts it in the embed element's `alt` attribute). A purely numeric `width`
 * attribute is honoured as the height when `alt` carries none, since Obsidian
 * may lift a bare number out of `alt` into `width`.
 */
export function parseEmbed(src: string, alt: string | null, width: string | null = null): EmbedSpec {
	const linkpath = src.split('#')[0].trim();
	const raw = alt ?? '';
	const m = raw.match(/^\s*(\d+)\s*(?:\|([\s\S]*))?$/);
	let height = DEFAULT_HEIGHT;
	let caption = raw.trim();
	if (m) {
		height = Number(m[1]);
		caption = (m[2] ?? '').trim();
	} else if (width && /^\d+$/.test(width.trim())) {
		height = Number(width.trim());
	}
	// Obsidian falls back to the link text as alt when there is no `|`.
	return { linkpath, height, caption: caption === linkpath || caption === src ? '' : caption };
}

/** Height changes smaller than this are ignored; see fittedHeight. */
export const FIT_TOLERANCE = 8;

/**
 * The frame height to use, given its current height and the wanted one.
 *
 * A page whose layout fills its frame (a canvas sized to the viewport, say)
 * always reports a content height a couple of pixels above the frame's own;
 * following each report grows the frame without end, and every step makes the
 * page re-layout (three.js reallocates its canvas), so animations stutter.
 * Ignoring differences within a few pixels breaks that loop while still letting
 * a genuinely taller, stacked layout get its room.
 */
export function fittedHeight(current: number, wanted: number): number {
	if (!(wanted > 0)) return current;
	return current > 0 && Math.abs(wanted - current) <= FIT_TOLERANCE ? current : wanted;
}
