import { formatLabel, usesTags } from '../draft/formats.js';
// The library keeps preset discovery separate from the generation form so the primary workflow stays compact.
import { escapeHtml } from '../ui/html.js';
import { getLayoutPresetById, getStylePresetById } from './resolvers.js';
import { buildCatalogHtml } from './view.js';
import { comicExamples } from '../draft/view.js';
import { artPresets } from './illustration.js';
import { renderTagEditor } from './tag-styles.js';

export function buildPresetLibraryHtml(settings, { filter = 'all', query = '', illustration = false } = {}) {
    return `
        <div class="bbcf-preset-library" ${illustration ? 'data-art-context' : ''}>
            <header class="bbcf-preset-library-header">
                <span>
                    <strong><i class="fa-solid fa-palette"></i> Библиотека</strong>
                    <small>${illustration ? 'Иллюстрация' : 'Комикс'} · Comic Forge</small>
                </span>
                <div class="bbcf-preset-library-header-actions" ${illustration ? 'hidden' : ''}>
                    <button class="menu_button" type="button" data-bbcf-library-create title="Создать пресет из текущих настроек"><i class="fa-solid fa-plus"></i><span>Создать</span></button>
                    <button class="menu_button" type="button" data-bbcf-library-import><i class="fa-solid fa-file-import"></i><span>Импорт</span></button>
                    <input type="file" data-bbcf-library-import-file accept=".json,.bbcf-preset.json,application/json" hidden>
                </div>
            </header>
            <div class="bbcf-kind bbcf-library-switch" role="group" aria-label="Раздел библиотеки">
                <button type="button" data-library-section="presets" aria-pressed="true">Пресеты генерации</button>
                <button type="button" data-library-section="styles" aria-pressed="false">Стили</button>
                <button type="button" data-library-section="layouts" aria-pressed="false">Макеты</button>
            </div>
            <div data-library-panel="styles" hidden>
                <div class="bbcf-kind">
                    <button type="button" data-style-tab="text" aria-pressed="true">Текстовые</button>
                    <button type="button" data-style-tab="tags" aria-pressed="false">Теги NAI</button>
                </div>
                <div data-style-panel="text">${buildCatalogHtml('style')}</div>
                <div data-style-panel="tags" hidden>${renderTagEditor('library', true)}</div>
            </div>
            <div data-library-panel="layouts" hidden>${illustration ? '<small>Макеты страниц применяются в режиме комикса.</small>' : ''}${buildCatalogHtml('layout')}</div>
            <div data-library-panel="presets">
            <div class="bbcf-kind">
                <button type="button" data-library-mode="art" aria-pressed="${illustration}">Иллюстрации</button>
                <button type="button" data-library-mode="comic" aria-pressed="${!illustration}">Комиксы</button>
            </div>
            <small data-mode-note hidden>Чтобы применить пресет, открой соответствующий режим Кузницы.</small>
            <div class="bbcf-preset-library-toolbar">
                <div class="bbcf-preset-library-filters" role="group" aria-label="Фильтр пресетов" ${illustration ? 'hidden' : ''}>
                    ${filterButton('all', 'Все', filter)}
                    ${filterButton('mine', 'Мои', filter)}
                    ${filterButton('imported', 'Импортированные', filter)}
                </div>
                <div class="bbcf-preset-library-columns" role="group" aria-label="Количество колонок">
                    <i class="fa-solid fa-table-columns" title="Количество колонок"></i>
                    ${columnButton(2, settings.presetLibraryColumns)}
                    ${columnButton(4, settings.presetLibraryColumns)}
                    ${columnButton(6, settings.presetLibraryColumns)}
                </div>
                <label class="bbcf-preset-library-search">
                    <i class="fa-solid fa-magnifying-glass"></i>
                    <input class="text_pole" type="search" data-bbcf-library-search value="${escapeHtml(query)}" placeholder="Поиск пресета">
                </label>
            </div>
            <div class="bbcf-preset-library-grid">
                ${buildPresetLibraryCardsHtml(settings, { filter, query, illustration })}
            </div>
            </div>
        </div>
    `;
}

