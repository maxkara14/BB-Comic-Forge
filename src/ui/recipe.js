import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { option } from './html.js';
import { artPresets, artRecipe } from '../presets/illustration.js';
import { getLayoutPresetById, getBuiltinSinglePageAspectRatio } from '../presets/resolvers.js';
import { comicExamples } from '../draft/view.js';
import { formatLabel, normalizeFormat, usesTags } from '../draft/formats.js';
import { selectedReferenceCount } from '../providers/view.js';
import { comicImageSettings, previousImageLimit, buildImageRequestOptions } from '../providers/image-options.js';

const formatBadges = {
    text: ['fa-file-lines', 'Текстовый промпт'],
    tags: ['fa-tags', 'Danbooru'],
    danbooru: ['fa-puzzle-piece', 'Гибридный промпт'],
};

export function updateFormatBadge(node, value) {
    if (!node) return;
    const format = normalizeFormat(value);
    const className = `bbcf-format-badge bbcf-format-${format}`;
    if (node.className === className) return;
    const [icon, label] = formatBadges[format];
    node.className = className;
    node.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><span>${label}</span>`;
}

export function referenceRows(key) {
    return `<div class="bbcf-reference-rows">
        <button class="menu_button bbcf-reference-launch" type="button">
            <i class="fa-solid fa-images"></i>Референсы<span data-reference-count></span><i class="fa-solid fa-chevron-right"></i>
        </button>
        <button class="menu_button" id="bbcf-${key}-wardrobe" type="button">
            <i class="fa-solid fa-shirt"></i>Гардероб<span data-outfit-count></span><i class="fa-solid fa-chevron-right"></i>
        </button>
    </div>`;
}

const plurals = new Intl.PluralRules('ru');
export function refreshReferenceRows(form, settings) {
    const refs = [...settings.references, ...settings.styleReferences].filter(item => item.enabled && item.path).length;
    const outfits = settings.wardrobeEnabled ? getWardrobeActiveEntries(settings).length : 0;
    const things = { one: 'вещь', few: 'вещи', many: 'вещей' };
    form.querySelector('[data-reference-count]').textContent = refs + (plurals.select(refs) === 'one' ? ' активен' : ' активных');
    form.querySelector('[data-outfit-count]').textContent = outfits + ' ' + things[plurals.select(outfits)];
}

export function recipeCard(key, options, controls) {
    const art = key === 'art';
    return `<label class="bbcf-destination"><i class="fa-solid fa-plug"></i>
        <select class="text_pole" aria-label="Подключение для этой работы" data-destination></select>
    </label>
    <section class="bbcf-recipe">
        <div class="bbcf-recipe-head">
            <span class="bbcf-swatch"><i class="fa-solid ${art ? 'fa-mountain-sun' : 'fa-table-cells-large'}"></i></span>
            <label>Пресет генерации
                <select class="text_pole" id="bbcf-${key}-preset" ${art ? 'name="presetId"' : ''}>${options}</select>
                <small data-recipe-info></small>
            </label>
            <details class="bbcf-preset-action-menu" data-bbcf-native-details>
                <summary class="menu_button" aria-label="Действия с пресетом"><i class="fa-solid fa-ellipsis"></i></summary>
                <div class="bbcf-preset-action-popover">
                    <button type="button" data-manage="rename">Переименовать</button>
                    <button type="button" data-manage="duplicate">Дублировать</button>
                    <button type="button" data-bbcf-open-preset-library>Открыть в библиотеке</button>
                    <button type="button" data-manage="delete" class="is-danger">Удалить…</button>
                </div>
            </details>
        </div>
        <details class="bbcf-advanced" id="bbcf-${art ? 'art' : 'comic'}-recipe">
            <summary><i class="fa-solid fa-sliders"></i> Настроить <small id="${art ? 'bbcf-art-format-label' : 'bbcf-forge-tuning-summary'}"></small></summary>
            <div class="bbcf-advanced-body">
                <label>Привязка подключения<select class="text_pole" data-binding></select></label>
                <small>Привязка сохранится вместе с пресетом. Выбор сверху действует только в этой работе.</small>
                ${controls}
            </div>
        </details>
        <div class="bbcf-recipe-actions">
            <button class="menu_button" type="button" id="bbcf-${key}-update" data-update><i class="fa-solid fa-floppy-disk"></i>Обновить</button>
            <button class="menu_button" type="button" data-copy><i class="fa-solid fa-plus"></i>Сохранить как…</button>
            <button class="menu_button" type="button" data-revert>Сбросить правки</button>
        </div>
        <div class="bbcf-art-row" data-naming hidden>
            <input class="text_pole" id="bbcf-${key}-name" maxlength="80" aria-label="Название пресета" placeholder="Название нового пресета">
            <button class="menu_button" type="button" id="bbcf-${key}-save">Сохранить</button>
        </div><small role="status" id="bbcf-${key}-feedback"></small>
    </section>`;
}

// Resolve locally for the image job. Draft credentials, defaults and exports stay independent.
export function imageSettings(settings, id) {
    if (!id) return settings;
    const profile = settings.imageConnectionProfiles.find(item => item.id === id);
    if (!profile) return { ...settings, activeImageConnectionProfileId: '', apiKey: '', model: '', missingImageProfile: true };
    const { id: activeImageConnectionProfileId, label, promptFormat, converterId, ...image } = profile;
    return { ...settings, ...image, activeImageConnectionProfileId };
}

function sizeLabel(settings, draft) {
    if (settings.invalidResolution) return 'Проверь размер';
    if (settings.missingImageProfile) return 'Выбери подключение';
    const illustration = draft.generationMode === 'illustration';
    const aspectRatio = illustration ? draft.aspectRatio : draft.generationMode === 'single'
        ? getLayoutPresetById(draft.layout, settings)?.singleAspect || getBuiltinSinglePageAspectRatio(draft.layout) : undefined;
    if (!aspectRatio && settings.openaiImageMode === 'compatible' && settings.sizePolicy === 'forge'
        && settings.apiType === 'openai-images' && ['1K', '2K', '4K'].includes(settings.openaiSize)) return settings.openaiSize + ' · По макету';
    if (settings.apiType === 'gemini') return [aspectRatio, draft.artResolution || settings.imageSize].filter(Boolean).join(' · ');
    if (settings.apiType !== 'openai-images') return aspectRatio || 'По макету';
    try {
        const { size, aspect_ratio, resolution } = buildImageRequestOptions(settings, { ...draft, illustration, aspectRatio });
        if (size) return size.replace('x', '×');
        return aspect_ratio ? [illustration ? aspect_ratio : 'По макету', resolution?.toUpperCase()].join(' · ') : 'Не передаётся';
    } catch { return 'Проверь размер'; }
}

export function bindRecipes(root, { getSettings, readDraft, refresh }) {
    for (const key of ['art', 'draft']) {
        const art = key === 'art';
        const picker = root.querySelector('#bbcf-' + key + '-preset');
        const form = picker.form;
        const find = name => form.querySelector('[data-' + name + ']');
        const binding = find('binding');
        const quick = find('destination');
        let previousId, override, signature;
        function sync(settings, reset = false, keepOverride = false) {
            const list = settings.imageConnectionProfiles;
            const presets = art ? artPresets(settings) : [...comicExamples(settings), ...settings.draftPromptPresets];
            const preset = presets.find(item => item.id === picker.value);
            const current = list.find(item => item.id === settings.activeImageConnectionProfileId);
            const title = current?.label || (settings.apiType === 'naistera' ? settings.naisteraModel : settings.model) || 'Подключение не настроено';
            const next = JSON.stringify([title, list.map(p => [p.id, p.label])]);
            const changed = reset || previousId !== picker.value;
            // Removing the selected preset should not reroute the job in progress.
            const detached = previousId && !preset && !presets.some(p => p.id === previousId) && previousId !== 'current';
            if (detached) override = quick.value;
            else if (changed && !keepOverride) override = undefined;
            const bound = changed ? preset?.imageProfileId || '' : binding.value;
            if (changed || signature !== next) {
                for (const select of [binding, quick]) {
                    const value = select === binding ? bound : override ?? bound;
                    const first = select === binding ? 'Без привязки' : current || settings.model ? 'По умолчанию · ' + title : title;
                    select.innerHTML = option('', value, first) + list.map(p => option(p.id, value, p.label)).join('');
                    if (value && !list.some(p => p.id === value)) select.add(new Option('Профиль недоступен', value, true, true));
                }
                signature = next;
                previousId = picker.value;
            }
            return preset;
        }
        form.syncRecipe = sync;
        // A copy becomes the selected preset without changing this job's destination.
        form.recipeSaved = settings => sync(settings, true, true);
        form.imageSettings = settings => {
            sync(settings);
            const profile = imageSettings(settings, quick.value);
            return art ? profile : comicImageSettings(profile, form.querySelector('#bbcf-draft-resolution')?.value);
        };
        function route() {
            if (art) root.artEditor.refreshSizes();
            refresh();
        }
        binding.onchange = () => {
            override = undefined;
            quick.value = binding.value;
            route();
        };
        quick.onchange = () => {
            override = quick.value;
            route();
        };
        find('revert').onclick = () => {
            if (art) root.artEditor.choosePreset(picker.value);
            else picker.dispatchEvent(new Event('change', { bubbles: true }));
        };
        find('copy').onclick = () => {
            const naming = find('naming');
            naming.hidden = !naming.hidden;
            if (!naming.hidden) naming.querySelector('input').focus();
        };
        form.refreshRecipe = (settings, draft) => {
            const preset = sync(settings);
            const own = (art ? settings.illustrationPresets : settings.draftPromptPresets).some(p => p.id === picker.value);
            const fields = art ? Object.keys(artRecipe(draft)) : ['panelCount', 'generationMode', 'layout', 'comicResolution', 'stylePreset', 'insertMode', 'promptFormat', 'styleTags', 'customPrompt', 'negativePrompt'];
            const dirty = preset && (binding.value !== (preset.imageProfileId || '')
                || (preset.converterId || settings.converterId) !== draft.converterId
                || fields.some(k => String(preset[k] ?? '') !== String(draft[k] ?? '')));
            for (const button of form.querySelectorAll('[data-manage]')) {
                button.hidden = button.dataset.manage === 'duplicate' ? !preset : !own;
            }
            find('update').hidden = !own;
            find('update').disabled = !dirty;
            find('revert').hidden = !dirty || (!art && preset?.kind !== 'comic');
            const target = quick.value !== binding.value ? 'Разовый выбор' : binding.value ? 'Привязан профиль' : 'Без привязки';
            find('recipe-info').textContent = [dirty ? 'Есть правки' : own ? 'Сохранён' : preset ? 'Встроенный' : '',
                art ? draft.aspectRatio : draft.panelCount + ' пан.', target].filter(Boolean).join(' · ');
        };
    }

    root.refreshRecipe = () => {
        if (!root.dataset.kind) return;
        const settings = getSettings();
        const draft = readDraft(root);
        const form = root.querySelector(root.dataset.kind === 'illustration' ? '#bbcf-illustration-form' : '#bbcf-draft-form');
        form.refreshRecipe(settings, draft);
        const image = form.imageSettings(settings);
        form.refreshComposition?.(settings, draft, imageSettings(settings, form.querySelector('[data-destination]').value));
        const info = root.querySelector('[data-request-info]');
        const placeholder = root.querySelector('[data-page-plan]');
        if (placeholder && draft.generationMode !== 'illustration') {
            placeholder.dataset.layout = draft.layout;
            if (placeholder.childElementCount !== draft.panelCount) {
                placeholder.replaceChildren(...Array.from({ length: draft.panelCount }, () => document.createElement('i')));
            }
        }
        const model = image.missingImageProfile ? 'Профиль недоступен'
            : (image.apiType === 'naistera' ? image.naisteraModel : image.model) || 'Не выбрана';
        const refs = selectedReferenceCount(image);
        refreshReferenceRows(form, settings);
        const previous = previousImageLimit(image);
        const count = draft.generationMode === 'panels' ? draft.panelCount : 1;
        const tags = usesTags(draft.promptFormat);
        const needsTags = tags && !(draft.sceneTags ?? draft.panelTags)?.trim();
        const needsScene = draft.generationMode === 'illustration' && !draft.scene?.trim() && (!tags || needsTags);
        const aiCalls = Number(needsScene) + Number(needsTags);
        const style = form.querySelector(tags ? '[data-tag-picker]' : '[id$="-style"]');
        const requests = [aiCalls ? aiCalls + ' к AI' : '', count + ' к генератору'].filter(Boolean).join(' · ');
        const rows = [['Модель', model], ['Размер', sizeLabel(image, draft)], ['Формат', formatLabel(draft.promptFormat)],
            ['Стиль', style?.selectedOptions?.[0]?.textContent || 'По сцене'], ['Выбрано референсов', refs],
            ...(previous ? [['Из чата', 'До ' + previous + ' изобр.']] : []), ['Запросы', requests]];
        info.replaceChildren(...rows.flatMap(([label, value]) => {
            const term = document.createElement('dt');
            const detail = document.createElement('dd');
            term.textContent = label;
            detail.textContent = value;
            return [term, detail];
        }));
    };
}
