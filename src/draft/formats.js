// Persist the original mixed format as "danbooru" so old drafts keep their dialogue.
export const FORMATS = { text: 'Текст', tags: 'Danbooru', danbooru: 'Гибридный' };

export function normalizeFormat(value) {
    return Object.hasOwn(FORMATS, value) ? value : 'text';
}

export function usesTags(value) {
    return value === 'tags' || value === 'danbooru';
}

export function formatLabel(value) {
    return FORMATS[normalizeFormat(value)];
}
