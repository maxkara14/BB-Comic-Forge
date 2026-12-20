import { option } from '../ui/html.js';

export function comicExamples(settings) {
    const base = {
        kind: 'comic', insertMode: settings.insertMode, generationMode: 'single',
        draftPrompt: settings.draftPrompt, negativePrompt: settings.negativePrompt,
        customPrompt: '', styleTags: '', promptFormat: 'text',
    };
    return [
        { ...base, id: 'example-cinema', label: 'Кино · 3 панели', panelCount: 3, layout: 'cinematic', stylePreset: 'cinematic' },
        { ...base, id: 'example-manga', label: 'Манга · 4 панели', panelCount: 4, layout: 'manga', stylePreset: 'manga',
            promptFormat: 'danbooru', styleTags: 'monochrome, manga, screentones, high contrast' },
        { ...base, id: 'example-webtoon', label: 'Вебтун · 6 панелей', panelCount: 6, layout: 'webtoon', stylePreset: 'manhwa', generationMode: 'panels' },
    ];
}

export function buildDraftPromptPresetOptionsHtml(settings, selected = settings.activeDraftPromptPresetId) {
    const current = option('', selected, 'Текущие настройки');
    const saved = settings.draftPromptPresets.map(preset => option(preset.id, selected, preset.label)).join('');
    const examples = comicExamples(settings).map(p => option(p.id, selected, p.label)).join('');
    return `${current}<optgroup label="Готовые">${examples}</optgroup>${saved ? '<optgroup label="Мои">' + saved + '</optgroup>' : ''}`;
}

export function getActiveDraftPromptPreset(settings) {
    return settings.draftPromptPresets.find(preset => preset.id === settings.activeDraftPromptPresetId) || null;
}
