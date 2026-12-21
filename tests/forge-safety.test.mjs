import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext, SourceTextModule } from 'node:vm';

async function load(path, globals = {}) {
    const context = createContext({
        AbortController, URL, structuredClone, setTimeout, clearTimeout,
        console: { info() {}, warn() {}, error() {} }, ...globals,
    });
    const modules = new Map();
    function moduleFor(url) {
        if (!modules.has(url.href)) modules.set(url.href, new SourceTextModule(readFileSync(url, 'utf8'), { context, identifier: url.href }));
        return modules.get(url.href);
    }
    const module = moduleFor(new URL('../src/' + path, import.meta.url));
    await module.link((specifier, parent) => moduleFor(new URL(specifier, parent.identifier)));
    await module.evaluate();
    return module.namespace;
}

test('normalizing an edited draft template never restores removed context macros', async () => {
    const { normalizeBaseSettings } = await load('settings/normalize.js');
    const draftPrompt = '{{recent_chat}}\nExisting character lock:\n{{character_lock}}';
    const settings = { draftPrompt };
    normalizeBaseSettings(settings);
    normalizeBaseSettings(settings);
    assert.equal(settings.draftPrompt, draftPrompt);
});

test('legacy customStyle migrates only when customPrompt is absent', async () => {
    const { normalizeBaseSettings } = await load('settings/normalize.js');
    const settings = { customStyle: 'old' };
    normalizeBaseSettings(settings);
    assert.equal(settings.customPrompt, 'old');
    settings.customPrompt = '';
    normalizeBaseSettings(settings);
    assert.equal(settings.customPrompt, '');
});

test('PNG export rejects a broken panel image before creating the canvas', async () => {
    const { renderComicPageToPng } = await load('comic/page-export.js');
    const image = { complete: true, naturalWidth: 0, decode: async () => { throw Error('404'); } };
    const page = { classList: { contains: () => false }, querySelectorAll: () => [image] };
    await assert.rejects(renderComicPageToPng(page), /\u21161/);
});

test('returning to the original chat does not revive its cancelled panel job', async () => {
    const { captureChat } = await load('generation/job.js');
    let scope = 'A';
    const session = new AbortController();
    const check = captureChat(() => scope, session.signal);
    check();
    scope = 'B';
    assert.throws(check, { name: 'AbortError' });
    session.abort();
    scope = 'A';
    assert.throws(check, { name: 'AbortError' });
    captureChat(() => scope, new AbortController().signal)();
});

test('failed panels keep a local retry button without provider diagnostics or a recoverable prompt', async () => {
    const { buildPanelHtml } = await load('comic/render.js');
    const html = buildPanelHtml({ number: 2, prompt: 'private scene', error: 'internal reason' });
    assert.match(html, /bbcf-panel-retry/);
    assert.doesNotMatch(html, /data-bbcf-instruction|private scene|internal reason|<img/);
});

test('only an explicit draft key may be used on a different origin', async () => {
    const { resolveDraftApiKey } = await load('providers/request.js');
    const settings = { apiKey: 'image', endpoint: 'https://example.test/v1' };
    assert.equal(resolveDraftApiKey(settings), 'image');
    assert.equal(resolveDraftApiKey({ ...settings, draftEndpoint: 'https://EXAMPLE.test:443/text' }), 'image');
    for (const draftEndpoint of ['http://example.test', 'https://example.test:444', 'https://example.test.other', '/relative', 'invalid']) {
        assert.equal(resolveDraftApiKey({ ...settings, draftEndpoint }), '');
        assert.equal(resolveDraftApiKey({ ...settings, draftEndpoint, draftApiKey: 'draft' }), 'draft');
    }
});

test('full Unicode chat identities separate colliding legacy keys, including groups', async () => {
    const { buildScopedProfileKey: key, buildLegacyProfileKey: old } = await load('settings/scope.js');
    const a = { name2: 'Лиса', chatId: 'А'.repeat(200) + 'а' };
    const b = { ...a, chatId: 'А'.repeat(201) };
    assert.equal(old(a), old(b));
    assert.notEqual(key(a), key(b));
    assert.notEqual(key({ ...a, groupId: 0 }), key({ ...b, groupId: 0 }));
    assert.notEqual(key({ ...a, groupId: a.name2 }), key(a));
    assert.notEqual(key({ ...a, chatId: 'a/b' }), key({ ...a, chatId: 'a:b' }));
    assert.equal(key({ ...a, chatId: '', chatMetadata: { file_name: a.chatId } }), key(a));
    const character = { ...a, characterId: 0, characters: [{ name: 'Fox', avatar: 'fox.png' }] };
    assert.equal(key(character), key({ ...character, characters: [{ name: 'Renamed', avatar: 'fox.png' }] }));
    assert.notEqual(key(character), key({ ...character, chatId: a.chatId + ' branch' }));
});

test('legacy drafts, references, wardrobe and history require an explicit link for each chat', async () => {
    const { buildScopedProfileKey, buildLegacyProfileKey } = await load('settings/scope.js');
    const { hydrateScopedSettings, legacyProfileChoices, linkLegacyProfile } = await load('settings/profiles.js');
    const { createComicHistoryStore } = await load('comic/history.js');
    const a = { name2: 'Alex', chatId: 'x'.repeat(200) + '1' };
    const b = { ...a, chatId: 'x'.repeat(200) + '2' };
    const old = buildLegacyProfileKey(a);
    const key = buildScopedProfileKey(a);
    const settings = {
        savedDraftProfiles: { [old]: { scene: 'original' } },
        characterLockProfiles: { [old]: 'old', [key]: 'current' },
        illustrationDrafts: { [old]: { scene: 'art' } },
        wardrobeProfiles: { [old]: { char: { enabled: true } } },
        referenceProfiles: { [old]: [{ id: 'char', path: '/old.png' }] },
        comicHistory: [{ id: 'page', profileKey: old }],
    };
    let scope = key;
    const history = createComicHistoryStore({ getSettings: () => settings, getScopedProfileKey: () => scope });
    hydrateScopedSettings(settings, scope);
    assert.equal(settings.savedDraft, null);
    assert.equal(settings.references[0].path, '');
    assert.equal(settings.wardrobeProfiles[key], undefined);
    assert.equal(history.getScopedComicHistory().length, 0);
    assert.equal(legacyProfileChoices(settings, a)[0].key, old);
    assert.match(legacyProfileChoices(settings, a)[0].label, /черновик комикса, черновик иллюстрации/);
    assert.doesNotMatch(legacyProfileChoices(settings, a)[0].label, /описания персонажей/);
    assert.equal(linkLegacyProfile(settings, a, 'unrelated'), false);
    assert.equal(linkLegacyProfile(settings, a, old), true);
    hydrateScopedSettings(settings, key);
    assert.equal(settings.savedDraft.scene, 'original');
    assert.equal(settings.characterLock, 'current');
    assert.equal(settings.illustrationDrafts[key].scene, 'art');
    assert.equal(settings.wardrobeProfiles[key].char.enabled, true);
    assert.equal(settings.references[0].path, '/old.png');
    assert.equal(history.getScopedComicHistory().length, 1);
    settings.referenceProfiles[key][0].path = '/edited.png';
    assert.equal(settings.referenceProfiles[old][0].path, '/old.png');
    assert.equal(linkLegacyProfile(settings, a, old), false);
    scope = buildScopedProfileKey(b);
    hydrateScopedSettings(settings, scope);
    assert.equal(settings.references[0].path, '');
    assert.equal(settings.savedDraft, null);
    assert.equal(history.getScopedComicHistory().length, 0);
});

