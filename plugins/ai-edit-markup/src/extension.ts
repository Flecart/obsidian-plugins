// CodeMirror 6 support for AI edit markup (\AIadd, \AIdel, \AIdelmoved, \AInote; see aiMarkup.ts):
// highlights each mark, puts accept/reject buttons in front of it, optionally hides the macro syntax
// in Live Preview, and shows a panel with a count, navigation and accept all / reject all.
// Edits go through normal transactions, so they undo and sync like typing.
// Nothing here imports `obsidian`, so it can be tested with a bare EditorState.
import { EditorSelection, EditorState, Extension, StateField, TransactionSpec } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, Panel, showPanel, WidgetType } from '@codemirror/view';
import { AIMark, findAIMarks, resolveAll, resolveMark } from './aiMarkup';

/** Every outermost mark in the document. Markdown has no `%` comments, so `latex` is off. */
export const marksField = StateField.define<AIMark[]>({
    create: (s) => findAIMarks(s.doc.toString(), false),
    update: (marks, tr) => (tr.docChanged ? findAIMarks(tr.state.doc.toString(), false) : marks),
});

const LABEL: Record<AIMark['kind'], string> = {
    add: 'AI add',
    del: 'AI delete',
    delmoved: 'AI moved',
    note: 'AI note',
};

export function countMarks(marks: AIMark[]) {
    const n = (k: AIMark['kind'][]) => marks.filter((m) => k.includes(m.kind)).length;
    return { total: marks.length, add: n(['add']), del: n(['del', 'delmoved']), note: n(['note']) };
}

export function describeCount(marks: AIMark[]): string {
    const c = countMarks(marks);
    return `${c.total} AI edit${c.total === 1 ? '' : 's'} (${c.add} add, ${c.del} delete, ${c.note} note)`;
}

/** The mark that contains `pos` (ends included), if any. */
export function markAt(state: EditorState, pos: number): AIMark | undefined {
    return state.field(marksField).find((m) => m.from <= pos && pos <= m.to);
}

/** The transaction that accepts or rejects the mark starting at `from`, or null if there is none. */
export function resolveSpec(state: EditorState, from: number, accept: boolean): TransactionSpec | null {
    const mark = state.field(marksField).find((m) => m.from === from);
    if (!mark || state.readOnly) return null;
    return {
        changes: resolveMark(state.doc.toString(), mark, accept),
        userEvent: accept ? 'input.ai.accept' : 'delete.ai.reject',
    };
}

/** The transaction that resolves every outermost mark, or null if there is nothing to do. */
export function resolveAllSpec(state: EditorState, accept: boolean): TransactionSpec | null {
    if (state.readOnly) return null;
    const changes = resolveAll(state.doc.toString(), accept, false);
    if (!changes.length) return null;
    return { changes, userEvent: accept ? 'input.ai.accept' : 'delete.ai.reject' };
}

export function resolveAt(view: EditorView, from: number, accept: boolean): boolean {
    const spec = resolveSpec(view.state, from, accept);
    if (!spec) return false;
    view.dispatch(spec);
    return true;
}

/** Resolve the mark under the cursor. Returns false when the cursor is not in a mark. */
export function resolveAtCursor(view: EditorView, accept: boolean): boolean {
    const mark = markAt(view.state, view.state.selection.main.head);
    return mark ? resolveAt(view, mark.from, accept) : false;
}

/** Resolve every mark, repeating for marks that were nested inside others (bounded, in case of surprises). */
export function resolveEverything(view: EditorView, accept: boolean): number {
    let passes = 0;
    for (; passes < 20; passes++) {
        const spec = resolveAllSpec(view.state, accept);
        if (!spec) break;
        view.dispatch(spec);
    }
    return passes;
}

/** Move the cursor to the next (`1`) or previous (`-1`) mark, wrapping around. */
export function jump(view: EditorView, dir: 1 | -1): boolean {
    const marks = view.state.field(marksField);
    if (!marks.length) return false;
    const head = view.state.selection.main.head;
    const next =
        dir === 1
            ? marks.find((m) => m.from > head) ?? marks[0]
            : [...marks].reverse().find((m) => m.from < head) ?? marks[marks.length - 1];
    view.dispatch({
        selection: EditorSelection.cursor(next.from),
        effects: EditorView.scrollIntoView(next.from, { y: 'center' }),
    });
    view.focus();
    return true;
}

