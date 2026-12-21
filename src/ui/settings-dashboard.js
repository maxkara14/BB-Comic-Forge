import { buildImageRequestOptions } from '../providers/image-options.js';
import { getLayoutPresetById } from '../presets/resolvers.js';
import { layoutThumbnail } from '../presets/view.js';
import { normalizeAspectPattern } from '../settings/normalizers.js';
import { isDisclosureExpanded, setDisclosureExpanded } from './disclosure.js';

export function bindSettingsNavigation(root) {
    for (const card of root.querySelectorAll('[data-bbcf-open-settings]')) {
        const section = root.querySelector('#' + card.dataset.bbcfOpenSettings);
        const toggle = section.querySelector(':scope > .bbcf-disclosure-toggle');
        let returnTimer;
        section.addEventListener('bbcf:toggle', event => {
            if (event.target !== section) return;
            const expanded = isDisclosureExpanded(section);
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            clearTimeout(returnTimer);
            section.classList.toggle('bbcf-returning', !expanded && !reduced);
            section.inert = !expanded;
            if (!expanded && !reduced) {
                returnTimer = setTimeout(() => section.classList.remove('bbcf-returning'), 550);
            }
            card.setAttribute('aria-expanded', String(expanded));
            const target = expanded ? toggle : card;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: expanded ? 'start' : 'center', behavior: reduced ? 'instant' : 'smooth' });
        });
        card.addEventListener('click', () => setDisclosureExpanded(section, !isDisclosureExpanded(section)));
    }
}

function refreshLayoutThumbnails(root, settings) {
    const selected = root.querySelector('[data-layout-thumb]');
    if (!selected) return;
    const preset = getLayoutPresetById(settings.layout, settings);
    const pattern = preset?.pattern || ['1:1'];
    const count = settings.panelCount;
    selected.innerHTML = layoutThumbnail(settings.layout, pattern, count);
    const raw = root.querySelector('#bbcf-save-layout-pattern').value.trim();
    root.querySelector('[data-pattern-thumb]').innerHTML = layoutThumbnail('webtoon', raw ? normalizeAspectPattern(raw) : pattern, count);
}

export function bindPresetCreators(root, getSettings, save) {
    let collapseCurrent;
    const creators = root.querySelectorAll('[data-creator]');
    for (const creator of creators) {
        const key = creator.dataset.creator;
        const open = creator.querySelector('[data-create]');
        const fields = creator.querySelector('.bbcf-create-fields');
        const setOpen = active => {
            fields.hidden = !active;
            open.setAttribute('aria-expanded', String(active));
            collapseCurrent = active ? () => setOpen(false) : null;
            open.querySelector('span').textContent = active ? 'Свернуть' : 'Создать';
            open.setAttribute('aria-label', (active ? 'Свернуть ' : 'Создать ') + (key === 'style' ? 'стиль' : 'макет'));
        };
        const finish = () => {
            for (const input of fields.querySelectorAll('input, textarea')) input.value = '';
            setOpen(false);
            open.focus({ preventScroll: true });
        };
        open.addEventListener('click', () => {
            const expand = fields.hidden;
            if (expand) collapseCurrent?.();
            setOpen(expand);
            if (expand) {
                refreshLayoutThumbnails(root, getSettings());
                fields.querySelector('input').focus({ preventScroll: true });
            }
        });
        creator.querySelector('[data-cancel]').addEventListener('click', finish);
        creator.querySelector('#bbcf-save-' + key).addEventListener('click', () => {
            if (save[key](root)) finish();
        });
    }
    root.querySelector('#bbcf-save-layout-pattern').addEventListener('input', () => refreshLayoutThumbnails(root, getSettings()));
    refreshLayoutThumbnails(root, getSettings());
}

