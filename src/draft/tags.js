import { usesTags } from './formats.js';

export function joinTags(...parts) {
    // Do not split weighted expressions or deduplicate tags across characters.
    return parts.filter(Boolean).map(part => part.trim()).filter(Boolean).join(', ');
}

export function framingTags(ratio) {
    const [w, h] = String(ratio).split(':').map(Number);
    return w > h ? 'landscape orientation' : h > w ? 'portrait orientation' : 'square';
}

export function comicTags(draft, index) {
    return String(draft.panelTags || '').split('\n')[index]?.trim() || '';
}

export function validateComicTags(draft) {
    if (!usesTags(draft.promptFormat)) return;
    for (let i = 0; i < draft.panelCount; i++) {
        if (!comicTags(draft, i)) throw new Error(`Добавь теги для панели ${i + 1} или запусти преобразователь.`);
    }
}
