import { createImageProviderGenerator } from '../providers/image-generation.js';
import { createCancellationError, requestJson, throwIfAborted } from '../providers/transport.js';
import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { createReferenceService } from './references.js';

// Keep credentials in the request closure, never in the draft or the generated HTML.
export function createImageJob(current, checkOwner) {
    const settings = { ...current };
    for (const key of ['references', 'styleReferences', 'wardrobeItems', 'wardrobeAssignments', 'savedStyles', 'savedLayouts']) {
        settings[key] = structuredClone(current[key]);
    }
    const getSettings = () => settings;
    const refs = createReferenceService({ getSettings, getWardrobeActiveEntries });
    const generate = createImageProviderGenerator({
        getSettings,
        buildFullPrompt: refs.buildFullPrompt,
        buildReferenceInstruction: refs.buildReferenceInstruction,
        fetchJson: (url, options) => {
            checkOwner();
            return requestJson(url, options, settings.timeoutMs);
        },
    });
    async function generatePanelImage(panel, onStatus, signal) {
        checkOwner();
        throwIfAborted(signal);
        onStatus?.('Запрос');
        const references = await refs.collectReferenceImages(panel.previousImagePaths, signal);
        checkOwner();
        throwIfAborted(signal);
        const data = await generate(settings.apiType, panel, references, signal);
        checkOwner();
        throwIfAborted(signal);
        return data;
    }
    return { settings, refs, checkOwner, generatePanelImage };
}

export function captureChat(getScope, signal) {
    const scope = getScope();
    return () => {
        throwIfAborted(signal);
        if (scope !== getScope()) throw createCancellationError();
    };
}

export function captureAutoTarget(context, id, type, signal) {
    const chat = context.chat;
    const message = chat?.[id];
    const stream = context.streamingProcessor;
    if (!Number.isInteger(id) || id < 0 || !message || message.is_user || message.is_system
        || typeof message.mes !== 'string' || !message.mes.trim()) return null;
    if (type && type !== 'normal') return null;
    if (stream?.messageId === id && (stream.isStopped || stream.abortController?.signal.aborted)) return null;
    const { mes, swipe_id, send_date, gen_finished } = message;
    return current => {
        const target = current.chat?.[id];
        // SillyTavern's non-streaming saveReply initializes the first swipe after the render event.
        const sameSwipe = target?.swipe_id === swipe_id || (swipe_id === undefined && target?.swipe_id === 0);
        return !signal.aborted && current.chat === chat && target === message
            && !target.is_user && !target.is_system && target.mes === mes && sameSwipe
            && target.send_date === send_date && target.gen_finished === gen_finished;
    };
}
