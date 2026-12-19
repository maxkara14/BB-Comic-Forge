import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, SourceTextModule } from 'node:vm';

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

test('browsing another message leaves the saved illustration untouched until edited', async () => {
    const document = { createElement: () => ({
        set innerHTML(value) { this.content = { textContent: value }; },
        get innerHTML() { return this.textContent; },
    }) };
    const { createIllustrationEditor } = await load('ui/illustration.js', { document });
    const chat = [{ name: 'Fox', mes: 'zero' }, { name: 'Fox', mes: 'one' }];
    const saved = { sourceId: 1, sourceKey: '1:Fox\none', scene: 'one scene' };
    const settings = { illustrationDrafts: { A: saved }, references: [], styleReferences: [], savedStyles: [] };
    const elements = ['scene', 'instruction', 'aspectRatio', 'stylePreset'].map(name => ({ name }));
    for (const element of elements) elements[element.name] = element;
    const control = { addEventListener() {} };
    const form = { elements, querySelector: () => control, addEventListener() {} };
    const editor = createIllustrationEditor({ querySelector: () => form }, {
        getSettings: () => settings, getChat: () => chat, getScope: () => 'A', hashText: text => text, saveSettings: assert.fail,
    });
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

test('host save retries never reinsert an image, force a write or duplicate history', async () => {
    class DOMParser {
        parseFromString(html) {
            return { body: { innerHTML: html }, querySelectorAll: selector => selector === 'img' ? [{ getAttribute: () => '/page.png' }] : [] };
        }
    }
    const { createComicChatGateway, isCurrentInsertion } = await load('comic/chat.js', { DOMParser, document: { getElementById: () => null } });
    for (const insertMode of ['new', 'append_last']) {
        const state = { pendingComic: { html: '<img src="/page.png">', draft: { insertMode } } };
        const saves = [], errors = [], history = [];
        const context = { groupId: insertMode === 'new' ? 1 : null, chat: [{ mes: 'reply' }],
            async saveChat(...args) { saves.push(args); if (saves.length === 1) throw Error('private response'); },
        };
        const noop = () => {};
        const gateway = createComicChatGateway({
            state, captureOwner: () => noop, getContext: () => context, getCurrentCharacterName: () => 'Fox',
            addOneMessage: noop, cleanupRenderedComics: noop, eventSource: { emit: noop }, eventTypes: {},
            notifyError: error => errors.push(error), notifyInfo: noop, notifySuccess: assert.fail,
            readDraftFromModal: () => ({ insertMode }), renderComicHistory: noop,
            rememberComic: (_, html) => { history.push(html); return { id: 'page' }; },
            scheduleComicActionRefresh: noop, updateFloatingButton: noop, updateMessageBlock: noop,
            updateSendToChatButton: noop, saveChat: assert.fail,
        });
        const send = () => gateway.sendPendingComicToChat({ querySelector: () => null });
        await send();
        await send();
        await send();
        assert.equal(errors.length, 1);
        assert.doesNotMatch(errors[0], /private response/);
        assert.equal(context.chat.length, insertMode === 'new' ? 2 : 1);
        assert.equal(context.chat.at(-1).mes.split('<img').length, 2);
        assert.equal(history.length, 1);
        assert.deepEqual(saves, [[], [], []]);
        assert.ok(isCurrentInsertion(context.chat, state.pendingComic.insertion));
        context.chat[context.chat.length - 1] = { ...context.chat.at(-1) };
        assert.equal(isCurrentInsertion(context.chat, state.pendingComic.insertion), false);
        await send();
        context.chat.pop();
        await send();
        assert.equal(saves.length, 3);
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