export function comicSizeLabel(settings) {
    if (settings.apiType !== 'openai-images') return settings.imageSize;
    if (settings.openaiImageMode === 'grok') return settings.imageSize;
    if (settings.openaiImageMode === 'compatible' && ['1K', '2K', '4K'].includes(settings.openaiSize)) {
        return settings.openaiSize + ' · По макету';
    }
    if (['gpt-image-2', 'gpt-image-2.5'].includes(settings.openaiImageMode)
        && !settings.openaiCustomSize && settings.imageAspectRatio === 'auto') return settings.imageSize + ' · По макету';
    try {
        const { size } = buildImageRequestOptions(settings);
        return size === 'auto' ? 'Авто' : size.replace('x', '×');
    } catch {
        return 'Проверь размер';
    }
}

export function bindConnections(root, getSettings) {
    const tabs = root.querySelectorAll('[data-connection]');
    const selectTab = key => {
        for (const tab of tabs) {
            const active = tab.dataset.connection === key;
            tab.setAttribute('aria-pressed', String(active));
            root.querySelector('#' + tab.getAttribute('aria-controls')).hidden = !active;
        }
    };
    for (const tab of tabs) tab.addEventListener('click', () => selectTab(tab.dataset.connection));
    for (const button of root.querySelectorAll('[data-manage-profile]')) {
        const tools = root.querySelector('#' + button.getAttribute('aria-controls'));
        button.addEventListener('click', () => {
            tools.hidden = !tools.hidden;
            button.setAttribute('aria-expanded', String(!tools.hidden));
        });
    }
    for (const link of root.querySelectorAll('[data-go]')) {
        link.addEventListener('click', () => {
            const draft = link.dataset.go === 'draft';
            const connections = root.querySelector('#bbcf-image-settings');
            const instructions = root.querySelector('#bbcf-draft-settings');
            const from = draft ? instructions : connections;
            const to = draft ? connections : instructions;
            if (draft) selectTab('draft');
            setDisclosureExpanded(from, false, { emit: false });
            from.inert = true;
            root.querySelector('[aria-controls="' + from.id + '"]').setAttribute('aria-expanded', 'false');
            if (isDisclosureExpanded(to)) to.dispatchEvent(new CustomEvent('bbcf:toggle'));
            else setDisclosureExpanded(to, true);
        });
    }
    const count = root.querySelector('#bbcf-context-messages');
    for (const button of root.querySelectorAll('[data-step]')) {
        button.addEventListener('click', () => {
            if (button.dataset.step === '1') count.stepUp();
            else count.stepDown();
            count.dispatchEvent(new Event('change', { bubbles: true }));
        });
    }
    const profiles = root.querySelector('[data-draft-profiles]');
    const imageHint = () => getSettings().apiType === 'naistera'
        ? 'Naistera · Проверяются только поля, без запроса к серверу'
        : 'Проверка доступа к списку моделей';
    root.querySelector('[data-check="image"]').textContent = imageHint();
    profiles.addEventListener('click', () => {
        const expanded = profiles.getAttribute('aria-expanded') === 'true';
        profiles.setAttribute('aria-expanded', String(!expanded));
        root.querySelector('#bbcf-forge-profiles').hidden = expanded;
    });
    const reset = event => {
        const panel = event.target.closest('.bbcf-connection');
        if (!panel && event.target.id !== 'bbcf-draft-temperature') return;
        const image = panel?.id === 'bbcf-images-tab';
        const settings = getSettings();
        if (image) {
            const note = root.querySelector('[data-check="image"]');
            note.textContent = imageHint();
        }
        if (!image || (settings.draftConnectionMode !== 'sillytavern' && (!settings.draftEndpoint || !settings.draftApiKey))) {
            root.querySelector('[data-check="draft"]').textContent = 'Короткий тестовый запрос к текстовой модели';
        }
    };
    root.addEventListener('input', reset);
    root.addEventListener('change', reset);
}

