import { makeId } from '../core/id.js';
import { converterFor, converters, groupFields, MACROS, tagSource, tagState } from '../draft/converter.js';
import { FORMATS, usesTags } from '../draft/formats.js';
import { option, escapeHtml } from './html.js';
import { isDisclosureExpanded, setDisclosureExpanded } from './disclosure.js';

const button = (action, text) => `<button type="button" class="menu_button" data-convert="${action}">${text}</button>`;
const options = (settings, id) => converters(settings).map(p => option(p.id, id, p.label)).join('');

export function formatPicker(prefix, settings, draft = settings) {
    const key = prefix ? prefix + '-' : '';
    const art = prefix === 'art';
    const editor = prefix ? 'data-converter-editor' : '';
    return `<div class="bbcf-format-picker" ${editor}>
        <div class="bbcf-art-row"><b>${prefix ? 'Формат промпта' : 'Формат по умолчанию'}</b><small data-format-source></small></div>
        <select hidden class="bbcf-hidden" id="bbcf-${key}format" ${art ? 'name="promptFormat"' : ''}>
            ${Object.entries(FORMATS).map(([v, label]) => option(v, draft.promptFormat, label)).join('')}
        </select>
        <div role="group" aria-label="Формат промпта" class="bbcf-format-tabs">
            ${Object.entries(FORMATS).map(([v, label]) => `<button type="button" data-format="${v}">${label}</button>`).join('')}
        </div>
        <small class="bbcf-hint" data-format-hint></small>
        <div data-converter-choice>
            <div class="bbcf-converter-pair">
                <div class="bbcf-field">
                    <label for="bbcf-${key}converter">Преобразователь</label>
                    <div class="bbcf-converter-choice">
                        <select id="bbcf-${key}converter" class="text_pole" ${art ? 'name="converterId"' : ''}>${options(settings, draft.converterId)}</select>
                        ${prefix ? '<button type="button" class="menu_button" data-convert="gear" aria-expanded="false" aria-label="Настроить преобразователь"><i class="fa-solid fa-gear"></i></button>' : ''}
                    </div>
                </div>
            </div>
            ${prefix ? converterEditor(settings) : ''}
        </div>
        ${prefix ? '' : button('apply', 'Применить к открытому черновику')}
    </div>`;
}

export function converterEditor(settings) {
    return `<details class="bbcf-advanced bbcf-rule-editor">
        <summary><i class="fa-solid fa-tags"></i><span>Преобразование в теги</span></summary>
        <div class="bbcf-advanced-body bbcf-field">
            <label>Пресет преобразователя<select class="text_pole" data-rule-select>${options(settings, settings.converterId)}</select></label>
            <label>Инструкция<textarea class="text_pole" data-rule rows="8"></textarea></label>
            <details class="bbcf-advanced"><summary>Вставить макрос</summary>
                <div class="bbcf-rule-macros">${MACROS.map(m => button('macro', '{{' + m + '}}')).join('')}</div>
            </details>
            <small class="bbcf-hint" data-rule-context></small>
            <small class="bbcf-hint">Схема JSON добавляется автоматически. Веса и написание тегов задаёт инструкция.</small>
            <div class="bbcf-art-row">${button('update', 'Обновить')}${button('copy', 'Сохранить как…')}${button('restore', 'Восстановить инструкцию')}</div>
            <div class="bbcf-converter-choice" data-rule-new hidden>
                <input class="text_pole" maxlength="80" placeholder="Название пресета" aria-label="Название пресета">
                ${button('create', 'Создать')}
            </div>
            ${button('assign', 'Выбрать преобразователь')}
            <small role="status" data-rule-status></small>
        </div>
    </details>`;
}

export function groupEditor(art) {
    return `<div class="bbcf-tag-groups" ${art ? 'data-art-tags' : 'data-bbcf-tags'}>
        <div class="bbcf-art-row"><small role="status" data-tag-state></small>
            <div class="bbcf-tag-actions">${button('convert', 'Собрать теги')}${button('keep', 'Оставить мои')}</div>
        </div>
        <details class="bbcf-advanced" data-groups>
            <summary><i class="fa-solid fa-tags"></i><span>Группы тегов</span><small data-count></small></summary>
            <div class="bbcf-advanced-body">
                <select class="text_pole" aria-label="Панель" data-frame hidden></select>
                <div data-fields></div>
                <label data-flat>${art ? 'Теги сцены' : 'Теги · одна строка на панель'}
                    <textarea class="text_pole" rows="3" id="bbcf-${art ? 'art-tags' : 'draft-panel-tags'}" ${art ? 'name="sceneTags"' : ''}></textarea>
                </label>
            </div>
        </details>
    </div>`;
}

const fire = node => {
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
};