test('non-streaming replies initialize their first swipe after the render event', async () => {
    const { captureAutoTarget } = await load('generation/job.js');
    const reply = { mes: 'reply' };
    const context = { chat: [{ is_user: true, mes: 'hello' }, reply] };
    const current = captureAutoTarget(context, 1, 'normal', new AbortController().signal);
    reply.swipe_id = 0;
    assert.equal(current(context), true);
    reply.swipe_id = 1;
    assert.equal(current(context), false);
    context.chat.pop();
    assert.equal(current(context), false);
});

test('auto mode validates the original completed reply even when its index is reused', async () => {
    const { captureAutoTarget } = await load('generation/job.js');
    const session = new AbortController();
    const message = { mes: 'reply', swipe_id: 0 };
    const context = { chat: [{ is_user: true, mes: 'hello' }, message] };
    const capture = type => captureAutoTarget(context, 1, type, session.signal);
    const current = capture('normal');
    assert.equal(current(context), true);
    for (const type of ['first_message', 'swipe', 'continue']) assert.equal(capture(type), null);
    context.streamingProcessor = { messageId: 1, isStopped: true };
    assert.equal(capture('normal'), null);
    context.chat[1] = { ...message };
    assert.equal(current(context), false);
    context.chat[1] = message;
    message.swipe_id++;
    assert.equal(current(context), false);
    message.swipe_id--;
    message.mes = 'edited';
    assert.equal(current(context), false);
    message.mes = 'reply';
    session.abort();
    assert.equal(current(context), false);
});

test('diagnostic copy allows only five bounded fields and no raw response or settings', async () => {
    const { formatDiagnostic } = await load('generation/progress.js');
    const input = {
        version: '2.0.1', stage: 'image', apiType: 'openai-images', status: 429, panels: 6,
        message: 'private response', apiKey: 'secret', scene: 'private prompt', endpoint: 'https://private.test',
    };
    assert.equal(formatDiagnostic(input), 'Comic Forge: 2.0.1\nStage: image\nAPI: openai-images\nHTTP: 429\nPanels: 6');
    assert.match(formatDiagnostic({ stage: 'draft', apiType: 'sillytavern' }), /API: sillytavern\nHTTP: —/);
    const invalid = { version: '2.0.1\nsecret', stage: 'constructor', apiType: input.endpoint, status: '429 secret', panels: 99999 };
    assert.equal(formatDiagnostic(invalid), 'Comic Forge: —\nStage: —\nAPI: —\nHTTP: —\nPanels: —');
});

test('image upload failure provides a numeric HTTP status without reading a response body', async () => {
    const { uploadGeneratedImage } = await load('images/storage.js', {
        fetch: async () => ({ ok: false, status: 413, json: assert.fail, text: assert.fail }),
    });
    await assert.rejects(uploadGeneratedImage('data:image/png;base64,QQ==', 1, null, {
        getContext: () => ({ getRequestHeaders: () => ({}) }), getCharacterName: () => 'name',
    }), { apiStatus: 413 });
});

test('one image job shares concurrent and sequential reads without merging reference roles', async () => {
    let reads = 0, conversions = 0;
    const { createImageJob } = await load('generation/job.js', {
        fetch: async path => {
            reads++;
            return { ok: true, blob: async () => path };
        },
        FileReader: class {
            readAsDataURL() { conversions++; this.result = 'data:image/png;base64,QQ=='; this.onloadend(); }
        },
    });
    const settings = {
        references: [{ id: 'char', kind: 'character', enabled: true, path: '/shared' }],
        styleReferences: [{ id: 'style_1', enabled: true, path: '/shared' }],
        wardrobeEnabled: true, wardrobeSendImages: true, wardrobeAssignments: { char: { full: 'coat' } },
        wardrobeItems: [{ id: 'coat', path: '/coat' }],
    };
    const job = createImageJob(settings, () => {});
    const collect = () => job.refs.collectReferenceImages(['/previous']);
    const lists = await Promise.all([collect(), collect(), collect()]);
    lists.push(await collect());
    for (const list of lists) {
        assert.deepEqual(Array.from(list, item => item.kind), ['character', 'style', 'wardrobe', 'previous']);
        assert.ok(list.every(item => item.base64 === 'QQ==' && item.mimeType === 'image/png'));
    }
    assert.equal(reads, 3);
    assert.equal(conversions, 3);
    await createImageJob(settings, () => {}).refs.collectReferenceImages(['/previous']);
    assert.equal(reads, 6);
});

test('OpenAI edits decode each image once per job and preserve slot order across panels', async () => {
    let decodes = 0;
    const calls = [];
    const { createImageProviderGenerator } = await load('providers/image-generation.js', {
        File, FormData, atob: value => { decodes++; return atob(value); },
    });
    const generate = createImageProviderGenerator({
        getSettings: () => ({ endpoint: 'https://example.invalid/v1', model: 'test' }),
        buildFullPrompt: panel => `scene-${panel.number}`, buildReferenceInstruction: () => 'roles',
        fetchJson: async (_, { body }) => {
            const number = Number(body.get('prompt').match(/scene-(\d+)/)[1]);
            calls[number - 1] = body.getAll('image[]');
            return { data: [{ b64_json: 'QQ==' }] };
        },
    });
    const a = { dataUrl: 'data:image/png;base64,QQ==' }, b = { dataUrl: 'data:image/jpeg;base64,Qg==' };
    await Promise.all([[a, b], [b, a], [a, a]].map((refs, i) =>
        generate('openai-images', { number: i + 1, aspectRatio: '1:1' }, refs)));
    assert.equal(decodes, 2);
    const files = await Promise.all(calls.map(async list => Promise.all(list.map(async f => [f.name, await f.text()]))));
    assert.deepEqual(files[0], [['bbcf_reference_1.png', 'A'], ['bbcf_reference_2.jpg', 'B']]);
    assert.deepEqual(files[1], [['bbcf_reference_1.jpg', 'B'], ['bbcf_reference_2.png', 'A']]);
    assert.deepEqual(files[2], [['bbcf_reference_1.png', 'A'], ['bbcf_reference_2.png', 'A']]);
});

test('failed and cancelled reference reads are retryable and never start hidden retries', async () => {
    let reads = 0;
    const { createImageJob } = await load('generation/job.js', {
        fetch: async () => ({ ok: ++reads !== 1, blob: async () => ({}) }),
        FileReader: class {
            readAsDataURL() { this.result = reads === 2 ? 'invalid' : 'data:image/png;base64,QQ=='; this.onloadend(); }
        },
    });
    const { refs } = createImageJob({ references: [{ enabled: true, path: '/a' }] }, () => {});
    const collect = signal => refs.collectReferenceImages([], signal);
    const failed = await Promise.all([collect(), collect()]);
    assert.ok(failed.every(list => !list.length));
    assert.equal(reads, 1);
    assert.equal((await collect()).length, 0);
    const controller = new AbortController();
    const run = collect(controller.signal);
    controller.abort();
    await assert.rejects(run, { name: 'AbortError' });
    assert.equal((await collect()).length, 1);
    assert.equal((await collect()).length, 1);
    assert.equal(reads, 4);
});

