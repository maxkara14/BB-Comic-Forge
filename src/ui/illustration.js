import { imageSettings, recipeCard } from './recipe.js';
import { tagSource } from '../draft/converter.js';
import { formatPicker, groupEditor } from './converter.js';
import { usesTags, formatLabel } from '../draft/formats.js';
import { getIllustrationSource, illustrationDraft, illustrationRatios } from '../draft/illustration.js';
import { buildStyleOptionsHtml } from '../presets/view.js';
import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { option } from './html.js';
import { makeId } from '../core/id.js';
import { artPresets, artRecipe } from '../presets/illustration.js';
import { illustrationPixels } from '../providers/image-options.js';
import { setDisclosureExpanded } from './disclosure.js';
import { renderTagEditor } from '../presets/tag-styles.js';

export const illustrationPromptHint = `<small class="bbcf-hint">Контекст задают {{recent_chat}}, {{selected_message}}, {{character_lock}}, {{user_persona}} и {{character_context}}. Без макросов используется прежний полный контекст. В ручном режиме текст чата исключён.</small>
    <small class="bbcf-hint">{{format_rules}} задаёт описание кадра, {{dialogue_rules}} учитывает режим реплик. Оставь их для переключения формата и текста.</small>`;

export function renderIllustrationForm(settings = {}) {
    return `
    <form class="bbcf-form bbcf-hidden" id="bbcf-illustration-form">
        <div class="bbcf-form-content">
            ${recipeCard('art', '', `
                ${formatPicker('art', settings)}
                <details class="bbcf-advanced" data-art-tags><summary><i class="fa-solid fa-palette"></i><span>Стиль в тегах</span></summary>${renderTagEditor('art')}</details>
                <details class="bbcf-advanced">
                    <summary><i class="fa-solid fa-scroll"></i> Инструкция черновика</summary>
                    <textarea class="text_pole" id="bbcf-art-prompt" name="draftPrompt" aria-label="Инструкция черновика" rows="8"></textarea>
                    ${illustrationPromptHint}
                </details>
                <div class="bbcf-grid-2">
                    <div class="bbcf-field" data-art-text><label for="bbcf-art-style">Стиль</label><select class="text_pole" id="bbcf-art-style" name="stylePreset"></select></div>
                </div>
                <div class="bbcf-field"><label for="bbcf-art-negative">Негативный промпт</label><textarea class="text_pole" rows="2" name="negativePrompt" id="bbcf-art-negative"></textarea></div>
            `)}
            <div class="bbcf-scene-origin">
                <label for="bbcf-art-scene"><i class="fa-solid fa-pen-to-square"></i> Сцена</label>
                <select class="text_pole" aria-label="Источник" id="bbcf-art-source"></select>
            </div>
            <section class="bbcf-moment bbcf-art-row">
                <strong id="bbcf-moment-name"></strong>
                <button class="menu_button" type="button" id="bbcf-art-resume">Продолжить черновик</button>
                <div id="bbcf-moment-text"></div>
            </section>
            <div class="bbcf-field">
                <textarea class="text_pole" id="bbcf-art-scene" name="scene" rows="3" placeholder="Опиши кадр или оставь выбор момента AI."></textarea>
                <div class="bbcf-draft-actions bbcf-scene-actions">
                    <button class="menu_button" type="button" id="bbcf-art-ai"></button>
                    <button class="menu_button" type="button" id="bbcf-art-revise" aria-expanded="false" aria-controls="bbcf-art-revision"><i class="fa-solid fa-pen-to-square"></i>Скорректировать</button>
                    <button class="menu_button bbcf-draft-clear" type="button" id="bbcf-art-clear"><i class="fa-solid fa-eraser"></i>Очистить</button>
                </div>
                <div id="bbcf-art-revision" class="bbcf-draft-revision" hidden>
                    <label for="bbcf-art-instruction">Что изменить в черновике</label>
                    <textarea class="text_pole" id="bbcf-art-instruction" name="instruction" rows="3" maxlength="4000" placeholder="Например, покажи момент у двери крупным планом."></textarea>
                    <div class="bbcf-draft-actions">
                        <button class="menu_button" type="button" id="bbcf-art-apply"><i class="fa-solid fa-wand-magic-sparkles"></i>Применить правки</button>
                        <button class="menu_button" type="button" id="bbcf-art-close">Закрыть</button>
                        <button class="menu_button" type="button" id="bbcf-art-cancel" hidden>Отменить запрос</button>
                    </div>
                </div>
                <button class="menu_button bbcf-draft-clear-undo" type="button" id="bbcf-art-undo" hidden><i class="fa-solid fa-rotate-left"></i>Вернуть черновик</button>
            </div>
            <details class="bbcf-advanced bbcf-framing">
                <summary><i class="fa-solid fa-crop-simple"></i> Композиция <small data-composition></small></summary>
                <div class="bbcf-art-options">
                    <div class="bbcf-field"><label for="bbcf-art-framing">Композиция</label><select class="text_pole" id="bbcf-art-framing" name="framing">
                        <option value="">По сцене</option><option value="upper body">По пояс</option><option value="close-up">Крупный план</option><option value="full body">В полный рост</option><option value="wide shot">Общий план</option>
                    </select></div>
                    <div class="bbcf-field"><label for="bbcf-art-ratio">Размер и пропорции</label><select class="text_pole" id="bbcf-art-ratio" name="aspectRatio" required></select></div>
                    <div class="bbcf-art-mini" aria-hidden="true"><span></span></div>
                </div>
                <small class="bbcf-hint" id="bbcf-art-size"></small>
            </details>
            ${groupEditor(true)}
            <div class="bbcf-art-sections">
            <details class="bbcf-advanced" id="bbcf-art-dialogue">
                <summary><i class="fa-regular fa-comment"></i> Реплики <small id="bbcf-art-lines"></small></summary>
                <div class="bbcf-advanced-body">
                    <div class="bbcf-field"><label for="bbcf-art-dialogue-mode">При сборке черновика</label>
                        <select id="bbcf-art-dialogue-mode" name="dialogue" class="text_pole"><option value="manual">Сохранить мои реплики</option><option value="ai">Предложить реплики с AI</option></select>
                    </div>
                    <div class="bbcf-field"><label for="bbcf-art-bubbles">По одной на строку · 1 | тип | место | кто | текст</label>
                        <textarea class="text_pole" id="bbcf-art-bubbles" name="bubbles" rows="3" placeholder="1|speech|top-left|Мира|Ты всё-таки пришёл…&#10;1|thought|bottom-right|Лев|Успел!"></textarea>
                        <small class="bbcf-hint">Модель нарисует реплики вместе с картинкой. Оставь пустым для кадра без текста.</small>
                    </div>
                </div>
            </details>
            <details class="bbcf-advanced">
                <summary><i class="fa-solid fa-user"></i> Персонажи и гардероб <small id="bbcf-art-cast"></small></summary>
                <div class="bbcf-advanced-body">
                    <div class="bbcf-art-row">
                        <span class="bbcf-hint" id="bbcf-art-refs"></span>
                        <button class="menu_button" id="bbcf-art-wardrobe" type="button"><i class="fa-solid fa-shirt"></i> Гардероб</button>
                    </div>
                    <div class="bbcf-field"><label for="bbcf-art-lock">Описание персонажей</label><textarea class="text_pole" rows="3" name="characterLock" id="bbcf-art-lock"></textarea></div>
                    <div class="bbcf-field"><label for="bbcf-art-insert">Отправка</label><select class="text_pole" name="insertMode" id="bbcf-art-insert"><option value="new">Новым сообщением</option><option value="append_last">В последнее сообщение персонажа</option></select></div>
                </div>
            </details>
            </div>
        </div>
        <div class="bbcf-toolbar bbcf-generate-toolbar">
            <span class="bbcf-generate-ready" id="bbcf-art-status" role="status"></span>
            <button type="submit" class="menu_button bbcf-primary"><i class="fa-solid fa-wand-magic-sparkles"></i> Создать иллюстрацию</button>
        </div>
    </form>`;
}