export function buildPresetLibraryCardsHtml(settings, { filter = 'all', query = '', illustration = false } = {}) {
    const normalizedQuery = String(query || '').trim().toLocaleLowerCase();
    if (illustration) {
        const owned = new Set((settings.illustrationPresets || []).map(p => p.id));
        return artPresets(settings).filter(p => [p.label, p.styleTags, p.draftPrompt].some(text => String(text || '').toLocaleLowerCase().includes(normalizedQuery)))
            .map(p => `<article class="bbcf-preset-library-card">
                <div class="bbcf-preset-library-card-head">
                    <span class="bbcf-preset-card-icon"><i class="fa-solid fa-image"></i></span>
                    <span class="bbcf-preset-library-card-title"><strong>${escapeHtml(p.label)}</strong>
                        <small>${owned.has(p.id) ? 'Мой' : 'Встроенный'} · ${escapeHtml(p.aspectRatio)} · ${formatLabel(p.promptFormat)}</small>
                    </span>
                </div>
                <p>${escapeHtml(p.styleTags || getStylePresetById(p.stylePreset, settings)?.label || '')}</p>
                ${detailsSection('Инструкция AI', p.draftPrompt)}
                <footer><button type="button" class="menu_button bbcf-primary" data-bbcf-library-action="art" data-preset-id="${escapeHtml(p.id)}">Выбрать</button>
                    ${presetMenu(p.id, owned.has(p.id), true)}
                </footer>
            </article>`).join('') || '<p>Подходящих пресетов нет.</p>';
    }
    const entries = filter === 'all' ? [...settings.draftPromptPresets, ...comicExamples(settings)] : settings.draftPromptPresets;
    const presets = entries.filter(preset => {
        const imported = Boolean(preset.importedAt);
        if (filter === 'mine' && imported) return false;
        if (filter === 'imported' && !imported) return false;
        if (!normalizedQuery) return true;
        return [preset.label, preset.description, preset.author, preset.styleTags, ...(preset.tags || []), preset.recommendations?.model]
            .some(value => String(value || '').toLocaleLowerCase().includes(normalizedQuery));
    });
    return presets.length
        ? presets.map(preset => buildPresetCardHtml(settings, preset)).join('')
        : buildEmptyLibraryHtml(settings, filter, normalizedQuery);
}

export function buildPresetDetailsHtml(settings, preset) {
    const style = getStylePresetById(preset.stylePreset, settings);
    const layout = getLayoutPresetById(preset.layout, settings);
    const recommendation = [preset.recommendations?.apiType, preset.recommendations?.model, preset.recommendations?.size, preset.recommendations?.quality]
        .filter(Boolean).join(' · ');
    return `
        <div class="bbcf-preset-details">
            <header>
                <span class="bbcf-preset-card-icon ${preset.importedAt ? 'is-imported' : ''}"><i class="fa-solid ${preset.importedAt ? 'fa-file-arrow-down' : 'fa-palette'}"></i></span>
                <span><strong>${escapeHtml(preset.label)}</strong><small>${!settings.draftPromptPresets.includes(preset) ? 'Встроенный' : preset.importedAt ? 'Импортированный пресет' : 'Мой пресет'}</small></span>
            </header>
            ${preset.description ? `<p>${escapeHtml(preset.description)}</p>` : ''}
            ${preset.author ? `<p class="bbcf-muted">Автор: ${escapeHtml(preset.author)}</p>` : ''}
            <div class="bbcf-preset-details-grid">
                <span><small>Режим</small><b>${escapeHtml(modeLabel(preset.generationMode))}</b></span>
                <span><small>Панели</small><b>${escapeHtml(panelLabel(preset.panelCount))}</b></span>
                <span><small>Стиль</small><b>${usesTags(preset.promptFormat) ? formatLabel(preset.promptFormat) : escapeHtml(style?.label || 'Не найден')}</b></span>
                <span><small>Макет</small><b>${escapeHtml(layout?.label || layout?.id || 'Не найден')}</b></span>
            </div>
            ${recommendation ? `<p class="bbcf-preset-recommendation"><b>Рекомендация:</b> ${escapeHtml(recommendation)}</p>` : ''}
            ${detailsSection('AI-черновик', preset.draftPrompt)}
            ${detailsSection('Дополнительные инструкции', preset.customPrompt)}
            ${usesTags(preset.promptFormat) ? detailsSection(formatLabel(preset.promptFormat), preset.styleTags || 'Без тегов стиля') : ''}
            ${detailsSection('Negative prompt', preset.negativePrompt)}
        </div>
    `;
}