export function syncFormat(root, settings) {
    const picker = root.querySelector('.bbcf-format-picker');
    const value = picker.querySelector('select').value;
    picker.querySelectorAll('[data-format]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.format === value)));
    picker.querySelector('[data-converter-choice]').hidden = !usesTags(value);
    picker.querySelector('[data-format-hint]').textContent = {
        text: 'Описание и реплики без преобразования.',
        tags: 'Только теги. Реплики и текстовые инструкции останутся в черновике.',
        danbooru: 'Теги задают детали, текст передаёт действие и реплики.',
    }[value];
    if (picker.hasAttribute('data-converter-editor')) {
        const same = value === settings.promptFormat && (!usesTags(value) || picker.querySelector('.bbcf-converter-choice select').value === settings.converterId);
        picker.querySelector('[data-format-source]').textContent = same ? 'Из подключения' : 'Только в черновике';
    }
}

export function bindFormat(root, { getSettings, saveSettings, apply }) {
    const picker = root.querySelector('.bbcf-format-picker');
    const format = picker.querySelector('select');
    const choice = picker.querySelector('.bbcf-converter-choice select');
    const editor = root.querySelector('.bbcf-rule-editor');
    const select = editor.querySelector('[data-rule-select]');
    const input = editor.querySelector('[data-rule]');
    const status = editor.querySelector('[data-rule-status]');
    const create = editor.querySelector('[data-rule-new]');
    const name = create.querySelector('input');
    const context = () => {
        const names = ['сцена', 'внешность', 'описания вещей', 'описания референсов', 'план панелей', 'композиция', 'стиль'];
        const sources = names.filter((_, i) => input.value.includes('{{' + MACROS[i] + '}}'));
        editor.querySelector('[data-rule-context]').textContent = 'Текстовой модели передаются ' + (sources.join(', ') || 'только правила') + '. Без фото и истории чата. Описания вещей зависят от настроек гардероба.';
    };
    function load(id) {
        const settings = getSettings();
        const preset = converterFor(settings, id);
        editor.querySelector('[data-convert="update"]').hidden = !settings.converters.some(p => p.id === preset.id);
        select.value = preset.id;
        input.value = preset.prompt;
        status.textContent = '';
        create.hidden = true;
        context();
    }
    input.oninput = context;
    select.onchange = () => load(select.value);
    choice.addEventListener('change', () => load(choice.value));
    if (!apply) {
        editor.hidden = true;
        // Move the existing style picker after the tag library has bound its controls.
        picker.querySelector('.bbcf-converter-pair').prepend(root.querySelector('[data-tag-picker]').closest('.bbcf-field'));
    }
    picker.querySelectorAll('[data-format]').forEach(button => button.onclick = () => {
        format.value = button.dataset.format;
        fire(format);
        syncFormat(root, getSettings());
    });
    root.querySelectorAll('[data-convert]').forEach(button => {
        const action = button.dataset.convert;
        if (action === 'apply') button.onclick = () => apply(format.value, choice.value);
        if (action === 'gear') button.onclick = () => {
            button.setAttribute('aria-expanded', String(!isDisclosureExpanded(editor)));
            if (!isDisclosureExpanded(editor)) {
                if (select.value !== choice.value && input.value === converterFor(getSettings(), select.value).prompt) load(choice.value);
                editor.hidden = false;
                setDisclosureExpanded(editor, true);
            } else setDisclosureExpanded(editor, false);
        };
        if (action === 'restore') button.onclick = () => load(select.value);
        if (action === 'macro') button.onclick = () => {
            input.setRangeText(button.textContent, input.selectionStart, input.selectionEnd, 'end');
            context();
            input.focus();
        };
        if (action === 'create') name.onkeydown = event => {
            if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                button.click();
            }
        };
        if (action === 'copy') button.onclick = () => { create.hidden = false; name.focus(); };
        if (action === 'update') button.onclick = () => {
            const settings = getSettings();
            const preset = settings.converters.find(p => p.id === select.value);
            if (!preset || converterFor(settings, select.value) !== preset) return;
            if (!input.value.trim()) {
                status.textContent = 'Заполни инструкцию.';
                return;
            }
            preset.prompt = input.value.trim();
            saveSettings();
            load(preset.id);
            status.textContent = 'Преобразователь обновлён.';
            document.querySelectorAll('.bbcf-form .bbcf-converter-choice select').forEach(node => {
                if (node.value === preset.id) node.dispatchEvent(new Event('change', { bubbles: true }));
            });
        };
        if (action === 'create') button.onclick = () => {
            const settings = getSettings();
            const label = name.value.trim();
            if (!label || !input.value.trim() || converters(settings).some(p => p.label === label)) {
                status.textContent = 'Заполни инструкцию и укажи уникальное название.';
                return;
            }
            const id = makeId('converter');
            settings.converters.push({ id, label, prompt: input.value.trim() });
            saveSettings();
            document.querySelectorAll('.bbcf-converter-choice select, .bbcf-rule-editor [data-rule-select]').forEach(node => {
                node.innerHTML = options(settings, node.value);
            });
            name.value = '';
            load(id);
            status.textContent = 'Пресет создан. Нажми «Выбрать преобразователь» для применения.';
        };
        if (action === 'assign') button.onclick = () => {
            if (input.value !== converterFor(getSettings(), select.value).prompt) {
                status.textContent = 'Сначала сохрани правки.';
                return;
            }
            choice.value = select.value;
            fire(choice);
            status.textContent = apply ? 'Выбран. Обнови профиль для сохранения.' : 'Выбран для этого черновика.';
        };
    });
    load(choice.value);
    syncFormat(root, getSettings());
}

