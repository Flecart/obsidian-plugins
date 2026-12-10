import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HEIGHT, isHtmlLink, parseEmbed } from '../src/spec';

test('recognises html links only', () => {
	assert.equal(isHtmlLink('dir/fig.html'), true);
	assert.equal(isHtmlLink('fig.HTM'), true);
	assert.equal(isHtmlLink('fig.html#part'), true);
	assert.equal(isHtmlLink('pic.png'), false);
	assert.equal(isHtmlLink('note'), false);
	assert.equal(isHtmlLink(null), false);
});

test('height and caption', () => {
	assert.deepEqual(parseEmbed('a/f.html', '440|**Figure 1.** A caption'), {
		linkpath: 'a/f.html', height: 440, caption: '**Figure 1.** A caption',
	});
	assert.deepEqual(parseEmbed('a/f.html', '300'), { linkpath: 'a/f.html', height: 300, caption: '' });
	assert.deepEqual(parseEmbed('a/f.html', 'Just a caption'), {
		linkpath: 'a/f.html', height: DEFAULT_HEIGHT, caption: 'Just a caption',
	});
});

test('no alt, alt equal to the link, or a bare width', () => {
	assert.deepEqual(parseEmbed('a/f.html', null), { linkpath: 'a/f.html', height: DEFAULT_HEIGHT, caption: '' });
	assert.deepEqual(parseEmbed('a/f.html', 'a/f.html'), { linkpath: 'a/f.html', height: DEFAULT_HEIGHT, caption: '' });
	assert.deepEqual(parseEmbed('a/f.html', '', '520'), { linkpath: 'a/f.html', height: 520, caption: '' });
});

test('a caption may contain | after the height', () => {
	assert.equal(parseEmbed('a/f.html', '200|x | y').caption, 'x | y');
});

test('the fragment is dropped from the link path', () => {
	assert.equal(parseEmbed('a/f.html#top', '200').linkpath, 'a/f.html');
});
