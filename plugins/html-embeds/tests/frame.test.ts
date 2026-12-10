import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlScriptRefs, joinPath, relativeSpecifiers, replaceSpecifiers, rewriteHtml } from '../src/frame';

test('finds relative module specifiers only', () => {
	const code = `import * as THREE from './lib/three.js';
import x, { y } from "../shared/util.js";
export { z } from './z.js';
import './side-effect.js';
const m = await import('./lazy.js');
import fs from 'node:fs';
import a from 'https://cdn/x.js';
import * as again from './lib/three.js';`;
	assert.deepEqual(relativeSpecifiers(code), [
		'./lib/three.js', '../shared/util.js', './z.js', './side-effect.js', './lazy.js',
	]);
});

test('replaces mapped specifiers and keeps the rest', () => {
	const code = `import * as T from './lib/three.js'; import u from './u.js';`;
	assert.equal(
		replaceSpecifiers(code, { './lib/three.js': 'data:text/javascript;base64,AA' }),
		`import * as T from 'data:text/javascript;base64,AA'; import u from './u.js';`,
	);
});

test('joins vault paths', () => {
	assert.equal(joinPath('image/post', './lib/three.js'), 'image/post/lib/three.js');
	assert.equal(joinPath('image/post', '../shared/x.js'), 'image/shared/x.js');
	assert.equal(joinPath('', './x.js'), 'x.js');
	assert.equal(joinPath('a', '../../x.js'), null);
});

const page = `<!DOCTYPE html><html><head><title>t</title></head><body>
<div id="c"></div>
<script src="./classic.js"></script>
<script type="module">
import * as THREE from './lib/three.module.min.js';
console.log(THREE);
</script>
<script>const s = "import x from './not-a-module.js'";</script>
</body></html>`;

test('lists the scripts a page loads', () => {
	assert.deepEqual(htmlScriptRefs(page), ['./classic.js', './lib/three.module.min.js']);
});

test('rewrites scripts, adds a base and the reporter', () => {
	const out = rewriteHtml(page, {
		'./classic.js': 'data:text/javascript;base64,Qw==',
		'./lib/three.module.min.js': 'data:text/javascript;base64,VA==',
	}, 'app://x/vault/image/post/', '<script>REPORT</script>');
	assert.match(out, /<head><base href="app:\/\/x\/vault\/image\/post\/">/);
	assert.match(out, /<script src="data:text\/javascript;base64,Qw=="><\/script>/);
	assert.match(out, /from 'data:text\/javascript;base64,VA=='/);
	// a classic script's string that merely looks like an import is untouched
	assert.match(out, /import x from '\.\/not-a-module\.js'/);
	assert.match(out, /<script>REPORT<\/script><\/body><\/html>$/);
});

test('works on a page without head or body', () => {
	const out = rewriteHtml('<p>hi</p>', {}, 'app://x/', '<i>r</i>');
	assert.equal(out, '<base href="app://x/"><p>hi</p><i>r</i>');
});