export function updateSettingsDashboard(root, settings, dashboard) {
    refreshLayoutThumbnails(root, settings);
    const ready = dashboard.imageReady && dashboard.draftReady;
    const profiles = root.querySelector('[data-draft-profiles]');
    profiles.hidden = settings.draftConnectionMode !== 'sillytavern';
    root.querySelector('#bbcf-forge-profiles').hidden = !profiles.hidden && profiles.getAttribute('aria-expanded') !== 'true';
    setDashboardCardState(root, 'images', ready);
    const compatible = settings.apiType === 'openai-images' && settings.openaiImageMode === 'compatible';
    root.querySelector('[data-size-policy]').hidden = !compatible;
    const external = compatible && ['auto', 'omit'].includes(settings.sizePolicy);
    root.querySelector('.bbcf-openai-size-row').hidden = external;
    const exact = root.querySelector('#bbcf-compatible-pixels').parentElement;
    exact.hidden = !compatible || settings.openaiSize !== 'custom' || settings.sizePolicy !== 'forge';
    root.querySelector('[data-size-label]').textContent = external
        ? settings.sizePolicy === 'omit' ? 'Без size' : 'size = auto'
        : comicSizeLabel(settings);
    for (const key of ['image', 'draft']) {
        root.querySelector('[data-dirty="' + key + '"]').hidden = !dashboard[key + 'Dirty'];
    }
    for (const node of root.querySelectorAll('.bbcf-model-row, .bbcf-size-fold')) {
        node.hidden = settings.apiType === 'naistera';
    }
    const pageMeta = root.querySelector('#bbcf-page-settings-meta');
    if (pageMeta) pageMeta.textContent = dashboard.recipeMeta;
    const referenceMeta = root.querySelector('#bbcf-reference-settings-meta');
    if (referenceMeta) referenceMeta.textContent = dashboard.referenceMeta;
    const imageMeta = root.querySelector('#bbcf-image-settings-meta');
    if (imageMeta) imageMeta.textContent = [dashboard.imageTitle, dashboard.draftTitle].join(' · ');
    const draftMeta = root.querySelector('#bbcf-draft-settings-meta');
    if (draftMeta) draftMeta.textContent = (settings.contextMessages ? 'Контекст: ' + settings.contextMessages : 'Без текста чата') + ' · Инструкции';
    const enabledLabel = root.querySelector('[data-bbcf-enabled-label]');
    if (enabledLabel) enabledLabel.textContent = settings.enabled ? 'Включено' : 'Выключено';
    const dashboardTitle = root.querySelector('[data-bbcf-dashboard-heading]');
    dashboardTitle.textContent = ready ? 'BB Comic Forge' : 'Первая иллюстрация';
    root.querySelector('[data-setup]').hidden = ready;
    const launch = root.querySelector('#bbcf-open-modal');
    launch.classList.toggle('bbcf-primary', ready);
    if (!ready) {
        root.dataset.firstArt = '1';
        root.querySelector('[data-setup-text]').textContent = dashboard.draftReady
            ? '✓ Текстовая модель · ' + dashboard.draftTitle
            : dashboard.imageReady ? '✓ Изображения · ' + dashboard.imageTitle : 'Подключи модели для изображений и черновика.';
        root.querySelector('[data-setup-action]').textContent = dashboard.imageReady
            ? 'Подключить текстовую модель' : 'Подключить модель изображений';
    }
}

function setDashboardCardState(root, key, ready) {
    const card = root?.querySelector(`[data-bbcf-dashboard-card="${key}"]`);
    if (!card) return;
    card.classList.toggle('is-ready', ready);
    card.classList.toggle('needs-attention', !ready);
    const statusNode = card.querySelector('[data-bbcf-dashboard-status]');
    if (statusNode) {
        statusNode.setAttribute('aria-label', ready ? 'Настроено' : 'Настроить');
        statusNode.className = `bbcf-status-chip ${ready ? 'is-ready' : 'needs-attention'}`;
        statusNode.innerHTML = ready
            ? '<i class="fa-solid fa-check"></i><span>Настроено</span>'
            : '<i class="fa-solid fa-circle-exclamation"></i><span>Настроить</span>';
    }
}
