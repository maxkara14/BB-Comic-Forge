// Centralizes current preset editing so import/export can build on one UI controller later.
import { DRAFT_SYNC_FIELDS, MAX_PANELS, SETTINGS_ID } from '../core/constants.js';
import { makeId } from '../core/id.js';
import { comicDraftPrompt } from '../draft/prompts.js';
import { buildDraftPromptPresetOptionsHtml, comicExamples } from '../draft/view.js';
import { bindTagEditor } from './tag-styles.js';
import { clampInt } from '../core/numbers.js';
import { getLayoutPresetById as resolveLayoutPresetById, getStylePresetById as resolveStylePresetById } from './resolvers.js';
import {
    buildPresetDetailsHtml,
    buildPresetLibraryCardsHtml,
    buildPresetLibraryHtml,
} from './library-view.js';
import { buildLayoutOptionsHtml, buildStyleOptionsHtml } from './view.js';
import { DEFAULT_DRAFT_PROMPT, DEFAULT_SETTINGS } from '../settings/defaults.js';
import { normalizeAspectPattern } from '../settings/normalizers.js';
import { escapeHtml } from '../ui/html.js';
import {
    createPortablePreset,
    getPortablePresetFilename,
    normalizePortablePreset,
    PORTABLE_PRESET_VERSION,
} from './portable.js';

const PORTABLE_DRAFT_FIELDS = [
    'generationMode',
    'insertMode',
    'panelCount',
    'layout',
    'stylePreset',
    'promptFormat',
    'styleTags',
    'customPrompt',
    'negativePrompt',
];

export function getSavedItemUsage(settings, field, value, excludedPresetId = '') {
    const presets = [...settings.draftPromptPresets, ...(settings.illustrationPresets || [])]
        .filter(item => item.id !== excludedPresetId && item[field] === value);
    const profileKeys = Object.entries(settings.savedDraftProfiles || {})
        .filter(([, draft]) => draft?.[field] === value)
        .map(([key]) => key);
    const activeDraftOnly = settings.savedDraft?.[field] === value
        && !profileKeys.includes(settings.activeSavedDraftProfileKey);
    return {
        presets,
        currentSettings: settings[field] === value,
        draftCount: profileKeys.length + Number(activeDraftOnly)
            + Object.values(settings.illustrationDrafts || {}).filter(draft => draft?.[field] === value).length,
    };
}