export function bindGroups(form, { getSettings, read, commit, convert, cancel }) {
    const box = form.querySelector('.bbcf-tag-groups');
    const flat = box.querySelector('[data-flat] textarea');
    const fields = box.querySelector('[data-fields]');
    const frame = box.querySelector('[data-frame]');
    const keep = box.querySelector('[data-convert="keep"]');
    const run = box.querySelector('[data-convert="convert"]');
    let shown;
    function stamp() {
        const tagBundle = flat.value.trim() ? { source: tagSource(read(), getSettings()), manual: true } : undefined;
        commit({ tagBundle, [flat.name === 'sceneTags' ? 'sceneTags' : 'panelTags']: flat.value });
    }
    flat.addEventListener('input', event => {
        if (event.isTrusted && !read().tagBundle?.frames) stamp();
    });
    const save = bundle => commit(groupFields(bundle, flat.name === 'sceneTags'));
    function refresh() {
        const settings = getSettings();
        syncFormat(form, settings);
        const draft = read();
        if (!usesTags(draft.promptFormat)) return;
        const state = tagState(draft, settings);
        box.dataset.stale = String(state === 'stale');
        const bundle = draft.tagBundle?.frames?.length ? draft.tagBundle : null;
        keep.hidden = state !== 'stale' || Boolean(bundle && bundle.frames.length !== (draft.panelCount || 1));
        run.textContent = run.dataset.pending ? 'Отменить' : state === 'empty' ? 'Собрать теги' : 'Обновить теги';
        box.querySelector('[data-tag-state]').textContent = state === 'stale' ? 'Теги устарели' : state === 'empty'
            ? 'Теги ещё не собраны' : bundle?.manual || !bundle ? 'Ручные теги' : '✓ Теги актуальны';
        box.querySelector('[data-count]').textContent = bundle ? 'Кадров · ' + bundle.frames.length : '';
        box.querySelector('[data-flat]').hidden = !!bundle;
        if (shown === bundle) return;
        shown = bundle;
        fields.replaceChildren();
        frame.hidden = !bundle || bundle.frames.length < 2;
        if (!bundle) return;
        const index = Math.min(Number(frame.value) || 0, bundle.frames.length - 1);
        frame.innerHTML = bundle.frames.map((_, i) => option(String(i), String(index), 'Панель ' + (i + 1))).join('');
        const current = bundle.frames[index];
        function row(group, key, label, icon) {
            const node = document.createElement('label');
            node.dataset.tagGroup = key;
            node.innerHTML = `<span><i class="fa-solid fa-${icon}" aria-hidden="true"></i>${escapeHtml(label)}</span>
                <textarea rows="1" class="text_pole"></textarea>`;
            const input = node.querySelector('textarea');
            input.value = group[key];
            input.oninput = () => {
                group[key] = input.value.replace(/[\r\n]+/g, ', ');
                bundle.manual = true;
                save(bundle);
            };
            fields.append(node);
        }
        row(current, 'style', 'Стиль', 'palette');
        for (const [i, actor] of current.characters.entries()) {
            const name = actor.name || 'Персонаж ' + (i + 1);
            const prefix = current.characters.length > 1 ? name + ' · ' : '';
            row(actor, 'appearance', name, 'user');
            row(actor, 'outfit', prefix + 'Одежда', 'shirt');
            row(actor, 'action', prefix + 'Действие', 'person-walking');
        }
        row(current, 'environment', 'Окружение', 'tree');
        row(current, 'composition', 'Композиция', 'expand');
    }
    frame.onchange = () => { shown = undefined; refresh(); };
    keep.onclick = () => {
        const draft = read();
        if (!draft.tagBundle?.frames) return stamp();
        save({ ...draft.tagBundle, manual: true, source: tagSource(draft, getSettings()) });
    };
    run.onclick = async () => {
        if (run.dataset.pending) return cancel();
        const draft = read();
        if ((draft.tagBundle?.manual || (!draft.tagBundle && flat.value.trim()))
            && !window.confirm('Заменить ручные теги всех кадров результатом преобразования?')) return;
        run.dataset.pending = 'true';
        run.textContent = 'Отменить';
        try { await convert(); }
        finally {
            delete run.dataset.pending;
            if (form.isConnected) refresh();
        }
    };
    return refresh;
}
