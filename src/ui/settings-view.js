import { converterEditor, formatPicker } from './converter.js';
import { MAX_CONCURRENCY, MAX_PANELS, MAX_PREVIOUS_CONTEXT_IMAGES } from '../core/constants.js';
import { buildCatalogHtml, buildLayoutOptionsHtml, buildStyleOptionsHtml } from '../presets/view.js';
import {
    buildDraftConnectionProfileOptionsHtml,
    buildDraftModelOptionsHtml,
    buildImageConnectionProfileOptionsHtml,
    getActiveDraftConnectionProfile,
    getActiveImageConnectionProfile,
    getDraftEndpointPlaceholder,
    getDraftModelPlaceholder,
    getEndpointPlaceholder,
} from '../providers/view.js';
import { buildReferenceSettingsHtml, buildStyleReferenceSettingsHtml, buildWardrobeSummaryHtml } from '../wardrobe/view.js';
import { escapeHtml, option } from './html.js';
import { getImageQualityOptions } from '../providers/image-options.js';
import { illustrationInstruction } from '../draft/illustration.js';
import { illustrationPromptHint } from './illustration.js';

function settingsCard(section, key, icon, title) {
    return `<button type="button" class="bbcf-dashboard-card" data-bbcf-dashboard-card="${key}" data-bbcf-open-settings="${section}" aria-controls="${section}" aria-expanded="false">
        <span class="bbcf-dashboard-icon"><i class="fa-solid ${icon}"></i></span>
        <span class="bbcf-dashboard-copy"><strong>${title}</strong><small id="${section}-meta"></small></span>
        <span data-bbcf-dashboard-status></span>
        <i class="fa-solid fa-chevron-right bbcf-dashboard-arrow"></i>
    </button>`;
}