export function createIllustrationEditor(root, { getSettings, getScope, getChat, hashText, saveSettings, openWardrobeModal, onChange, onDraft, onGenerate, cancel }) {
    const form = root.querySelector('#bbcf-illustration-form');
    const ai = form.querySelector('#bbcf-art-ai');
    const status = form.querySelector('#bbcf-art-status');
    const submit = form.querySelector('[type=submit]');
    const fields = form.elements;
    const destination = settings => form.imageSettings?.(settings) ?? settings;
    const find = id => form.querySelector('#bbcf-art-' + id);
    const origin = find('source');
    const resumeButton = find('resume');
    let scope, base, source, selectedId, busy = false;
    let revising = false;
    let undo = null;
    const contentFields = ['scene', 'instruction', 'characterLock', 'sceneTags', 'bubbles'];

    function showRevision(open) {
        find('revision').hidden = !open;
        find('revise').setAttribute('aria-expanded', String(open));
        if (open) fields.instruction.focus();
    }

    function discardUndo() {
        undo = null;
        find('undo').hidden = true;
    }

    find('revise').addEventListener('click', () => showRevision(find('revision').hidden));
    find('close').addEventListener('click', () => showRevision(false));
    find('cancel').addEventListener('click', cancel);
    find('apply').addEventListener('click', async () => {
        if (busy) return;
        if (!fields.instruction.value.trim()) return fields.instruction.focus();
        revising = true;
        try { await onDraft(); }
        finally { revising = false; updateBusy(false); }
    });
    find('clear').addEventListener('click', () => {
        if (busy || scope !== getScope() || !contentFields.some(key => fields[key].value.trim())) return;
        undo = Object.fromEntries(contentFields.map(key => [key, fields[key].value]));
        undo.tagBundle = base.tagBundle;
        base.tagBundle = undefined;
        for (const key of contentFields) fields[key].value = '';
        find('undo').hidden = false;
        showRevision(false);
        changed();
    });
    find('undo').addEventListener('click', () => {
        if (!undo || busy || scope !== getScope()) return;
        base.tagBundle = undo.tagBundle;
        for (const key of contentFields) fields[key].value = undo[key];
        discardUndo();
        changed();
    });

    function populatePresets(settings, id) {
        const presets = [{ id: 'current', label: 'Текущие настройки' }, ...artPresets(settings)];
        fields.presetId.innerHTML = presets.map(p => option(p.id, id, p.label)).join('');
    }

    function populateSizes(settings, selected) {
        settings = destination(settings);
        const ratios = illustrationRatios(settings);
        const supported = ratios.includes(selected);
        const options = ratios.map(ratio => {
            const pixels = illustrationPixels(settings, ratio);
            return option(ratio, selected, pixels ? pixels + ' · ' + ratio : ratio);
        });
        if (!supported) setDisclosureExpanded(fields.aspectRatio.closest?.('.bbcf-framing'), true);
        if (!supported) options.unshift('<option value="" selected disabled>Выбери размер</option>');
        fields.aspectRatio.innerHTML = options.join('');
    }

    function refreshSizes() {
        if (!base || busy) return;
        populateSizes(getSettings(), fields.aspectRatio.value);
        refreshFormat();
    }

    // Opening the forge starts with context. Only an explicit chat shortcut pins a message.
    function load(messageId, resume = false, mode, restore = false) {
        if (resume && scope === getScope() && base && messageId == null) {
            refreshSizes();
            refreshReferences();
            return;
        }
        const settings = getSettings();
        if (scope !== getScope()) selectedId = null;
        discardUndo();
        showRevision(false);
        scope = getScope();
        const saved = settings.illustrationDrafts?.[scope];
        const chat = getChat();
        if (Number.isInteger(messageId)) selectedId = messageId;
        mode ??= Number.isInteger(messageId) ? 'message' : settings.contextMessages ? 'context' : 'manual';
        source = mode === 'message' ? getIllustrationSource(chat, selectedId, hashText) : null;
        if (mode === 'message' && !source) mode = 'manual';
        const pinned = Number.isInteger(selectedId) && getIllustrationSource(chat, selectedId, hashText);
        origin.innerHTML = [
            settings.contextMessages ? option('context', mode, 'Контекст · до ' + settings.contextMessages + ' сообщ.') : '',
            pinned ? option('message', mode, 'Сообщение #' + selectedId) : '',
            option('manual', mode, 'Своё описание'),
        ].join('');
        const match = source && saved?.sourceKey === source.key;
        const previous = restore || match ? saved : saved && { ...artRecipe(saved), presetId: saved.presetId, insertMode: saved.insertMode };
        if (previous && !restore && !match && ['current', 'base'].includes(previous.presetId)) previous.draftPrompt = settings.illustrationPrompt;
        if (previous && !restore && !match) {
            if (['current', 'base'].includes(previous.presetId)) previous.promptFormat = settings.promptFormat;
            else previous.converterId = saved.converterId;
        }
        base = illustrationDraft(settings, previous, source, mode);
        if (!previous) {
            const original = artPresets(settings)[0];
            const matches = Object.entries(artRecipe(original)).every(([key, value]) => base[key] === value);
            base.presetId = matches ? original.id : 'current';
        }
        if (restore) base.tagBundle = saved.tagBundle;
        if (!source) base.sourceKey = mode;
        if (restore && !source) {
            base.scene = saved.scene || '';
            base.instruction = saved.instruction || '';
            base.characterLock = saved.characterLock ?? settings.characterLock;
            base.sceneTags = saved.sceneTags || '';
            base.bubbles = saved.bubbles || '';
            base.dialogue = saved.dialogue || 'manual';
        }
        if (!base.tagBundle && base.sceneTags.trim()) base.tagBundle = { source: tagSource(base, settings), manual: true };
        resumeButton.classList.toggle('bbcf-hidden', !saved || !!match || restore);
        form.querySelector('#bbcf-moment-name').textContent = source ? source.name + ' · #' + source.id
            : mode === 'context' ? 'AI выберет момент из недавнего диалога' : 'Без текста чата';
        const excerpt = form.querySelector('#bbcf-moment-text');
        excerpt.textContent = source?.text || '';
        excerpt.scrollTop = 0;
        fields.stylePreset.innerHTML = buildStyleOptionsHtml(settings, base.stylePreset);
        populatePresets(settings, base.presetId);
        for (const field of fields) {
            if (field.name && (field.tagName !== 'SELECT' || Array.from(field.options).some(o => o.value === base[field.name]))) {
                field.value = base[field.name] ?? '';
            }
        }
        populateSizes(settings, previous?.aspectRatio ?? base.aspectRatio);
        find('name').value = '';
        root.tagEditors?.art.refresh();
        find('feedback').textContent = '';
        if (base.bubbles) setDisclosureExpanded(find('dialogue'), true);
        form.querySelector('.bbcf-form-content').scrollTop = 0;
        refreshReferences();
        refreshFormat();
        updateBusy(false);
    }

    function switchSource(mode, id, restore = false) {
        if (busy || scope !== getScope()) return;
        load(id, false, mode, restore);
        onChange(true);
    }

    origin.addEventListener('change', () => switchSource(origin.value));
    resumeButton.addEventListener('click', () => {
        const saved = getSettings().illustrationDrafts[scope];
        if (!saved) return;
        const pinned = Number.isInteger(saved.sourceId) && getIllustrationSource(getChat(), saved.sourceId, hashText);
        if (pinned && pinned.key === saved.sourceKey) switchSource('message', saved.sourceId, true);
        else switchSource(saved.sourceMode === 'context' && getSettings().contextMessages ? 'context' : 'manual', null, true);
    });

    function applyPreset() {
        const preset = artPresets(getSettings()).find(p => p.id === fields.presetId.value);
        form.syncRecipe?.(getSettings(), true);
        if (!preset) return refreshSizes();
        if (fields.converterId) fields.converterId.value = preset.converterId || getSettings().converterId || 'plain';
        find('feedback').textContent = '';
        for (const [key, value] of Object.entries(artRecipe(preset))) {
            const field = fields[key];
            if (key === 'aspectRatio') {
                populateSizes(getSettings(), value);
                continue;
            }
            if (field.options && !Array.from(field.options).some(o => o.value === value)) {
                find('feedback').textContent = 'Профиль не поддерживает один из параметров. Проверь стиль и пропорции.';
                continue;
            }
            field.value = value ?? '';
        }
        root.tagEditors?.art.refresh();
    }

    function savePreset(update) {
        if (!fields.aspectRatio.value) return fields.aspectRatio.reportValidity();
        if (scope !== getScope()) return;
        const settings = getSettings();
        const existing = settings.illustrationPresets.find(p => p.id === fields.presetId.value);
        const label = update ? existing?.label : find('name').value.trim();
        const feedback = find('feedback');
        if (!label || (update && !existing)) {
            feedback.textContent = 'Укажи название нового пресета.';
            find('name').focus();
            return;
        }
        if (artPresets(settings).some(p => p.label === label && (!update || p.id !== existing.id))) {
            feedback.textContent = 'Такое название уже есть. Выбери другое.';
            return;
        }
        const recipe = {
            ...artRecipe(read()), label, id: update ? existing.id : makeId('art'),
            converterId: fields.converterId.value, imageProfileId: form.querySelector('[data-binding]').value,
        };
        const bound = imageSettings(settings, recipe.imageProfileId);
        if (bound.missingImageProfile || !illustrationRatios(bound).includes(recipe.aspectRatio)) {
            feedback.textContent = bound.missingImageProfile
                ? 'Привязанный профиль недоступен. Измени привязку перед сохранением.'
                : 'Размер не поддерживается подключением пресета. Измени привязку или выбери другой размер.';
            return;
        }
        if (update) Object.assign(existing, recipe);
        else settings.illustrationPresets.push(recipe);
        populatePresets(settings, recipe.id);
        form.recipeSaved(settings);
        populateSizes(settings, recipe.aspectRatio);
        root.tagEditors?.art.refresh();
        root.tagEditors?.draft.refresh();
        find('name').value = '';
        feedback.textContent = 'Пресет сохранён.';
        form.querySelector('[data-naming]').hidden = true;
        save();
        refreshFormat();
        onChange();
    }
    find('save').addEventListener('click', () => savePreset(false));
    find('update').addEventListener('click', () => savePreset(true));
    form.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.isComposing || event.target.tagName !== 'INPUT') return;
        // Editing a preset or direction must never submit a paid image request.
        event.preventDefault();
        if (event.target === find('name')) savePreset(false);
    });

    function refreshFormat() {
        const settings = getSettings();
        const tags = usesTags(fields.promptFormat.value);
        form.querySelectorAll('[data-art-tags]').forEach(node => node.classList.toggle('bbcf-hidden', !tags));
        form.querySelector('[data-art-text]').classList.toggle('bbcf-hidden', tags);
        find('format-label').textContent = formatLabel(fields.promptFormat.value);
        find('cast').textContent = fields.characterLock.value?.trim() ? 'Есть описание' : '';
        find('update').classList.toggle('bbcf-hidden', !settings.illustrationPresets.some(p => p.id === fields.presetId.value));
        root.refreshArtGroups?.();
        const lines = fields.bubbles.value.split('\n').filter(line => line.trim()).length;
        find('lines').textContent = fields.promptFormat.value === 'tags' ? 'Не отправляются' : lines ? 'Строк · ' + lines : fields.dialogue.value === 'ai' ? 'Подберёт AI' : 'Без текста';
        const ratio = form.elements.aspectRatio.value;
        const pixels = ratio && illustrationPixels(destination(settings), ratio);
        find('size').textContent = !ratio ? 'Этот размер недоступен для подключения. Выбери другой размер.'
            : !pixels ? 'Точный размер в пикселях определяет сервер.' : '';
        const [width, height] = (ratio || '1:1').split(':').map(Number);
        const mini = form.querySelector('.bbcf-art-mini span');
        mini.style.width = 52 * width / Math.max(width, height) + 'px';
        mini.style.height = 52 * height / Math.max(width, height) + 'px';
        root.style.setProperty('--bbcf-art-width', Math.min(290, 300 * width / height) + 'px');
        root.style.setProperty('--bbcf-art-ratio', width + ' / ' + height);
        const label = root.querySelector('.bbcf-art-placeholder span');
        if (label) label.textContent = pixels || ratio;
    }

    function refreshReferences() {
        const settings = getSettings();
        const refs = [...settings.references, ...settings.styleReferences].filter(item => item.enabled && item.path);
        const outfits = settings.wardrobeEnabled ? getWardrobeActiveEntries(settings).length : 0;
        form.querySelector('#bbcf-art-refs').textContent = `Референсов — ${refs.length}, вещей — ${outfits}`;
    }

    function read(includeRevision = revising) {
        const draft = { ...base, ...Object.fromEntries(new FormData(form)) };
        draft.aspectRatio = fields.aspectRatio.value;
        if (!includeRevision) draft.instruction = '';
        return draft;
    }

    function save() {
        if (!base || scope !== getScope()) return;
        const settings = getSettings();
        settings.illustrationDrafts[scope] = read(true);
        resumeButton.classList.add('bbcf-hidden');
        saveSettings();
    }

    function updateBusy(value) {
        busy = value;
        origin.disabled = resumeButton.disabled = busy;
        const tagged = usesTags(fields.promptFormat.value);
        const ready = Boolean(tagged ? fields.sceneTags.value.trim() : fields.scene.value.trim());
        const manual = origin.value === 'manual';
        ai.textContent = busy && !revising ? 'Отменить'
            : manual ? 'Собрать с AI' : 'Черновик из чата';
        ai.disabled = busy ? revising : manual && !fields.scene.value.trim();
        for (const key of ['revise', 'apply', 'clear', 'undo', 'close']) find(key).disabled = busy;
        find('cancel').hidden = !(busy && revising);
        fields.instruction.readOnly = busy;
        submit.disabled = busy;
        status.textContent = busy ? 'Идёт генерация…' : ready ? tagged ? 'По тегам сцены' : 'По описанию кадра' : 'AI-черновик → картинка';
    }

    function validateSource() {
        if (!fields.aspectRatio.value) throw new Error('Выбери размер иллюстрации для текущего подключения.');
        if (scope !== getScope() || (source && getIllustrationSource(getChat(), source.id, hashText)?.key !== source.key)) {
            throw new Error('Сообщение изменилось. Открой его заново из чата.');
        }
        return source;
    }

    function applyScene(result) {
        discardUndo();
        fields.scene.value = result.scene;
        if (result.characterLock) fields.characterLock.value = result.characterLock;

        if (typeof result.bubbles === 'string') {
            fields.bubbles.value = result.bubbles;
            if (result.bubbles) setDisclosureExpanded(find('dialogue'), true);
        }
        if (revising) fields.instruction.value = '';
        showRevision(false);
        changed();
    }

    function changed() {
        refreshFormat();
        save();
        updateBusy(busy);
        onChange();
    }

    form.addEventListener('input', event => {
        if (!event.target.name) return;
        if (event.target === fields.presetId) applyPreset();
        if (contentFields.includes(event.target.name)) discardUndo();
        changed();
    });
    form.querySelector('#bbcf-art-wardrobe').addEventListener('click', openWardrobeModal);
    ai.addEventListener('click', () => submit.disabled ? cancel() : onDraft());
    form.addEventListener('submit', event => {
        event.preventDefault();
        onGenerate();
    });
    function choosePreset(id) {
        if (busy || scope !== getScope()) return;
        populatePresets(getSettings(), id);
        applyPreset();
        changed();
    }
    function setTags({ tagBundle, sceneTags }) {
        base.tagBundle = tagBundle;
        fields.sceneTags.value = sceneTags;
        discardUndo();
        changed();
    }

    return { load, read, setTags, validateSource, applyScene, updateBusy, refreshReferences, refreshFormat, refreshSizes, choosePreset };
}