function buildPresetCardHtml(settings, preset) {
    const style = getStylePresetById(preset.stylePreset, settings);
    const layout = getLayoutPresetById(preset.layout, settings);
    const imported = Boolean(preset.importedAt);
    const builtin = !settings.draftPromptPresets.includes(preset);
    const active = settings.activeDraftPromptPresetId === preset.id;
    const description = preset.description || (usesTags(preset.promptFormat) ? preset.styleTags || 'Danbooru' : style?.label || 'Сохранённый стиль');
    const tags = (preset.tags || []).slice(0, 4);
    const model = preset.recommendations?.model;
    return `
        <article class="bbcf-preset-library-card${active ? ' is-active' : ''}" data-bbcf-library-card="${escapeHtml(preset.id)}">
            <div class="bbcf-preset-library-card-head">
                <span class="bbcf-preset-card-icon ${imported ? 'is-imported' : ''}"><i class="fa-solid ${imported ? 'fa-file-arrow-down' : 'fa-palette'}"></i></span>
                <span class="bbcf-preset-library-card-title">
                    <strong>${escapeHtml(preset.label)}</strong>
                    <small>${builtin ? 'Встроенный' : imported ? 'Импортированный' : 'Мой пресет'}${preset.author ? ` · ${escapeHtml(preset.author)}` : ''}</small>
                </span>
                ${active ? '<span class="bbcf-preset-active-badge" title="Активный пресет"><i class="fa-solid fa-check"></i></span>' : ''}
            </div>
            <p>${escapeHtml(description)}</p>
            <div class="bbcf-preset-card-tags">
                ${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join('')}
                ${model ? `<span><i class="fa-solid fa-microchip"></i> ${escapeHtml(model)}</span>` : ''}
            </div>
            <div class="bbcf-preset-card-meta">
                <span>${formatLabel(preset.promptFormat)} · ${escapeHtml(layout?.label || layout?.id || 'Макет')}</span>
                <span><i class="fa-solid fa-table-cells-large"></i> ${escapeHtml(panelLabel(preset.panelCount))}</span>
                <span><i class="fa-solid fa-bolt"></i> ${preset.generationMode === 'single' ? 'Экономно' : 'По панелям'}</span>
            </div>
            <footer>
                <button type="button" class="menu_button" data-bbcf-library-action="view" data-preset-id="${escapeHtml(preset.id)}" aria-label="Посмотреть пресет"><i class="fa-solid fa-eye"></i></button>
                <button class="menu_button bbcf-primary" type="button" data-bbcf-library-action="apply" data-preset-id="${escapeHtml(preset.id)}" ${active ? 'disabled' : ''}><i class="fa-solid fa-check"></i><span>${active ? 'Используется' : 'Использовать'}</span></button>
                ${presetMenu(preset.id, !builtin, false)}
            </footer>
        </article>
    `;
}

function filterButton(value, label, active) {
    return `<button type="button" class="${active === value ? 'is-active' : ''}" data-bbcf-library-filter="${value}" aria-pressed="${active === value}">${label}</button>`;
}

function columnButton(value, active) {
    const selected = Number(active) === value;
    return `<button type="button" class="${selected ? 'is-active' : ''}" data-bbcf-library-columns="${value}" aria-label="${value} колонки" aria-pressed="${selected}">${value}</button>`;
}

function presetMenu(id, owned, art) {
    const actions = [menuAction('duplicate', id, 'fa-copy', 'Дублировать')];
    if (owned) {
        actions.unshift(menuAction('rename', id, 'fa-pen', 'Переименовать'));
        if (!art) {
            actions.unshift(menuAction('update', id, 'fa-arrows-rotate', 'Обновить текущими'));
            actions.push(menuAction('export', id, 'fa-file-export', 'Экспортировать'));
        }
        actions.push(menuAction('delete', id, 'fa-trash-can', 'Удалить', true));
    }
    return `<details class="bbcf-preset-action-menu">
        <summary class="menu_button" aria-label="Действия с пресетом"><i class="fa-solid fa-ellipsis-vertical"></i></summary>
        <div class="bbcf-preset-action-popover">${actions.join('')}</div>
    </details>`;
}

function menuAction(action, id, icon, label, danger = false) {
    return `<button type="button" class="${danger ? 'is-danger' : ''}" data-bbcf-library-action="${action}" data-preset-id="${escapeHtml(id)}"><i class="fa-solid ${icon}"></i><span>${label}</span></button>`;
}

function buildEmptyLibraryHtml(settings, filter, query) {
    if (!settings.draftPromptPresets.length && !query && filter === 'mine') {
        return '<div class="bbcf-preset-library-empty"><i class="fa-solid fa-layer-group"></i><strong>Библиотека пока пуста</strong><span>Создай пресет из текущих настроек или импортируй готовый файл.</span></div>';
    }
    const reason = query ? 'По запросу ничего не найдено.' : filter === 'imported' ? 'Импортированных пресетов пока нет.' : 'В этой категории пока нет пресетов.';
    return `<div class="bbcf-preset-library-empty"><i class="fa-solid fa-magnifying-glass"></i><strong>Нет результатов</strong><span>${reason}</span></div>`;
}

function detailsSection(title, value) {
    const text = String(value || '').trim();
    if (!text) return '';
    return `<details><summary>${title}</summary><pre>${escapeHtml(text)}</pre></details>`;
}

function modeLabel(mode) {
    return mode === 'single' ? 'Экономный режим' : 'По отдельным панелям';
}

function panelLabel(value) {
    const count = Number(value) || 1;
    return `${count} ${count === 1 ? 'панель' : count >= 2 && count <= 4 ? 'панели' : 'панелей'}`;
}