export function renderSettingsHtml(settings, { draftTavernProfileOptionsHtml = '' } = {}) {
    const activeImageConnectionProfile = getActiveImageConnectionProfile(settings);
    const activeDraftConnectionProfile = getActiveDraftConnectionProfile(settings);
    return `
        <div class="inline-drawer-toggle inline-drawer-header">
            <b><i class="fa-solid fa-book-open"></i> BB Comic Forge</b>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content">
            <div class="bbcf-settings-body">
                <section class="bbcf-section bbcf-dashboard">
                    <div class="bbcf-dashboard-heading">
                        <div>
                            <h4 class="bbcf-section-title"><i class="fa-solid fa-wand-magic-sparkles"></i><span data-bbcf-dashboard-heading>Готово к работе</span></h4>
                        </div>
                        <div class="bbcf-dashboard-heading-actions">
                            <label class="bbcf-toggle-pill"><input type="checkbox" id="bbcf-enabled" ${settings.enabled ? 'checked' : ''}><span data-bbcf-enabled-label>${settings.enabled ? 'Включено' : 'Выключено'}</span></label>
                        </div>
                    </div>
                    <div data-setup hidden>
                        <div data-setup-text></div>
                        <div><i class="fa-solid fa-check"></i> Готовые пресеты</div>
                        <button class="menu_button bbcf-primary" type="button" data-setup-action></button>
                    </div>
                    <button class="menu_button bbcf-primary bbcf-dashboard-open" type="button" id="bbcf-open-modal"><i class="fa-solid fa-book-open"></i><span>Открыть Кузницу</span></button>
                    <nav class="bbcf-dashboard-grid" aria-label="Разделы настроек Comic Forge">
                        ${settingsCard('bbcf-image-settings', 'images', 'fa-plug', 'Подключения')}
                        <button class="bbcf-dashboard-card" type="button" data-bbcf-open-preset-library>
                            <span class="bbcf-dashboard-icon"><i class="fa-solid fa-palette"></i></span>
                            <span class="bbcf-dashboard-copy"><strong>Библиотека</strong><small>Пресеты, стили и макеты</small></span>
                            <i class="fa-solid fa-chevron-right bbcf-dashboard-arrow"></i>
                        </button>
                        <button class="bbcf-dashboard-card" type="button" id="bbcf-quick-wardrobe">
                            <span class="bbcf-dashboard-icon"><i class="fa-solid fa-shirt"></i></span>
                            <span class="bbcf-dashboard-copy"><strong>Гардероб</strong><small>Одежда и образы</small></span>
                            <i class="fa-solid fa-chevron-right bbcf-dashboard-arrow"></i>
                        </button>
                        ${settingsCard('bbcf-draft-settings', 'draft', 'fa-scroll', 'Инструкции AI')}
                        ${settingsCard('bbcf-page-settings', 'recipe', 'fa-table-cells-large', 'Параметры комикса')}
                        ${settingsCard('bbcf-reference-settings', 'references', 'fa-users', 'Персонажи и референсы')}
                    </nav>
                    <details class="bbcf-dashboard-preferences">
                        <summary><i class="fa-solid fa-sliders"></i><span>Общие настройки</span></summary>
                        <div class="bbcf-dashboard-preferences-body">
                            <label class="checkbox_label"><input type="checkbox" id="bbcf-show-fab" ${settings.showFab ? 'checked' : ''}> <span>Показывать плавающую кнопку</span></label>
                            <label class="checkbox_label"><input type="checkbox" id="bbcf-auto-mode" ${settings.autoMode ? 'checked' : ''}> <span>Автоматически после ответа бота</span></label>
                        </div>
                    </details>
                    <details id="bbcf-legacy-profile" class="bbcf-dashboard-preferences bbcf-hidden">
                        <summary><i class="fa-solid fa-clock-rotate-left"></i><span>Восстановить данные из старой версии</span></summary>
                        <div class="bbcf-dashboard-preferences-body">
                            <p class="bbcf-hint">Если после обновления в этом чате что-то пропало, проверь найденные записи. Они могут относиться к другому чату.</p>
                            <label for="bbcf-legacy-choice">Что найдено</label>
                            <select id="bbcf-legacy-choice" class="text_pole" aria-describedby="bbcf-legacy-summary"></select>
                            <small id="bbcf-legacy-summary" class="bbcf-hint" aria-live="polite"></small>
                            <p class="bbcf-hint">Добавятся только недостающие данные. Если найдена история, она станет доступна для просмотра. Текущие записи и оригиналы сохранятся.</p>
                            <button type="button" class="menu_button" id="bbcf-link-legacy">Проверить перед восстановлением</button>
                        </div>
                    </details>
                </section>

                <details class="bbcf-section bbcf-settings-details" id="bbcf-image-settings">
                    <summary class="bbcf-section-title"><span><i class="fa-solid fa-plug"></i> Подключения</span></summary>
                    <div class="bbcf-connection-tabs" role="group" aria-label="Назначение подключения">
                        <button type="button" data-connection="image" aria-pressed="true" aria-controls="bbcf-images-tab"><i class="fa-solid fa-image"></i>Изображения</button>
                        <button type="button" data-connection="draft" aria-pressed="false" aria-controls="bbcf-drafts-tab"><i class="fa-solid fa-pen"></i>Черновик</button>
                    </div>
                    <div id="bbcf-images-tab" class="bbcf-connection">
                        <div class="bbcf-connection-pair">
                            <div class="bbcf-row">
                                <label for="bbcf-image-connection-profile">Профиль</label>
                                <select id="bbcf-image-connection-profile" class="text_pole">
                                    ${buildImageConnectionProfileOptionsHtml(settings)}
                                </select>
                            </div>
                            <button type="button" class="menu_button" data-manage-profile aria-label="Управление профилем" aria-expanded="false" aria-controls="bbcf-image-manage"><i class="fa-solid fa-gear"></i></button>
                        </div>
                        <small class="bbcf-profile-dirty" data-dirty="image" hidden>Настройки отличаются от профиля</small>
                        <div id="bbcf-image-manage" class="bbcf-profile-tools" hidden>
                            <div class="bbcf-row">
                                <label for="bbcf-image-connection-profile-name">Название профиля</label>
                                <input id="bbcf-image-connection-profile-name" class="text_pole" type="text" value="${escapeHtml(activeImageConnectionProfile?.label || '')}" placeholder="Например: Nano Banana refs">
                            </div>
                            <div class="bbcf-compact-actions bbcf-image-profile-actions">
                                <button class="menu_button" type="button" id="bbcf-save-image-connection-profile" ${activeImageConnectionProfile ? '' : 'disabled'}><i class="fa-solid fa-bookmark"></i><span>Обновить выбранный</span></button>
                                <button class="menu_button" type="button" id="bbcf-new-image-connection-profile"><i class="fa-solid fa-plus"></i><span>Сохранить как новый…</span></button>
                                <button class="menu_button bbcf-danger" type="button" id="bbcf-delete-image-connection-profile" ${activeImageConnectionProfile ? '' : 'disabled'}><i class="fa-solid fa-trash-can"></i><span>Удалить профиль…</span></button>
                            </div>
                        </div>
                        <div class="bbcf-row">
                            <label for="bbcf-api-type">Тип API</label>
                            <select id="bbcf-api-type" class="text_pole">
                                <option value="gemini" ${settings.apiType === 'gemini' ? 'selected' : ''}>Gemini / Nano Banana</option>
                                <option value="openai-chat" ${settings.apiType === 'openai-chat' ? 'selected' : ''}>OpenAI chat.completions image</option>
                                <option value="openai-images" ${settings.apiType === 'openai-images' ? 'selected' : ''}>OpenAI Images</option>
                                <option value="naistera" ${settings.apiType === 'naistera' ? 'selected' : ''}>Naistera</option>
                            </select>
                        </div>
                        <div class="bbcf-row bbcf-provider-address">
                            <label for="bbcf-endpoint">Адрес сервера</label>
                            <input id="bbcf-endpoint" class="text_pole" type="text" value="${escapeHtml(settings.endpoint)}" placeholder="${escapeHtml(getEndpointPlaceholder(settings.apiType))}">
                        </div>
                        <div class="bbcf-row">
                            <label for="bbcf-api-key">API-ключ</label>
                            <input id="bbcf-api-key" class="text_pole" type="password" value="${escapeHtml(settings.apiKey)}">
                        </div>
                        <div class="bbcf-row bbcf-model-row">
                            <label for="bbcf-model">Модель</label>
                            <div class="bbcf-model-picker">
                                <input id="bbcf-model" class="text_pole" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="bbcf-model-options" autocomplete="off" spellcheck="false" value="${escapeHtml(settings.model)}" placeholder="Название модели">
                                <button class="menu_button bbcf-reload" type="button" id="bbcf-load-models" aria-label="Обновить список моделей" title="Обновить список моделей"><i class="fa-solid fa-rotate"></i></button>
                                <div id="bbcf-model-options" class="bbcf-model-options" role="listbox" aria-label="Модели подключения" hidden></div>
                            </div>
                        </div>
                        <div class="bbcf-grid-2 bbcf-naistera-row">
                            <div class="bbcf-row">
                                <label for="bbcf-naistera-model">Модель Naistera</label>
                                <select id="bbcf-naistera-model" class="text_pole">
                                    ${option('grok', settings.naisteraModel)}
                                    ${option('grok-pro', settings.naisteraModel)}
                                    ${option('nano banana', settings.naisteraModel)}
                                    ${option('novelai', settings.naisteraModel)}
                                </select>
                            </div>
                            <div class="bbcf-row">
                                <label for="bbcf-naistera-preset">Пресет Naistera</label>
                                <input id="bbcf-naistera-preset" class="text_pole" type="text" value="${escapeHtml(settings.naisteraPreset)}">
                            </div>
                        </div>
                        <button class="bbcf-check" type="button" id="bbcf-test-api"><i class="fa-solid fa-wifi"></i>Проверить подключение</button>
                        <small role="status" class="bbcf-check-note" data-check="image">Проверка доступа к списку моделей</small>
                        ${formatPicker('', settings)}
                        <details class="bbcf-advanced bbcf-size-fold">
                            <summary><i class="fa-solid fa-crop-simple"></i>Параметры изображения<small data-size-label></small></summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-row bbcf-openai-row">
                                    <label for="bbcf-image-parameter-mode">Параметры модели</label>
                                    <select id="bbcf-image-parameter-mode" class="text_pole">
                                        ${option('compatible', settings.openaiImageMode, 'Обычный OpenAI-compatible')}
                                        ${option('gpt-image', settings.openaiImageMode, 'GPT Image 1 / 1.5 / Mini')}
                                        ${option('gpt-image-2', settings.openaiImageMode, 'GPT Image 2')}
                                        ${option('gpt-image-2.5', settings.openaiImageMode, 'GPT Image 2.5 (Flare / Sunburst)')}
                                        ${option('grok', settings.openaiImageMode, 'Grok Imagine Image 2.0')}
                                    </select>
                                    <small>Выберите формат API модели. Для прокси режим задаётся вручную и сохраняется в профиле.</small>
                                </div>
                                <div class="bbcf-grid-2">
                                    <div class="bbcf-row" data-size-policy>
                                        <label for="bbcf-size-policy">Передача размера</label>
                                        <select id="bbcf-size-policy" class="text_pole">
                                            ${option('forge', settings.sizePolicy, 'Из Кузницы')}
                                            ${option('auto', settings.sizePolicy, 'Авто · size = auto')}
                                            ${option('omit', settings.sizePolicy, 'Не передавать size')}
                                        </select>
                                        <small>Для обоих режимов. Без точного размера разрешение выбирает сервер.</small>
                                    </div>
                                    <div class="bbcf-row bbcf-openai-row bbcf-openai-size-row">
                                        <label for="bbcf-openai-size">Размер комикса, пикс.</label>
                                        <select id="bbcf-openai-size" class="text_pole"></select>
                                        <label hidden>Ширина × высота
                                            <input id="bbcf-compatible-pixels" class="text_pole" maxlength="32" placeholder="1536x2048" value="${escapeHtml(settings.compatiblePixels || '')}">
                                        </label>
                                        <small>Для каждой панели или страницы целиком. В иллюстрации размер выбирается отдельно.</small>
                                    </div>
                                    <div class="bbcf-row bbcf-openai-row">
                                        <label for="bbcf-openai-quality">Качество</label>
                                        <select id="bbcf-openai-quality" class="text_pole">
                                            ${getImageQualityOptions(settings).map(value => option(value, settings.openaiQuality)).join('')}
                                        </select>
                                    </div>
                                </div>
                                <div class="bbcf-grid-2">
                                    <div class="bbcf-row bbcf-image-parameters-row bbcf-hidden">
                                        <label for="bbcf-image-resolution">Разрешение</label>
                                        <select id="bbcf-image-resolution" class="text_pole"></select>
                                        <small>GPT: ориентир длинной стороны — 1024/2048/3840 px. Для 1K размер может увеличиться до минимальной площади API. Grok: 1K или 2K.</small>
                                    </div>
                                    <div class="bbcf-row bbcf-image-parameters-row bbcf-hidden">
                                        <label for="bbcf-image-aspect-ratio">Пропорции</label>
                                        <select id="bbcf-image-aspect-ratio" class="text_pole"></select>
                                    </div>
                                </div>
                                <div class="bbcf-row bbcf-custom-size-row bbcf-hidden">
                                    <label for="bbcf-openai-custom-size">Точный размер GPT (необязательно)</label>
                                    <input id="bbcf-openai-custom-size" class="text_pole" type="text" value="${escapeHtml(settings.openaiCustomSize || '')}" placeholder="Например, 2560x1440">
                                    <small>Заменяет выбранные разрешение и пропорции. Стороны кратны 16, до 3840 px; до 8 294 400 пикселей. Размеры выше 2560×1440 по площади экспериментальные. Автоматический размер 4K уменьшается до лимита площади.</small>
                                </div>
                                <div class="bbcf-row bbcf-image-size-row">
                                    <label for="bbcf-image-size">Размер картинки</label>
                                    <select id="bbcf-image-size" class="text_pole">
                                        ${option('1K', settings.imageSize)}
                                        ${option('2K', settings.imageSize)}
                                        ${option('4K', settings.imageSize)}
                                        ${option('8K', settings.imageSize, '8K · Nano Banana 3')}
                                    </select>
                                </div>
                            </div>
                        </details>
                        <details class="bbcf-advanced">
                            <summary><i class="fa-solid fa-sliders"></i>Дополнительно</summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-row">
                                    <label for="bbcf-timeout">Таймаут, сек</label>
                                    <input id="bbcf-timeout" class="text_pole" type="number" min="30" max="600" value="${Math.round(settings.timeoutMs / 1000)}">
                                </div>
                                <p class="bbcf-hint bbcf-provider-note" id="bbcf-provider-note"></p>
                            </div>
                        </details>
                    </div>
                    <div id="bbcf-drafts-tab" class="bbcf-connection" hidden>
                        <div class="bbcf-row">
                            <label for="bbcf-draft-connection-mode">Кто пишет черновик</label>
                            <select id="bbcf-draft-connection-mode" class="text_pole">
                                ${option('sillytavern', settings.draftConnectionMode, 'SillyTavern')}
                                ${option('openai-chat', settings.draftConnectionMode, 'Отдельное API · OpenAI Chat')}
                                ${option('gemini', settings.draftConnectionMode, 'Отдельное API · Gemini')}
                            </select>
                        </div>
                        <div class="bbcf-row bbcf-draft-tavern-profile-row">
                            <label for="bbcf-draft-tavern-profile">Профиль SillyTavern</label>
                            <select id="bbcf-draft-tavern-profile" class="text_pole">
                                ${draftTavernProfileOptionsHtml}
                            </select>
                        </div>
                        <p class="bbcf-hint bbcf-draft-connection-note" id="bbcf-draft-connection-note"></p>
                        <button type="button" class="bbcf-connect-link" data-draft-profiles aria-controls="bbcf-forge-profiles" aria-expanded="false"><i class="fa-solid fa-bookmark"></i>Профили Кузницы</button>
                        <div id="bbcf-forge-profiles" hidden>
                            <div class="bbcf-connection-pair">
                                <div class="bbcf-row">
                                    <label for="bbcf-draft-connection-profile">Профиль Кузницы</label>
                                    <select id="bbcf-draft-connection-profile" class="text_pole">
                                        ${buildDraftConnectionProfileOptionsHtml(settings)}
                                    </select>
                                </div>
                                <button type="button" class="menu_button" data-manage-profile aria-label="Управление профилем" aria-expanded="false" aria-controls="bbcf-draft-manage"><i class="fa-solid fa-gear"></i></button>
                            </div>
                            <small class="bbcf-profile-dirty" data-dirty="draft" hidden>Настройки отличаются от профиля</small>
                            <div id="bbcf-draft-manage" class="bbcf-profile-tools" hidden>
                                <div class="bbcf-row">
                                    <label for="bbcf-draft-connection-profile-name">Название профиля</label>
                                    <input id="bbcf-draft-connection-profile-name" class="text_pole" type="text" value="${escapeHtml(activeDraftConnectionProfile?.label || '')}" placeholder="Например: OpenAI draft proxy">
                                </div>
                                <div class="bbcf-compact-actions bbcf-image-profile-actions">
                                    <button class="menu_button" type="button" id="bbcf-save-draft-connection-profile" ${activeDraftConnectionProfile ? '' : 'disabled'}><i class="fa-solid fa-bookmark"></i><span>Обновить выбранный</span></button>
                                    <button class="menu_button" type="button" id="bbcf-new-draft-connection-profile"><i class="fa-solid fa-plus"></i><span>Сохранить как новый…</span></button>
                                    <button class="menu_button bbcf-danger" type="button" id="bbcf-delete-draft-connection-profile" ${activeDraftConnectionProfile ? '' : 'disabled'}><i class="fa-solid fa-trash-can"></i><span>Удалить профиль…</span></button>
                                </div>
                            </div>
                        </div>
                        <div class="bbcf-grid-2 bbcf-draft-connection-row">
                            <div class="bbcf-row">
                                <label for="bbcf-draft-endpoint">Адрес сервера</label>
                                <input id="bbcf-draft-endpoint" class="text_pole" type="text" value="${escapeHtml(settings.draftEndpoint)}" placeholder="${escapeHtml(getDraftEndpointPlaceholder(settings.draftConnectionMode))}">
                            </div>
                            <div class="bbcf-row">
                                <label for="bbcf-draft-api-key">API-ключ</label>
                                <input id="bbcf-draft-api-key" class="text_pole" type="password" value="${escapeHtml(settings.draftApiKey)}" placeholder="Для другого сервера нужен отдельный ключ">
                            </div>
                        </div>
                        <div class="bbcf-row bbcf-draft-connection-row">
                            <label for="bbcf-draft-model">Модель</label>
                            <div class="bbcf-connection-pair">
                                <input id="bbcf-draft-model" class="text_pole" type="text" list="bbcf-draft-model-options" value="${escapeHtml(settings.draftModel)}" placeholder="${escapeHtml(getDraftModelPlaceholder(settings.draftConnectionMode))}">
                                <button class="menu_button bbcf-reload" type="button" id="bbcf-load-draft-models" aria-label="Обновить список моделей" title="Обновить список моделей"><i class="fa-solid fa-rotate"></i></button>
                            </div>
                            <datalist id="bbcf-draft-model-options">${buildDraftModelOptionsHtml(settings)}</datalist>
                        </div>
                        <button class="bbcf-check" type="button" id="bbcf-test-draft-api"><i class="fa-solid fa-wifi"></i>Проверить черновик</button>
                        <small role="status" class="bbcf-check-note" data-check="draft">Короткий тестовый запрос к текстовой модели</small>
                        <button class="bbcf-connect-link" type="button" data-go="settings">Контекст и инструкции <i class="fa-solid fa-arrow-down"></i></button>
                    </div>
                </details>

                <details class="bbcf-section bbcf-settings-details" id="bbcf-draft-settings">
                    <summary class="bbcf-section-title"><span><i class="fa-solid fa-scroll"></i> Настройки черновика</span></summary>
                    <div class="bbcf-context-step">
                        <label for="bbcf-context-messages">Контекст чата<small>Последние сообщения</small></label>
                        <div>
                            <button type="button" data-step="-1" aria-label="Уменьшить контекст">−</button>
                            <input id="bbcf-context-messages" class="text_pole" type="number" min="0" max="20" value="${settings.contextMessages}">
                            <button type="button" data-step="1" aria-label="Увеличить контекст">+</button>
                        </div>
                    </div>
                    <details class="bbcf-advanced">
                        <summary><i class="fa-solid fa-book-open"></i> Комикс · инструкция</summary>
                        <div class="bbcf-advanced-body bbcf-field">
                            <label for="bbcf-draft-prompt">Промпт AI-черновика комикса</label>
                            <textarea id="bbcf-draft-prompt" class="text_pole" rows="6">${escapeHtml(settings.draftPrompt)}</textarea>
                        </div>
                    </details>
                    <details class="bbcf-advanced">
                        <summary><i class="fa-solid fa-image"></i> Иллюстрация · инструкция</summary>
                        <div class="bbcf-advanced-body bbcf-field">
                            <label for="bbcf-illustration-prompt">Промпт AI-черновика иллюстрации</label>
                            <textarea id="bbcf-illustration-prompt" class="text_pole" rows="10">${escapeHtml(illustrationInstruction(settings.illustrationPrompt))}</textarea>
                            ${illustrationPromptHint}
                        </div>
                    </details>
                    ${converterEditor(settings)}
                    <div class="bbcf-row bbcf-draft-connection-row">
                        <label for="bbcf-draft-temperature">Температура</label>
                        <input id="bbcf-draft-temperature" class="text_pole" type="number" min="0" max="2" step="0.05" value="${settings.draftTemperature}">
                    </div>
                    <button class="bbcf-connect-link" type="button" data-go="draft">Выбор модели черновика <i class="fa-solid fa-arrow-up"></i></button>
                </details>

                <details class="bbcf-section bbcf-settings-details" id="bbcf-reference-settings">
                    <summary class="bbcf-section-title"><span><i class="fa-solid fa-users"></i> Персонажи и референсы</span></summary>
                    <details class="bbcf-reference-group">
                        <summary><i class="fa-solid fa-user-group"></i><span>Персонажи</span></summary>
                        <div class="bbcf-ref-grid">
                            ${buildReferenceSettingsHtml(settings)}
                        </div>
                    </details>
                    ${buildStyleReferenceSettingsHtml(settings)}
                    <details class="bbcf-reference-group">
                        <summary><i class="fa-solid fa-shirt"></i><span>Гардероб</span></summary>
                        <div class="bbcf-wardrobe-panel">
                            <div class="bbcf-wardrobe-head">
                                <div class="bbcf-wardrobe-head-actions">
                                    <button class="menu_button" type="button" data-bbcf-wardrobe-recover title="Найти гардеробные картинки без записи в библиотеке"><i class="fa-solid fa-rotate-left"></i><span>Восстановить</span></button>
                                    <button class="menu_button bbcf-primary" type="button" id="bbcf-open-wardrobe"><i class="fa-solid fa-door-open"></i><span>Открыть</span></button>
                                </div>
                            </div>
                            <div class="bbcf-wardrobe-options">
                                <label class="checkbox_label"><input type="checkbox" id="bbcf-wardrobe-enabled" ${settings.wardrobeEnabled ? 'checked' : ''}> <span>Использовать встроенный гардероб</span></label>
                                <label class="checkbox_label"><input type="checkbox" id="bbcf-wardrobe-desc" ${settings.wardrobeSendDescription ? 'checked' : ''}> <span>Учитывать описания образов</span></label>
                                <label class="checkbox_label"><input type="checkbox" id="bbcf-wardrobe-images" ${settings.wardrobeSendImages ? 'checked' : ''}> <span>Прикладывать картинки образов</span></label>
                            </div>
                            <div class="bbcf-wardrobe-summary">
                                ${buildWardrobeSummaryHtml(settings)}
                            </div>
                        </div>
                    </details>
                </details>

                <details class="bbcf-section bbcf-settings-details" id="bbcf-page-settings">
                    <summary class="bbcf-section-title"><span><i class="fa-solid fa-table-cells-large"></i> Параметры комикса</span></summary>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-row">
                            <label for="bbcf-generation-mode">Режим</label>
                            <select id="bbcf-generation-mode" class="text_pole">
                                ${option('panels', settings.generationMode, 'Качественно: каждая панель отдельно')}
                                ${option('single', settings.generationMode, 'Экономно: весь комикс одним запросом')}
                            </select>
                        </div>
                        <div class="bbcf-row">
                            <label for="bbcf-panel-count">Панелей</label>
                            <input id="bbcf-panel-count" class="text_pole" type="number" min="1" max="${MAX_PANELS}" value="${settings.panelCount}">
                        </div>
                    </div>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-row">
                            <label for="bbcf-insert-mode">Отправка в чат</label>
                            <select id="bbcf-insert-mode" class="text_pole">
                                ${option('new', settings.insertMode, 'Новым сообщением')}
                                ${option('append_last', settings.insertMode, 'В последнее сообщение')}
                            </select>
                        </div>
                    </div>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-row">
                            <label for="bbcf-cooldown">Пауза между запросами, сек</label>
                            <input id="bbcf-cooldown" class="text_pole" type="number" min="0" max="600" value="${Math.round(settings.requestCooldownMs / 1000)}">
                        </div>
                        <div class="bbcf-row">
                            <label for="bbcf-concurrency">Паралельность генераций</label>
                            <input id="bbcf-concurrency" class="text_pole" type="number" min="1" max="${MAX_CONCURRENCY}" value="${settings.concurrency}">
                        </div>
                    </div>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-row">
                            <label for="bbcf-previous-image-count">Контекст изображений из чата</label>
                            <input id="bbcf-previous-image-count" class="text_pole" type="number" min="0" max="${MAX_PREVIOUS_CONTEXT_IMAGES}" value="${settings.previousImageCount}">
                        </div>
                    </div>
                    <label class="checkbox_label bbcf-settings-checkbox">
                        <input type="checkbox" id="bbcf-inject-chat-context-image" ${settings.injectChatContextToImagePrompt ? 'checked' : ''}>
                        <span>Добавлять контекст сообщений в prompt изображения</span>
                    </label>
                    <div class="bbcf-creator" data-creator="style">
                        <label for="bbcf-style-preset">Стиль</label>
                        <div class="bbcf-choice">
                            <select id="bbcf-style-preset" class="text_pole">
                                ${buildStyleOptionsHtml(settings, settings.stylePreset)}
                            </select>
                            <button type="button" class="menu_button" data-create aria-controls="bbcf-new-style" aria-expanded="false" aria-label="Создать стиль"><i class="fa-solid fa-plus"></i><span>Создать</span></button>
                        </div>
                        <div id="bbcf-new-style" class="bbcf-create-fields" hidden>
                            <strong>Новый стиль</strong>
                            <div class="bbcf-field">
                                <label for="bbcf-save-style-name">Название стиля</label>
                                <input id="bbcf-save-style-name" class="text_pole" type="text" placeholder="Например: нежная акварель">
                            </div>
                            <div class="bbcf-field">
                                <label for="bbcf-save-style-prompt">Описание стиля</label>
                                <textarea id="bbcf-save-style-prompt" class="text_pole" rows="3" placeholder="Линия, цвет, свет, детализация, настроение."></textarea>
                            </div>
                            <div class="bbcf-create-actions">
                                <button type="button" class="menu_button" data-cancel>Отмена</button>
                                <button type="button" class="menu_button bbcf-primary" id="bbcf-save-style"><i class="fa-solid fa-floppy-disk"></i>Сохранить стиль</button>
                            </div>
                        </div>
                    </div>
                    <div class="bbcf-creator" data-creator="layout">
                        <label for="bbcf-layout">Макет</label>
                        <div class="bbcf-choice">
                            <div data-layout-thumb></div>
                            <select id="bbcf-layout" class="text_pole">
                                ${buildLayoutOptionsHtml(settings, settings.layout)}
                            </select>
                            <button type="button" class="menu_button" data-create aria-controls="bbcf-new-layout" aria-expanded="false" aria-label="Создать макет"><i class="fa-solid fa-plus"></i><span>Создать</span></button>
                        </div>
                        <div id="bbcf-new-layout" class="bbcf-create-fields" hidden>
                            <strong>Новый макет</strong>
                            <div class="bbcf-field">
                                <label for="bbcf-save-layout-name">Название макета</label>
                                <input id="bbcf-save-layout-name" class="text_pole" type="text" placeholder="Например: крупный финал">
                            </div>
                            <div class="bbcf-field">
                                <label for="bbcf-save-layout-pattern">Пропорции панелей</label>
                                <div class="bbcf-choice"><div data-pattern-thumb></div><input id="bbcf-save-layout-pattern" class="text_pole" type="text" placeholder="9:16, 1:1, 16:9, 3:4"></div>
                            </div>
                            <div class="bbcf-field">
                                <label for="bbcf-save-layout-intent">Описание макета</label>
                                <input id="bbcf-save-layout-intent" class="text_pole" type="text" placeholder="Вертикальный ритм с крупной эмоциональной финальной панелью">
                            </div>
                            <div class="bbcf-create-actions">
                                <button type="button" class="menu_button" data-cancel>Отмена</button>
                                <button type="button" class="menu_button bbcf-primary" id="bbcf-save-layout"><i class="fa-solid fa-floppy-disk"></i>Сохранить макет</button>
                            </div>
                        </div>
                    </div>
                    <details class="bbcf-preset-help">
                        <summary><i class="fa-solid fa-palette"></i><span>Каталог стилей и макетов</span></summary>
                        ${buildCatalogHtml()}
                    </details>
                    <div class="bbcf-grid-2">
                        <div class="bbcf-row"><label for="bbcf-style-tags">Теги стиля</label>
                            <input id="bbcf-style-tags" class="text_pole" value="${escapeHtml(settings.styleTags)}" placeholder="manga, monochrome">
                        </div>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-custom-style">Дополнительные инструкции к генерации</label>
                        <textarea id="bbcf-custom-style" class="text_pole" rows="3" placeholder="Разовые правки поверх выбранного стиля: свет, ракурс, темп, материалы.">${escapeHtml(settings.customPrompt)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-character-lock">Описание персонажей</label>
                        <textarea id="bbcf-character-lock" class="text_pole" rows="4" placeholder="Описание персонажей, одежды, особенностей и текущего состояния.">${escapeHtml(settings.characterLock)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-default-panel-notes">План панелей по умолчанию</label>
                        <textarea id="bbcf-default-panel-notes" class="text_pole" rows="4" placeholder="1. Общий план&#10;2. Реакция героя&#10;3. Деталь или вставка">${escapeHtml(settings.defaultPanelNotes)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-default-bubbles">Реплики по умолчанию: panel | type | position | speaker | text</label>
                        <textarea id="bbcf-default-bubbles" class="text_pole" rows="3" placeholder="1|speech|top-left|Dr. Miyamoto|Ты правда это сказала?">${escapeHtml(settings.defaultBubbles)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-default-inserts">Вставки по умолчанию: panel | type | position | text</label>
                        <textarea id="bbcf-default-inserts" class="text_pole" rows="3" placeholder="3|detail|bottom-left|крупный план руки">${escapeHtml(settings.defaultInserts)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-default-sfx">SFX по умолчанию: panel | text</label>
                        <textarea id="bbcf-default-sfx" class="text_pole" rows="2" placeholder="3|БАХ">${escapeHtml(settings.defaultSfx)}</textarea>
                    </div>
                    <div class="bbcf-field">
                        <label for="bbcf-negative">Negative Prompt</label>
                        <textarea id="bbcf-negative" class="text_pole" rows="3">${escapeHtml(settings.negativePrompt)}</textarea>
                    </div>
                    <div class="bbcf-toolbar">
                        <button class="menu_button" type="button" id="bbcf-reset-page-defaults"><i class="fa-solid fa-rotate-left"></i><span>Вернуть настройки по умолчанию</span></button>
                    </div>
                </details>
            </div>
        </div>
    `;
}
