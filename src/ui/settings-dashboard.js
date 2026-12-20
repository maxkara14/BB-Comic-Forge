import { isDisclosureExpanded, setDisclosureExpanded } from './disclosure.js';

export function bindSettingsNavigation(root) {
    for (const card of root.querySelectorAll('[data-bbcf-open-settings]')) {
        const section = root.querySelector('#' + card.dataset.bbcfOpenSettings);
        const toggle = section.querySelector(':scope > .bbcf-disclosure-toggle');
        section.addEventListener('bbcf:toggle', event => {
            if (event.target !== section) return;
            const expanded = isDisclosureExpanded(section);
            card.setAttribute('aria-expanded', String(expanded));
            const target = expanded ? toggle : card;
            target.focus({ preventScroll: true });
            target.scrollIntoView({ block: expanded ? 'start' : 'nearest' });
        });
        card.addEventListener('click', () => setDisclosureExpanded(section, !isDisclosureExpanded(section)));
    }
}

export function updateSettingsDashboard(root, settings, dashboard) {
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
    if (dashboardTitle) dashboardTitle.textContent = dashboard.imageReady && dashboard.draftReady
        ? 'Готово к работе'
        : 'Заверши настройку';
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
