import { getIllustrationSource, illustrationDraft, illustrationRatios } from '../draft/illustration.js';
import { buildStyleOptionsHtml } from '../presets/view.js';
import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { option } from './html.js';
import { makeId } from '../core/id.js';
import { artPresets, artRecipe } from '../presets/illustration.js';
import { CLASSIC_SIZES, COMPATIBLE_SIZES, getImageParameterMode } from '../providers/image-options.js';
import { setDisclosureExpanded } from './disclosure.js';

export function renderIllustrationForm() {
    return `
    <form class="bbcf-form bbcf-hidden" id="bbcf-illustration-form">
        <div class="bbcf-form-content">
            <div class="bbcf-grid-2">
                <div class="bbcf-field"><label for="bbcf-art-source">Источник</label><select class="text_pole" id="bbcf-art-source"></select></div>
                <div class="bbcf-field"><label for="bbcf-art-preset">Пресет иллюстрации</label><select class="text_pole" id="bbcf-art-preset" name="presetId"></select></div>
            </div>
            <section class="bbcf-moment bbcf-art-row">
                <strong id="bbcf-moment-name"></strong>
                <button class="menu_button" type="button" id="bbcf-art-resume">Продолжить черновик</button>
                <div id="bbcf-moment-text"></div>
            </section>
            <div class="bbcf-field">
                <div class="bbcf-art-row">
                    <label for="bbcf-art-scene">Черновик сцены</label>
                    <button class="menu_button" type="button" id="bbcf-art-ai"></button>
                </div>
                <textarea class="text_pole" id="bbcf-art-scene" name="scene" rows="4" placeholder="Опиши кадр или оставь выбор момента AI."></textarea>
                <label for="bbcf-art-instruction">Что подчеркнуть или изменить?</label>
                <input class="text_pole" id="bbcf-art-instruction" name="instruction" placeholder="Например, момент у двери, свет из дома">
            </div>
            <div class="bbcf-art-options">
                <div class="bbcf-field"><label for="bbcf-art-framing">Композиция</label><select class="text_pole" id="bbcf-art-framing" name="framing">
                    <option value="">По сцене</option><option value="upper body">По пояс</option><option value="close-up">Крупный план</option><option value="full body">В полный рост</option><option value="wide shot">Общий план</option>
                </select></div>
                <div class="bbcf-field"><label for="bbcf-art-ratio">Пропорции</label><select class="text_pole" id="bbcf-art-ratio" name="aspectRatio"></select></div>
                <div class="bbcf-art-mini" aria-hidden="true"><span></span></div>
            </div>
            <small class="bbcf-hint" id="bbcf-art-size"></small>
            <div class="bbcf-field" data-art-tags>
                <label for="bbcf-art-tags">Теги сцены · Danbooru</label>
                <textarea class="text_pole" id="bbcf-art-tags" name="sceneTags" rows="2" placeholder="solo, looking back, train station, rain"></textarea>
                <small class="bbcf-hint" id="bbcf-art-tags-note">При генерации используются эти теги. После правок сцены обнови их через AI или вручную.</small>
            </div>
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
            <details class="bbcf-advanced" id="bbcf-art-recipe">
                <summary><i class="fa-solid fa-sliders"></i> Настройки пресета <small id="bbcf-art-format-label"></small></summary>
                <div class="bbcf-advanced-body">
                    <div class="bbcf-field"><label for="bbcf-art-prompt">Инструкция для AI-черновика</label><textarea class="text_pole" id="bbcf-art-prompt" name="draftPrompt" rows="3"></textarea></div>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-field"><label for="bbcf-art-format">Формат промпта</label><select id="bbcf-art-format" class="text_pole" name="promptFormat"><option value="text">Обычный текст</option><option value="danbooru">Danbooru · NAI</option></select></div>
                        <div class="bbcf-field" data-art-text><label for="bbcf-art-style">Стиль</label><select class="text_pole" id="bbcf-art-style" name="stylePreset"></select></div>
                        <div class="bbcf-field" data-art-tags><label for="bbcf-art-style-tags">Теги стиля</label><input id="bbcf-art-style-tags" class="text_pole" name="styleTags" list="bbcf-tag-styles" placeholder="monochrome, manga"></div>
                    </div>
                    <datalist id="bbcf-tag-styles"></datalist>
                    <div class="bbcf-field"><label for="bbcf-art-negative">Негативный промпт</label><textarea class="text_pole" rows="2" name="negativePrompt" id="bbcf-art-negative"></textarea></div>
                    <div class="bbcf-art-row">
                        <input class="text_pole" id="bbcf-art-name" maxlength="80" aria-label="Название пресета" placeholder="Название нового пресета">
                        <button class="menu_button" type="button" id="bbcf-art-save"><i class="fa-solid fa-plus"></i> Сохранить как новый</button>
                        <button class="menu_button" type="button" id="bbcf-art-update">Обновить</button>
                    </div>
                    <small role="status" id="bbcf-art-feedback"></small>
                </div>
            </details>
            <details class="bbcf-advanced">
                <summary><i class="fa-solid fa-user"></i> Персонажи и отправка</summary>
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
    const find = id => form.querySelector('#bbcf-art-' + id);
    const origin = find('source');
    const resumeButton = find('resume');
    let scope, base, source, selectedId, busy = false;

    function populatePresets(settings, id) {
        const presets = artPresets(settings);
        fields.presetId.innerHTML = presets.map(p => option(p.id, id, p.label)).join('');
        findStyles(presets);
    }

    function findStyles(presets) {
        form.querySelector('#bbcf-tag-styles').innerHTML = presets.filter(p => p.promptFormat === 'danbooru' && p.styleTags)
            .map(p => option(p.styleTags, '', p.label)).join('');
    }
    findStyles(artPresets(getSettings()));

    // Opening the forge starts with context. Only an explicit chat shortcut pins a message.
    function load(messageId, resume = false, mode, restore = false) {
        if (resume && scope === getScope() && base && messageId == null) {
            refreshReferences();
            return;
        }
        const settings = getSettings();
        if (scope !== getScope()) selectedId = null;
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
        if (previous && !restore && !match && previous.presetId === 'base') previous.draftPrompt = settings.illustrationPrompt;
        base = illustrationDraft(settings, previous, source, mode);
        if (!source) base.sourceKey = mode;
        if (restore && !source) {
            base.scene = saved.scene || '';
            base.instruction = saved.instruction || '';
            base.characterLock = saved.characterLock ?? settings.characterLock;
            base.sceneTags = saved.sceneTags || '';
            base.bubbles = saved.bubbles || '';
            base.dialogue = saved.dialogue || 'manual';
        }
        resumeButton.classList.toggle('bbcf-hidden', !saved || !!match || restore);
        form.querySelector('#bbcf-moment-name').textContent = source ? source.name + ' · #' + source.id
            : mode === 'context' ? 'AI выберет момент из недавнего диалога' : 'Без текста чата';
        const excerpt = form.querySelector('#bbcf-moment-text');
        excerpt.textContent = source?.text || '';
        excerpt.scrollTop = 0;
        fields.stylePreset.innerHTML = buildStyleOptionsHtml(settings, base.stylePreset);
        const ratios = illustrationRatios(settings);
        fields.aspectRatio.innerHTML = ratios.map(ratio => option(ratio, base.aspectRatio)).join('');
        populatePresets(settings, base.presetId);
        for (const field of fields) {
            if (field.name && (field.tagName !== 'SELECT' || Array.from(field.options).some(o => o.value === base[field.name]))) {
                field.value = base[field.name] ?? '';
            }
        }
        find('name').value = '';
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
        if (!preset) return;
        find('feedback').textContent = '';
        for (const [key, value] of Object.entries(artRecipe(preset))) {
            const field = fields[key];
            if (field.options && !Array.from(field.options).some(o => o.value === value)) {
                find('feedback').textContent = 'Профиль не поддерживает один из параметров. Проверь стиль и пропорции.';
                continue;
            }
            field.value = value ?? '';
        }
    }

    function savePreset(update) {
        if (scope !== getScope()) return;
        const settings = getSettings();
        const existing = settings.illustrationPresets.find(p => p.id === fields.presetId.value);
        const label = find('name').value.trim() || (update && existing?.label);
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
        const recipe = { ...artRecipe(read()), label, id: update ? existing.id : makeId('art') };
        if (update) Object.assign(existing, recipe);
        else settings.illustrationPresets.push(recipe);
        populatePresets(settings, recipe.id);
        find('name').value = '';
        feedback.textContent = 'Пресет сохранён.';
        save();
        refreshFormat();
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
        const tags = fields.promptFormat.value === 'danbooru';
        form.querySelectorAll('[data-art-tags]').forEach(node => node.classList.toggle('bbcf-hidden', !tags));
        form.querySelector('[data-art-text]').classList.toggle('bbcf-hidden', tags);
        find('format-label').textContent = tags ? 'Danbooru · NAI' : 'Текст';
        find('update').classList.toggle('bbcf-hidden', !settings.illustrationPresets.some(p => p.id === fields.presetId.value));
        const lines = fields.bubbles.value.split('\n').filter(line => line.trim()).length;
        find('lines').textContent = lines ? 'Строк · ' + lines : fields.dialogue.value === 'ai' ? 'Подберёт AI' : 'Без текста';
        const ratio = form.elements.aspectRatio.value;
        const [width, height] = ratio.split(':').map(Number);
        const mini = form.querySelector('.bbcf-art-mini span');
        mini.style.width = 52 * width / Math.max(width, height) + 'px';
        mini.style.height = 52 * height / Math.max(width, height) + 'px';
        const mode = settings.apiType === 'openai-images' && getImageParameterMode(settings);
        find('size').textContent = mode === 'gpt-image' ? 'GPT Image · только 1:1, 2:3 и 3:2'
            : mode === 'compatible' && !CLASSIC_SIZES[ratio] ? COMPATIBLE_SIZES[ratio] + ' · сервер должен принимать этот размер' : '';
        root.style.setProperty('--bbcf-art-width', Math.min(290, 300 * width / height) + 'px');
        root.style.setProperty('--bbcf-art-ratio', width + ' / ' + height);
        const label = root.querySelector('.bbcf-art-placeholder span');
        if (label) label.textContent = ratio;
    }

    function refreshReferences() {
        const settings = getSettings();
        const refs = [...settings.references, ...settings.styleReferences].filter(item => item.enabled && item.path);
        const outfits = settings.wardrobeEnabled ? getWardrobeActiveEntries(settings).length : 0;
        form.querySelector('#bbcf-art-refs').textContent = `Референсов — ${refs.length}, вещей — ${outfits}`;
    }

    function read() {
        return { ...base, ...Object.fromEntries(new FormData(form)) };
    }

    function save() {
        if (!base || scope !== getScope()) return;
        const settings = getSettings();
        settings.illustrationDrafts[scope] = read();
        resumeButton.classList.add('bbcf-hidden');
        saveSettings();
    }

    function updateBusy(value) {
        busy = value;
        origin.disabled = resumeButton.disabled = busy;
        const tagged = fields.promptFormat.value === 'danbooru';
        const ready = Boolean(tagged ? fields.sceneTags.value.trim() : fields.scene.value.trim());
        const manual = origin.value === 'manual';
        ai.textContent = busy ? 'Отменить' : tagged && !ready && fields.scene.value.trim() ? 'Собрать теги'
            : fields.scene.value.trim() ? 'Уточнить с AI' : manual ? 'Собрать с AI' : 'Черновик из чата';
        ai.disabled = !busy && manual && !fields.scene.value.trim() && !fields.instruction.value.trim();
        submit.disabled = busy;
        status.textContent = busy ? 'Идёт генерация…' : ready ? tagged ? 'По тегам сцены' : 'По описанию кадра' : 'AI-черновик → картинка';
    }

    function validateSource() {
        if (scope !== getScope() || (source && getIllustrationSource(getChat(), source.id, hashText)?.key !== source.key)) {
            throw new Error('Сообщение изменилось. Открой его заново из чата.');
        }
        return source;
    }

    function applyScene(result) {
        fields.scene.value = typeof result === 'string' ? result : result.scene;
        fields.sceneTags.value = result.sceneTags || '';
        if (typeof result.bubbles === 'string') {
            fields.bubbles.value = result.bubbles;
            if (result.bubbles) setDisclosureExpanded(find('dialogue'), true);
        }
        form.elements.instruction.value = '';
        refreshFormat();
        save();
        onChange();
    }

    form.addEventListener('input', event => {
        if (!event.target.name) return;
        if (event.target === fields.presetId) applyPreset();
        save();
        refreshFormat();
        updateBusy(submit.disabled);
        onChange();
    });
    form.querySelector('#bbcf-art-wardrobe').addEventListener('click', openWardrobeModal);
    ai.addEventListener('click', () => submit.disabled ? cancel() : onDraft());
    form.addEventListener('submit', event => {
        event.preventDefault();
        onGenerate();
    });
    return { load, read, validateSource, applyScene, updateBusy, refreshReferences, refreshFormat };
}
