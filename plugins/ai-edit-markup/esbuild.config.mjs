import esbuild from 'esbuild';
import process from 'process';
import { builtinModules } from 'module';

const prod = process.argv[2] === 'production';

const context = await esbuild.context({
    banner: { js: '/* Bundled by esbuild. Source: https://github.com/Flecart/obsidian-plugins/tree/main/plugins/ai-edit-markup */' },
    entryPoints: ['src/main.ts'],
    bundle: true,
    // keep: Obsidian ships CodeMirror; a second bundled copy makes facets and state fields silently inert.
    external: [
        'obsidian',
        'electron',
        '@codemirror/autocomplete',
        '@codemirror/collab',
        '@codemirror/commands',
        '@codemirror/language',
        '@codemirror/lint',
        '@codemirror/search',
        '@codemirror/state',
        '@codemirror/view',
        '@lezer/common',
        '@lezer/highlight',
        '@lezer/lr',
        ...builtinModules,
    ],
    format: 'cjs',
    target: 'es2018',
    logLevel: 'info',
    sourcemap: prod ? false : 'inline',
    treeShaking: true,
    outfile: 'main.js',
});

if (prod) {
    await context.rebuild();
    process.exit(0);
} else {
    await context.watch();
}
