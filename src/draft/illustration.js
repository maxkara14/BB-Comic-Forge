import { MODULE_NAME, VALID_ASPECT_RATIOS } from '../core/constants.js';
import { getStylePresetById } from '../presets/resolvers.js';
import { checkArtSize, pixelRatio, CLASSIC_SIZES, COMPATIBLE_SIZES, getImageParameterMode, GROK_ASPECT_RATIOS } from '../providers/image-options.js';
import { DEFAULT_ART_INSTRUCTION, DEFAULT_NEGATIVE_PROMPT } from '../settings/defaults.js';
import { buildModelDialogue } from '../comic/planner.js';
import { parseBubbles } from '../comic/syntax.js';
import { normalizeFormat, usesTags } from './formats.js';
import { framingTags, joinTags } from './tags.js';
import { stripHtml } from '../ui/html.js';

export function canIllustrate(message) {
    return Boolean(message && !message.is_system && message.extra?.from !== MODULE_NAME && typeof message.mes === 'string' && message.mes.trim());
}

export function getIllustrationSource(chat, messageId, hashText) {
    const id = messageId ?? chat.findLastIndex(canIllustrate);
    const message = chat[id];
    if (!Number.isInteger(id) || !canIllustrate(message)) return null;
    const text = stripHtml(message.mes);
    if (!text) return null;
    const name = message.name || (message.is_user ? 'User' : 'Assistant');
    return { id, name, text, key: id + ':' + hashText(name + '\n' + message.mes) };
}

export function illustrationMessages(chat, count, end = chat.length) {
    const messages = [];
    for (let i = Math.min(end, chat.length) - 1; i >= 0 && messages.length < count; i--) {
        if (canIllustrate(chat[i])) messages.unshift(chat[i]);
    }
    return messages;
}

export function illustrationRatios(settings) {
    if (settings.apiType !== 'openai-images') return VALID_ASPECT_RATIOS;
    const mode = getImageParameterMode(settings);
    if (mode === 'grok') return GROK_ASPECT_RATIOS;
    if (mode === 'gpt-image') return Object.keys(CLASSIC_SIZES);
    if (mode === 'compatible') return Object.keys(COMPATIBLE_SIZES);
    return VALID_ASPECT_RATIOS;
}

const oldBaseInstructions = [
    'Выбери один выразительный момент. Опиши видимых персонажей, их позы, эмоции, окружение, освещение и композицию. Сохрани внешность и детали сцены.',
    'Choose one expressive moment. Describe the visible cast, poses, emotions, setting, lighting and composition. Preserve established appearances and scene details.',
];
const oldInkInstructions = [
    'Покажи эмоцию через силуэт, выражение лица и направление взгляда. Выбери один выразительный момент.',
    'Choose one expressive moment. Convey emotion through silhouette, facial expression and gaze.',
];
export const DEFAULT_INK_INSTRUCTION = DEFAULT_ART_INSTRUCTION + '\nConvey emotion through silhouette, facial expression and gaze.';

// Resolve copies of factory instructions on read. Never migrate the stored chat or preset.
export function illustrationInstruction(value, fallback = DEFAULT_ART_INSTRUCTION) {
    if (!value || oldBaseInstructions.includes(value)) return fallback;
    if (oldInkInstructions.includes(value)) return DEFAULT_INK_INSTRUCTION;
    return value;
}

export function illustrationDraft(settings, saved, source, sourceMode = source ? 'message' : 'context') {
    const same = saved?.sourceKey === (source?.key || '') && (!saved?.sourceMode || saved.sourceMode === sourceMode);
    const ratios = illustrationRatios(settings);
    const preferred = settings.apiType === 'naistera' ? settings.naisteraAspectRatio
        : settings.apiType === 'openai-images' ? settings.imageAspectRatio : settings.aspectRatio;
    const compatible = settings.apiType === 'openai-images' && getImageParameterMode(settings) === 'compatible';
    const aspectRatio = [saved?.aspectRatio, preferred, compatible ? '2:3' : '3:4', '2:3'].find(value => ratios.includes(value));
    return {
        generationMode: 'illustration',
        sourceMode,
        presetId: saved?.presetId || 'base',
        promptFormat: normalizeFormat(saved?.promptFormat ?? settings.promptFormat),
        converterId: saved?.converterId || settings.converterId || 'plain',
        tagBundle: same ? saved?.tagBundle : undefined,
        draftPrompt: illustrationInstruction(saved?.draftPrompt, illustrationInstruction(settings.illustrationPrompt)),
        framing: saved?.framing || '',
        styleTags: saved?.styleTags ?? settings.styleTags ?? '',
        sceneTags: same ? saved?.sceneTags || '' : '',
        bubbles: same ? saved?.bubbles || '' : '',
        dialogue: same && saved?.dialogue === 'ai' ? 'ai' : 'manual',
        title: source ? `Иллюстрация · #${source.id}` : 'Иллюстрация',
        sourceId: source?.id ?? null,
        sourceKey: source?.key || '',
        scene: same ? saved.scene || '' : '',
        instruction: same ? saved.instruction || '' : '',
        characterLock: same ? saved.characterLock ?? settings.characterLock : settings.characterLock,
        stylePreset: getStylePresetById(saved?.stylePreset ?? settings.stylePreset, settings)?.id || 'cinematic',
        aspectRatio,
        artResolution: String(saved?.artResolution || ''),
        artPixels: String(saved?.artPixels || ''),
        negativePrompt: saved?.negativePrompt ?? settings.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT,
        insertMode: saved?.insertMode || settings.insertMode,
    };
}

