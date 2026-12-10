// Turning a vault HTML page into a self-contained document for an iframe.
//
// Obsidian serves vault files over its app:// protocol without a Content-Type
// header, and Chromium refuses to run an ES module that is not labelled as
// JavaScript — so `import … from './lib/three.module.min.js'` fails when the page
// is loaded from its app:// URL and the figure stays empty. Instead the plugin
// reads the page and every script it reaches by a relative path, inlines those
// scripts as `data:text/javascript` URLs, and hands the frame the result as
// `srcdoc`. Other relative URLs (images, stylesheets) still load from the page's
// folder through a <base> element.
//
// Everything here is pure string work, so it is tested without Obsidian.

/** `import … from './x'`, `import './x'`, `export … from './x'`, `import('./x')`. */
const MODULE_SPEC =
	/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"\n]+)\2/g;

/** Relative module specifiers in a script, in order of appearance, without duplicates. */
export function relativeSpecifiers(code: string): string[] {
	const out: string[] = [];
	for (const m of code.matchAll(MODULE_SPEC)) if (!out.includes(m[3])) out.push(m[3]);
	return out;
}

/** Replace each relative specifier that `urls` maps; leave the rest. */
export function replaceSpecifiers(code: string, urls: Record<string, string>): string {
	return code.replace(MODULE_SPEC, (all, lead: string, q: string, spec: string) =>
		spec in urls ? `${lead}${q}${urls[spec]}${q}` : all,
	);
}

/** `dir` + a `./` or `../` path, as a vault path; null if it climbs above the vault root. */
export function joinPath(dir: string, rel: string): string | null {
	const parts = dir ? dir.split('/').filter(Boolean) : [];
	for (const p of rel.split('/')) {
		if (p === '' || p === '.') continue;
		if (p === '..') {
			if (!parts.length) return null;
			parts.pop();
		} else parts.push(p);
	}
	return parts.join('/');
}

const SCRIPT_BLOCK = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const SRC_ATTR = /\bsrc\s*=\s*(['"])(\.{1,2}\/[^'"]+)\1/i;

/** Relative paths an HTML page loads as scripts: `<script src>` and module imports. */
export function htmlScriptRefs(html: string): string[] {
	const out: string[] = [];
	const add = (s: string) => { if (!out.includes(s)) out.push(s); };
	for (const m of html.matchAll(SCRIPT_BLOCK)) {
		const src = m[1].match(SRC_ATTR);
		if (src) add(src[2]);
		if (/\btype\s*=\s*['"]?module/i.test(m[1])) relativeSpecifiers(m[2]).forEach(add);
	}
	return out;
}

/**
 * The page with its relative scripts swapped for the given URLs, a <base> for
 * everything else, and `extraBodyEnd` (the height reporter) before </body>.
 */
export function rewriteHtml(
	html: string,
	urls: Record<string, string>,
	baseHref: string,
	extraBodyEnd = '',
): string {
	let out = html.replace(SCRIPT_BLOCK, (all, attrs: string, body: string) => {
		const src = attrs.match(SRC_ATTR);
		const newAttrs = src && src[2] in urls ? attrs.replace(SRC_ATTR, `src="${urls[src[2]]}"`) : attrs;
		const newBody = /\btype\s*=\s*['"]?module/i.test(attrs) ? replaceSpecifiers(body, urls) : body;
		return newAttrs === attrs && newBody === body ? all : `<script${newAttrs}>${newBody}</script>`;
	});
	const base = `<base href="${baseHref.replace(/"/g, '&quot;')}">`;
	out = /<head\b[^>]*>/i.test(out)
		? out.replace(/<head\b[^>]*>/i, (h) => h + base)
		: base + out;
	if (extraBodyEnd) out = /<\/body\s*>/i.test(out) ? out.replace(/<\/body\s*>(?![\s\S]*<\/body)/i, extraBodyEnd + '</body>') : out + extraBodyEnd;
	return out;
}

/**
 * Posted from inside the frame to the plugin: the bottom of the page's content,
 * whenever it may have changed.
 */
export const HEIGHT_REPORTER = `<script>(function(){
function h(){var b=0,c=document.body?document.body.children:[];for(var i=0;i<c.length;i++){b=Math.max(b,c[i].getBoundingClientRect().bottom);}
parent.postMessage({htmlEmbedsHeight:Math.ceil(b+2)},'*');}
addEventListener('load',h);addEventListener('resize',h);
if(window.ResizeObserver&&document.body){var ro=new ResizeObserver(h);for(var i=0;i<document.body.children.length;i++)ro.observe(document.body.children[i]);}
})();</script>`;