export function createPresetSettingsController(dependencies) {
    const {
        describeLayoutIntent,
        getSavedDraftProfileKey,
        getSettings,
        Popup,
        POPUP_RESULT,
        POPUP_TYPE,
        notifySuccess,
        notifyWarning,
        persistCharacterLockProfile,
        refreshForgeWorkflowSummary,
        refreshSettingsDashboard,
        saveDraftFromModal,
        saveSettings,
        setSettingsControlValue,
        setValueSilent,
        state,
        syncDefaultDraftFields,
        updateSelectOptions,
        valueOf,
    } = dependencies;

    function syncDraftPromptPresetUi(selectedId) {
        const settings = getSettings();
        const settingsRoot = document.getElementById(SETTINGS_ID);
        const modalRoot = state.modal?.isConnected ? state.modal : null;
        const presetPicker = modalRoot?.querySelector('#bbcf-draft-preset');
        if (presetPicker) {
            presetPicker.innerHTML = buildDraftPromptPresetOptionsHtml(settings, selectedId ?? presetPicker.value);
            if (selectedId !== undefined) presetPicker.form.recipeSaved(settings);
        }
        refreshSettingsDashboard(settingsRoot);
        refreshForgeWorkflowSummary(modalRoot);
    }

    function applyDraftPromptPreset(root, { source = 'settings', notify = true, presetId = '' } = {}) {
        const settings = getSettings();
        const selectedId = String(presetId || '');
        const preset = settings.draftPromptPresets.find(item => item.id === selectedId)
            || comicExamples(settings).find(item => item.id === selectedId);
        if (!preset) {
            if (source === 'forge') {
                setValueSilent(root, '#bbcf-draft-preset', '');
                saveDraftFromModal(root);
            } else {
                settings.activeDraftPromptPresetId = '';
                saveSettings();
            }
            syncDraftPromptPresetUi();
            refreshForgeWorkflowSummary(root);
            return;
        }
        const portableOnly = preset.kind === 'comic';
        if (source === 'forge') {
            setValueSilent(root, '#bbcf-draft-preset', preset.id);
            setValueSilent(root, '#bbcf-draft-mode', preset.generationMode);
            setValueSilent(root, '#bbcf-draft-insert-mode', preset.insertMode);
            setValueSilent(root, '#bbcf-draft-count', preset.panelCount);
            setValueSilent(root, '#bbcf-draft-resolution', preset.comicResolution || '');
            setValueSilent(root, '#bbcf-draft-layout', preset.layout);
            setValueSilent(root, '#bbcf-draft-style', preset.stylePreset);
            setValueSilent(root, '#bbcf-draft-format', preset.promptFormat || 'text');
            setValueSilent(root, '#bbcf-draft-style-tags', preset.styleTags || '');
            setValueSilent(root, '#bbcf-draft-converter', preset.converterId || settings.converterId);
            root.querySelector('#bbcf-draft-form')?.syncRecipe?.(settings, true);
            root.tagEditors?.draft.refresh();
            syncPresetUi({ styleValue: preset.stylePreset, layoutValue: preset.layout });
            if (!portableOnly) {
                setValueSilent(root, '#bbcf-draft-lock', preset.characterLock);
                setValueSilent(root, '#bbcf-draft-notes', preset.panelNotes);
                setValueSilent(root, '#bbcf-draft-bubbles', preset.bubbles);
                setValueSilent(root, '#bbcf-draft-inserts', preset.inserts);
                setValueSilent(root, '#bbcf-draft-sfx', preset.sfx);
            }
            setValueSilent(root, '#bbcf-draft-custom-style', preset.customPrompt);
            setValueSilent(root, '#bbcf-draft-negative', preset.negativePrompt);
            saveSettings();
            saveDraftFromModal(root, { manualFields: portableOnly ? PORTABLE_DRAFT_FIELDS : DRAFT_SYNC_FIELDS });
        } else {
            settings.activeDraftPromptPresetId = preset.id;
            settings.draftPrompt = preset.draftPrompt;
            setSettingsControlValue(document.getElementById(SETTINGS_ID), '#bbcf-draft-prompt', settings.draftPrompt);
            settings.generationMode = preset.generationMode;
            settings.insertMode = preset.insertMode;
            settings.panelCount = preset.panelCount;
            settings.layout = preset.layout;
            settings.stylePreset = preset.stylePreset;
            settings.promptFormat = preset.promptFormat || 'text';
            settings.styleTags = preset.styleTags || '';
            if (!portableOnly) {
                settings.characterLock = preset.characterLock;
                settings.defaultPanelNotes = preset.panelNotes;
                settings.defaultBubbles = preset.bubbles;
                settings.defaultInserts = preset.inserts;
                settings.defaultSfx = preset.sfx;
                persistCharacterLockProfile(settings);
            }
            settings.customPrompt = preset.customPrompt;
            settings.negativePrompt = preset.negativePrompt;
            saveSettings();
            setSettingsControlValue(root, '#bbcf-generation-mode', settings.generationMode);
            setSettingsControlValue(root, '#bbcf-insert-mode', settings.insertMode);
            setSettingsControlValue(root, '#bbcf-panel-count', settings.panelCount);
            syncPresetUi({ styleValue: settings.stylePreset, layoutValue: settings.layout });
            setSettingsControlValue(root, '#bbcf-layout', settings.layout);
            setSettingsControlValue(root, '#bbcf-style-preset', settings.stylePreset);
            setSettingsControlValue(root, '#bbcf-format', settings.promptFormat);
            setSettingsControlValue(root, '#bbcf-style-tags', settings.styleTags);
            if (!portableOnly) {
                setSettingsControlValue(root, '#bbcf-character-lock', settings.characterLock);
                setSettingsControlValue(root, '#bbcf-default-panel-notes', settings.defaultPanelNotes);
                setSettingsControlValue(root, '#bbcf-default-bubbles', settings.defaultBubbles);
                setSettingsControlValue(root, '#bbcf-default-inserts', settings.defaultInserts);
                setSettingsControlValue(root, '#bbcf-default-sfx', settings.defaultSfx);
            }
            setSettingsControlValue(root, '#bbcf-custom-style', settings.customPrompt);
            setSettingsControlValue(root, '#bbcf-negative', settings.negativePrompt);
            syncDefaultDraftFields(portableOnly ? PORTABLE_DRAFT_FIELDS : DRAFT_SYNC_FIELDS);
        }
        syncDraftPromptPresetUi();
        refreshForgeWorkflowSummary(state.modal);
        if (notify) notifySuccess('Набор черновика применён.');
    }

    async function createDraftPromptPresetFromCurrent(root, { source = 'settings', name } = {}) {
        const settings = getSettings();
        const suggestedName = `Мой пресет ${settings.draftPromptPresets.length + 1}`;
        const value = name ?? await Popup.show.input('Новый пресет', 'Сохраним текущий стиль, макет и правила генерации. Сцена и персонажи в набор не войдут.', suggestedName, {
            okButton: 'Сохранить',
            cancelButton: 'Отмена',
        });
        if (value === null) return null;
        const label = String(value || suggestedName).trim() || suggestedName;
        const forge = source === 'forge';
        const read = (selector, fallback = '') => String(root?.querySelector(selector)?.value ?? fallback);
        const preset = {
            id: makeId('draft-prompt'),
            label,
            kind: 'comic',
            description: '',
            author: '',
            tags: [],
            recommendations: getCurrentRecommendations(settings),
            portableVersion: PORTABLE_PRESET_VERSION,
            importedAt: '',
            draftPrompt: forge ? comicDraftPrompt(settings, read('#bbcf-draft-preset')) : read('#bbcf-draft-prompt', settings.draftPrompt || DEFAULT_DRAFT_PROMPT),
            generationMode: read(forge ? '#bbcf-draft-mode' : '#bbcf-generation-mode', settings.generationMode),
            insertMode: read(forge ? '#bbcf-draft-insert-mode' : '#bbcf-insert-mode', settings.insertMode),
            panelCount: clampInt(read(forge ? '#bbcf-draft-count' : '#bbcf-panel-count', settings.panelCount), 1, MAX_PANELS, settings.panelCount),
            layout: read(forge ? '#bbcf-draft-layout' : '#bbcf-layout', settings.layout),
            stylePreset: read(forge ? '#bbcf-draft-style' : '#bbcf-style-preset', settings.stylePreset),
            promptFormat: read(forge ? '#bbcf-draft-format' : '#bbcf-format', settings.promptFormat),
            comicResolution: forge ? read('#bbcf-draft-resolution') : '',
            imageProfileId: forge ? read('#bbcf-draft-form [data-binding]') : '',
            converterId: read(forge ? '#bbcf-draft-converter' : '#bbcf-converter', settings.converterId),
            styleTags: read(forge ? '#bbcf-draft-style-tags' : '#bbcf-style-tags', settings.styleTags),
            characterLock: '',
            panelNotes: '',
            bubbles: '',
            inserts: '',
            sfx: '',
            customPrompt: read(forge ? '#bbcf-draft-custom-style' : '#bbcf-custom-style', settings.customPrompt),
            negativePrompt: read(forge ? '#bbcf-draft-negative' : '#bbcf-negative', settings.negativePrompt),
        };
        settings.draftPromptPresets.unshift(preset);
        if (!forge) settings.activeDraftPromptPresetId = preset.id;
        saveSettings();
        syncDraftPromptPresetUi(forge ? preset.id : undefined);
        if (forge) saveDraftFromModal(root);
        notifySuccess('Пресет сохранён в библиотеке.');
        return preset;
    }

    async function renameDraftPromptPreset(presetId) {
        const settings = getSettings();
        const preset = settings.draftPromptPresets.find(item => item.id === presetId);
        if (!preset) return false;
        const value = await Popup.show.input('Переименовать пресет', '', preset.label, {
            okButton: 'Сохранить',
            cancelButton: 'Отмена',
        });
        if (value === null) return false;
        const label = String(value || '').trim();
        if (!label) {
            notifyWarning('Название пресета не может быть пустым.');
            return false;
        }
        preset.label = label;
        saveSettings();
        syncDraftPromptPresetUi();
        notifySuccess('Пресет переименован.');
        return true;
    }

    function duplicateDraftPromptPreset(presetId) {
        const settings = getSettings();
        const sourcePreset = settings.draftPromptPresets.find(item => item.id === presetId);
        if (!sourcePreset) return null;
        const preset = structuredClone(sourcePreset);
        preset.id = makeId('draft-prompt');
        preset.label = `${sourcePreset.label} — копия`;
        preset.importedAt = '';
        settings.draftPromptPresets.unshift(preset);
        saveSettings();
        syncDraftPromptPresetUi();
        notifySuccess('Копия пресета создана.');
        return preset;
    }

    function updateDraftPromptPresetFromCurrent(presetId, root, source) {
        const settings = getSettings();
        const preset = settings.draftPromptPresets.find(item => item.id === presetId);
        if (!preset) return false;
        const forge = source === 'forge';
        const read = (selector, fallback = '') => String(root?.querySelector(selector)?.value ?? fallback);
        preset.draftPrompt = forge ? comicDraftPrompt(settings, read('#bbcf-draft-preset')) : read('#bbcf-draft-prompt', settings.draftPrompt || DEFAULT_DRAFT_PROMPT);
        preset.generationMode = read(forge ? '#bbcf-draft-mode' : '#bbcf-generation-mode', settings.generationMode);
        preset.insertMode = read(forge ? '#bbcf-draft-insert-mode' : '#bbcf-insert-mode', settings.insertMode);
        preset.panelCount = clampInt(read(forge ? '#bbcf-draft-count' : '#bbcf-panel-count', settings.panelCount), 1, MAX_PANELS, settings.panelCount);
        preset.layout = read(forge ? '#bbcf-draft-layout' : '#bbcf-layout', settings.layout);
        preset.stylePreset = read(forge ? '#bbcf-draft-style' : '#bbcf-style-preset', settings.stylePreset);
        preset.promptFormat = read(forge ? '#bbcf-draft-format' : '#bbcf-format', settings.promptFormat);
        if (forge) {
            preset.imageProfileId = read('#bbcf-draft-form [data-binding]');
            preset.comicResolution = read('#bbcf-draft-resolution');
        }
        preset.converterId = read(forge ? '#bbcf-draft-converter' : '#bbcf-converter', settings.converterId);
        preset.styleTags = read(forge ? '#bbcf-draft-style-tags' : '#bbcf-style-tags', settings.styleTags);
        preset.customPrompt = read(forge ? '#bbcf-draft-custom-style' : '#bbcf-custom-style', settings.customPrompt);
        preset.negativePrompt = read(forge ? '#bbcf-draft-negative' : '#bbcf-negative', settings.negativePrompt);
        preset.recommendations = getCurrentRecommendations(settings);
        if (preset.kind !== 'comic') {
            preset.characterLock = forge ? read('#bbcf-draft-lock') : String(settings.characterLock || '');
            preset.panelNotes = forge ? read('#bbcf-draft-notes') : String(settings.defaultPanelNotes || '');
            preset.bubbles = forge ? read('#bbcf-draft-bubbles') : String(settings.defaultBubbles || '');
            preset.inserts = forge ? read('#bbcf-draft-inserts') : String(settings.defaultInserts || '');
            preset.sfx = forge ? read('#bbcf-draft-sfx') : String(settings.defaultSfx || '');
        }
        saveSettings();
        syncDraftPromptPresetUi();
        notifySuccess('Пресет обновлён текущими настройками.');
        return true;
    }

    async function deleteDraftPromptPreset(presetId = '') {
        const settings = getSettings();
        const selectedId = String(presetId || settings.activeDraftPromptPresetId || '');
        const preset = settings.draftPromptPresets.find(item => item.id === selectedId);
        if (!preset) return false;
        const styleId = savedPresetId(preset.stylePreset);
        const layoutId = savedPresetId(preset.layout);
        const linkedStyle = styleId ? settings.savedStyles.find(item => item.id === styleId) : null;
        const linkedLayout = layoutId ? settings.savedLayouts.find(item => item.id === layoutId) : null;
        const styleUsage = linkedStyle && getSavedItemUsage(settings, 'stylePreset', `saved:${styleId}`, selectedId);
        const layoutUsage = linkedLayout && getSavedItemUsage(settings, 'layout', `saved:${layoutId}`, selectedId);
        const linkedNotes = [
            linkedStyle ? `Стиль "${linkedStyle.label}"\n${savedItemUsageNote(styleUsage) || 'Больше нигде не используется.'}` : '',
            linkedLayout ? `Макет "${linkedLayout.label}"\n${savedItemUsageNote(layoutUsage) || 'Больше нигде не используется.'}` : '',
        ].filter(Boolean);
        const content = `<h3>Удалить пресет "${escapeHtml(preset.label)}"?</h3>`
            + (linkedNotes.length
                ? linkedNotes.map(note => `<p>${escapeHtml(note).replace(/\n/g, '<br>')}</p>`).join('')
                    + '<p>«Удалить только пресет» оставит стиль и макет в библиотеке.</p>'
                    + '<p>«Удалить вместе со стилем и макетом» удалит перечисленные элементы. Использующие их настройки, другие пресеты и сохранённые черновики переключатся на стандартные стиль и макет. Содержимое сцен, реплики и референсы сохранятся.</p>'
                : '<p>Связанных сохранённых стиля и макета нет. Встроенные элементы останутся доступны.</p>');
        const popup = new Popup(content, POPUP_TYPE.CONFIRM, '', {
            okButton: 'Удалить только пресет',
            cancelButton: 'Отмена',
            defaultResult: POPUP_RESULT.CANCELLED,
            leftAlign: true,
            allowVerticalScrolling: true,
            customButtons: linkedNotes.length ? [{ text: 'Удалить вместе со стилем и макетом', result: POPUP_RESULT.CUSTOM1 }] : [],
        });
        const result = await popup.show();
        if (result !== POPUP_RESULT.AFFIRMATIVE && result !== POPUP_RESULT.CUSTOM1) return false;
        if (getSettings() !== settings) return false;
        const currentPreset = settings.draftPromptPresets.find(item => item.id === selectedId);
        if (!currentPreset) return false;
        if (savedPresetId(currentPreset.stylePreset) !== styleId || savedPresetId(currentPreset.layout) !== layoutId) {
            notifyWarning('Связанные стиль или макет изменились. Откройте удаление пресета заново.');
            return false;
        }
        const removeLinked = result === POPUP_RESULT.CUSTOM1 && linkedNotes.length > 0;
        settings.draftPromptPresets = settings.draftPromptPresets.filter(item => item.id !== selectedId);
        if (settings.activeDraftPromptPresetId === selectedId) settings.activeDraftPromptPresetId = '';
        if (removeLinked) {
            if (styleId && linkedStyle) {
                replaceDraftPresetStyleReferences(settings, styleId);
                removeSavedStyleReferences(settings, styleId);
                settings.savedStyles = settings.savedStyles.filter(item => item.id !== styleId);
            }
            if (layoutId && linkedLayout) {
                replaceDraftPresetLayoutReferences(settings, layoutId);
                removeSavedLayoutReferences(settings, layoutId);
                settings.savedLayouts = settings.savedLayouts.filter(item => item.id !== layoutId);
            }
        }
        saveSettings();
        syncDraftPromptPresetUi();
        syncPresetUi();
        saveDraftFromModal(state.modal);
        notifySuccess('Пресет удалён.');
        return true;
    }

    function savedPresetId(value) {
        const match = /^saved:(.+)$/.exec(String(value || ''));
        return match?.[1] || '';
    }

    function savedItemUsageNote(usage) {
        const parts = [];
        if (usage.presets.length) parts.push(`наборы черновика:\n${linkedPresetUsageNote(usage.presets)}`);
        if (usage.currentSettings) parts.push('текущие настройки страницы');
        if (usage.draftCount) parts.push(`сохранённые черновики: ${usage.draftCount}`);
        return parts.join('\n');
    }

    function removeSavedStyleReferences(settings, id) {
        const value = `saved:${id}`;
        if (settings.stylePreset === value) settings.stylePreset = DEFAULT_SETTINGS.stylePreset;
        if (settings.savedDraft?.stylePreset === value) settings.savedDraft.stylePreset = settings.stylePreset;
        for (const draft of Object.values(settings.savedDraftProfiles || {})) {
            if (draft?.stylePreset === value) draft.stylePreset = DEFAULT_SETTINGS.stylePreset;
        }
        for (const draft of [...Object.values(settings.illustrationDrafts || {}), ...(settings.illustrationPresets || [])]) {
            if (draft?.stylePreset === value) draft.stylePreset = 'cinematic';
        }
    }

    function removeSavedLayoutReferences(settings, id) {
        const value = `saved:${id}`;
        if (settings.layout === value) settings.layout = DEFAULT_SETTINGS.layout;
        if (settings.savedDraft?.layout === value) settings.savedDraft.layout = settings.layout;
        for (const draft of Object.values(settings.savedDraftProfiles || {})) {
            if (draft?.layout === value) draft.layout = DEFAULT_SETTINGS.layout;
        }
    }

    function getStylePresetById(styleId, settings = getSettings()) {
        return resolveStylePresetById(styleId, settings);
    }

    function getLayoutPresetById(layoutId, settings = getSettings()) {
        return resolveLayoutPresetById(layoutId, settings);
    }

    function bindPresetDeleteActions(root) {
        if (!root || root.dataset.bbcfPresetDeleteBound === '1') return;
        root.dataset.bbcfPresetDeleteBound = '1';
        root.addEventListener('click', event => {
            const styleButton = event.target.closest?.('[data-bbcf-delete-style]');
            if (styleButton) {
                event.preventDefault();
                event.stopPropagation();
                deleteSavedStyle(styleButton.getAttribute('data-bbcf-delete-style'));
                return;
            }
            const layoutButton = event.target.closest?.('[data-bbcf-delete-layout]');
            if (layoutButton) {
                event.preventDefault();
                event.stopPropagation();
                deleteSavedLayout(layoutButton.getAttribute('data-bbcf-delete-layout'));
            }
        });
    }

    function syncPresetUi({ styleValue = null, layoutValue = null } = {}) {
        const settings = getSettings();
        const settingsRoot = document.getElementById(SETTINGS_ID);
        const draftRoot = state.modal?.isConnected ? state.modal : null;
        const selectedStyle = getStylePresetById(styleValue, settings) ? styleValue : settings.stylePreset;
        const selectedLayout = getLayoutPresetById(layoutValue, settings) ? layoutValue : settings.layout;
        updateSelectOptions(settingsRoot?.querySelector('#bbcf-style-preset'), buildStyleOptionsHtml(settings, settings.stylePreset), settings.stylePreset);
        updateSelectOptions(settingsRoot?.querySelector('#bbcf-layout'), buildLayoutOptionsHtml(settings, settings.layout), settings.layout);
        const draftStyle = styleValue !== null ? selectedStyle : (getStylePresetById(valueOf(draftRoot, '#bbcf-draft-style'), settings) ? valueOf(draftRoot, '#bbcf-draft-style') : selectedStyle);
        const draftLayout = layoutValue !== null ? selectedLayout : (getLayoutPresetById(valueOf(draftRoot, '#bbcf-draft-layout'), settings) ? valueOf(draftRoot, '#bbcf-draft-layout') : selectedLayout);
        updateSelectOptions(draftRoot?.querySelector('#bbcf-draft-style'), buildStyleOptionsHtml(settings, draftStyle), draftStyle);
        updateSelectOptions(draftRoot?.querySelector('#bbcf-draft-layout'), buildLayoutOptionsHtml(settings, draftLayout), draftLayout);
        for (const root of [settingsRoot, draftRoot].filter(Boolean)) {
            const list = root.querySelector('[data-bbcf-preset-list]');
            list?.dispatchEvent(new Event('bbcf:refresh'));
        }
        refreshSettingsDashboard(settingsRoot);
        refreshForgeWorkflowSummary(draftRoot);
    }

    function deleteSavedStyle(id) {
        const savedId = String(id || '').trim();
        if (!savedId) return;
        const settings = getSettings();
        const style = settings.savedStyles.find(item => item.id === savedId);
        if (!style) return;
        const usageNote = savedItemUsageNote(getSavedItemUsage(settings, 'stylePreset', `saved:${savedId}`));
        const message = usageNote
            ? `Стиль "${style.label}" используется:\n${usageNote}\n\nПосле удаления выбранный стиль изменится, а связанные наборы и черновики будут обновлены. Удалить стиль?`
            : `Удалить сохранённый стиль "${style.label}"?`;
        if (!window.confirm(message)) return;
        settings.savedStyles = settings.savedStyles.filter(item => item.id !== savedId);
        replaceDraftPresetStyleReferences(settings, savedId);
        removeSavedStyleReferences(settings, savedId);
        saveSettings();
        syncPresetUi();
        saveDraftFromModal(state.modal);
        notifySuccess('\u0421\u0442\u0438\u043b\u044c \u0443\u0434\u0430\u043b\u0451\u043d.');
    }

    function deleteSavedLayout(id) {
        const savedId = String(id || '').trim();
        if (!savedId) return;
        const settings = getSettings();
        const layout = settings.savedLayouts.find(item => item.id === savedId);
        if (!layout) return;
        const usageNote = savedItemUsageNote(getSavedItemUsage(settings, 'layout', `saved:${savedId}`));
        const message = usageNote
            ? `Макет "${layout.label}" используется:\n${usageNote}\n\nПосле удаления выбранный макет изменится, а связанные наборы и черновики будут обновлены. Удалить макет?`
            : `Удалить сохранённый макет "${layout.label}"?`;
        if (!window.confirm(message)) return;
        settings.savedLayouts = settings.savedLayouts.filter(item => item.id !== savedId);
        replaceDraftPresetLayoutReferences(settings, savedId);
        removeSavedLayoutReferences(settings, savedId);
        saveSettings();
        syncPresetUi();
        saveDraftFromModal(state.modal);
        notifySuccess('\u041c\u0430\u043a\u0435\u0442 \u0443\u0434\u0430\u043b\u0451\u043d.');
    }

    function linkedPresetUsageNote(presets) {
        if (!presets.length) return '';
        const names = presets.slice(0, 5).map(item => `\u2022 ${item.label}`).join('\n');
        const remainder = presets.length - 5;
        return remainder > 0 ? `${names}\n\u2022 \u0438 \u0435\u0449\u0451 ${remainder}` : names;
    }

    function replaceDraftPresetStyleReferences(settings, id) {
        const value = `saved:${id}`;
        for (const preset of settings.draftPromptPresets) {
            if (preset.stylePreset === value) preset.stylePreset = DEFAULT_SETTINGS.stylePreset;
        }
    }

    function replaceDraftPresetLayoutReferences(settings, id) {
        const value = `saved:${id}`;
        for (const preset of settings.draftPromptPresets) {
            if (preset.layout === value) preset.layout = DEFAULT_SETTINGS.layout;
        }
    }

    function saveStyleFromSettings(root) {
        const settings = getSettings();
        const customPrompt = String(root.querySelector('#bbcf-custom-style')?.value || '').trim();
        const savedPrompt = String(root.querySelector('#bbcf-save-style-prompt')?.value || '').trim();
        const selectedStyle = getStylePresetById(settings.stylePreset, settings);
        const prompt = savedPrompt || customPrompt || selectedStyle?.prompt || '';
        if (!prompt) {
            notifyWarning('Добавь описание стиля или выбери готовый стиль.');
            return;
        }
        const label = String(root.querySelector('#bbcf-save-style-name')?.value || '').trim() || `Мой стиль ${settings.savedStyles.length + 1}`;
        const style = { id: makeId('style'), label, prompt };
        settings.savedStyles.unshift(style);
        settings.stylePreset = `saved:${style.id}`;
        saveSettings();
        syncPresetUi({ styleValue: `saved:${style.id}` });
        notifySuccess('Стиль сохранён.');
        return true;
    }

    function saveLayoutFromSettings(root) {
        const settings = getSettings();
        const label = String(root.querySelector('#bbcf-save-layout-name')?.value || '').trim() || `Мой макет ${settings.savedLayouts.length + 1}`;
        const rawPattern = String(root.querySelector('#bbcf-save-layout-pattern')?.value || '').trim();
        const selectedLayout = getLayoutPresetById(settings.layout, settings);
        const pattern = rawPattern ? normalizeAspectPattern(rawPattern) : normalizeAspectPattern(selectedLayout?.pattern || '');
        const intent = String(root.querySelector('#bbcf-save-layout-intent')?.value || '').trim();
        const layout = { id: makeId('layout'), label, pattern, intent, singleAspect: pattern[0] || '3:4' };
        settings.savedLayouts.unshift(layout);
        settings.layout = `saved:${layout.id}`;
        saveSettings();
        syncPresetUi({ layoutValue: `saved:${layout.id}` });
        notifySuccess('Макет сохранён.');
        return true;
    }

    function saveStyleFromDraft(root) {
        const settings = getSettings();
        const customPrompt = String(root.querySelector('#bbcf-draft-custom-style')?.value || '').trim();
        const savedPrompt = String(root.querySelector('#bbcf-draft-save-style-prompt')?.value || '').trim();
        const currentStyle = getStylePresetById(valueOf(root, '#bbcf-draft-style') || settings.stylePreset, settings);
        const prompt = savedPrompt || customPrompt || currentStyle?.prompt || '';
        if (!prompt) {
            notifyWarning('Добавь описание стиля или выбери готовый стиль.');
            return;
        }
        const label = String(root.querySelector('#bbcf-draft-save-style-name')?.value || '').trim() || `Мой стиль ${settings.savedStyles.length + 1}`;
        const style = { id: makeId('style'), label, prompt };
        settings.savedStyles.unshift(style);
        settings.stylePreset = `saved:${style.id}`;
        saveSettings();
        syncPresetUi({ styleValue: `saved:${style.id}` });
        const select = root.querySelector('#bbcf-draft-style');
        if (select) {
            select.value = `saved:${style.id}`;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveDraftFromModal(root);
        notifySuccess('Стиль сохранён.');
    }

    function saveLayoutFromDraft(root) {
        const settings = getSettings();
        const label = String(root.querySelector('#bbcf-draft-save-layout-name')?.value || '').trim() || `Мой макет ${settings.savedLayouts.length + 1}`;
        const rawPattern = String(root.querySelector('#bbcf-draft-save-layout-pattern')?.value || '').trim();
        const selectedLayout = getLayoutPresetById(valueOf(root, '#bbcf-draft-layout') || settings.layout, settings);
        const pattern = rawPattern ? normalizeAspectPattern(rawPattern) : normalizeAspectPattern(selectedLayout?.pattern || '');
        const intent = String(root.querySelector('#bbcf-draft-save-layout-intent')?.value || '').trim() || selectedLayout?.intent || describeLayoutIntent(selectedLayout?.id || settings.layout, 1, 4);
        const layout = { id: makeId('layout'), label, pattern, intent, singleAspect: pattern[0] || '3:4' };
        settings.savedLayouts.unshift(layout);
        settings.layout = `saved:${layout.id}`;
        saveSettings();
        syncPresetUi({ layoutValue: `saved:${layout.id}` });
        const select = root.querySelector('#bbcf-draft-layout');
        if (select) {
            select.value = `saved:${layout.id}`;
            select.dispatchEvent(new Event('change', { bubbles: true }));
        }
        saveDraftFromModal(root);
        notifySuccess('Макет сохранён.');
    }

    function bindPresetLibraryActions(root, { source = 'settings' } = {}) {
        if (!root || root.dataset.bbcfPresetLibraryBound === '1') return;
        root.dataset.bbcfPresetLibraryBound = '1';
        const name = root.querySelector('#bbcf-draft-name');
        const save = root.querySelector('#bbcf-draft-save');
        name?.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                save.click();
            }
        });
        save?.addEventListener('click', async () => {
            const label = name.value.trim();
            const feedback = root.querySelector('#bbcf-draft-feedback');
            if (!label || getSettings().draftPromptPresets.some(p => p.label === label)) {
                feedback.textContent = 'Укажи уникальное название пресета.';
                return;
            }
            try {
                await createDraftPromptPresetFromCurrent(root, { source, name: label });
                name.value = '';
                name.closest('[data-naming]').hidden = true;
                feedback.textContent = '';
            } catch (error) {
                reportPresetError('preset create failed', error);
            }
        });
        root.querySelector('#bbcf-draft-update')?.addEventListener('click', () => {
            updateDraftPromptPresetFromCurrent(valueOf(root, '#bbcf-draft-preset'), root, source);
        });
        root.querySelector('#bbcf-draft-preset')?.addEventListener('change', event => {
            applyDraftPromptPreset(root, { source, presetId: event.target.value });
        });
        root.addEventListener('click', async event => {
            const openButton = event.target.closest?.('[data-bbcf-open-preset-library]');
            if (!openButton) return;
            event.preventDefault();
            try {
                await openPresetLibrary(root, source);
            } catch (error) {
                reportPresetError('preset action failed', error);
            }
        });
    }

    async function openPresetLibrary(root, source) {
        let filter = 'all';
        let query = '';
        const content = document.createElement('div');
        const illustration = source === 'forge' && root.dataset.kind === 'illustration';
        const prefix = source === 'settings' ? '#bbcf-' : illustration ? '#bbcf-art-' : '#bbcf-draft-';
        const librarySettings = () => {
            const settings = getSettings();
            return source === 'forge' ? { ...settings, activeDraftPromptPresetId: valueOf(root, '#bbcf-draft-preset') } : settings;
        };
        content.innerHTML = buildPresetLibraryHtml(librarySettings(), { filter, query, illustration });
        const popup = new Popup(content, POPUP_TYPE.DISPLAY, '', {
            leftAlign: true,
            allowVerticalScrolling: true,
        });
        popup.dlg.classList.add('bbcf-preset-library-popup');
        const tags = root.querySelector(prefix + 'style-tags');
        const format = root.querySelector(prefix + 'format');
        const owner = getSavedDraftProfileKey();
        const signal = state.chatController.signal;
        const kind = root.dataset.kind;
        const canApply = () => root.isConnected && !signal.aborted && owner === getSavedDraftProfileKey()
            && kind === root.dataset.kind && !state.generating;
        const refreshStyles = () => {
            for (const editor of Object.values(state.modal?.tagEditors || {})) editor.refresh();
        };
        bindTagEditor(content.querySelector('[data-tag-editor]'), {
            getSettings, saveSettings, initial: tags?.value, onSaved: refreshStyles,
            apply: async value => {
                if (!canApply()) return;
                if (format.value === 'text') format.value = 'danbooru';
                tags.value = value;
                for (const control of [format, tags]) {
                    control.dispatchEvent(new Event('input', { bubbles: true }));
                    control.dispatchEvent(new Event('change', { bubbles: true }));
                }
                refreshStyles();
                await popup.completeAffirmative();
            },
        });
        content.querySelectorAll('[data-library-section]').forEach(button => button.addEventListener('click', () => {
            const tab = button.dataset.librarySection;
            content.querySelectorAll('[data-library-section]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
            content.querySelectorAll('[data-library-panel]').forEach(panel => panel.hidden = panel.dataset.libraryPanel !== tab);
            content.querySelector('.bbcf-preset-library-header-actions').hidden = illustration || tab === 'styles';
        }));
        const updateLibraryLayout = () => {
            const configuredColumns = Number(getSettings().presetLibraryColumns);
            const columns = [2, 4, 6].includes(configuredColumns) ? configuredColumns : DEFAULT_SETTINGS.presetLibraryColumns;
            const widths = { 2: 660, 4: 1090, 6: 1360 };
            popup.dlg.style.setProperty('--bbcf-preset-library-width', `${widths[columns] || widths[2]}px`);
            const grid = content.querySelector('.bbcf-preset-library-grid');
            grid?.style.setProperty('--bbcf-preset-columns', String(columns));
        };
        const syncColumnButtons = () => {
            const columns = Number(getSettings().presetLibraryColumns) || DEFAULT_SETTINGS.presetLibraryColumns;
            content.querySelectorAll('[data-bbcf-library-columns]').forEach(button => {
                const active = Number(button.dataset.bbcfLibraryColumns) === columns;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', String(active));
            });
        };
        const positionActionMenu = menu => {
            const summary = menu.querySelector(':scope > summary');
            const popover = menu.querySelector(':scope > .bbcf-preset-action-popover');
            if (!summary || !popover || !menu.open) return;
            menu.classList.remove('opens-upward');
            const boundary = popup.content.getBoundingClientRect();
            const trigger = summary.getBoundingClientRect();
            const requiredSpace = popover.scrollHeight + 8;
            const spaceBelow = boundary.bottom - trigger.bottom;
            const spaceAbove = trigger.top - boundary.top;
            const opensUpward = spaceBelow < requiredSpace && spaceAbove > spaceBelow;
            const availableSpace = opensUpward ? spaceAbove : spaceBelow;
            menu.classList.toggle('opens-upward', opensUpward);
            popover.style.setProperty('--bbcf-preset-menu-max-height', `${Math.max(120, Math.floor(availableSpace - 8))}px`);
        };
        const refreshCards = () => {
            const grid = content.querySelector('.bbcf-preset-library-grid');
            if (grid) grid.innerHTML = buildPresetLibraryCardsHtml(librarySettings(), { filter, query, illustration });
            content.querySelectorAll('[data-bbcf-library-filter]').forEach(button => {
                const active = button.dataset.bbcfLibraryFilter === filter;
                button.classList.toggle('is-active', active);
                button.setAttribute('aria-pressed', String(active));
            });
            syncColumnButtons();
            updateLibraryLayout();
        };
        content.addEventListener('toggle', event => {
            const menu = event.target;
            if (!menu.matches?.('.bbcf-preset-action-menu')) return;
            if (!menu.open) {
                menu.classList.remove('opens-upward');
                menu.querySelector(':scope > .bbcf-preset-action-popover')?.style.removeProperty('--bbcf-preset-menu-max-height');
                return;
            }
            content.querySelectorAll('.bbcf-preset-action-menu[open]').forEach(otherMenu => {
                if (otherMenu !== menu) otherMenu.removeAttribute('open');
            });
            positionActionMenu(menu);
        }, true);
        content.addEventListener('input', event => {
            if (!event.target.matches?.('[data-bbcf-library-search]')) return;
            query = event.target.value;
            refreshCards();
        });
        content.addEventListener('change', async event => {
            if (!event.target.matches?.('[data-bbcf-library-import-file]')) return;
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
                const outcome = await importPortablePresetFile(file, root, source, canApply);
                if (!outcome) return;
                if (outcome.applied) {
                    await popup.completeAffirmative();
                    return;
                }
                filter = 'imported';
                query = '';
                const search = content.querySelector('[data-bbcf-library-search]');
                if (search) search.value = '';
                refreshCards();
            } catch (error) {
                reportPresetError('preset import failed', error);
            }
        });
        content.addEventListener('click', async event => {
            const menuSummary = event.target.closest?.('.bbcf-preset-action-menu > summary');
            if (menuSummary) {
                event.preventDefault();
                const menu = menuSummary.parentElement;
                if (menu.open) {
                    menu.removeAttribute('open');
                } else {
                    content.querySelectorAll('.bbcf-preset-action-menu[open]').forEach(otherMenu => {
                        if (otherMenu !== menu) otherMenu.removeAttribute('open');
                    });
                    menu.classList.add('is-positioning');
                    menu.setAttribute('open', '');
                    positionActionMenu(menu);
                    menu.classList.remove('is-positioning');
                }
                return;
            }
            const columnsButton = event.target.closest?.('[data-bbcf-library-columns]');
            if (columnsButton) {
                const columns = Number(columnsButton.dataset.bbcfLibraryColumns);
                if ([2, 4, 6].includes(columns)) {
                    getSettings().presetLibraryColumns = columns;
                    saveSettings();
                    syncColumnButtons();
                    updateLibraryLayout();
                }
                return;
            }
            const filterButton = event.target.closest?.('[data-bbcf-library-filter]');
            if (filterButton) {
                filter = filterButton.dataset.bbcfLibraryFilter || 'all';
                refreshCards();
                return;
            }
            if (event.target.closest?.('[data-bbcf-library-import]')) {
                content.querySelector('[data-bbcf-library-import-file]')?.click();
                return;
            }
            if (event.target.closest?.('[data-bbcf-library-create]')) {
                try {
                    const created = await createDraftPromptPresetFromCurrent(root, { source });
                    if (created) {
                        filter = 'mine';
                        query = '';
                        const search = content.querySelector('[data-bbcf-library-search]');
                        if (search) search.value = '';
                        refreshCards();
                    }
                } catch (error) {
                    reportPresetError('preset create failed', error);
                }
                return;
            }
            const actionButton = event.target.closest?.('[data-bbcf-library-action]');
            if (!actionButton) return;
            const action = actionButton.dataset.bbcfLibraryAction;
            const presetId = actionButton.dataset.presetId;
            event.target.closest?.('details')?.removeAttribute('open');
            try {
                if (action === 'art') {
                    if (!canApply()) return;
                    root.artEditor.choosePreset(presetId);
                    await popup.completeAffirmative();
                } else if (action === 'apply') {
                    if (!canApply()) return;
                    applyDraftPromptPreset(root, { source, presetId });
                    refreshCards();
                    await popup.completeAffirmative();
                } else if (action === 'view') {
                    await showDraftPromptPresetDetails(presetId);
                } else if (action === 'update') {
                    if (updateDraftPromptPresetFromCurrent(presetId, root, source)) refreshCards();
                } else if (action === 'rename') {
                    if (await renameDraftPromptPreset(presetId)) refreshCards();
                } else if (action === 'duplicate') {
                    if (duplicateDraftPromptPreset(presetId)) refreshCards();
                } else if (action === 'export') {
                    exportPortablePreset(root, source, presetId);
                } else if (action === 'delete') {
                    if (await deleteDraftPromptPreset(presetId)) refreshCards();
                }
            } catch (error) {
                reportPresetError(`preset ${action} failed`, error);
            }
        });
        updateLibraryLayout();
        await popup.show();
    }

    async function showDraftPromptPresetDetails(presetId) {
        const settings = getSettings();
        const preset = settings.draftPromptPresets.find(item => item.id === presetId);
        if (!preset) return;
        const content = document.createElement('div');
        content.innerHTML = buildPresetDetailsHtml(settings, preset);
        const popup = new Popup(content, POPUP_TYPE.DISPLAY, '', {
            wider: true,
            leftAlign: true,
            allowVerticalScrolling: true,
        });
        await popup.show();
    }

    function reportPresetError(context, error) {
        console.error(`[BB Comic Forge] ${context}`, error);
        notifyWarning(error?.message || String(error));
    }

    function exportPortablePreset(root, source, presetId = '') {
        const preset = collectPortablePreset(root, source, presetId);
        const blob = new Blob([`${JSON.stringify(preset, null, 2)}\n`], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = getPortablePresetFilename(preset);
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
        notifySuccess('Пресет экспортирован.');
    }

    function collectPortablePreset(root, source, presetId = '') {
        const settings = getSettings();
        const forge = source === 'forge';
        const read = (selector, fallback = '') => String(root?.querySelector(selector)?.value ?? fallback);
        const requestedPreset = settings.draftPromptPresets.find(item => item.id === presetId);
        if (presetId && !requestedPreset) throw new Error('Пресет больше не существует. Обнови библиотеку.');
        const selectedPreset = requestedPreset
            || settings.draftPromptPresets.find(item => item.id === (forge ? read('#bbcf-draft-preset') : settings.activeDraftPromptPresetId));
        const stored = requestedPreset || null;
        const styleId = stored?.stylePreset || read(forge ? '#bbcf-draft-style' : '#bbcf-style-preset', settings.stylePreset);
        const layoutId = stored?.layout || read(forge ? '#bbcf-draft-layout' : '#bbcf-layout', settings.layout);
        const style = getStylePresetById(styleId, settings);
        const layout = getLayoutPresetById(layoutId, settings);
        if (!style?.prompt) throw new Error('Выбранный стиль не содержит prompt.');
        if (!layout?.pattern?.length) throw new Error('Выбранный макет не содержит панелей.');
        const recommendations = stored?.recommendations && Object.values(stored.recommendations).some(Boolean)
            ? stored.recommendations
            : getCurrentRecommendations(settings);
        return createPortablePreset({
            metadata: {
                name: selectedPreset?.label || style.label || 'Comic Forge Preset',
                description: selectedPreset?.description || '',
                author: selectedPreset?.author || '',
                tags: selectedPreset?.tags || [],
            },
            recipe: {
                generationMode: stored?.generationMode || read(forge ? '#bbcf-draft-mode' : '#bbcf-generation-mode', settings.generationMode),
                insertMode: stored?.insertMode || read(forge ? '#bbcf-draft-insert-mode' : '#bbcf-insert-mode', settings.insertMode),
                panelCount: stored?.panelCount || read(forge ? '#bbcf-draft-count' : '#bbcf-panel-count', settings.panelCount),
                draftPrompt: stored?.draftPrompt || (forge ? comicDraftPrompt(settings, read('#bbcf-draft-preset')) : read('#bbcf-draft-prompt', settings.draftPrompt)),
                customPrompt: stored ? stored.customPrompt : read(forge ? '#bbcf-draft-custom-style' : '#bbcf-custom-style', settings.customPrompt),
                promptFormat: stored ? stored.promptFormat : read(forge ? '#bbcf-draft-format' : '#bbcf-format', settings.promptFormat),
                styleTags: stored ? stored.styleTags : read(forge ? '#bbcf-draft-style-tags' : '#bbcf-style-tags', settings.styleTags),
                negativePrompt: stored ? stored.negativePrompt : read(forge ? '#bbcf-draft-negative' : '#bbcf-negative', settings.negativePrompt),
            },
            style: {
                name: style.label || 'Comic style',
                prompt: style.prompt,
            },
            layout: {
                name: layout.label || layout.id || 'Comic layout',
                pattern: layout.pattern,
                intent: layout.intent || '',
                singleAspect: layout.singleAspect || layout.pattern[0] || '3:4',
            },
            recommendations,
        });
    }

    function getCurrentRecommendations(settings) {
        return {
            apiType: settings.apiType,
            model: settings.apiType === 'naistera' ? settings.naisteraModel : settings.model,
            size: settings.apiType === 'openai-images' ? settings.openaiSize : (settings.imageSize || settings.aspectRatio),
            quality: settings.apiType === 'openai-images' ? settings.openaiQuality : '',
        };
    }

    async function importPortablePresetFile(file, root, source, canApply) {
        if (file.size > 1024 * 1024) throw new Error('Файл пресета больше 1 МБ.');
        let raw;
        try {
            raw = JSON.parse(await file.text());
        } catch (error) {
            throw new Error('Не удалось прочитать JSON пресета.');
        }
        const portable = normalizePortablePreset(raw);
        const result = await showPortablePresetPreview(portable);
        if (result !== POPUP_RESULT.AFFIRMATIVE && result !== POPUP_RESULT.CUSTOM1) return null;
        const imported = installPortablePreset(portable);
        const requestedApply = result === POPUP_RESULT.AFFIRMATIVE;
        const apply = requestedApply && canApply();
        if (apply && source !== 'forge') {
            const settings = getSettings();
            settings.activeDraftPromptPresetId = imported.id;
            saveSettings();
        }
        syncPresetUi();
        syncDraftPromptPresetUi();
        if (apply) {
            applyDraftPromptPreset(root, { source, notify: false, presetId: imported.id });
            notifySuccess('Пресет импортирован и применён.');
        } else {
            if (requestedApply) notifyWarning('Пресет импортирован без применения. Чат или редактор изменился. Открой библиотеку заново.');
            else notifySuccess('Пресет импортирован. Он доступен в списке наборов.');
        }
        return { preset: imported, applied: apply };
    }

    function installPortablePreset(portable) {
        const settings = getSettings();
        const styleId = makeId('style');
        const layoutId = makeId('layout');
        const preset = {
            id: makeId('draft-prompt'),
            label: portable.metadata.name,
            kind: 'comic',
            description: portable.metadata.description,
            author: portable.metadata.author,
            tags: portable.metadata.tags,
            recommendations: portable.recommendations,
            portableVersion: portable.version,
            importedAt: new Date().toISOString(),
            draftPrompt: portable.recipe.draftPrompt,
            generationMode: portable.recipe.generationMode,
            insertMode: portable.recipe.insertMode,
            panelCount: portable.recipe.panelCount,
            layout: `saved:${layoutId}`,
            stylePreset: `saved:${styleId}`,
            characterLock: '',
            panelNotes: '',
            bubbles: '',
            inserts: '',
            sfx: '',
            customPrompt: portable.recipe.customPrompt,
            promptFormat: portable.recipe.promptFormat,
            styleTags: portable.recipe.styleTags,
            negativePrompt: portable.recipe.negativePrompt,
        };
        settings.savedStyles.unshift({ id: styleId, label: portable.style.name, prompt: portable.style.prompt });
        settings.savedLayouts.unshift({
            id: layoutId,
            label: portable.layout.name,
            pattern: portable.layout.pattern,
            intent: portable.layout.intent,
            singleAspect: portable.layout.singleAspect,
        });
        settings.draftPromptPresets.unshift(preset);
        saveSettings();
        return preset;
    }

    async function showPortablePresetPreview(preset) {
        const recommendations = [
            preset.recommendations.apiType,
            preset.recommendations.model,
            preset.recommendations.size,
            preset.recommendations.quality,
        ].filter(Boolean).join(' · ');
        const content = document.createElement('div');
        content.className = 'bbcf-preset-import-preview';
        content.innerHTML = `
            <h3>Импорт пресета</h3>
            <strong class="bbcf-preset-import-title">${escapeHtml(preset.metadata.name)}</strong>
            ${preset.metadata.author ? `<p>Автор: ${escapeHtml(preset.metadata.author)}</p>` : ''}
            ${preset.metadata.description ? `<p>${escapeHtml(preset.metadata.description)}</p>` : ''}
            <div class="bbcf-preset-import-list">
                <span><i class="fa-solid fa-check"></i> AI-промпт черновика</span>
                <span><i class="fa-solid fa-check"></i> Стиль: ${escapeHtml(preset.style.name)}</span>
                <span><i class="fa-solid fa-check"></i> Макет: ${escapeHtml(preset.layout.name)}</span>
                <span><i class="fa-solid fa-check"></i> Дополнительные инструкции</span>
                <span><i class="fa-solid fa-check"></i> Negative prompt</span>
                <span><i class="fa-solid fa-check"></i> ${preset.recipe.generationMode === 'single' ? 'Экономный режим' : 'Генерация по панелям'} · ${preset.recipe.panelCount} пан.</span>
            </div>
            ${recommendations ? `<p class="bbcf-preset-recommendation"><b>Рекомендация:</b> ${escapeHtml(recommendations)}</p>` : ''}
            <p class="bbcf-muted">Текущее подключение, API key, персонажи, референсы и содержимое сцены не изменятся.</p>
        `;
        const popup = new Popup(content, POPUP_TYPE.CONFIRM, '', {
            okButton: 'Импорт и применить',
            cancelButton: 'Отмена',
            wider: true,
            leftAlign: true,
            allowVerticalScrolling: true,
            customButtons: [{
                text: 'Только импорт',
                result: POPUP_RESULT.CUSTOM1,
                icon: 'fa-download',
            }],
        });
        return popup.show();
    }

    return {
        bindPresetLibraryActions,
        bindPresetDeleteActions,
        getLayoutPresetById,
        getStylePresetById,
        saveLayoutFromDraft,
        saveLayoutFromSettings,
        saveStyleFromDraft,
        saveStyleFromSettings,
        syncDraftPromptPresetUi,
        syncPresetUi,
    };
}
