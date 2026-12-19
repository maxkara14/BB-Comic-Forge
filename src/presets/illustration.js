import { DEFAULT_ART_INSTRUCTION, DEFAULT_NEGATIVE_PROMPT } from '../settings/defaults.js';
import { illustrationRatios } from '../draft/illustration.js';

// Only reusable drawing instructions belong in the global library, never the chat or dialogue.
export function artRecipe(draft) {
    const { promptFormat, draftPrompt, stylePreset, styleTags, framing, aspectRatio, negativePrompt } = draft;
    return { promptFormat, draftPrompt, stylePreset, styleTags, framing, aspectRatio, negativePrompt };
}

export function artPresets(settings) {
    const base = {
        id: 'base', label: 'Кино · текст', promptFormat: 'text', stylePreset: 'cinematic',
        draftPrompt: settings.illustrationPrompt || DEFAULT_ART_INSTRUCTION, framing: '', styleTags: '',
        aspectRatio: illustrationRatios(settings).includes('3:4') ? '3:4' : '2:3',
        negativePrompt: settings.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT,
    };
    return [
        base,
        { ...base, id: 'ink', label: 'Манга · NAI', promptFormat: 'danbooru', styleTags: 'monochrome, manga, screentones, high contrast',
            framing: 'upper body', draftPrompt: 'Покажи эмоцию через силуэт, выражение лица и направление взгляда. Выбери один выразительный момент.' },
        { ...base, id: 'watercolor', label: 'Акварель · NAI', promptFormat: 'danbooru', styleTags: 'watercolor (medium), traditional media, soft lighting' },
        ...(settings.illustrationPresets || []).filter(p => p?.id && p.label),
    ];
}