test('one panel queue uses one provider snapshot even after live settings change', async () => {
    const requests = [];
    const { createImageJob } = await load('generation/job.js', {
        fetch: async (url, options) => {
            requests.push([url, options.headers.Authorization, JSON.parse(options.body).model]);
            return { ok: true, text: async () => JSON.stringify({ data: [{ b64_json: 'aGVsbG8=' }] }) };
        },
    });
    const settings = {
        apiType: 'openai-images', model: 'first', endpoint: 'https://a.test/v1', apiKey: 'one',
        references: [], styleReferences: [], timeoutMs: 1000, openaiImageMode: 'compatible',
    };
    const job = createImageJob(settings, () => {});
    const panel = { number: 1, prompt: 'scene', aspectRatio: '1:1' };
    await job.generatePanelImage(panel);
    Object.assign(settings, { model: 'second', apiKey: 'two', endpoint: 'https://b.test/v1' });
    settings.references.push({ id: 'char', path: '/later' });
    await job.generatePanelImage({ ...panel, number: 2 });
    assert.equal(job.settings.references.length, 0);
    assert.deepEqual(requests[0], ['https://a.test/v1/images/generations', 'Bearer one', 'first']);
    assert.deepEqual(requests[1], requests[0]);
    settings.references = [];
    await createImageJob(settings, () => {}).generatePanelImage(panel);
    assert.deepEqual(requests[2], ['https://b.test/v1/images/generations', 'Bearer two', 'second']);
});

test('draft model requests respect inherited settings, newer requests and manual selection', async () => {
    const { createProviderSettingsController } = await load('providers/settings.js', { document: { getElementById: () => null } });
    const settings = { draftConnectionMode: 'openai-chat', endpoint: 'https://a.test', apiKey: 'one', draftModel: '', availableDraftModels: ['old'] };
    const queries = [];
    let saves = 0;
    const controller = createProviderSettingsController({
        getSettings: () => settings, saveSettings: () => saves++, setSettingsControlValue() {},
        fetchJson: () => new Promise(resolve => queries.push(resolve)),
    });
    const request = () => controller.loadDraftModels({ silent: true });
    const result = { data: [{ id: 'gpt-4o' }] };
    const first = request();
    settings.apiKey = 'two';
    queries.shift()(result);
    await first;
    const second = request();
    controller.invalidateModelRequests('draftEndpoint');
    controller.invalidateModelRequests('draftEndpoint');
    queries.shift()(result);
    await second;
    const third = request(), fourth = request();
    queries.shift()(result);
    queries.shift()({ data: [] });
    await Promise.all([third, fourth]);
    assert.equal(saves, 0);
    assert.deepEqual(settings.availableDraftModels, ['old']);
    const last = request();
    settings.draftModel = 'manual';
    queries.shift()(result);
    await last;
    assert.equal(settings.draftModel, 'manual');
    assert.equal(settings.availableDraftModels[0], 'gpt-4o');
    assert.equal(saves, 1);
});

test('quoted titles survive attribute escaping without double encoding', async () => {
    const document = { createElement: () => ({
        set textContent(value) { this.innerHTML = value.replaceAll('&', '&amp;').replaceAll('<', '&lt;'); },
    }) };
    const { escapeHtml } = await load('ui/html.js', { document });
    assert.equal(escapeHtml('Part "A" & Бета <'), 'Part &quot;A&quot; &amp; Бета &lt;');
    assert.equal(escapeHtml('Part A'), 'Part A');
});

test('unscoped fields are backed up once and remain separate until explicitly linked', async () => {
    const { hydrateScopedSettings, legacyProfileChoices, linkLegacyProfile } = await load('settings/profiles.js');
    const { buildScopedProfileKey } = await load('settings/scope.js');
    const context = { name2: 'Fox', chatId: 'A' };
    const scope = buildScopedProfileKey(context);
    const settings = { savedDraft: { scene: 'before' }, characterLock: 'look' };
    hydrateScopedSettings(settings, scope);
    assert.equal(settings.savedDraft, null);
    assert.equal(settings.characterLock, '');
    const key = legacyProfileChoices(settings, context)[0].key;
    assert.equal(key, 'legacy:unscoped');
    assert.equal(linkLegacyProfile(settings, context, key), true);
    hydrateScopedSettings(settings, scope);
    assert.equal(settings.savedDraft.scene, 'before');
    assert.equal(settings.characterLock, 'look');
    settings.savedDraftProfiles[scope].scene = 'after';
    hydrateScopedSettings(settings, 'other');
    assert.equal(settings.savedDraft, null);
    assert.equal(settings.characterLock, '');
    assert.equal(settings.savedDraftProfiles[key].scene, 'before');
    assert.equal(settings.characterLockProfiles[key], 'look');
    const active = { activeSavedDraftProfileKey: 'A', savedDraft: { scene: 'working' }, activeCharacterLockProfileKey: 'A', characterLock: 'working' };
    hydrateScopedSettings(active, 'B');
    assert.equal(legacyProfileChoices(active, context).length, 0);
});

async function illustrationEditorHarness(saveSettings = assert.fail) {
    const document = { createElement: () => ({
        set innerHTML(value) { this.content = { textContent: value }; },
        get innerHTML() { return this.textContent; },
    }) };
    const FormData = function(form) { return form.elements.map(field => [field.name, field.value]); };
    const { createIllustrationEditor } = await load('ui/illustration.js', { document, FormData, crypto: {} });
    const chat = [{ name: 'Fox', mes: 'zero' }, { name: 'Fox', mes: 'one' }];
    const saved = { sourceId: 1, sourceKey: '1:Fox\none', scene: 'one scene' };
    const settings = { illustrationDrafts: { A: saved }, contextMessages: 4, references: [], styleReferences: [], savedStyles: [], illustrationPresets: [] };
    const elements = ['scene', 'instruction', 'aspectRatio', 'stylePreset', 'presetId', 'promptFormat', 'bubbles', 'dialogue',
        'sceneTags', 'characterLock', 'draftPrompt', 'negativePrompt', 'framing', 'styleTags', 'converterId'].map(name => ({ name }));
    for (const element of elements) elements[element.name] = element;
    for (const input of [elements.aspectRatio, elements.presetId]) {
        Object.defineProperty(input, 'innerHTML', { set(html) {
            this.value = html.match(/value="([^"]*)" selected/)?.[1] ?? '';
        } });
    }
    const control = { addEventListener() {}, setAttribute() {}, style: {}, classList: { toggle() {}, add() {} } };
    const nodes = new Map();
    const form = {
        elements, querySelectorAll: () => [], addEventListener() {},
        querySelector(id) {
            if (!nodes.has(id)) nodes.set(id, { ...control, addEventListener(type, fn) { this[type] = fn; } });
            return nodes.get(id);
        },
    };
    const editor = createIllustrationEditor({ querySelector: () => form, style: { setProperty() {} } }, {
        getSettings: () => settings, getChat: () => chat, getScope: () => 'A', hashText: text => text, saveSettings, onChange() {},
    });
    return { editor, settings, elements, chat, form, document };
}

