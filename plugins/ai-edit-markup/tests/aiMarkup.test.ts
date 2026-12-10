import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorSelection, EditorState, StateField } from '@codemirror/state';
import { applyChanges, findAIMarks, resolveAll } from '../src/aiMarkup';
import { buildDecorations, countMarks, markAt, marksField, resolveAllSpec, resolveSpec } from '../src/extension';

const md = (s: string) => findAIMarks(s, false);

/** Accept or reject everything, repeating for nested marks, as the "all" buttons do. */
function resolveFully(text: string, accept: boolean): string {
    for (let i = 0; i < 20; i++) {
        const c = resolveAll(text, accept, false);
        if (!c.length) return text;
        text = applyChanges(text, c);
    }
    throw new Error('did not converge');
}

test('finds every kind with tags and arguments', () => {
    const src = 'a \\AIadd[gpt]{new} b \\AIdel{old} \\AIdelmoved[x] {Sec 2} {moved} \\AInote{check}';
    const marks = md(src);
    assert.deepEqual(
        marks.map((m) => [m.kind, m.tag, src.slice(m.body.from, m.body.to), m.where]),
        [
            ['add', 'gpt', 'new', undefined],
            ['del', '', 'old', undefined],
            ['delmoved', 'x', 'moved', 'Sec 2'],
            ['note', '', 'check', undefined],
        ],
    );
    assert.equal(src.slice(marks[0].from, marks[0].to), '\\AIadd[gpt]{new}');
});

test('escaped and longer macro names are not marks', () => {
    assert.equal(md('\\\\AIadd{x}').length, 0);
    assert.equal(md('\\\\\\AIadd{x}').length, 1);
    assert.equal(md('\\AIaddition{x} \\AInotes{y} \\AI{z}').length, 0);
});

test('percent signs are text in Markdown, not comments', () => {
    const src = 'Check 100% \\AIadd{of 50%} here';
    assert.equal(md(src).length, 1);
    assert.equal(resolveFully(src, true), 'Check 100% of 50% here');
    assert.equal(findAIMarks('% \\AIadd{x}', true).length, 0);
    assert.equal(md('% \\AIadd{x}').length, 1);
});

test('incomplete marks are ignored', () => {
    assert.equal(md('\\AIadd{open').length, 0);
    assert.equal(md('\\AIdelmoved{only one}').length, 0);
    assert.equal(md('\\AIadd[tag{x}').length, 0);
});

test('accept and reject each kind', () => {
    const src = 'Keep \\AIadd{new} and \\AIdel{old} words \\AIdelmoved{S}{moved}. \\AInote{n}';
    assert.equal(resolveFully(src, true), 'Keep new and words.');
    assert.equal(resolveFully(src, false), 'Keep and old words moved.');
});

test('removing a mark also drops one neighbouring space', () => {
    assert.equal(resolveFully('a \\AIdel{b} c', true), 'a c');
    assert.equal(resolveFully('a \\AInote{b}.', true), 'a.');
    assert.equal(resolveFully('\\AInote{b} start', true), 'start');
    assert.equal(resolveFully('x \\AIdel{a} \\AIdel{b} y', true), 'x y');
});

test('nested marks resolve over repeated passes', () => {
    const src = '\\AIadd{outer \\AIdel{inner} end}';
    assert.equal(md(src).length, 1, 'only the outermost mark is found');
    assert.equal(resolveFully(src, true), 'outer end');
    assert.equal(resolveFully(src, false), '');
});

test('marks may span lines and keep Markdown inside', () => {
    const src = '\\AIadd{**bold**\n\n- item}\n';
    assert.equal(resolveFully(src, true), '**bold**\n\n- item\n');
});

test('editor state: field, cursor lookup, and transactions', () => {
    let state = EditorState.create({
        doc: 'Hi \\AIadd[bot]{there} \\AIdel{you}',
        extensions: [marksField],
        selection: EditorSelection.cursor(5),
    });
    const marks = state.field(marksField);
    assert.deepEqual(countMarks(marks), { total: 2, add: 1, del: 1, note: 0 });
    assert.equal(markAt(state, 5)?.kind, 'add');
    assert.equal(markAt(state, 1), undefined);

    state = state.update(resolveSpec(state, marks[0].from, true)!).state;
    assert.equal(state.doc.toString(), 'Hi there \\AIdel{you}');
    assert.equal(state.field(marksField).length, 1);

    state = state.update(resolveAllSpec(state, false)!).state;
    assert.equal(state.doc.toString(), 'Hi there you');
    assert.equal(resolveAllSpec(state, true), null);
});

test('read-only editors do not resolve', () => {
    const state = EditorState.create({
        doc: '\\AIadd{x}',
        extensions: [marksField, EditorState.readOnly.of(true)],
    });
    assert.equal(resolveSpec(state, 0, true), null);
    assert.equal(resolveAllSpec(state, true), null);
});

test('Live Preview hides the macro syntax unless the cursor is in the mark', () => {
    const live = StateField.define<boolean>({ create: () => true, update: (v) => v });
    const doc = 'ab \\AIadd[t]{new} cd';
    const hidden = (cursor: number, hideSyntax = true) => {
        const state = EditorState.create({ doc, extensions: [marksField, live], selection: EditorSelection.cursor(cursor) });
        const out: string[] = [];
        buildDecorations(state, { hideSyntax, panel: false, livePreview: live }).between(0, doc.length, (from, to, d) => {
            if (from < to && !d.spec.class) out.push(doc.slice(from, to));
        });
        return out;
    };
    assert.deepEqual(hidden(0), ['\\AIadd[t]{', '}']);
    assert.deepEqual(hidden(14), []);
    assert.deepEqual(hidden(0, false), []);
});
