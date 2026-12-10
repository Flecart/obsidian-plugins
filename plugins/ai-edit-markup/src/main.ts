import { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { App, Editor, MarkdownView, Notice, Plugin, PluginSettingTab, Setting, editorLivePreviewField } from 'obsidian';
import { findAIMarks } from './aiMarkup';
import { aiMarkupExtension, describeCount, jump, resolveAtCursor, resolveEverything } from './extension';

interface Settings {
    hideSyntax: boolean;
    panel: boolean;
    statusBar: boolean;
}

const DEFAULTS: Settings = { hideSyntax: true, panel: true, statusBar: true };

/** The CodeMirror view behind an Obsidian editor (not in the public typings). */
function cmView(editor: Editor): EditorView | null {
    return ((editor as unknown as { cm?: EditorView }).cm as EditorView | undefined) ?? null;
}

export default class AIMarkupPlugin extends Plugin {
    settings: Settings = { ...DEFAULTS };
    /** Mutated in place so `workspace.updateOptions()` picks up new options in every open editor. */
    private editorExtension: Extension[] = [];
    private statusEl: HTMLElement | null = null;

    async onload() {
        this.settings = { ...DEFAULTS, ...((await this.loadData()) as Partial<Settings> | null) };
        this.rebuildExtension();
        this.registerEditorExtension(this.editorExtension);

        this.statusEl = this.addStatusBarItem();
        this.statusEl.addClass('ai-markup-status');
        this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.updateStatus()));
        this.registerEvent(this.app.workspace.on('editor-change', () => this.updateStatus()));
        this.registerEvent(this.app.workspace.on('file-open', () => this.updateStatus()));
        this.app.workspace.onLayoutReady(() => this.updateStatus());

        const withView = (id: string, name: string, run: (view: EditorView) => boolean | void, empty?: string) =>
            this.addCommand({
                id,
                name,
                editorCallback: (editor) => {
                    const view = cmView(editor);
                    if (!view) return;
                    if (run(view) === false && empty) new Notice(empty);
                },
            });
        withView('accept-at-cursor', 'Accept AI edit at cursor', (v) => resolveAtCursor(v, true), 'No AI edit at the cursor');
        withView('reject-at-cursor', 'Reject AI edit at cursor', (v) => resolveAtCursor(v, false), 'No AI edit at the cursor');
        withView('accept-all', 'Accept all AI edits in this note', (v) => resolveEverything(v, true) > 0, 'No AI edits in this note');
        withView('reject-all', 'Reject all AI edits in this note', (v) => resolveEverything(v, false) > 0, 'No AI edits in this note');
        withView('next', 'Go to next AI edit', (v) => jump(v, 1), 'No AI edits in this note');
        withView('previous', 'Go to previous AI edit', (v) => jump(v, -1), 'No AI edits in this note');

        this.addSettingTab(new AIMarkupSettingTab(this.app, this));
    }

    rebuildExtension() {
        this.editorExtension.length = 0;
        this.editorExtension.push(
            aiMarkupExtension({
                hideSyntax: this.settings.hideSyntax,
                panel: this.settings.panel,
                livePreview: editorLivePreviewField,
            }),
        );
        this.app.workspace.updateOptions();
    }

    updateStatus() {
        if (!this.statusEl) return;
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        const marks = this.settings.statusBar && view ? findAIMarks(view.editor.getValue(), false) : [];
        this.statusEl.setText(marks.length ? describeCount(marks) : '');
        this.statusEl.toggle(marks.length > 0);
    }

    async saveSettings() {
        await this.saveData(this.settings);
        this.rebuildExtension();
        this.updateStatus();
    }
}

class AIMarkupSettingTab extends PluginSettingTab {
    constructor(
        app: App,
        private plugin: AIMarkupPlugin,
    ) {
        super(app, plugin);
    }

    display() {
        const { containerEl } = this;
        containerEl.empty();
        const toggle = (key: keyof Settings, name: string, desc: string) =>
            new Setting(containerEl)
                .setName(name)
                .setDesc(desc)
                .addToggle((t) =>
                    t.setValue(this.plugin.settings[key]).onChange(async (v) => {
                        this.plugin.settings[key] = v;
                        await this.plugin.saveSettings();
                    }),
                );
        toggle(
            'hideSyntax',
            'Hide macro syntax in Live Preview',
            'Hide \\AIadd[tag]{ and } around the edited text unless the cursor is inside the edit.',
        );
        toggle('panel', 'Show the AI edits toolbar', 'A bar above notes with AI edits: count, previous/next, accept all, reject all.');
        toggle('statusBar', 'Show the count in the status bar', 'How many AI edits the active note has.');
    }
}