test('unsupported preset size requires an explicit replacement even on reopen', async () => {
    const { editor, settings, elements } = await illustrationEditorHarness(() => {});
    Object.assign(settings, { apiType: 'openai-images', openaiImageMode: 'gpt-image', imageAspectRatio: '1:1' });
    settings.illustrationPresets.push({ id: 'nai', label: 'NAI', aspectRatio: '13:19', promptFormat: 'text' });
    editor.load();
    assert.equal(elements.aspectRatio.value, '1:1');
    editor.choosePreset('nai');
    assert.throws(() => editor.validateSource(), /размер/);
    assert.equal(settings.illustrationDrafts.A.aspectRatio, '');
    editor.load();
    assert.throws(() => editor.validateSource(), /размер/);
    settings.openaiImageMode = 'compatible';
    editor.choosePreset('nai');
    assert.equal(editor.validateSource(), null);
    assert.equal(editor.read().aspectRatio, '13:19');
});

test('browsing another message leaves the saved illustration untouched until edited', async () => {
    const { editor, elements, chat } = await illustrationEditorHarness();
    editor.load();
    assert.equal(editor.validateSource(), null);
    assert.equal(elements.scene.value, '');
    editor.load(1);
    assert.equal(elements.scene.value, 'one scene');
    editor.load(0);
    assert.equal(elements.scene.value, '');
    editor.load(undefined, true);
    assert.equal(elements.scene.value, '');
    editor.load(1);
    assert.equal(elements.scene.value, 'one scene');
    chat[1].mes = 'edited';
    editor.load(1);
    assert.equal(elements.scene.value, '');
});

test('history cannot take ownership of the preview during generation, including after a redraw', () => {
    const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const start = source.indexOf('function renderComicHistory(root)');
    const state = { generating: true, pendingComic: null };
    const show = { addEventListener(_, fn) { this.click = fn; } };
    const card = { dataset: { bbcfHistoryId: 'old' }, querySelector: key => key.includes('preview') ? show : null };
    const panel = { querySelectorAll: () => [card], querySelector: () => null };
    const root = { querySelector: key => key === '#bbcf-history-panel' ? panel : null };
    const context = createContext({
        state, getScopedComicHistory: () => [{ id: 'old', html: '<img>' }],
        getScopedProfileKey: () => 'A', renderComicHistoryHtml: () => '', isHistoryPreviewMode: () => false,
        makeShareHtml: value => value, setHistoryPreviewMode() {}, updateSendToChatButton() {}, updateFloatingButton() {},
    });
    runInContext(source.slice(start, source.indexOf('function offerDiagnostic(', start)), context);
    context.renderComicHistory(root);
    assert.equal(show.disabled, true);
    show.click();
    assert.equal(state.pendingComic, null);
    const result = { html: 'new page' };
    state.pendingComic = result;
    state.generating = false;
    context.renderComicHistory(root);
    assert.equal(show.disabled, false);
    show.click();
    assert.equal(state.pendingComic.historyId, 'old');
    assert.equal(state.historyPreviewPreviousPendingComic, result);
});

test('looking for previous images skips plain messages without losing mixed-case HTML tags', async () => {
    let parses = 0;
    class DOMParser {
        parseFromString() {
            parses++;
            return { querySelectorAll: () => [{ getAttribute: () => '/image.png' }] };
        }
    }
    const { extractImagePathsFromHtml } = await load('comic/artifacts.js', { DOMParser });
    for (let i = 0; i < 5000; i++) {
        extractImagePathsFromHtml('plain text ![image](/example.png)');
        extractImagePathsFromHtml('');
    }
    assert.equal(parses, 0);
    assert.deepEqual(Array.from(extractImagePathsFromHtml('<ImG src="/image.png">')), ['/image.png']);
    assert.equal(parses, 1);
});

test('append skips system and user messages, falls back only for implicit targets', async () => {
    class DOMParser {
        parseFromString(html) {
            return { body: { innerHTML: html }, querySelectorAll: selector => selector === 'img' ? [{ getAttribute: () => '/page.png' }] : [] };
        }
    }
    const { createComicChatGateway } = await load('comic/chat.js', { DOMParser });
    const noop = () => {};
    for (const scenario of ['normal', 'no reply', 'invalid target']) {
        const chat = [{ mes: 'user', is_user: true }, { mes: 'system', is_system: true }];
        if (scenario !== 'no reply') chat.unshift({ mes: 'reply' });
        const state = { pendingComic: { html: '<img src="/page.png">' } };
        const errors = [];
        const gateway = createComicChatGateway({
            state, captureOwner: () => noop, getContext: () => ({ chat, saveChat: noop }),
            getCurrentCharacterName: () => 'Fox', readDraftFromModal: () => ({ insertMode: 'append_last' }),
            eventSource: { emit: noop }, eventTypes: {}, addOneMessage: noop, updateMessageBlock: noop,
            rememberComic: () => ({ id: 'page' }), renderComicHistory: noop, scheduleComicActionRefresh: noop,
            updateFloatingButton: noop, updateSendToChatButton: noop, notifyError: e => errors.push(e), notifyInfo: noop, notifySuccess: noop,
        });
        await gateway.sendPendingComicToChat({ querySelector: () => null }, {
            targetMessageId: scenario === 'invalid target' ? 2 : null,
        });
        assert.equal(chat.length, 3);
        assert.equal(chat.find(message => message.is_system).mes, 'system');
        assert.equal(chat.find(message => message.is_user).mes, 'user');
        assert.equal(errors.length, scenario === 'invalid target' ? 1 : 0);
        if (scenario === 'invalid target') assert.equal(chat[0].mes, 'reply');
        else assert.match(chat[scenario === 'normal' ? 0 : 2].mes, /<img/);
    }
});

test('host save retries never reinsert an image, force a write or duplicate history', async () => {
    class DOMParser {
        parseFromString(html) {
            return { body: { innerHTML: html }, querySelectorAll: selector => selector === 'img' ? [{ getAttribute: () => '/page.png' }] : [] };
        }
    }
    const { createComicChatGateway, isCurrentInsertion } = await load('comic/chat.js', { DOMParser, document: { getElementById: () => null } });
    for (const insertMode of ['new', 'append_last']) {
        const state = { pendingComic: { html: '<img src="/page.png">', draft: { insertMode } } };
        const saves = [], errors = [], history = [], successes = [];
        const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
        const updateSendToChatButton = runInContext(
            '(' + source.match(/function updateSendToChatButton\(root\) \{[\s\S]*?\n\}/)[0] + ')',
            createContext({ state, updateRetryButton() {} }),
        );
        const label = {}, icon = {};
        const button = { classList: { toggle() {} }, querySelector: selector => selector === 'span' ? label : icon };
        const root = { querySelector: selector => selector === '#bbcf-send-to-chat' ? button : null };
        const context = { groupId: insertMode === 'new' ? 1 : null, chat: [{ mes: 'reply' }],
            async saveChat(...args) { saves.push(args); if (saves.length === 1) throw Error('private response'); },
        };
        const noop = () => {};
        const gateway = createComicChatGateway({
            state, captureOwner: () => noop, getContext: () => context, getCurrentCharacterName: () => 'Fox',
            addOneMessage: noop, cleanupRenderedComics: noop, eventSource: { emit: noop }, eventTypes: {},
            notifyError: error => errors.push(error), notifyInfo: assert.fail, notifySuccess: text => successes.push(text),
            readDraftFromModal: () => ({ insertMode }), renderComicHistory: noop,
            rememberComic: (_, html) => { history.push(html); return { id: 'page' }; },
            scheduleComicActionRefresh: noop, updateFloatingButton: noop, updateMessageBlock: noop,
            updateSendToChatButton, saveChat: assert.fail,
        });
        const send = () => gateway.sendPendingComicToChat(root);
        updateSendToChatButton(root);
        assert.equal(label.textContent, 'Отправить в чат');
        assert.equal(button.disabled, false);
        await send();
        assert.equal(label.textContent, 'Повторить сохранение');
        assert.equal(button.disabled, false);
        assert.equal(successes.length, 0);
        await send();
        assert.equal(label.textContent, 'Добавлено в чат');
        assert.equal(button.disabled, true);
        assert.match(icon.className, /fa-check/);
        await send();
        assert.deepEqual(successes, ['Изображение добавлено в чат.']);
        assert.equal(errors.length, 1);
        assert.doesNotMatch(errors[0], /private response/);
        assert.equal(context.chat.length, insertMode === 'new' ? 2 : 1);
        assert.equal(context.chat.at(-1).mes.split('<img').length, 2);
        assert.equal(history.length, 1);
        assert.deepEqual(saves, [[], []]);
        assert.ok(isCurrentInsertion(context.chat, state.pendingComic.insertion));
        context.chat[context.chat.length - 1] = { ...context.chat.at(-1) };
        assert.equal(isCurrentInsertion(context.chat, state.pendingComic.insertion), false);
        await send();
        context.chat.pop();
        await send();
        assert.equal(saves.length, 2);
        state.pendingComic = { html: '<img src="/page.png">', draft: { insertMode } };
        updateSendToChatButton(root);
        assert.equal(label.textContent, 'Отправить в чат');
        assert.equal(button.disabled, false);
        await send();
        assert.equal(label.textContent, 'Добавлено в чат');
        assert.equal(button.disabled, true);
        assert.equal(successes.length, 2);
        assert.equal(saves.length, 3);

        // A history failure after the host save must not offer a redundant save retry.
        state.pendingComic = { html: '<img src="/page.png">', draft: { insertMode } };
        history.push = () => { throw Error('history unavailable'); };
        await send();
        await send();
        assert.equal(saves.length, 4);
        assert.match(errors.at(-1), /историю Кузницы/);
        assert.equal(label.textContent, 'Добавлено в чат');
        assert.equal(button.disabled, true);
    }
});

