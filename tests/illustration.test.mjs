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

test('ordinary launch considers recent story messages, the shortcut stops before the selected moment, manual excludes chat', async () => {
    const load = await harness();
    const { illustrationMessages, buildIllustrationDraftPrompt } = await load('draft/illustration.js');
    const chat = [{ mes: 'before' }, { mes: 'system', is_system: true }, { mes: 'selected' },
        { mes: 'generated', extra: { from: 'BB-Comic-Forge' } }, { mes: 'later' }];
    assert.deepEqual(Array.from(illustrationMessages(chat, 2), m => m.mes), ['selected', 'later']);
    assert.deepEqual(Array.from(illustrationMessages(chat, 4, 2), m => m.mes), ['before']);
    assert.equal(illustrationMessages(chat, 0).length, 0);
    const args = { recentChat: 'PRIVATE_CHAT' };
    const prompt = buildIllustrationDraftPrompt({ sourceMode: 'context', draftPrompt: 'Use rain' }, null, args);
    assert.match(prompt, /anywhere in the recent conversation/);
    assert.match(prompt, /PRIVATE_CHAT/);
    assert.match(prompt, /Use rain/);
    assert.doesNotMatch(prompt, /selected message/i);
    assert.doesNotMatch(buildIllustrationDraftPrompt({ sourceMode: 'manual' }, null, args), /PRIVATE_CHAT/);
});

test('old factory prompts resolve on read in settings, saved drafts and presets without rewriting them', async () => {
    const load = await harness();
    const { illustrationDraft, illustrationInstruction } = await load('draft/illustration.js');
    const { artPresets } = await load('presets/illustration.js');
    const { DEFAULT_ART_INSTRUCTION } = await load('settings/defaults.js');
    const old = 'Выбери один выразительный момент. Опиши видимых персонажей, их позы, эмоции, окружение, освещение и композицию. Сохрани внешность и детали сцены.';
    const ink = 'Покажи эмоцию через силуэт, выражение лица и направление взгляда. Выбери один выразительный момент.';
    const custom = old + ' Моя правка.';
    const saved = { sourceKey: 'key', scene: 'Keep my scene', draftPrompt: old };
    const prefs = { ...settings, illustrationPrompt: old, illustrationPresets: [
        { id: 'one', label: 'One', draftPrompt: ink }, { id: 'two', label: 'Two', draftPrompt: custom },
    ] };
    const snapshot = JSON.stringify({ saved, prefs });
    const current = illustrationDraft(prefs, saved, { key: 'key' });
    assert.equal(current.scene, saved.scene);
    assert.equal(current.draftPrompt, DEFAULT_ART_INSTRUCTION);
    assert.equal(illustrationInstruction(old), DEFAULT_ART_INSTRUCTION);
    assert.equal(illustrationInstruction(custom), custom);
    assert.equal(illustrationInstruction(old + ' '), old + ' ');
    for (const preset of artPresets(prefs)) {
        if (preset.id === 'two') assert.equal(preset.draftPrompt, custom);
        else assert.match(preset.draftPrompt, /{{character_context}}/);
    }
    assert.equal(JSON.stringify({ saved, prefs }), snapshot);
});

test('illustration macros control context and expand in a single pass, including the pinned moment', async () => {
    const load = await harness();
    const { buildIllustrationDraftPrompt } = await load('draft/illustration.js');
    const context = { recentChat: 'before $& {{user_persona}}', userPersona: 'PERSONA', characterContext: 'CARD' };
    const pin = { name: 'Fox', text: 'PIN' };
    const draft = { draftPrompt: '{{recent_chat}} / {{selected_message}} / {{character_lock}} / {{panel_count}}',
        characterLock: 'LOCK', scene: 'PRIVATE', instruction: 'EDIT' };
    assert.equal(buildIllustrationDraftPrompt(draft, pin, context),
        'before $& {{user_persona}} / {"name":"Fox","text":"PIN"} / LOCK / 1');
    assert.equal(buildIllustrationDraftPrompt({ ...draft, sourceMode: 'manual' }, pin, context), ' /  / LOCK / 1');
    const custom = buildIllustrationDraftPrompt({ ...draft, draftPrompt: '{{current_scene}} {{user_direction}}' }, pin, context);
    assert.equal(custom, 'PRIVATE EDIT');
    assert.equal(buildIllustrationDraftPrompt({ ...draft, draftPrompt: '{{recent_cht}}' }, pin, context), '{{recent_cht}}');
    const legacy = buildIllustrationDraftPrompt({ ...draft, draftPrompt: 'Use warm light.' }, pin, context);
    for (const token of ['Use warm light.', 'PERSONA', 'CARD', 'LOCK', 'PIN', 'before', 'PRIVATE', 'EDIT']) {
        assert.equal(legacy.split(token).length, 2, token);
    }
});