class ButtonsWidget extends WidgetType {
    constructor(
        readonly mark: AIMark,
        readonly readOnly: boolean,
    ) {
        super();
    }
    eq(o: ButtonsWidget) {
        return (
            o.mark.from === this.mark.from &&
            o.mark.kind === this.mark.kind &&
            o.mark.tag === this.mark.tag &&
            o.mark.where === this.mark.where &&
            o.readOnly === this.readOnly
        );
    }
    toDOM(view: EditorView) {
        const wrap = document.createElement('span');
        wrap.className = `cm-ai-btns cm-ai-btns-${this.mark.kind}`;
        const label = document.createElement('span');
        label.className = 'cm-ai-label';
        label.textContent = this.mark.tag ? `${LABEL[this.mark.kind]} · ${this.mark.tag}` : LABEL[this.mark.kind];
        if (this.mark.where) label.title = `Moved to ${this.mark.where}`;
        wrap.append(label);
        if (this.readOnly) return wrap;
        const button = (text: string, title: string, accept: boolean, cls: string) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `cm-ai-btn ${cls}`;
            b.textContent = text;
            b.title = title;
            b.setAttribute('aria-label', title);
            // mousedown, not click: keeps the editor's selection and focus where they were.
            b.onmousedown = (e) => {
                e.preventDefault();
                e.stopPropagation();
                resolveAt(view, this.mark.from, accept);
            };
            wrap.append(b);
        };
        if (this.mark.kind === 'note') {
            button('✓', 'Resolve: remove the note', true, 'cm-ai-accept');
        } else {
            const keeps = this.mark.kind === 'add' ? 'keep the new text' : 'remove the text';
            const undoes = this.mark.kind === 'add' ? 'drop the new text' : 'keep the text';
            button('✓', `Accept: ${keeps}`, true, 'cm-ai-accept');
            button('✗', `Reject: ${undoes}`, false, 'cm-ai-reject');
        }
        return wrap;
    }
    ignoreEvent() {
        return true;
    }
}

export interface Options {
    /** Hide `\AIadd[tag]{` and `}` while the cursor is outside the mark (Live Preview only). */
    hideSyntax: boolean;
    /** Show the panel with the count, navigation and accept all / reject all. */
    panel: boolean;
    /** Whether the editor is in Live Preview (Obsidian's `editorLivePreviewField`). */
    livePreview?: StateField<boolean>;
}

function touches(state: EditorState, m: AIMark): boolean {
    return state.selection.ranges.some((r) => r.from <= m.to && r.to >= m.from);
}

export function buildDecorations(state: EditorState, opts: Options): DecorationSet {
    const ro = state.readOnly;
    const live = opts.livePreview ? state.field(opts.livePreview, false) ?? false : false;
    const doc = state.doc;
    const decos = [];
    for (const m of state.field(marksField)) {
        decos.push(Decoration.widget({ widget: new ButtonsWidget(m, ro), side: -1 }).range(m.from));
        const hide = opts.hideSyntax && live && !touches(state, m);
        const syntax = (from: number, to: number) => {
            if (from >= to) return;
            if (hide && !doc.sliceString(from, to).includes('\n')) decos.push(Decoration.replace({}).range(from, to));
            else decos.push(Decoration.mark({ class: `cm-ai-${m.kind} cm-ai-syntax` }).range(from, to));
        };
        // Faint macro name/arguments, strong highlight on the text the decision is about.
        syntax(m.from, m.body.from);
        if (m.body.from < m.body.to) {
            decos.push(Decoration.mark({ class: `cm-ai-${m.kind} cm-ai-body` }).range(m.body.from, m.body.to));
        }
        syntax(m.body.to, m.to);
    }
    return Decoration.set(decos, true);
}

function panel(view: EditorView): Panel {
    const dom = document.createElement('div');
    dom.className = 'cm-ai-panel';
    const count = document.createElement('span');
    count.className = 'cm-ai-count';
    const btn = (text: string, title: string, run: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.title = title;
        b.onclick = run;
        return b;
    };
    const prev = btn('‹', 'Previous AI edit', () => jump(view, -1));
    const next = btn('›', 'Next AI edit', () => jump(view, 1));
    const acceptAll = btn('Accept all', 'Keep every \\AIadd, apply every \\AIdel, remove every \\AInote in this note', () =>
        resolveEverything(view, true),
    );
    const rejectAll = btn('Reject all', 'Drop every \\AIadd, restore every \\AIdel, remove every \\AInote in this note', () =>
        resolveEverything(view, false),
    );
    acceptAll.className = 'cm-ai-accept';
    rejectAll.className = 'cm-ai-reject';
    dom.append(count, prev, next, acceptAll, rejectAll);
    const render = (s: EditorState) => {
        count.textContent = describeCount(s.field(marksField));
        acceptAll.disabled = rejectAll.disabled = s.readOnly;
    };
    render(view.state);
    return { dom, top: true, update: (u) => render(u.state) };
}

/** The editor extension. Rebuild it (and call `workspace.updateOptions()`) when options change. */
export function aiMarkupExtension(opts: Options): Extension {
    const deps = [marksField, EditorState.readOnly, 'selection' as const];
    const decorations = EditorView.decorations.compute(
        opts.livePreview ? [...deps, opts.livePreview] : deps,
        (s) => buildDecorations(s, opts),
    );
    const exts: Extension[] = [marksField, decorations];
    if (opts.panel) exts.push(showPanel.compute([marksField], (s) => (s.field(marksField).length ? panel : null)));
    return exts;
}