test('provider and malformed draft errors expose only status and compatibility hints', async () => {
    let status = 503;
    const marker = 'PRIVATE_MARKER';
    const { requestJson } = await load('providers/transport.js', {
        fetch: async () => ({ ok: status === 200, status, text: async () => marker + ' response_format images[].image_url is required' }),
    });
    for (status of [503, 429, 400, 200]) {
        await assert.rejects(requestJson('https://mock.test'), error => {
            assert.doesNotMatch(error.message + JSON.stringify(error), /PRIVATE_MARKER/);
            if (status !== 200) {
                assert.equal(error.apiStatus, status);
                assert.ok(error.message.includes(String(status)));
                assert.equal(error.hints.responseFormat, true);
                assert.equal(error.hints.imageUrlRequired, true);
            }
            return true;
        });
    }
    const { extractJsonObject } = await load('draft/parser.js');
    assert.throws(() => extractJsonObject(marker), error => !error.message.includes(marker));
    assert.equal(extractJsonObject('{"scene":"safe"}').scene, 'safe');
});

test('one frame refreshes only touched chat rows with one shared chat lookup', async () => {
    const frames = [];
    let scans = 0, calls = 0, observe, observed;
    const chat = [{}, {}], checked = [];
    const rows = chat.map((_, id) => ({
        matches: selector => selector === '#chat .mes[mesid]' || selector === '.mes[mesid]',
        querySelectorAll: () => [], getAttribute: () => String(id),
        querySelector: () => ({ querySelector: () => null }),
    }));
    const container = {
        querySelectorAll(selector) { if (selector !== '.mes[mesid]') return []; scans++; return rows; },
        querySelector: () => rows[1], contains: node => rows.includes(node),
    };
    const { createComicActions } = await load('comic/actions.js', {
        document: { getElementById: () => container }, requestAnimationFrame: fn => frames.push(fn),
        MutationObserver: class {
            constructor(fn) { observe = fn; }
            observe(_, opts) { observed = opts; }
        },
    });
    const actions = createComicActions({
        state: {}, getChat: () => { calls++; return chat; },
        canOpenIllustration: (id, array) => { assert.equal(array, chat); checked.push(id); return false; },
    });
    actions.installChatObserver();
    assert.ok(observed.attributeFilter.includes('mesid'));
    actions.scheduleComicActionRefresh(1);
    observe([{ type: 'attributes', target: rows[1] }]);
    actions.scheduleComicActionRefresh(1);
    assert.equal(frames.length, 1);
    frames.shift()();
    assert.deepEqual(checked, [1]);
    assert.equal(scans, 0);
    actions.scheduleComicActionRefresh();
    actions.scheduleComicActionRefresh();
    actions.scheduleComicActionRefresh(1);
    frames.shift()();
    assert.deepEqual(checked, [1, 0, 1]);
    assert.equal(scans, 1);
    assert.equal(calls, 2);

    // Replacing a comic with plain text adds no element for the observer to inspect.
    const text = { closest: selector => selector === '.mes_text' ? text : rows[0] };
    observe([{ type: 'childList', target: text, addedNodes: [{ nodeType: 3 }] }]);
    frames.shift()();
    assert.deepEqual(checked, [1, 0, 1, 0]);
    assert.equal(scans, 1);
});