test('AI receives the resolved persona and card exactly once, with omitted context kept out of requests', async () => {
    const { createAiDraftController } = await (await harness())('draft/ai.js');
    const values = { '{{persona}}': 'USER_PROFILE', '{{char}}': 'FOX_NAME', '{{description}}': 'FOX_DESCRIPTION',
        '{{personality}}': 'FOX_PERSONALITY', '{{scenario}}': 'FOX_SCENARIO' };
    let request;
    const controller = createAiDraftController({
        getContext: () => ({ async generateRaw({ prompt }) { request = prompt; return '{"scene":"One frame"}'; } }),
        getSettings: () => settings, substituteParams: key => values[key], collectRecentChat: () => 'STORY_TEXT',
    });
    const draft = { sourceMode: 'context', characterLock: 'CAST_LOCK', framing: 'close-up', aspectRatio: '3:4' };
    await controller.describeIllustration(draft, null);
    for (const text of [...Object.values(values), 'STORY_TEXT', 'CAST_LOCK', 'close-up', '3:4']) {
        assert.equal(request.split(text).length, 2, text);
    }
    assert.doesNotMatch(request, /{{|undefined|panel_notes|scene_tags|bubbles/);
    await controller.describeIllustration({ ...draft, draftPrompt: 'Only {{character_lock}}' }, null);
    assert.equal(request, 'Only CAST_LOCK');
});

test('illustration presets exclude scene and chat fields, portable comics keep tag format and style only', async () => {
    const load = await harness();
    const { artPresets, artRecipe } = await load('presets/illustration.js');
    const { createPortablePreset, normalizePortablePreset } = await load('presets/portable.js');
    const ink = artPresets(settings).find(p => p.id === 'ink');
    const recipe = artRecipe({ ...ink, scene: 'PRIVATE', sceneTags: 'PRIVATE', bubbles: 'PRIVATE', characterLock: 'PRIVATE', sourceId: 99 });
    assert.doesNotMatch(JSON.stringify(recipe), /PRIVATE|sourceId/);
    assert.equal(recipe.promptFormat, 'danbooru');
    const portable = createPortablePreset({ recipe: { ...recipe, panelTags: 'PRIVATE', imageProfileId: 'PRIVATE' }, style: { prompt: 'ink' }, layout: { pattern: ['3:4'] } });
    assert.equal(normalizePortablePreset(portable).recipe.styleTags, ink.styleTags);
    assert.equal(portable.recipe.promptFormat, 'danbooru');
    assert.doesNotMatch(JSON.stringify(portable), /PRIVATE/);
});

test('shared styles save only tags, protect built-ins and keep existing drafts unchanged on update', async () => {
    const { saveTagStyle, tagStyles } = await (await harness())('presets/tag-styles.js');
    const prefs = { ...settings, tagStyles: [] };
    const ink = tagStyles(prefs).find(s => s.id === 'preset:ink');
    assert.equal(ink.editable, false);
    assert.throws(() => saveTagStyle(prefs, ink), /свой стиль/);
    const variant = saveTagStyle(prefs, { label: ' Rain ', tags: ink.tags + ', rain', scene: 'PRIVATE' });
    const existingDraft = { styleTags: tagStyles(prefs)[0].tags };
    assert.equal(variant.label, 'Rain');
    assert.throws(() => saveTagStyle(prefs, { label: 'rain', tags: 'cloud' }), /уже есть/);
    assert.throws(() => saveTagStyle(prefs, { label: 'Snow', tags: ' ' }), /теги/);
    saveTagStyle(prefs, { ...variant, tags: 'snow, cloudy' });
    assert.equal(tagStyles(prefs)[0].tags, 'snow, cloudy');
    assert.equal(existingDraft.styleTags, ink.tags + ', rain');
    assert.equal(tagStyles(prefs).find(s => s.id === ink.id).tags, ink.tags);
    assert.equal(prefs.tagStyles.length, 1);
    assert.doesNotMatch(JSON.stringify(prefs.tagStyles), /PRIVATE/);
});

test('compatible illustrations send explicit dimensions for all ratios, classic profile remains constrained', async () => {
    const load = await harness();
    const { illustrationRatios } = await load('draft/illustration.js');
    const { buildImageRequestOptions } = await load('providers/image-options.js');
    assert.ok(illustrationRatios(settings).includes('3:4'));
    assert.ok(illustrationRatios(settings).includes('13:19'));
    assert.ok(!illustrationRatios({ ...settings, apiType: 'naistera' }).includes('13:19'));
    for (const aspectRatio of illustrationRatios(settings)) {
        const [w, h] = buildImageRequestOptions(settings, { illustration: true, aspectRatio }).size.split('x').map(Number);
        const [a, b] = aspectRatio.split(':').map(Number);
        assert.equal(w * b, h * a);
    }
    const classic = { ...settings, openaiImageMode: 'gpt-image' };
    assert.equal(illustrationRatios(classic).length, 3);
    assert.throws(() => buildImageRequestOptions(classic, { illustration: true, aspectRatio: '3:4' }), /пропорции/);
});

test('Hybrid illustration reuses editable tags, scene and model dialogue without manual chat', async () => {
    const load = await harness();
    const { createAiDraftController } = await load('draft/ai.js');
    const { createIllustrationPlan } = await load('draft/illustration.js');
    const draft = { scene: 'Ручная сцена', promptFormat: 'danbooru', styleTags: 'manga, monochrome', framing: 'upper body',
        sourceMode: 'manual', dialogue: 'ai', aspectRatio: '3:4' };
    const reply = { scene: 'Updated scene', character_lock: 'Mira: dark hair',
        bubbles: [{ speaker: 'Мира', text: 'Привет!', type: 'speech', position: 'top-left' }] };
    const ctx = { async generateRaw({ prompt }) {
        assert.doesNotMatch(prompt, /scene_tags/);
        assert.match(prompt, /scene and character_lock in English/);
        assert.match(prompt, /lines in Russian/);
        assert.match(prompt, /upper body/);
        return JSON.stringify(reply);
    } };
    const controller = createAiDraftController({ getSettings: () => settings, getContext: () => ctx, substituteParams: () => '', collectRecentChat: assert.fail });
    const fields = await controller.describeIllustration(draft, null);
    assert.equal(fields.scene, reply.scene);
    assert.equal(fields.sceneTags, undefined);
    fields.sceneTags = 'rain, solo';
    assert.equal(fields.characterLock, reply.character_lock);
    assert.equal(fields.bubbles, '1|speech|top-left|Мира|Привет!');
    const context = { settings, recentContext: 'PRIVATE', resolveStylePreset: assert.fail };
    const plan = createIllustrationPlan({ ...draft, ...fields, bubbles: fields.bubbles.replace('Привет!', 'До встречи!') }, context);
    assert.match(plan.prompt, /manga, monochrome, rain, solo, upper body/);
    assert.match(plan.prompt, /speaker Мира: До встречи!/);
    assert.match(plan.prompt, /Character appearance: Mira: dark hair/);
    assert.doesNotMatch(plan.prompt, /PRIVATE|Привет!|Ручная сцена|No lettering/);
    assert.match(plan.prompt, /Updated scene/);
    const strict = createIllustrationPlan({ ...draft, ...fields, promptFormat: 'tags', negativePrompt: 'SECRET' }, context);
    assert.equal(strict.prompt, 'manga, monochrome, rain, solo, upper body, portrait orientation');
    assert.equal(strict.negativePrompt, '');
    delete ctx.generateRaw;
    ctx.generateQuietPrompt = assert.fail;
    await assert.rejects(controller.describeIllustration(draft, null), /generateRaw/);
});

test('ordinary illustration retains the no-lettering direction until the first manual line', async () => {
    const { createIllustrationPlan } = await (await harness())('draft/illustration.js');
    const context = { settings, resolveStylePreset: () => ({ prompt: 'Ink' }) };
    const draft = { scene: 'Mira', aspectRatio: '1:1' };
    assert.match(createIllustrationPlan(draft, context).prompt, /No lettering/);
    const spoken = createIllustrationPlan({ ...draft, bubbles: '1|thought|top-right|Mira|Домой!' }, context);
    assert.match(spoken.prompt, /thought at top-right, speaker Mira: Домой!/);
    assert.doesNotMatch(spoken.prompt, /No lettering/);
});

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
    const fields = await controller.describeIllustration(draft, source);
    assert.equal(fields.scene, 'Mira smiles');
    assert.equal({ ...draft, ...fields }.characterLock, 'Mira');
    reply = JSON.stringify({ scene: 'Mira smiles', characters: [{ name: 'Mira', description: 'red coat' }] });
    assert.equal((await controller.describeIllustration(draft, source)).characterLock, 'Mira: red coat');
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

test('chat illustrations override the host height cap for original and sanitized class names', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
    for (const prefix of ['', 'custom-']) {
        const selector = '.mes_text .' + prefix + 'bbcf-illustration > img';
        const rule = css.split('}').find(block => block.includes(selector));
        assert.ok(rule, selector);
        assert.match(rule, /max-height:\s*none\s*!important/);
        assert.match(rule, /\bheight:\s*auto\s*!important/);
    }
});

test('resolution round trips from the illustration preset to the draft and final request', async () => {
    const load = await harness();
    const { artRecipe } = await load('presets/illustration.js');
    const { illustrationDraft, createIllustrationPlan } = await load('draft/illustration.js');
    const { buildImageRequestOptions } = await load('providers/image-options.js');
    const draft = illustrationDraft(settings, artRecipe({ aspectRatio: '3:4', artResolution: 'custom', artPixels: '1536x2048' }));
    const plan = createIllustrationPlan(draft, { settings, resolveStylePreset: () => ({ prompt: 'ink' }) });
    assert.equal(buildImageRequestOptions(settings, plan).size, '1536x2048');
    assert.equal(illustrationDraft(settings, { aspectRatio: '3:4' }).artResolution, '');
});
