import { getLayoutColumnCount, getPanelColumnSpan } from '../comic/render.js';
import { MAX_PANELS } from '../core/constants.js';
import { escapeHtml, option } from '../ui/html.js';
import { ASPECT_PATTERNS, STYLE_PRESETS } from './builtins.js';
import { describeLayoutIntent } from './resolvers.js';

export function buildStyleOptionsHtml(settings, selected) {
    const base = Object.entries(STYLE_PRESETS).map(([key, preset]) => option(key, selected, preset.label)).join('');
    const saved = settings.savedStyles.map(style => option(`saved:${style.id}`, selected, `★ ${style.label}`)).join('');
    return `${base}${saved}`;
}

export function buildLayoutOptionsHtml(settings, selected) {
    const base = Object.entries({
        webtoon: 'Webtoon vertical',
        grid: 'Grid',
        cinematic: 'Cinematic',
        manga: 'Manga',
        dramatic: 'Dramatic',
    }).map(([key, label]) => option(key, selected, label)).join('');
    const saved = settings.savedLayouts.map(layout => option(`saved:${layout.id}`, selected, `★ ${layout.label}`)).join('');
    return `${base}${saved}`;
}

// Show the reading order of separately rendered panels. Saved layouts use a vertical strip.
export function layoutThumbnail(layout, pattern, count = pattern.length) {
    const columns = getLayoutColumnCount(layout);
    const cells = [];
    const rows = [];
    let used = columns;
    for (let i = 0; i < Math.min(count, MAX_PANELS); i++) {
        const span = getPanelColumnSpan(layout, i + 1) || 1;
        if (used + span > columns) {
            rows.push(0);
            used = 0;
        }
        const [width, height] = String(pattern[i % pattern.length]).split(':').map(Number);
        const weight = Math.max(0.5, Math.min(2, height / width || 1));
        rows[rows.length - 1] = Math.max(rows.at(-1), weight * span / columns);
        cells.push(`<i style="grid-column:span ${span}"></i>`);
        used += span;
    }
    const grid = `grid-template-columns:repeat(${columns},1fr);grid-template-rows:${rows.map(size => size + 'fr').join(' ')}`;
    return `<div class="bbcf-layout-thumb" aria-hidden="true" style="${grid}">${cells.join('')}</div>`;
}

const CATALOG_PAGE_SIZE = 5;

export function catalogPage(settings, kind, query, page) {
    const layouts = kind === 'layout';
    const builtin = layouts
        ? Object.entries(ASPECT_PATTERNS).map(([id, pattern]) => ({
            label: id, pattern, layout: id, id, intent: describeLayoutIntent(id, 1, 4, settings),
        }))
        : Object.entries(STYLE_PRESETS).filter(([, item]) => item.prompt).map(([id, item]) => ({ ...item, id }));
    const saved = layouts ? settings.savedLayouts : settings.savedStyles;
    const items = [...saved.map(item => ({ ...item, savedId: item.id })), ...builtin];
    const search = query.trim().toLowerCase();
    const matches = items.filter(item => [item.label, item.prompt, item.intent, item.pattern?.join(' ')]
        .some(value => value?.toLowerCase().includes(search)));
    const pages = Math.ceil(matches.length / CATALOG_PAGE_SIZE);
    const current = Math.max(0, Math.min(page, pages - 1));
    const start = current * CATALOG_PAGE_SIZE;
    const html = matches.slice(start, start + CATALOG_PAGE_SIZE).map(item => {
        const name = escapeHtml(item.label);
        const description = escapeHtml(layouts ? item.intent || '' : item.prompt);
        const ratios = layouts ? escapeHtml(item.pattern.join(' · ')) : '';
        const icon = layouts ? layoutThumbnail(item.layout, item.pattern) : '<i class="fa-solid fa-palette"></i>';
        return `<details class="bbcf-catalog-item" data-bbcf-native-details>
            <summary>${icon}<span>${item.savedId ? '★ ' : ''}${name}</span><i class="fa-solid fa-chevron-down"></i></summary>
            <div class="bbcf-catalog-description">
                ${ratios ? `<small class="bbcf-layout-pattern">${ratios}</small>` : ''}
                ${description ? `<p>${description}</p>` : ''}
                <button type="button" class="menu_button" data-apply-item="${escapeHtml(item.savedId ? 'saved:' + item.savedId : item.id)}" data-item-type="${kind}">Применить</button>
                ${item.savedId ? `<button type="button" class="menu_button bbcf-danger" data-bbcf-delete-${layouts ? 'layout' : 'style'}="${escapeHtml(item.savedId)}"><i class="fa-solid fa-trash-can"></i>Удалить ${layouts ? 'макет' : 'стиль'}</button>` : ''}
            </div>
        </details>`;
    }).join('');
    return { html, pages, current, total: matches.length };
}

