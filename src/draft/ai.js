import { DRAFT_SYNC_SELECTORS, MAX_PANELS } from '../core/constants.js';
import { clampInt } from '../core/numbers.js';
import {
    normalizeBubblePosition,
    normalizeBubbleType,
    normalizeInsertPosition,
    normalizeInsertType,
} from '../comic/syntax.js';
import { extractJsonObject } from './parser.js';
import { buildIllustrationDraftPrompt } from './illustration.js';
import { comicDraftPrompt } from './prompts.js';
import {
    draftApiHeaders,
    draftGeminiApiHeaders,
    normalizeGeminiGenerateUrl,
    normalizeOpenAiBase,
    resolveDraftApiKey,
} from '../providers/request.js';
import { extractTextFromChatResult, extractTextFromGeminiResult } from '../providers/responses.js';
import { apiErrorHints, createCancellationError, isAbortError, throwIfAborted } from '../providers/transport.js';

export function createAiDraftController(dependencies) {
    const {
        ConnectionManagerRequestService,
        collectRecentChat,
        fetchJson,
        getContext,
        getSettings,
        getSavedDraftProfileKey,
        readDraftFromModal,
        getSupportedTavernDraftProfiles,
        notifyError,
        notifySuccess,
        refreshForgeWorkflowSummary,
        saveDraftFromModal,
        substituteParams,
    } = dependencies;

    async function fillDraftFromAi(root, { throwErrors = false, signal = null, instruction = '', target = null, autoDefaults = null } = {}) {
        const revision = String(instruction).trim();
        const original = readDraftFromModal(root);
        const api = getSettings().draftConnectionMode;
        const scope = getSavedDraftProfileKey();
        const chat = getContext().chat;
        // The actions controller owns the assembly button so it remains available for cancellation.
        const button = revision ? root.querySelector('#bbcf-draft-revise-apply') : null;
        const previousHtml = button?.innerHTML;
        if (button) {
            button.disabled = true;
            button.innerHTML = revision ? '<i class="fa-solid fa-spinner fa-spin"></i> Корректировка...' : '<i class="fa-solid fa-spinner fa-spin"></i> Черновик...';
        }
        try {
            throwIfAborted(signal);
            const prompt = buildDraftPrompt(root, autoDefaults) + (revision ? `\n\nRevise the current comic draft according to the user's request below. Use the chat context to select the requested moment, including a later part of the same message if requested. Preserve unaffected details and character continuity. Return the COMPLETE updated draft in the original JSON schema, not a patch. Use empty arrays for removed bubbles, inserts or SFX. The current editor fields below contain plain text and pipe-separated lines. Do not generate an image.\n\nCurrent draft:\n${JSON.stringify({ ...original, tagBundle: undefined, panelTags: undefined })}\n\nUser revision request:\n${revision}` : '');
            const raw = await runCancellableDraftPrompt(prompt, signal, { isolated: getSettings().contextMessages === 0 });
            throwIfAborted(signal);
            if (target && !target(getContext())) throw createCancellationError();
            let draft;
            try {
                draft = extractJsonObject(raw);
            } catch {
                throw new Error('Модель вернула неполный черновик или некорректный JSON. Прежний черновик сохранён.');
            }
            const count = (autoDefaults ?? original).panelCount;
            if (Array.isArray(draft.panel_notes) && draft.panel_notes.length !== count) {
                throw new Error(`Ожидалось описаний панелей: ${count}, получено: ${draft.panel_notes.length}. Прежний черновик сохранён.`);
            }
            if (!isCompleteDraft(draft)) {
                throw new Error(revision
                    ? 'Модель вернула неполную корректировку. Прежний черновик сохранён.'
                    : 'Модель вернула неполный черновик. Прежний черновик сохранён. Попробуйте собрать заново.');
            }
            for (const item of [...draft.bubbles, ...draft.inserts, ...draft.sfx]) {
                if (item.panel === undefined) continue;
                const number = Number(item.panel);
                if (!['number', 'string'].includes(typeof item.panel) || !Number.isInteger(number) || number < 1 || number > count) {
                    throw new Error(`У реплики, вставки или звука неверный номер панели. Ожидается от 1 до ${count}. Прежний черновик сохранён.`);
                }
            }
            if (!root.isConnected || scope !== getSavedDraftProfileKey() || chat !== getContext().chat) throw createCancellationError();
            if (JSON.stringify(readDraftFromModal(root)) !== JSON.stringify(original)) throw new Error('Черновик изменён во время запроса. Ответ не применён; ваши правки сохранены.');
            const fields = getAiDraftFields(draft);

            if (autoDefaults) return { ...autoDefaults, ...fields };
            const selectors = { ...DRAFT_SYNC_SELECTORS, title: '#bbcf-draft-title', scene: '#bbcf-draft-scene', panelTags: '#bbcf-draft-panel-tags' };
            for (const [field, value] of Object.entries(fields)) setValue(root, selectors[field], value);
            saveDraftFromModal(root);
            refreshForgeWorkflowSummary(root);
            notifySuccess(revision ? 'Черновик скорректирован. Изображение можно сгенерировать отдельно.' : 'Черновик комикса собран.');
            return true;
        } catch (error) {
            if (!signal?.aborted && !isAbortError(error)) dependencies.onDraftError?.(root, api, autoDefaults?.panelCount ?? original.panelCount, error);
            if (throwErrors) throw error;
            if (isAbortError(error)) {
                console.info('[BB Comic Forge] draft generation cancelled');
            } else {
                console.error('[BB Comic Forge] draft generation failed', { apiStatus: error?.apiStatus });
                notifyError(error?.message || String(error));
            }
            return false;
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = previousHtml;
            }
        }
    }

    async function describeIllustration(draft, source, signal) {
        const recentChat = draft.sourceMode === 'manual' ? '' : collectRecentChat(getSettings().contextMessages, source?.id, true);
        if (!source && !recentChat && !draft.instruction?.trim() && !draft.scene?.trim()) {
            throw new Error('Опиши кадр или выбери сообщение.');
        }
        const prompt = buildIllustrationDraftPrompt(draft, source, {
            recentChat,
            userPersona: resolveMacroText('{{persona}}'),
            characterContext: buildCharacterMacroContext(),
        });
        const raw = await runCancellableDraftPrompt(prompt, signal, { isolated: true });
        throwIfAborted(signal);
        let result;
        try {
            result = extractJsonObject(raw);
        } catch {
            throw new Error('AI вернул некорректный ответ. Попробуй собрать описание ещё раз.');
        }
        if (typeof result?.scene !== 'string' || !result.scene.trim()) {
            throw new Error('AI не вернул описание кадра. Попробуй ещё раз или заполни его вручную.');
        }
        const dialogue = draft.dialogue === 'ai';
        const fields = { scene: result.scene.trim() };
        const characterLock = readCharacterLock(result);
        if (characterLock) fields.characterLock = characterLock;
        if (dialogue) {
            if (!Array.isArray(result.bubbles) || result.bubbles.some(item => typeof item?.text !== 'string')) {
                throw new Error('AI вернул неверный формат реплик. Черновик сохранён без изменений.');
            }
            fields.bubbles = getAiDraftFields({ bubbles: result.bubbles.map(item => ({ ...item, panel: 1 })) }).bubbles;
        }
        return fields;
    }

    function isCompleteDraft(draft) {
        if (typeof draft.scene !== 'string' || !draft.scene.trim()) return false;
        if (Object.hasOwn(draft, 'title') && typeof draft.title !== 'string') return false;
        if (!Array.isArray(draft.panel_notes) || !draft.panel_notes.length || draft.panel_notes.length > MAX_PANELS) return false;
        if (draft.panel_notes.some(note => typeof note !== 'string' || !note.trim())) return false;
        return ['bubbles', 'inserts', 'sfx'].every(key => Array.isArray(draft[key])
            && draft[key].every(item => item && typeof item === 'object' && typeof item.text === 'string'));
    }

    async function runCancellableDraftPrompt(prompt, signal, options) {
        if (!signal) return runDraftPrompt(prompt, signal, options);
        throwIfAborted(signal);
        let cancel;
        const aborted = new Promise((_resolve, reject) => { cancel = () => reject(createCancellationError()); });
        signal.addEventListener('abort', cancel, { once: true });
        try { return await Promise.race([runDraftPrompt(prompt, signal, options), aborted]); }
        finally { signal.removeEventListener('abort', cancel); }
    }

    function buildDraftPrompt(root, autoDefaults) {
        const settings = getSettings();
        const recentChat = collectRecentChat(settings.contextMessages);
        const panelCount = autoDefaults?.panelCount ?? clampInt(valueOf(root, '#bbcf-draft-count'), 1, MAX_PANELS, settings.panelCount);
        const characterLock = autoDefaults?.characterLock ?? root.querySelector('#bbcf-draft-lock')?.value ?? settings.characterLock ?? '';
        const userPersona = resolveMacroText('{{persona}}') || 'No user persona description is available.';
        const characterContext = buildCharacterMacroContext() || 'No character card context is available.';
        const values = {
            recent_chat: recentChat || 'No recent chat context is available.',
            character_lock: characterLock || 'No character lock was provided.',
            user_persona: userPersona,
            character_context: characterContext,
            panel_count: String(panelCount),
        };
        return comicDraftPrompt(settings, autoDefaults ? '' : valueOf(root, '#bbcf-draft-preset'))
            .replace('- Visual descriptions may be in English for better image generation.', '- Write scene, character_lock, panel_notes and visual descriptions in English.')
            .replace(/\{\{([a-z_]+)\}\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] : token);
    }

    function buildCharacterMacroContext() {
        const lines = [
            ['Name', resolveMacroText('{{char}}')],
            ['Description', resolveMacroText('{{description}}')],
            ['Personality', resolveMacroText('{{personality}}')],
            ['Scenario', resolveMacroText('{{scenario}}')],
        ];
        return lines
            .filter(([, value]) => value)
            .map(([label, value]) => `${label}: ${value}`)
            .join('\n');
    }

    function resolveMacroText(text) {
        try {
            const result = substituteParams(String(text || ''));
            const resolved = String(result || '').replace(/\r/g, '').trim();
            return /\{\{[^}]+\}\}/.test(resolved) ? '' : resolved;
        } catch (error) {
            console.warn('[BB Comic Forge] macro substitution failed');
            return '';
        }
    }

    async function runDraftPrompt(prompt, signal = null, { isolated = false } = {}) {
        const settings = getSettings();
        if (settings.draftConnectionMode === 'openai-chat') return runOpenAiDraftPrompt(prompt, settings, signal);
        if (settings.draftConnectionMode === 'gemini') return runGeminiDraftPrompt(prompt, settings, signal);
        if (settings.draftTavernProfileId) return runTavernProfileDraftPrompt(prompt, settings, signal);
        throwIfAborted(signal);
        // Quiet prompts include the live chat, even messages after the selected moment.
        if (isolated && typeof getContext().generateRaw !== 'function') {
            throw new Error('Для выбранного источника нужен generateRaw. Выбери отдельное подключение AI-черновика или профиль SillyTavern.');
        }
        try {
            const result = isolated
                ? await getContext().generateRaw({ prompt, trimNames: false })
                : await runQuietPrompt(prompt);
            throwIfAborted(signal);
            return result;
        } catch (error) {
            if (isAbortError(error) || signal?.aborted) throw createCancellationError();
            throw new Error('SillyTavern не смог получить черновик. Проверь подключение модели.');
        }
    }

    async function runTavernProfileDraftPrompt(prompt, settings, signal = null) {
        const profileId = String(settings.draftTavernProfileId || '').trim();
        const profile = getSupportedTavernDraftProfiles().find(item => item.id === profileId);
        if (!profile) throw new Error('Профиль SillyTavern для черновика не найден или не поддерживается Connection Manager.');

        try {
            throwIfAborted(signal);
            const response = await ConnectionManagerRequestService.sendRequest(
                profile.id,
                [
                    { role: 'system', content: 'Return only valid JSON. No markdown. No commentary.' },
                    { role: 'user', content: prompt },
                ],
                // Leave max_tokens unset; reasoning models can spend tokens before producing content.
                undefined,
                { stream: false, signal, extractData: true, includePreset: true, includeInstruct: true },
                { temperature: settings.draftTemperature },
            );
            throwIfAborted(signal);
            const text = typeof response === 'string' ? response : response?.content;
            if (!text) throw new Error('Профиль SillyTavern не вернул текст черновика.');
            return text;
        } catch (error) {
            if (isAbortError(error) || isAbortError(error?.cause)) throw createCancellationError();
            throw new Error('Не удалось получить черновик через выбранный профиль SillyTavern.');
        }
    }

    async function runOpenAiDraftPrompt(prompt, settings, signal = null) {
        const endpoint = settings.draftEndpoint || settings.endpoint;
        const apiKey = resolveDraftApiKey(settings);
        const model = settings.draftModel || (settings.draftEndpoint || settings.draftApiKey ? '' : settings.model);
        if (!endpoint) throw new Error('Endpoint черновика не настроен.');
        if (!apiKey) throw new Error('API key черновика не настроен.');
        if (!model) throw new Error('Модель черновика не настроена.');
        const body = {
            model,
            messages: [
                { role: 'system', content: 'Return only valid JSON. No markdown. No commentary.' },
                { role: 'user', content: prompt },
            ],
            temperature: settings.draftTemperature,
            response_format: { type: 'json_object' },
            stream: false,
        };
        let result;
        try {
            result = await fetchJson(`${normalizeOpenAiBase(endpoint)}/chat/completions`, {
                method: 'POST',
                headers: draftApiHeaders(apiKey),
                body: JSON.stringify(body),
                signal,
            });
        } catch (error) {
            if (!apiErrorHints(error).responseFormat) throw error;
            const fallbackBody = { ...body };
            delete fallbackBody.response_format;
            result = await fetchJson(`${normalizeOpenAiBase(endpoint)}/chat/completions`, {
                method: 'POST',
                headers: draftApiHeaders(apiKey),
                body: JSON.stringify(fallbackBody),
                signal,
            });
        }
        const text = extractTextFromChatResult(result);
        if (!text) throw new Error('API черновика не вернул текст.');
        return text;
    }

    async function runGeminiDraftPrompt(prompt, settings, signal = null) {
        const endpoint = settings.draftEndpoint || settings.endpoint;
        const apiKey = resolveDraftApiKey(settings);
        const model = settings.draftModel || 'gemini-2.5-flash';
        if (!endpoint) throw new Error('Endpoint черновика не настроен.');
        if (!apiKey) throw new Error('API key черновика не настроен.');
        const result = await fetchJson(normalizeGeminiGenerateUrl(endpoint, model), {
            method: 'POST',
            headers: draftGeminiApiHeaders(endpoint, apiKey),
            signal,
            body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: `${prompt}\n\nReturn only valid JSON. No markdown.` }] }],
                generationConfig: {
                    temperature: settings.draftTemperature,
                    responseMimeType: 'application/json',
                },
            }),
        });
        const text = extractTextFromGeminiResult(result);
        if (!text) throw new Error('API черновика не вернул текст.');
        return text;
    }

    async function runQuietPrompt(prompt) {
        const context = getContext();
        if (typeof context.generateQuietPrompt === 'function') {
            return context.generateQuietPrompt({ quietPrompt: prompt });
        }
        if (typeof window.generateQuietPrompt === 'function') {
            return window.generateQuietPrompt({ quietPrompt: prompt });
        }
        throw new Error('generateQuietPrompt не найден в SillyTavern.');
    }

    function readCharacterLock(draft) {
        return getDraftTextField(draft, [
            'character_lock',
            'characterLock',
            'character_description',
            'characterDescription',
            'characters',
            'character_notes',
            'characterNotes',
        ]);
    }

    function getAiDraftFields(draft) {
        const fields = { title: draft.title || 'Comic page', scene: draft.scene || '' };
        const characterLock = readCharacterLock(draft);
        if (characterLock) fields.characterLock = characterLock;
        if (Array.isArray(draft.panel_notes)) {
            fields.panelNotes = draft.panel_notes.map((note, index) => `${index + 1}. ${note.replace(/[\r\n]+/g, ' ').trim()}`).join('\n');
        }
        if (Array.isArray(draft.bubbles)) {
            const bubbleText = draft.bubbles.map((bubble) => {
                const panel = clampInt(bubble?.panel, 1, MAX_PANELS, 1);
                const type = normalizeBubbleType(bubble?.type);
                const position = normalizeBubblePosition(bubble?.position, 'top-left');
                const speaker = String(bubble?.speaker || '').trim();
                const text = String(bubble?.text || '').trim();
                return speaker
                    ? `${panel}|${type}|${position}|${speaker}|${text}`
                    : `${panel}|${type}|${position}|${text}`;
            }).filter(line => line.trim()).join('\n');
            fields.bubbles = bubbleText;
        }
        if (Array.isArray(draft.sfx)) {
            const sfxText = draft.sfx.map(item => `${clampInt(item?.panel, 1, MAX_PANELS, 1)}|${item?.text || ''}`).join('\n');
            fields.sfx = sfxText;
        }
        if (Object.hasOwn(draft, 'inserts')) fields.inserts = draftToInsertLines(draft.inserts);
        return fields;
    }

    function draftToInsertLines(value) {
        if (Array.isArray(value)) {
            return value.map(item => {
                if (item && typeof item === 'object') {
                    const panel = clampInt(item.panel, 1, MAX_PANELS, 1);
                    const type = normalizeInsertType(item.type);
                    const position = normalizeInsertPosition(item.position, 'bottom-right');
                    const text = String(item.text || item.prompt || item.description || '').trim();
                    return text ? `${panel}|${type}|${position}|${text}` : '';
                }
                return String(item || '').trim();
            }).filter(Boolean).join('\n');
        }
        if (value && typeof value === 'object') return draftToInsertLines([value]);
        return String(value || '').trim();
    }

    function getDraftTextField(draft, keys) {
        for (const key of keys) {
            const value = draft?.[key];
            if (Array.isArray(value)) {
                const text = value.map(item => {
                    if (item && typeof item === 'object') {
                        return [item.name, item.description || item.prompt || item.notes].filter(Boolean).join(': ');
                    }
                    return String(item || '');
                }).filter(Boolean).join('\n');
                if (text.trim()) return text.trim();
            } else if (value && typeof value === 'object') {
                const text = Object.entries(value)
                    .map(([name, description]) => `${name}: ${typeof description === 'string' ? description : JSON.stringify(description)}`)
                    .join('\n');
                if (text.trim()) return text.trim();
            } else {
                const text = String(value || '').trim();
                if (text) return text;
            }
        }
        return '';
    }

    function setValue(root, selector, value) {
        const input = root.querySelector(selector);
        if (!input) return;
        input.value = String(value ?? '');
        input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function valueOf(root, selector) {
        return String(root?.querySelector?.(selector)?.value || '');
    }

    return {
        describeIllustration,
        fillDraftFromAi,
        runDraftPrompt,
        runCancellableDraftPrompt,
    };
}
