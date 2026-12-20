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

export function updateSettingsDashboard(root, settings, dashboard) {
    refreshLayoutThumbnails(root, settings);
    setDashboardCardState(root, 'images', dashboard.imageReady);
    setDashboardCardState(root, 'draft', dashboard.draftReady);
    const pageMeta = root.querySelector('#bbcf-page-settings-meta');
    if (pageMeta) pageMeta.textContent = dashboard.recipeMeta;
    const referenceMeta = root.querySelector('#bbcf-reference-settings-meta');
    if (referenceMeta) referenceMeta.textContent = dashboard.referenceMeta;
    const imageMeta = root.querySelector('#bbcf-image-settings-meta');
    if (imageMeta) imageMeta.textContent = dashboard.imageTitle;
    const draftMeta = root.querySelector('#bbcf-draft-settings-meta');
    if (draftMeta) draftMeta.textContent = dashboard.draftTitle;
    const enabledLabel = root.querySelector('[data-bbcf-enabled-label]');
    if (enabledLabel) enabledLabel.textContent = settings.enabled ? 'Включено' : 'Выключено';
    const dashboardTitle = root.querySelector('[data-bbcf-dashboard-heading]');
    const step = root.querySelector('[data-first-step]');
    const ready = dashboard.imageReady && dashboard.draftReady;
    if (dashboardTitle) dashboardTitle.textContent = ready ? 'Готово к работе' : 'Начало работы';
    if (step) {
        step.hidden = ready;
        step.textContent = !dashboard.imageReady
            ? 'Начни с раздела «Генерация изображений». Выбери подключение и укажи параметры модели.'
            : 'Открой «AI-черновик» и выбери модель для подготовки сцены.';
    }
}

function setDashboardCardState(root, key, ready) {
    const card = root?.querySelector(`[data-bbcf-dashboard-card="${key}"]`);
    if (!card) return;
    card.classList.toggle('is-ready', ready);
    card.classList.toggle('needs-attention', !ready);
    const statusNode = card.querySelector('[data-bbcf-dashboard-status]');
    if (statusNode) {
        statusNode.setAttribute('aria-label', ready ? 'Готово' : 'Настроить');
        statusNode.className = `bbcf-status-chip ${ready ? 'is-ready' : 'needs-attention'}`;
        statusNode.innerHTML = ready
            ? '<i class="fa-solid fa-check"></i><span>Готово</span>'
            : '<i class="fa-solid fa-circle-exclamation"></i><span>Настроить</span>';
    }
}
