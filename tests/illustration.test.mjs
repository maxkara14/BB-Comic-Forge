import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, SourceTextModule } from 'node:vm';

async function harness() {
    const document = {
        createElement() {
            return {
                set innerHTML(text) { this.content = { textContent: text }; },
                get innerHTML() { return this.textContent; },
                setAttribute() {},
                addEventListener(type, handler) { this[type] = handler; },
            };
        },
    };
    const context = createContext({ document, crypto, console, TextEncoder, btoa });
    const cache = new Map();
    function moduleFor(url) {
        if (!cache.has(url.href)) cache.set(url.href, new SourceTextModule(readFileSync(url, 'utf8'), { context, identifier: url.href }));
        return cache.get(url.href);
    }
    return async path => {
        const module = moduleFor(new URL('../src/' + path, import.meta.url));
        if (module.status === 'unlinked') await module.link((specifier, parent) => moduleFor(new URL(specifier, parent.identifier)));
        if (module.status === 'linked') await module.evaluate();
        return module.namespace;
    };
}

const settings = { apiType: 'openai-images', openaiImageMode: 'compatible', openaiSize: '1024x1024', imageSize: '1K', contextMessages: 4, savedStyles: [], characterLock: 'Mira' };

test('one message button opens the current message id, including zero, after a renumber', async () => {
    const load = await harness();
    const { createComicActions } = await load('comic/actions.js');
    const { canIllustrate } = await load('draft/illustration.js');
    const opened = [];
    let id = '1';
    const buttons = [];
    const actions = { querySelector: key => key === '.bbcf-illustrate' ? buttons[0] : null, appendChild: button => buttons.push(button) };
    const row = {
        matches: key => key === '#chat .mes[mesid]', querySelectorAll: () => [],
        getAttribute: () => id, querySelector: () => actions,
    };
    const controller = createComicActions({ canOpenIllustration: () => true, openIllustration: value => opened.push(value) });
    controller.bindComicActions(row);
    controller.bindComicActions(row);
    assert.equal(buttons.length, 1);
    id = '0';
    buttons[0].click({ preventDefault() {}, stopPropagation() {} });
    assert.deepEqual(opened, [0]);
    assert.ok(canIllustrate({ is_user: true, mes: 'hello' }));
    assert.ok(!canIllustrate({ is_system: true, mes: 'system' }));
    assert.ok(!canIllustrate({ extra: { from: 'BB-Comic-Forge' }, mes: 'generated' }));
});

test('same message restores the illustration, changing the source drops old text but keeps style and format', async () => {
    const { illustrationDraft, getIllustrationSource } = await (await harness())('draft/illustration.js');
    const chat = [{ name: 'A', mes: 'Selected' }, { name: 'B', mes: 'Future' }];
    const source = getIllustrationSource(chat, 0, text => text.length);
    const saved = { sourceKey: source.key, scene: 'Draft', instruction: 'Close up', stylePreset: 'donghua', aspectRatio: '3:2' };
    assert.equal(illustrationDraft(settings, saved, source).scene, 'Draft');
    chat[0].mes = 'Different';
    const next = illustrationDraft(settings, saved, getIllustrationSource(chat, 0, text => text.length));
    assert.equal(next.scene, '');
    assert.equal(next.instruction, '');
    assert.equal(next.stylePreset, 'donghua');
    assert.equal(next.aspectRatio, '3:2');
    assert.equal(next.sourceId, 0);
    assert.equal(getIllustrationSource(chat, null, String).id, 1);
});

test('illustration AI uses the selected message, earlier context and user direction without comic fields', async () => {
    const load = await harness();
    const { createAiDraftController } = await load('draft/ai.js');
    const { buildIllustrationDraftPrompt } = await load('draft/illustration.js');
    const draft = { scene: 'First draft', instruction: 'Focus on eyes', characterLock: 'Mira' };
    const source = { id: 2, name: 'Mira', text: 'At the door' };
    let reply = '{"scene":"Mira smiles"}';
    const ctx = { async generateRaw({ prompt }) {
        assert.match(prompt, /At the door/);
        assert.match(prompt, /Earlier scene/);
        assert.match(prompt, /Focus on eyes/);
        assert.match(prompt, /First draft/);
        assert.doesNotMatch(prompt, /panel_notes|bubbles|FUTURE/);
        return reply;
    } };
    const controller = createAiDraftController({
        getContext: () => ctx, getSettings: () => settings, substituteParams: () => '',
        collectRecentChat: (count, end) => end === 2 && count === 4 ? 'Earlier scene' : 'FUTURE',
    });
    assert.equal(await controller.describeIllustration(draft, source), 'Mira smiles');
    reply = '{"scene":""}';
    await assert.rejects(controller.describeIllustration(draft, source), /описание кадра/);
    reply = 'PRIVATE_STORY';
    await assert.rejects(controller.describeIllustration(draft, source), error => !error.message.includes(reply));
    assert.doesNotMatch(buildIllustrationDraftPrompt(draft, source, {}), /panel_notes/);
});

test('one unframed illustration respects the selected format without changing comic requests', async () => {
    const load = await harness();
    const { createIllustrationPlan } = await load('draft/illustration.js');
    const { buildImageRequestOptions } = await load('providers/image-options.js');
    const { buildSingleComicHtml } = await load('comic/render.js');
    const draft = { generationMode: 'illustration', scene: 'Doorway', panelNotes: 'UNUSED', aspectRatio: '2:3', instruction: 'Sunrise' };
    const plan = createIllustrationPlan(draft, { settings, resolveStylePreset: () => ({ prompt: 'Ink' }), referenceLock: 'Face', wardrobeLock: 'Coat' });
    assert.match(plan.prompt, /Doorway[\s\S]*Sunrise[\s\S]*Face[\s\S]*Coat/);
    assert.doesNotMatch(plan.prompt, /UNUSED/);
    assert.equal(plan.stylePrompt, 'Ink');
    assert.equal(buildImageRequestOptions(settings, plan).size, '1024x1536');
    assert.equal(buildImageRequestOptions(settings, { ...plan, illustration: false }).size, '1024x1024');
    const html = buildSingleComicHtml(draft, { ...plan, imagePath: '/images/frame.png' });
    assert.match(html, /bbcf-illustration/);
    assert.match(html, /frame.png/);
    assert.doesNotMatch(html, /bbcf-comic-title|bbcf-panel|Doorway|Sunrise|Face|Coat/);
});
