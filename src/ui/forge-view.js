import { MAX_PANELS } from '../core/constants.js';
import { buildDraftPromptPresetOptionsHtml } from '../draft/view.js';
import { renderTagEditor } from '../presets/tag-styles.js';
import { buildLayoutExamplesHtml, buildLayoutOptionsHtml, buildStyleExamplesHtml, buildStyleOptionsHtml } from '../presets/view.js';
import { escapeHtml, option } from './html.js';
import { renderIllustrationForm } from './illustration.js';

export function renderForgeHtml(settings, savedDraft) {
    return `
        <div class="bbcf-modal-backdrop" data-bbcf-close></div>
        <div class="bbcf-modal" role="dialog" aria-modal="true" aria-labelledby="bbcf-forge-title" tabindex="-1">
            <header class="bbcf-modal-header">
                <h3 class="bbcf-modal-title" id="bbcf-forge-title"><i class="fa-solid fa-book-open"></i> BB Comic Forge</h3>
                <div class="bbcf-kind" role="group" aria-label="Что создать">
                    <button type="button" data-bbcf-kind="comic" aria-pressed="true">Комикс</button>
                    <button type="button" data-bbcf-kind="illustration" aria-pressed="false">Иллюстрация</button>
                </div>
                <div class="bbcf-modal-header-actions">
                    <button class="bbcf-modal-action bbcf-modal-presets" type="button" title="Открыть библиотеку пресетов" aria-label="Открыть библиотеку пресетов" data-bbcf-open-preset-library><i class="fa-solid fa-palette"></i><span>Пресеты</span></button>
                    <button class="bbcf-modal-action bbcf-modal-minimize" type="button" title="Свернуть кузницу, генерация продолжится" aria-label="Свернуть кузницу" id="bbcf-modal-minimize"><i class="fa-solid fa-window-minimize"></i><span>Свернуть</span></button>
                    <button class="bbcf-modal-action bbcf-modal-dismiss" type="button" title="Закрыть окно кузницы" aria-label="Закрыть кузницу" data-bbcf-close><i class="fa-solid fa-xmark"></i><span>Закрыть</span></button>
                </div>
            </header>
            <div class="bbcf-mobile-view-tabs" role="tablist" aria-label="Раздел кузницы">
                <button type="button" class="is-active" role="tab" aria-selected="true" aria-controls="bbcf-draft-form" data-bbcf-mobile-view="editor"><i class="fa-solid fa-pen-to-square"></i><span>Редактор</span></button>
                <button type="button" role="tab" aria-selected="false" aria-controls="bbcf-preview-panel" data-bbcf-mobile-view="preview"><i class="fa-solid fa-image"></i><span>Превью</span></button>
            </div>
            <div class="bbcf-modal-body">
                <form class="bbcf-form" id="bbcf-draft-form">
                    <div class="bbcf-form-content">
                    <div class="bbcf-grid-2">
                        <div class="bbcf-field">
                            <label for="bbcf-draft-context">Источник</label>
                            <output class="bbcf-context-label" id="bbcf-draft-context"></output>
                        </div>
                        <div class="bbcf-field">
                            <label for="bbcf-draft-preset">Пресет комикса</label>
                            <select class="text_pole" id="bbcf-draft-preset">${buildDraftPromptPresetOptionsHtml(settings)}</select>
                        </div>
                    </div>
                    <div class="bbcf-moment"><strong id="bbcf-forge-page-summary"></strong></div>
                    <div class="bbcf-field bbcf-scene-field">
                        <div class="bbcf-art-row">
                            <label for="bbcf-draft-scene">Черновик сцены</label>
                            <button class="menu_button bbcf-ai-draft-action" type="button" id="bbcf-ai-draft"><span>Черновик из чата</span></button>
                        </div>
                        <textarea id="bbcf-draft-scene" class="text_pole" rows="4" placeholder="Опиши сцену или собери черновик из чата.">${escapeHtml(savedDraft.scene)}</textarea>
                        <div class="bbcf-draft-actions">
                            <button class="menu_button" type="button" id="bbcf-draft-revise" aria-expanded="false" aria-controls="bbcf-draft-revision"><i class="fa-solid fa-pen-to-square"></i><span>Скорректировать черновик</span></button>
                            <button class="menu_button bbcf-draft-clear" type="button" id="bbcf-draft-clear"><i class="fa-solid fa-eraser"></i><span>Очистить</span></button>
                        </div>
                        <div id="bbcf-draft-revision" class="bbcf-draft-revision" hidden>
                            <label for="bbcf-draft-revision-text">Что изменить в черновике</label>
                            <textarea id="bbcf-draft-revision-text" class="text_pole" rows="3" maxlength="4000" placeholder="Возьми драку в конце сообщения. Разговор в начале пропусти."></textarea>
                            <div class="bbcf-draft-actions">
                                <button class="menu_button" type="button" id="bbcf-draft-revise-apply"><i class="fa-solid fa-wand-magic-sparkles"></i><span>Применить правки</span></button>
                                <button class="menu_button" type="button" id="bbcf-draft-revise-close">Закрыть</button>
                                <button class="menu_button" type="button" id="bbcf-draft-revise-cancel" hidden>Отменить запрос</button>
                            </div>
                        </div>
                        <p id="bbcf-draft-action-status" class="bbcf-hint bbcf-draft-action-status" role="status"></p>
                        <button class="menu_button bbcf-draft-clear-undo" type="button" id="bbcf-draft-clear-undo" hidden><i class="fa-solid fa-rotate-left"></i><span>Вернуть черновик</span></button>
                    </div>
                    <div class="bbcf-art-options">
                        <div class="bbcf-field">
                            <label for="bbcf-draft-layout">Макет</label>
                            <select id="bbcf-draft-layout" class="text_pole">
                                ${buildLayoutOptionsHtml(settings, savedDraft.layout)}
                            </select>
                        </div>
                        <div class="bbcf-field">
                            <label for="bbcf-draft-count">Панелей</label>
                            <input id="bbcf-draft-count" class="text_pole" type="number" min="1" max="${MAX_PANELS}" value="${savedDraft.panelCount}">
                        </div>
                        <div class="bbcf-art-mini"><div class="bbcf-layout-mini" aria-hidden="true"></div></div>
                    </div>
                    <div data-bbcf-tags>${renderTagEditor('draft')}</div>
                    <div class="bbcf-art-sections">
                        <details class="bbcf-advanced" id="bbcf-comic-panels">
                            <summary><i class="fa-solid fa-table-cells-large"></i> Панели и вставки <small id="bbcf-forge-panel-summary"></small></summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-notes">План панелей, по одной строке</label>
                                    <textarea id="bbcf-draft-notes" class="text_pole" rows="5" placeholder="1. Общий план коридора&#10;2. Крупный план лица&#10;3. Комедийный insert">${escapeHtml(savedDraft.panelNotes)}</textarea>
                                </div>
                                <div class="bbcf-field" data-bbcf-tags>
                                    <label for="bbcf-draft-panel-tags">Теги для генерации · одна строка на панель</label>
                                    <textarea id="bbcf-draft-panel-tags" class="text_pole" rows="4" placeholder="solo, train station, rain&#10;close-up, smile">${escapeHtml(savedDraft.panelTags)}</textarea>
                                    <small class="bbcf-hint">После правок плана обнови теги вручную или через AI.</small>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-inserts">Вставки · панель | тип | место | описание</label>
                                    <textarea id="bbcf-draft-inserts" class="text_pole" rows="3" placeholder="3|detail|bottom-left|крупный план руки на плече&#10;4|chibi|bottom-right|маленькая сердитая чиби-реакция с табличкой">${escapeHtml(savedDraft.inserts)}</textarea>
                                </div>
                            </div>
                        </details>
                        <details class="bbcf-advanced" id="bbcf-comic-dialogue">
                            <summary><i class="fa-solid fa-comment"></i> Реплики и звуки <small id="bbcf-comic-lines"></small></summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-bubbles">Панель | тип | место | кто | текст</label>
                                    <textarea id="bbcf-draft-bubbles" class="text_pole" rows="4" placeholder="1|speech|top-left|Dr. Miyamoto|Ты правда это сказала?&#10;2|thought|bottom-right|Akiko|Сердце сбилось с ритма">${escapeHtml(savedDraft.bubbles)}</textarea>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-sfx">Звуки · панель | текст</label>
                                    <textarea id="bbcf-draft-sfx" class="text_pole" rows="2" placeholder="3|БАХ">${escapeHtml(savedDraft.sfx)}</textarea>
                                </div>
                            </div>
                        </details>
                        <details class="bbcf-advanced" id="bbcf-comic-recipe">
                            <summary><i class="fa-solid fa-sliders"></i> Настройки пресета <small id="bbcf-forge-tuning-summary"></small></summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-grid-2">
                                    <div class="bbcf-field">
                                        <label for="bbcf-draft-format">Формат промпта</label>
                                        <select class="text_pole" id="bbcf-draft-format">
                                            ${option('text', savedDraft.promptFormat, 'Обычный текст')}
                                            ${option('danbooru', savedDraft.promptFormat, 'Danbooru · NAI')}
                                        </select>
                                    </div>
                                    <div class="bbcf-field" data-bbcf-prose>
                                        <label for="bbcf-draft-style">Стиль</label>
                                        <select id="bbcf-draft-style" class="text_pole">
                                            ${buildStyleOptionsHtml(settings, savedDraft.stylePreset)}
                                        </select>
                                    </div>
                                </div>
                                <div class="bbcf-grid-2">
                                    <div class="bbcf-field">
                                        <label for="bbcf-draft-mode">Режим генерации</label>
                                        <select id="bbcf-draft-mode" class="text_pole">
                                            ${option('panels', savedDraft.generationMode, 'По одной панели')}
                                            ${option('single', savedDraft.generationMode, 'Вся страница сразу')}
                                        </select>
                                    </div>
                                    <div class="bbcf-field">
                                        <label for="bbcf-draft-title">Название страницы</label>
                                        <input id="bbcf-draft-title" class="text_pole" type="text" value="${escapeHtml(savedDraft.title)}">
                                    </div>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-custom-style">Дополнительные инструкции к генерации</label>
                                    <textarea id="bbcf-draft-custom-style" class="text_pole" rows="3" placeholder="Разовые правки поверх выбранного стиля: свет, ракурс, темп, материалы.">${escapeHtml(savedDraft.customPrompt)}</textarea>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-negative">Негативный промпт</label>
                                    <textarea id="bbcf-draft-negative" class="text_pole" rows="3">${escapeHtml(savedDraft.negativePrompt)}</textarea>
                                </div>
                                <details class="bbcf-advanced">
                                    <summary><i class="fa-solid fa-palette"></i><span>Заготовки стилей и макетов</span></summary>
                                    <div class="bbcf-advanced-body bbcf-preset-examples">
                                        <div class="bbcf-preset-list" data-bbcf-preset-list>
                                            ${buildStyleExamplesHtml(settings)}
                                            ${buildLayoutExamplesHtml(settings)}
                                        </div>
                                        <div class="bbcf-preset-save-grid">
                                            <div class="bbcf-preset-save-card">
                                                <b>Сохранить стиль</b>
                                                <input id="bbcf-draft-save-style-name" class="text_pole" type="text" placeholder="Название стиля">
                                                <textarea id="bbcf-draft-save-style-prompt" class="text_pole" rows="4" placeholder="Линия, цвет, свет, детализация, настроение."></textarea>
                                                <button class="menu_button" type="button" id="bbcf-draft-save-style"><i class="fa-solid fa-floppy-disk"></i><span>Сохранить стиль</span></button>
                                            </div>
                                            <div class="bbcf-preset-save-card">
                                                <b>Сохранить макет</b>
                                                <input id="bbcf-draft-save-layout-name" class="text_pole" type="text" placeholder="Название макета">
                                                <input id="bbcf-draft-save-layout-pattern" class="text_pole" type="text" placeholder="9:16, 1:1, 16:9, 3:4">
                                                <input id="bbcf-draft-save-layout-intent" class="text_pole" type="text" placeholder="Коротко: какой ритм у страницы">
                                                <button class="menu_button" type="button" id="bbcf-draft-save-layout"><i class="fa-solid fa-table-cells-large"></i><span>Сохранить макет</span></button>
                                            </div>
                                        </div>
                                    </div>
                                </details>
                            </div>
                        </details>
                        <details class="bbcf-advanced">
                            <summary><i class="fa-solid fa-user"></i> Персонажи и отправка <small id="bbcf-forge-character-summary"></small></summary>
                            <div class="bbcf-advanced-body">
                                <div class="bbcf-art-row">
                                    <span id="bbcf-comic-refs" class="bbcf-hint"></span>
                                    <button class="menu_button" id="bbcf-comic-wardrobe" type="button"><i class="fa-solid fa-shirt"></i> Гардероб</button>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-lock">Описание персонажей</label>
                                    <textarea id="bbcf-draft-lock" class="text_pole" rows="4">${escapeHtml(savedDraft.characterLock)}</textarea>
                                </div>
                                <div class="bbcf-field">
                                    <label for="bbcf-draft-insert-mode">Отправка</label>
                                    <select id="bbcf-draft-insert-mode" class="text_pole">
                                        ${option('new', savedDraft.insertMode, 'Новым сообщением')}
                                        ${option('append_last', savedDraft.insertMode, 'В последнее сообщение')}
                                    </select>
                                </div>
                            </div>
                        </details>
                    </div>
                    </div>
                    <div class="bbcf-toolbar bbcf-generate-toolbar">
                        <span class="bbcf-generate-ready"><i class="fa-solid fa-circle-check"></i><span>Черновик сохраняется автоматически</span></span>
                        <button class="menu_button bbcf-primary" type="submit"><i class="fa-solid fa-wand-magic-sparkles"></i><span>Сгенерировать страницу</span></button>
                    </div>
                </form>
                ${renderIllustrationForm()}
                <div class="bbcf-preview" id="bbcf-preview-panel">
                    <div class="bbcf-preview-actions">
                        <button class="menu_button bbcf-hidden" type="button" id="bbcf-retry-failed"><i class="fa-solid fa-rotate"></i><span>Повторить неудачные</span></button>
                        <button class="menu_button bbcf-primary bbcf-hidden" type="button" id="bbcf-send-to-chat" title="Отправить текущий комикс в чат"><i class="fa-solid fa-paper-plane"></i><span>Отправить в чат</span></button>
                        <button class="menu_button" type="button" id="bbcf-save-page-image" title="Сохранить изображение в PNG"><i class="fa-solid fa-file-image"></i><span>Сохранить PNG</span></button>
                        <button class="menu_button" type="button" id="bbcf-show-history" title="Показать сохранённые работы"><i class="fa-solid fa-images"></i><span>История</span></button>
                        <button class="menu_button bbcf-hidden" type="button" id="bbcf-close-history-preview"><i class="fa-solid fa-arrow-left"></i><span>К текущему превью</span></button>
                        <button class="menu_button" type="button" id="bbcf-clear-preview" title="Очистить текущее превью"><i class="fa-solid fa-eraser"></i><span>Очистить превью</span></button>
                    </div>
                    <details class="bbcf-final-prompt" id="bbcf-final-prompt-details">
                        <summary><i class="fa-solid fa-terminal"></i><span>Prompt изображения</span></summary>
                        <div class="bbcf-final-prompt-body">
                            <div class="bbcf-final-prompt-actions">
                                <button class="menu_button" type="button" id="bbcf-refresh-final-prompt"><i class="fa-solid fa-rotate"></i><span>Обновить</span></button>
                                <button class="menu_button" type="button" id="bbcf-copy-final-prompt"><i class="fa-solid fa-copy"></i><span>Копировать всё</span></button>
                            </div>
                            <div class="bbcf-final-prompt-note" id="bbcf-image-destination"></div>
                            <div id="bbcf-final-prompt-list" class="bbcf-final-prompt-list">
                                <pre class="bbcf-final-prompt-placeholder">Открой блок, чтобы собрать prompt изображения из текущего черновика.</pre>
                            </div>
                        </div>
                    </details>
                    <div id="bbcf-history-panel" class="bbcf-history bbcf-hidden"></div>
                    <div id="bbcf-progress" class="bbcf-progress"></div>
                    <div id="bbcf-preview-content">
                        <p class="bbcf-hint">Готовая страница появится здесь.</p>
                    </div>
                </div>
            </div>
        </div>
    `;
}
