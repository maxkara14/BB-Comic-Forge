import { makeId } from '../core/id.js';
import { option } from '../ui/html.js';
import { artPresets } from './illustration.js';

// Drafts and exported presets own a copy of the tags. A library edit cannot
// silently change an existing draft in another chat or a pending retry.
export function tagStyles(settings) {
    const saved = (settings.tagStyles || []).filter(s => s?.id && typeof s.label === 'string' && typeof s.tags === 'string' && s.label && s.tags);
    const presets = artPresets(settings).filter(p => ['danbooru', 'tags'].includes(p.promptFormat) && p.styleTags);
    return [
        ...saved.map(s => ({ ...s, editable: true })),
        ...presets.map(p => ({ id: 'preset:' + p.id, label: p.label, tags: p.styleTags, editable: false })),
    ];
}

export function saveTagStyle(settings, { id, label, tags }) {
    const name = label.trim();
    const text = tags.trim();
    if (!name || !text) throw new Error('Введи название и теги стиля.');
    const styles = settings.tagStyles;
    const existing = id && styles.find(s => s?.id === id);
    if (id && !existing) throw new Error('Выбери свой стиль для обновления.');
    if (styles.some(s => s?.id !== id && typeof s?.label === 'string' && s.label.toLowerCase() === name.toLowerCase())) {
        throw new Error('Такой стиль уже есть. Укажи другое название или обнови свой стиль.');
    }
    const style = { id: id || makeId('tags'), label: name, tags: text };
    if (existing) Object.assign(existing, style);
    else styles.push(style);
    return style;
}

export function renderTagEditor(prefix, library = false) {
    return `<div class="bbcf-tag-editor" data-tag-editor="${prefix}">
        <div class="bbcf-field">
            <label for="bbcf-${prefix}-style-pick">Стиль Danbooru</label>
            <select id="bbcf-${prefix}-style-pick" class="text_pole" data-tag-picker></select>
        </div>
        <div class="bbcf-field">
            <label for="bbcf-${prefix}-style-tags">Теги стиля</label>
            <textarea class="text_pole" rows="3" id="bbcf-${prefix}-style-tags" data-tag-value ${prefix === 'art' ? 'name="styleTags"' : ''} placeholder="monochrome, manga, screentones"></textarea>
        </div>
        <div class="bbcf-art-row">
            <input class="text_pole" data-tag-name aria-label="Название стиля" maxlength="80" placeholder="Название стиля">
            <button type="button" class="menu_button" data-tag-save><i class="fa-solid fa-plus"></i>Сохранить как новый</button>
            <button type="button" class="menu_button" data-tag-update hidden>Обновить</button>
        </div>
        <small role="status" data-tag-status></small>
        ${library ? '<button type="button" class="menu_button bbcf-primary" data-tag-apply>Применить стиль</button>' : ''}
    </div>`;
}

export function bindTagEditor(editor, { getSettings, saveSettings, initial, apply, onSaved }) {
    const picker = editor.querySelector('[data-tag-picker]');
    const tags = editor.querySelector('[data-tag-value]');
    const name = editor.querySelector('[data-tag-name]');
    const update = editor.querySelector('[data-tag-update]');
    const status = editor.querySelector('[data-tag-status]');
    const entries = () => tagStyles(getSettings());
    function select(style) {
        name.value = style?.editable ? style.label : '';
        update.hidden = !style?.editable;
        editor.querySelector('[data-tag-save]').textContent = style && !style.editable
            ? 'Сохранить как отдельный стиль' : 'Сохранить как новый';
        status.textContent = '';
    }
    function refresh(id) {
        const styles = entries();
        const style = styles.find(s => id ? s.id === id : s.tags === tags.value && s.id === picker.value)
            || styles.find(s => s.tags === tags.value);
        picker.innerHTML = option('', style?.id || '', 'Свои теги')
            + styles.map(s => option(s.id, style?.id, s.editable ? '★ ' + s.label : s.label + ' · Из пресета')).join('');
        select(style);
    }
    function save(replace) {
        try {
            const style = saveTagStyle(getSettings(), { id: replace ? picker.value : '', label: name.value, tags: tags.value });
            saveSettings();
            refresh(style.id);
            onSaved?.(editor);
            status.textContent = 'Стиль сохранён для обоих режимов.';
        } catch (error) {
            status.textContent = error.message;
        }
    }
    tags.value = initial || '';
    refresh();
    picker.addEventListener('change', () => {
        const style = entries().find(s => s.id === picker.value);
        select(style);
        if (style) {
            tags.value = style.tags;
            tags.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });
    name.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); save(false); }
    });
    editor.querySelector('[data-tag-save]').addEventListener('click', () => save(false));
    update.addEventListener('click', () => save(true));
    editor.querySelector('[data-tag-apply]')?.addEventListener('click', () => {
        if (tags.value.trim()) apply(tags.value.trim());
        else status.textContent = 'Сначала выбери стиль или введи теги.';
    });
    return { refresh };
}
