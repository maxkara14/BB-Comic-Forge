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
