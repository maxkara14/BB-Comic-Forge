// Prompt format is independent of the image provider. Lettering stays verbatim.
export const TAG_INSTRUCTION = 'Use English Danbooru tags separated by commas. Include the visible cast and their identifying features, clothing, actions, setting, framing, light and perspective. No sentences, lettering, speaker names, tag headings or markdown in tags.';

export function joinTags(...parts) {
    const tags = parts.flatMap(part => String(part || '').split(/[,\n]/)).map(tag => tag.trim()).filter(Boolean);
    return [...new Set(tags)].join(', ');
}

export function framingTags(ratio) {
    const [w, h] = String(ratio).split(':').map(Number);
    return w > h ? 'landscape orientation' : h > w ? 'portrait orientation' : 'square';
}

export function comicTags(draft, index) {
    return String(draft.panelTags || '').split('\n')[index]?.trim() || '';
}

export function validateComicTags(draft) {
    if (draft.promptFormat !== 'danbooru') return;
    for (let i = 0; i < draft.panelCount; i++) {
        if (!comicTags(draft, i)) throw new Error(`Добавь теги для панели ${i + 1} или собери AI-черновик в формате Danbooru.`);
    }
}