export function buildCatalogHtml(fixed = '') {
    return `<div class="bbcf-catalog" data-bbcf-preset-list="${fixed}">
        <div class="bbcf-catalog-tabs" ${fixed ? 'hidden' : ''} role="group" aria-label="Категория">
            <button type="button" data-kind="style" aria-pressed="true">Стили</button>
            <button type="button" data-kind="layout" aria-pressed="false">Макеты</button>
        </div>
        <input type="search" class="text_pole" aria-label="Поиск в каталоге" placeholder="Поиск по названию и описанию">
        <div data-items></div>
        <div class="bbcf-catalog-pages">
            <button type="button" data-prev aria-label="Предыдущая страница"><i class="fa-solid fa-chevron-left"></i></button>
            <small role="status"></small>
            <button type="button" data-next aria-label="Следующая страница"><i class="fa-solid fa-chevron-right"></i></button>
        </div>
    </div>`;
}

export function bindCatalog(root, getSettings) {
    for (const catalog of root.querySelectorAll('[data-bbcf-preset-list]')) bindList(catalog, getSettings);
}

function bindList(catalog, getSettings) {
    const tabs = catalog.querySelectorAll('[data-kind]');
    const search = catalog.querySelector('input');
    const items = catalog.querySelector('[data-items]');
    const prev = catalog.querySelector('[data-prev]');
    const next = catalog.querySelector('[data-next]');
    let kind = catalog.dataset.bbcfPresetList || 'style';
    let page = 0;
    function render() {
        const result = catalogPage(getSettings(), kind, search.value, page);
        page = result.current;
        items.innerHTML = result.html;
        if (kind === 'layout' && catalog.closest('#bbcf-illustration-form, [data-art-context]')) {
            for (const button of items.querySelectorAll('[data-apply-item]')) button.hidden = true;
        }
        prev.hidden = next.hidden = result.pages < 2;
        prev.disabled = page === 0;
        next.disabled = page + 1 >= result.pages;
        catalog.querySelector('[role=status]').textContent = !result.total ? 'Ничего не найдено'
            : result.pages > 1 ? `${page + 1} из ${result.pages} · всего ${result.total}` : `Всего: ${result.total}`;
    }
    for (const tab of tabs) tab.addEventListener('click', () => {
        if (kind === tab.dataset.kind) return;
        kind = tab.dataset.kind;
        for (const item of tabs) item.setAttribute('aria-pressed', String(item === tab));
        search.value = '';
        page = 0;
        render();
    });
    // Browsing the catalog must not count as a draft edit or submit the comic form.
    search.addEventListener('input', event => {
        event.stopPropagation();
        page = 0;
        render();
    });
    search.addEventListener('change', event => event.stopPropagation());
    search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
    prev.addEventListener('click', () => { page--; render(); });
    next.addEventListener('click', () => { page++; render(); });
    items.addEventListener('toggle', event => {
        if (event.target.open) {
            for (const item of items.querySelectorAll('details[open]')) {
                if (item !== event.target) item.open = false;
            }
        }
    }, true);
    catalog.addEventListener('bbcf:refresh', render);
    render();
}

export function editorCatalog(key) {
    return `
    <details class="bbcf-advanced">
        <summary><i class="fa-solid fa-palette"></i><span>Каталог стилей и макетов</span></summary>
        <div class="bbcf-advanced-body bbcf-preset-examples">
            ${buildCatalogHtml()}
            <div class="bbcf-preset-save-grid">
                <details class="bbcf-preset-save-card">
                    <summary><i class="fa-solid fa-plus"></i> Сохранить стиль</summary>
                    <input id="bbcf-${key}-save-style-name" class="text_pole" type="text" placeholder="Название стиля">
                    <textarea id="bbcf-${key}-save-style-prompt" class="text_pole" rows="4" placeholder="Линия, цвет, свет, детализация, настроение."></textarea>
                    <button class="menu_button" type="button" id="bbcf-${key}-save-style"><i class="fa-solid fa-floppy-disk"></i><span>Сохранить стиль</span></button>
                </details>
                <details class="bbcf-preset-save-card">
                    <summary><i class="fa-solid fa-plus"></i> Сохранить макет</summary>
                    <input id="bbcf-${key}-save-layout-name" class="text_pole" type="text" placeholder="Название макета">
                    <input id="bbcf-${key}-save-layout-pattern" class="text_pole" type="text" placeholder="9:16, 1:1, 16:9, 3:4">
                    <input id="bbcf-${key}-save-layout-intent" class="text_pole" type="text" placeholder="Коротко: какой ритм у страницы">
                    <button class="menu_button" type="button" id="bbcf-${key}-save-layout"><i class="fa-solid fa-table-cells-large"></i><span>Сохранить макет</span></button>
                </details>
            </div>
        </div>
    </details>`;
}