export function buildIllustrationDraftPrompt(draft, source, { recentChat, userPersona, characterContext }) {
    const manual = draft.sourceMode === 'manual';
    const values = {
        recent_chat: manual ? '' : recentChat,
        selected_message: !manual && source ? JSON.stringify({ name: source.name, text: source.text }) : '',
        character_lock: draft.characterLock,
        user_persona: userPersona,
        character_context: characterContext,
        source_rule: manual ? 'Use only the supplied scene and direction for events.'
            : source ? 'Choose one decisive visible moment in the selected message. Earlier chat explains continuity only.'
                : 'Choose one decisive visible moment anywhere in the recent conversation.',
        current_scene: draft.scene,
        user_direction: draft.instruction,
        framing: draft.framing || 'Choose a framing that fits the moment.',
        aspect_ratio: draft.artResolution === 'custom' ? pixelRatio(draft.artPixels) : draft.aspectRatio,
        panel_count: '1',
        format_rules: 'Use prose for the shot description.',
        dialogue_rules: draft.dialogue === 'ai' ? [
            'Add "bubbles": [{"type":"speech","position":"top-left","speaker":"Latin-transliterated name","text":"Русская реплика"}] to the JSON.',
            'Write brief speech or thought lines in Russian only for this moment. Translate faithfully. Use [] when no line is supported. Never print speaker metadata on the image.',
            draft.bubbles && 'Current dialogue: ' + draft.bubbles,
        ].filter(Boolean).join('\n') : 'No captions or dialogue.',
    };
    const instruction = illustrationInstruction(draft.draftPrompt);
    // Even an unknown macro marks a template. A typo must not opt into sending every field.
    const template = /\{\{[^{}]+\}\}/.test(instruction) ? instruction
        : DEFAULT_ART_INSTRUCTION + '\n\nAdditional user instructions:\n' + instruction;
    // Expand once so story text cannot introduce new macros or replacement patterns.
    return template.replace(/\{\{([a-z_]+)\}\}/g, (token, key) => Object.hasOwn(values, key) ? values[key] ?? '' : token);
}

export function createIllustrationPlan(draft, context) {
    const { settings, referenceLock, wardrobeLock, recentContext, resolveStylePreset } = context;
    checkArtSize(settings, draft);
    const ratio = draft.artResolution === 'custom' ? pixelRatio(draft.artPixels) : draft.aspectRatio;
    const tagged = usesTags(draft.promptFormat);
    const strictTags = draft.promptFormat === 'tags';
    const dialogue = buildModelDialogue([...parseBubbles(draft.bubbles).values()].flat());
    if (tagged && !draft.sceneTags?.trim()) throw new Error('Введи теги сцены или нажми «Собрать теги».');
    return {
        illustration: true,
        number: 1,
        title: draft.title,
        aspectRatio: draft.aspectRatio,
        artResolution: draft.artResolution,
        artPixels: draft.artPixels,
        imageSize: draft.artResolution && draft.artResolution !== 'custom' ? draft.artResolution : settings.imageSize,
        stylePrompt: tagged ? '' : resolveStylePreset(draft.stylePreset)?.prompt || '',
        strictTags,
        prompt: strictTags ? joinTags(draft.tagBundle?.frames ? '' : draft.styleTags, draft.sceneTags, draft.framing, framingTags(ratio)) : [
            tagged ? joinTags(draft.tagBundle?.frames ? '' : draft.styleTags, draft.sceneTags, draft.framing, framingTags(ratio), dialogue && 'speech bubble')
                : ['Create a single uninterrupted full-bleed illustration of one moment. No frames, gutters or split views.',
                    !dialogue && 'No lettering, captions or speech balloons.', draft.scene, draft.framing].filter(Boolean).join('\n'),
            tagged && draft.scene,
            draft.instruction && 'Direction: ' + draft.instruction,
            draft.characterLock && 'Character appearance: ' + draft.characterLock,
            (!tagged || !draft.tagBundle?.frames) && referenceLock, (!tagged || !draft.tagBundle?.frames) && wardrobeLock,
            draft.sourceMode !== 'manual' && recentContext && 'Context for continuity only: ' + recentContext,
            dialogue,
        ].filter(Boolean).join('\n\n'),
        negativePrompt: strictTags ? '' : draft.negativePrompt,
    };
}
