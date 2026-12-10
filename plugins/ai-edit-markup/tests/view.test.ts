import 'global-jsdom/register';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EditorSelection, StateField } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { aiMarkupExtension, marksField } from '../src/extension';

const live = StateField.define<boolean>({ create: () => true, update: (v) => v });

function mount(doc: string) {
    const parent = document.createElement('div');
    document.body.append(parent);
    return new EditorView({ doc, parent, extensions: aiMarkupExtension({ hideSyntax: true, panel: true, livePreview: live }) });
}

test('mounts with buttons and a panel, and the buttons resolve marks', () => {
    const view = mount('A \\AIadd[bot]{new} \\AIdel{old}\n\\AIdelmoved{S}{x\ny} \\AInote{n}');
    assert.equal(view.dom.querySelectorAll('.cm-ai-btns').length, 4);
    assert.match(view.dom.querySelector('.cm-ai-panel')?.textContent ?? '', /4 AI edits \(1 add, 2 delete, 1 note\)/);

    view.dispatch({ selection: EditorSelection.cursor(5) });
    view.dispatch({ selection: EditorSelection.cursor(0) });

    const accept = view.dom.querySelector('.cm-ai-btns-add .cm-ai-accept') as HTMLElement;
    accept.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    assert.ok(view.state.doc.toString().startsWith('A new \\AIdel'));

    const all = [...view.dom.querySelectorAll('.cm-ai-panel button')].find((b) => b.textContent === 'Accept all') as HTMLElement;
    all.click();
    assert.equal(view.state.doc.toString(), 'A new\n');
    assert.equal(view.state.field(marksField).length, 0);
    assert.equal(view.dom.querySelector('.cm-ai-panel'), null);
    view.destroy();
});