test('only the top dialog wraps keyboard focus and releases it back to its trigger', async () => {
    let handler, covered = false, closes = 0;
    const document = {
        addEventListener(_, fn) { handler = fn; }, removeEventListener() { handler = null; },
        querySelector: () => null,
    };
    const element = () => ({
        isConnected: true, tabIndex: 0, matches: () => false, closest: () => null,
        getClientRects: () => [1], focus() { document.activeElement = this; },
    });
    const trigger = element(), first = element(), last = element(), hidden = { ...element(), closest: () => ({ inert: true }) };
    const root = { querySelector: () => ({ querySelector: () => first, querySelectorAll: () => [first, last, hidden] }) };
    const { activateDialog } = await load('ui/dialog-focus.js', { document, getComputedStyle: () => ({ visibility: 'visible' }) });
    activateDialog(root, { trigger, covered: () => covered, close: () => { closes++; root.releaseFocus(); } });
    const key = (key, shiftKey = false) => handler({ key, shiftKey, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(document.activeElement, first);
    key('Tab', true);
    assert.equal(document.activeElement, last);
    key('Tab');
    assert.equal(document.activeElement, first);
    covered = true;
    key('Escape');
    assert.equal(closes, 0);
    covered = false;
    key('Escape');
    assert.equal(closes, 1);
    assert.equal(document.activeElement, trigger);
    assert.equal(handler, null);
});

test('batch retry reuses only remaining failed plans and rejects changed inputs', async () => {
    const { capturePanelRetry } = await load('generation/job.js');
    const settings = { apiKey: 'secret', model: 'image', activeImageConnectionProfileId: 'original', references: [{ path: '/a' }] };
    const draft = { scene: 'before', panelCount: 6 };
    const plans = [{ number: 2, prompt: 'two' }, { number: 5, prompt: 'five' }];
    const retry = capturePanelRetry(settings, draft, plans, ['/previous.png']);
    const remaining = new Set([1, 5]);
    const next = retry(settings, draft, remaining);
    assert.equal(next.plans.length, 1);
    assert.equal(next.plans[0], plans[1]);
    assert.deepEqual(next.previousImagePaths, ['/previous.png']);
    assert.equal(retry(settings, draft, new Set()), null);
    assert.equal(retry(settings, { ...draft, scene: 'after' }, remaining), null);
    for (const change of [{ apiKey: 'new' }, { model: 'other' }, { activeImageConnectionProfileId: 'other' }, { references: [] }]) {
        assert.equal(retry({ ...settings, ...change }, draft, remaining), null);
    }
    assert.equal(JSON.stringify({ retry }), '{}');
});

test('layout thumbnails use the panel order, repeat saved ratios and cap the preview at six', async () => {
    const { layoutThumbnail } = await load('presets/view.js');
    const spans = html => Array.from(html.matchAll(/grid-column:span (\d+)/g), match => Number(match[1]));
    assert.deepEqual(spans(layoutThumbnail('cinematic', ['1:1'], 4)), [6, 3, 3, 6]);
    assert.deepEqual(spans(layoutThumbnail('manga', ['1:1'], 6)), [3, 2, 2, 5, 2, 2]);
    assert.deepEqual(spans(layoutThumbnail('grid', ['1:1'], 10)), [1, 1, 1, 1, 1, 1]);
    const saved = layoutThumbnail('saved:custom', ['1:1', '2:3'], 3);
    assert.match(saved, /repeat\(1,1fr\)/);
    assert.match(saved, /1fr 1.5fr 1fr/);
});

async function loadCatalog() {
    const document = { createElement: () => ({ get innerHTML() { return this.textContent.replaceAll('<', '&lt;'); } }) };
    return load('presets/view.js', { document });
}

test('catalog limits long collections, searches across pages and clamps after deletion', async () => {
    const { catalogPage } = await loadCatalog();
    const settings = { savedStyles: [], savedLayouts: Array.from({ length: 34 }, (_, id) => ({
        id: String(id + 1), label: 'Layout ' + id, pattern: ['3:4'], intent: 'Scene ' + id,
    })) };
    const first = catalogPage(settings, 'layout', '', 0);
    assert.equal(first.html.match(/<summary>/g).length, 5);
    assert.doesNotMatch(first.html, /Layout 32/);
    const match = catalogPage(settings, 'layout', ' SCENE 32 ', 0);
    assert.equal(match.total, 1);
    assert.match(match.html, /Layout 32/);
    assert.match(match.html, /data-bbcf-delete-layout="33"/);
    assert.equal(catalogPage(settings, 'style', 'scene 32', 0).total, 0);
    settings.savedLayouts = [];
    assert.equal(catalogPage(settings, 'layout', '', first.pages - 1).current, 0);
});

test('catalog keeps user labels, descriptions and ids out of markup', async () => {
    const { catalogPage } = await loadCatalog();
    const savedStyles = [{ id: 'a"b', label: '<b>Title</b>', prompt: '<img>' }];
    const { html } = catalogPage({ savedStyles }, 'style', 'Title', 0);
    assert.match(html, /data-bbcf-delete-style="a&quot;b"/);
    assert.doesNotMatch(html, /<b>|<img>/);
});

test('connection tabs share one copy of each field and keep instructions outside the provider panels', async () => {
    const document = { createElement: () => ({ get innerHTML() { return this.textContent; } }) };
    const { renderSettingsHtml } = await load('ui/settings-view.js', { document });
    const { DEFAULT_SETTINGS } = await load('settings/defaults.js');
    const html = renderSettingsHtml(DEFAULT_SETTINGS);
    const connections = html.slice(html.indexOf('id="bbcf-image-settings"'), html.indexOf('id="bbcf-draft-settings"'));
    const instructions = html.slice(html.indexOf('id="bbcf-draft-settings"'), html.indexOf('id="bbcf-reference-settings"'));
    for (const id of ['api-key', 'model', 'image-connection-profile', 'draft-api-key', 'draft-model',
        'draft-tavern-profile', 'draft-connection-profile', 'test-api', 'test-draft-api']) {
        assert.ok(connections.includes('id="bbcf-' + id + '"'), id);
    }
    for (const id of ['context-messages', 'illustration-prompt', 'draft-prompt', 'draft-temperature']) {
        assert.ok(instructions.includes('id="bbcf-' + id + '"'), id);
    }
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    assert.match(connections, /id="bbcf-drafts-tab"[^>]*hidden/);
    assert.match(connections, /id="bbcf-image-manage"[^>]*hidden/);
});

test('collapsed comic size distinguishes exact proxy dimensions from dynamic panel ratios', async () => {
    const { comicSizeLabel } = await load('ui/settings-dashboard.js');
    const settings = { apiType: 'openai-images', openaiImageMode: 'compatible', openaiSize: '832x1216' };
    assert.equal(comicSizeLabel(settings), '832×1216');
    settings.openaiSize = 'auto';
    assert.equal(comicSizeLabel(settings), 'Авто');
    Object.assign(settings, { openaiImageMode: 'gpt-image-2', imageAspectRatio: 'auto', imageSize: '2K' });
    assert.equal(comicSizeLabel(settings), '2K · По макету');
    settings.openaiCustomSize = '1536x1024';
    assert.equal(comicSizeLabel(settings), '1536×1024');
    settings.openaiCustomSize = 'invalid';
    assert.equal(comicSizeLabel(settings), 'Проверь размер');
});

test('settings navigation scrolls both ways, keeps focus and respects reduced motion', async () => {
    for (const reduced of [false, true]) {
        const { bindSettingsNavigation } = await load('ui/settings-dashboard.js', {
            window: { matchMedia: () => ({ matches: reduced }) },
            setTimeout: () => 1,
        });
        const actions = [];
        const target = id => ({
            focus(options) { assert.ok(options.preventScroll); actions.push(id); },
            scrollIntoView(options) { actions.push(options.behavior); },
        });
        const card = { ...target('card'), dataset: { bbcfOpenSettings: 'page' }, setAttribute() {}, addEventListener() {} };
        const section = {
            dataset: {}, querySelector: () => target('heading'),
            classList: { toggle(_, active) { section.returning = active; } },
            addEventListener(_, handler) { this.toggle = handler; },
        };
        bindSettingsNavigation({ querySelectorAll: () => [card], querySelector: () => section });
        for (const value of ['true', 'false']) {
            section.dataset.bbcfExpanded = value;
            section.toggle({ target: section });
            assert.equal(section.inert, value === 'false');
        }
        const behavior = reduced ? 'instant' : 'smooth';
        assert.deepEqual(actions, ['heading', behavior, 'card', behavior]);
        assert.equal(section.returning, !reduced);
    }
});

test('previous chat files respect the job provider on generation and both panel retry paths', async () => {
    const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const { previousImageLimit } = await load('providers/image-options.js');
    const context = createContext({
        previousImageLimit, SillyTavern: { getContext: () => ({ chat: ['/old', '/recent'] }) },
        extractImagePathsFromMessage: path => [path],
    });
    runInContext(source.slice(source.indexOf('function getRecentChatImagePaths('), source.indexOf('function extractImagePathsFromMessage(')), context);
    const settings = { apiType: 'openai-images', previousImageCount: 1 };
    assert.deepEqual(Array.from(context.getRecentChatImagePaths(settings)), []);
    settings.apiType = 'gemini';
    assert.deepEqual(Array.from(context.getRecentChatImagePaths(settings)), ['/recent']);
    assert.deepEqual(Array.from(context.getRecentChatImagePaths(settings, 0)), ['/old']);
    settings.previousImageCount = 0;
    assert.deepEqual(Array.from(context.getRecentChatImagePaths(settings)), []);
    assert.equal(source.match(/getRecentChatImagePaths\(job.settings\)/g)?.length, 2);
});

test('long context keeps the newest complete messages in order and respects the source boundary', async () => {
    const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const { clampInt } = await load('core/numbers.js');
    const { illustrationMessages } = await load('draft/illustration.js');
    const chat = Array.from({ length: 6 }, (_, index) => ({ name: 'Actor', mes: 'M' + index + ' ' + 'z'.repeat(1170) }));
    const context = createContext({ SillyTavern: { getContext: () => ({ chat }) }, stripHtml: text => text,
        getSettings: () => ({ contextMessages: 4 }), clampInt, illustrationMessages });
    runInContext(source.slice(source.indexOf('function collectRecentChat('), source.indexOf('function getCurrentCharacterName(')), context);
    for (const art of [false, true]) {
        const collect = (count, end) => context.collectRecentChat(count, end, art);
        assert.equal(collect(0), '');
        assert.equal(collect(6), collect(4));
        assert.deepEqual(collect(20).match(/M\d/g), ['M2', 'M3', 'M4', 'M5']);
        assert.doesNotMatch(collect(6, 5), /M5/);
        assert.ok(collect(6).length <= 5000);
    }
});

test('image preview counts attached references and context without printing credentials or addresses', async () => {
    const { describeImageRequest } = await load('providers/view.js');
    const profile = { id: 'a', label: 'My preset', model: 'Art', apiType: 'openai-images', endpoint: 'https://private.test', apiKey: 'PRIVATE_KEY' };
    const settings = { ...profile, imageConnectionProfiles: [profile], activeImageConnectionProfileId: 'a',
        references: [{ enabled: true, path: '/one' }, { enabled: false, path: '/off' }],
        styleReferences: [{ enabled: true, path: '/two' }, { enabled: true, description: 'text only' }],
        wardrobeEnabled: true, wardrobeSendImages: true, wardrobeAssignments: { char: { full: 'coat' } },
        wardrobeItems: [{ id: 'coat', path: '/coat' }], contextMessages: 8, injectChatContextToImagePrompt: true };
    const summary = describeImageRequest(settings, 2);
    assert.match(summary, /My preset.*Art/);
    assert.match(summary, /референсов: 3.*Контекст: 2/);
    assert.doesNotMatch(summary, /private.test|PRIVATE_KEY|\/coat/);
    settings.wardrobeSendImages = settings.injectChatContextToImagePrompt = false;
    profile.label = profile.endpoint;
    assert.match(describeImageRequest(settings, 2), /референсов: 2.*Без текста чата/);
    assert.doesNotMatch(describeImageRequest(settings, 2), /private.test/);
});

test('null wardrobe slot is read as empty without overwriting the stored profile or its neighbor', async () => {
    const { hydrateScopedSettings } = await load('settings/profiles.js');
    const profile = { char: null, user: { mode: 'parts', top: 'shirt' } };
    const settings = { wardrobeProfiles: { A: structuredClone(profile) } };
    hydrateScopedSettings(settings, 'A');
    assert.equal(settings.wardrobeAssignments.char.full, '');
    assert.equal(settings.wardrobeAssignments.user.top, 'shirt');
    assert.deepEqual(settings.wardrobeProfiles.A, profile);
});

test('preview and prompt count only selected files including active wardrobe photos', async () => {
    const { selectedReferenceCount, describeImageRequest } = await load('providers/view.js');
    const settings = {
        apiType: 'openai-images', imageConnectionProfiles: [], references: [], styleReferences: [],
        wardrobeEnabled: true, wardrobeSendImages: true, wardrobeAssignments: { char: { full: 'coat' } },
        wardrobeItems: [{ id: 'coat', path: '/coat.png' }],
    };
    for (const [send, expected] of [[true, 1], [false, 0]]) {
        settings.wardrobeSendImages = send;
        assert.equal(selectedReferenceCount(settings), expected);
        assert.ok(describeImageRequest(settings, 0).includes('Выбрано референсов: ' + expected));
    }
    settings.wardrobeSendImages = true;
    settings.wardrobeEnabled = false;
    settings.styleReferences = [{ enabled: true, path: 'a.png' }, { enabled: false, path: 'b.png' }];
    settings.references = [{ enabled: true, description: 'text only' }];
    assert.equal(selectedReferenceCount(settings), 1);
});

test('illustration copies validate the saved binding before writing and retain the working profile', async () => {
    const { editor, settings, form, elements, document } = await illustrationEditorHarness(() => {});
    const { bindRecipes } = await load('ui/recipe.js', { document });
    for (const id of ['[data-binding]', '[data-destination]']) {
        Object.defineProperty(form.querySelector(id), 'innerHTML', Object.getOwnPropertyDescriptor(elements.presetId, 'innerHTML'));
    }
    const picker = elements.presetId;
    picker.form = form;
    const comic = { form: { querySelector: () => ({}) } };
    bindRecipes({ querySelector: id => id === '#bbcf-art-preset' ? picker : comic, artEditor: editor },
        { getSettings: () => settings, refresh() {} });
    const compatible = { id: 'temporary', label: 'Temporary', apiType: 'openai-images', openaiImageMode: 'compatible' };
    const bound = { ...compatible, id: 'saved', label: 'Saved', openaiImageMode: 'gpt-image' };
    Object.assign(settings, compatible, { imageConnectionProfiles: [compatible, bound] });
    editor.load();
    const binding = form.querySelector('[data-binding]');
    const destination = form.querySelector('[data-destination]');
    binding.value = bound.id;
    binding.onchange();
    destination.value = compatible.id;
    destination.onchange();
    elements.aspectRatio.value = '13:19';
    form.querySelector('#bbcf-art-name').value = 'Copy';
    const save = form.querySelector('#bbcf-art-save');
    save.click();
    assert.equal(settings.illustrationPresets.length, 0);
    assert.equal(elements.aspectRatio.value, '13:19');
    assert.match(form.querySelector('#bbcf-art-feedback').textContent, /Размер/);
    elements.aspectRatio.value = '2:3';
    save.click();
    assert.equal(settings.illustrationPresets[0].imageProfileId, 'saved');
    assert.equal(form.imageSettings(settings).activeImageConnectionProfileId, 'temporary');
});

test('open comic prompt follows edits and individual copy recomputes before debounce', async () => {
    const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const handlers = {};
    let text = 'initial', rendered, copied, pending;
    const root = { isConnected: true, dataset: { kind: 'comic' }, bbcfFinalPromptItems: [{ text }],
        querySelector: id => ({ addEventListener(type, fn) { handlers[id] = fn; } }) };
    const context = createContext({
        updateFinalPromptCopyAllVisibility() {}, isDisclosureExpanded: () => true,
        setTimeout(fn) { pending = fn; }, clearTimeout() {},
        renderFinalPromptPreview() { rendered = text; return [{ label: 'Panel', text }]; },
        copyText(value) { copied = value; },
    });
    runInContext(source.slice(source.indexOf('function bindFinalPromptPreview('), source.indexOf('function updateFinalPromptCopyAllVisibility(')), context);
    context.bindFinalPromptPreview(root);
    text = 'after preset';
    root.schedulePromptPreview();
    await handlers['#bbcf-final-prompt-list']({ target: { closest: () => ({ getAttribute: () => '0' }) } });
    assert.equal(copied, text);
    text = 'after typing';
    root.schedulePromptPreview();
    pending();
    assert.equal(rendered, text);
    root.schedulePromptPreview();
    root.isConnected = false;
    text = 'closed';
    pending();
    assert.equal(rendered, 'after typing');
});

test('normalization preserves all comic presets, layouts and connection profiles beyond 40', async () => {
    const { normalizeBaseSettings } = await load('settings/normalize.js');
    const keys = ['draftPromptPresets', 'savedLayouts', 'imageConnectionProfiles', 'draftConnectionProfiles'];
    for (const length of [39, 40, 41, 65]) {
        const ids = Array.from({ length }, (_, i) => 'p' + i);
        const settings = { activeImageConnectionProfileId: ids.at(-1), activeDraftPromptPresetId: ids.at(-1) };
        for (const key of keys) settings[key] = ids.map(id => ({ id, label: id, pattern: ['1:1'] }));
        normalizeBaseSettings(settings);
        const reopened = JSON.parse(JSON.stringify(settings));
        normalizeBaseSettings(reopened);
        for (const key of keys) assert.deepEqual(Array.from(reopened[key], item => item.id), ids, key);
        assert.equal(reopened.activeImageConnectionProfileId, ids.at(-1));
        assert.equal(reopened.activeDraftPromptPresetId, ids.at(-1));
    }
});

test('chat restore routes to its own profile and drops one-time overrides even for the same preset', async () => {
    const document = { createElement: () => ({ get innerHTML() { return this.textContent; } }) };
    const { bindRecipes } = await load('ui/recipe.js', { document });
    const controls = new Map();
    const form = { querySelector(selector) {
        if (!controls.has(selector)) controls.set(selector, {
            set innerHTML(html) { this.value = html.match(/value="([^"]*)" selected/)?.[1] ?? ''; },
        });
        return controls.get(selector);
    } };
    const picker = { form, value: 'a' };
    const root = { querySelector: id => id === '#bbcf-draft-preset' ? picker : { form: { querySelector: () => ({}) } } };
    const settings = {
        model: 'general',
        imageConnectionProfiles: ['one', 'two'].map(id => ({ id, label: id, model: id })),
        draftPromptPresets: [{ id: 'a', imageProfileId: 'one' }, { id: 'b', imageProfileId: 'two' }],
    };
    bindRecipes(root, { refresh() {} });
    for (const [id, model] of [['a', 'one'], ['b', 'two'], ['a', 'one'], ['', 'general']]) {
        picker.value = id;
        form.syncRecipe(settings, true);
        assert.equal(form.imageSettings(settings).model, model);
    }
    const quick = form.querySelector('[data-destination]');
    quick.value = 'two';
    quick.onchange();
    form.recipeSaved(settings);
    assert.equal(form.imageSettings(settings).model, 'two');
    form.syncRecipe(settings, true);
    assert.equal(form.imageSettings(settings).model, 'general');
});

test('Forge preset badges distinguish text, strict tags and legacy hybrid formats', async () => {
    const { updateFormatBadge } = await load('ui/recipe.js');
    const badge = {};
    for (const [value, icon, label] of [
        ['text', 'fa-file-lines', 'Текстовый промпт'],
        ['tags', 'fa-tags', 'Danbooru'],
        ['danbooru', 'fa-puzzle-piece', 'Гибридный промпт'],
        ['unknown', 'fa-file-lines', 'Текстовый промпт'],
    ]) {
        updateFormatBadge(badge, value);
        assert.ok(badge.innerHTML.includes(icon));
        assert.ok(badge.innerHTML.includes(label));
        assert.ok(badge.className.endsWith(value === 'unknown' ? 'text' : value));
    }
});

test('both image toolbars use a non-submit stop button and lock it until cancellation finishes', async () => {
    const document = { createElement: () => ({
        classList: { toggle(_, hidden) { this.hidden = hidden; } },
        addEventListener(_, handler) { this.click = handler; },
        querySelector() { return this; },
    }) };
    const { bindGenerationButtons } = await load('ui/forge-view.js', { document });
    const forms = ['comic', 'illustration'].map(() => {
        const submit = document.createElement();
        submit.after = stop => { submit.stop = stop; };
        return submit;
    });
    let calls = 0;
    const update = bindGenerationButtons({
        querySelectorAll: () => forms.map(submit => ({ querySelector: () => submit })),
    }, () => calls++);
    for (const submit of forms) {
        update(true, false);
        assert.equal(submit.classList.hidden, true);
        assert.equal(submit.stop.classList.hidden, false);
        assert.equal(submit.stop.type, 'button');
        assert.equal(submit.stop.textContent, 'Отменить генерацию');
        submit.stop.click();
        update(true, true);
        assert.equal(submit.stop.disabled, true);
        assert.equal(submit.stop.textContent, 'Отменяем…');
        update(false, false);
        assert.equal(submit.classList.hidden, false);
        assert.equal(submit.stop.classList.hidden, true);
    }
    assert.equal(calls, 2);
});

test('cancelled panel queues preserve saved images in plan order without completing the job', async () => {
    const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    const context = createContext({
        ...await load('generation/progress.js'), ...await load('providers/transport.js'),
        DEFAULT_SETTINGS: {}, MAX_CONCURRENCY: 4, clampInt: () => 1,
        startElapsedProgress: () => () => {}, saveImageToFile: async () => '/ready.png',
    });
    runInContext(source.slice(source.indexOf('async function generatePanels('), source.indexOf('async function generateSingleImageComic(')), context);
    for (const numbers of [[1, 2, 3], [2, 4, 5]]) {
        const controller = new AbortController();
        const calls = [];
        let partial;
        const job = {
            settings: {}, checkOwner() {},
            async generatePanelImage(panel) {
                calls.push(panel.number);
                if (calls.length === 2) controller.abort();
                return 'image';
            },
        };
        await assert.rejects(context.generatePanels(numbers.map(number => ({ number })), {
            signal: controller.signal, job, onInterrupted: panels => { partial = panels; },
        }, []), { name: 'AbortError' });
        assert.deepEqual(calls, numbers.slice(0, 2));
        assert.deepEqual(partial.map(panel => panel.number), numbers);
        assert.equal(partial[0].imagePath, '/ready.png');
        assert.ok(partial.slice(1).every(panel => !panel.imagePath && panel.error === 'Отменено'));
    }
});

test('restoring an empty comic preview rebuilds the plan without replacing an existing page', async () => {
    const { createComicPreviewController } = await load('comic/preview.js');
    const state = {};
    const preview = { querySelectorAll: () => [] };
    const root = {
        dataset: { kind: 'comic' },
        querySelector: selector => selector === '#bbcf-preview-content' ? preview : null,
        refreshRecipe() {
            assert.match(preview.innerHTML, /data-page-plan/);
            preview.innerHTML = '<i></i>';
        },
    };
    const { restoreCurrentPreview } = createComicPreviewController({
        state, updateSendToChatButton() {}, updateFloatingButton() {}, bindComicActions() {},
    });
    restoreCurrentPreview(root);
    assert.equal(preview.innerHTML, '<i></i>');
    state.pendingComic = { draft: { generationMode: 'single' }, html: '<img>' };
    restoreCurrentPreview(root);
    assert.equal(preview.innerHTML, '<img>');
});
