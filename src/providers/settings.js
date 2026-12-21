// Keeps connection profiles and model discovery together while presets remain independent.
import { NAI_SIZES, OPENAI_IMAGE_SIZES, SETTINGS_ID } from '../core/constants.js';
import { makeId } from '../core/id.js';
import {
    extractModelNames,
    filterDraftModelNames,
    filterModelNamesForProvider,
    getKnownModelsForProvider,
} from './models.js';
import {
    draftApiHeaders,
    draftGeminiApiHeaders,
    geminiApiHeaders,
    imageApiHeaders,
    normalizeGeminiModelsUrl,
    normalizeOpenAiBase,
    resolveDraftApiKey,
} from './request.js';
import {
    buildDraftConnectionProfileOptionsHtml,
    buildDraftModelOptionsHtml,
    buildImageConnectionProfileOptionsHtml,
    getActiveDraftConnectionProfile,
    getActiveImageConnectionProfile,
    getDraftEndpointPlaceholder,
    getDraftModelPlaceholder,
    getEndpointPlaceholder,
    getProviderNote,
} from './view.js';
import { option } from '../ui/html.js';
import { apiErrorHints } from './transport.js';
import { createImageModelPicker } from '../ui/model-picker.js';
import { getImageParameterMode, getImageQualityOptions, GROK_ASPECT_RATIOS, IMAGE_ASPECT_RATIOS, normalizeImageParameterSettings } from './image-options.js';

export function createProviderSettingsController(dependencies) {
    let modelRequestId = 0;
    let draftModelRequestId = 0;
    const imageKeys = ['apiType', 'endpoint', 'apiKey', 'activeImageConnectionProfileId'];
    const draftKeys = ['draftConnectionMode', 'draftEndpoint', 'draftApiKey', 'activeDraftConnectionProfileId'];

    const {
        ConnectionManagerRequestService,
        fetchJson,
        getContext,
        getSettings,
        notifyError,
        notifyInfo,
        notifySuccess,
        refreshSettingsDashboard,
        saveSettings,
        setSettingsControlValue,
        updateSelectOptions,
    } = dependencies;

    function invalidateModelRequests(key) {
        if (imageKeys.includes(key)) {
            modelRequestId++;
            const settings = getSettings();
            if (!settings.draftEndpoint || !settings.draftApiKey) draftModelRequestId++;
        } else if (draftKeys.includes(key)) {
            draftModelRequestId++;
        }
    }

    function syncProviderRows() {
        const settings = getSettings();
        const root = document.getElementById(SETTINGS_ID);
        if (!root) return;
        normalizeImageParameterSettings(settings);
        const imageMode = getImageParameterMode(settings);
        const modern = ['gpt-image-2', 'gpt-image-2.5', 'grok'].includes(imageMode);
        const sizes = imageMode === 'compatible' ? OPENAI_IMAGE_SIZES : ['1024x1024', '1536x1024', '1024x1536', 'auto'];
        updateSelectOptions(root.querySelector('#bbcf-openai-size'), sizes.map(value => {
            const label = value === 'custom' ? 'Свой размер' : value === 'auto' ? 'Авто' : value.replace('x', '×');
            return option(value, settings.openaiSize, Object.values(NAI_SIZES).includes(value) ? label + ' · NAI' : label);
        }).join(''), settings.openaiSize);
        root.querySelectorAll('.bbcf-openai-row').forEach(node => node.classList.toggle('bbcf-hidden', settings.apiType !== 'openai-images'));
        root.querySelectorAll('.bbcf-naistera-row').forEach(node => node.classList.toggle('bbcf-hidden', settings.apiType !== 'naistera'));
        root.querySelectorAll('.bbcf-image-size-row').forEach(node => node.classList.toggle('bbcf-hidden', ['openai-images', 'naistera'].includes(settings.apiType)));
        root.querySelectorAll('.bbcf-openai-size-row').forEach(node => node.classList.toggle('bbcf-hidden', settings.apiType !== 'openai-images' || modern));
        root.querySelectorAll('.bbcf-image-parameters-row').forEach(node => node.classList.toggle('bbcf-hidden', settings.apiType !== 'openai-images' || !modern));
        root.querySelectorAll('.bbcf-custom-size-row').forEach(node => node.classList.toggle('bbcf-hidden', settings.apiType !== 'openai-images' || !modern || imageMode === 'grok'));
        updateSelectOptions(root.querySelector('#bbcf-openai-quality'), getImageQualityOptions(settings).map(value => option(value, settings.openaiQuality)).join(''), settings.openaiQuality);
        const ratios = imageMode === 'grok' ? GROK_ASPECT_RATIOS : IMAGE_ASPECT_RATIOS.filter(ratio => {
            const [width, height] = ratio.split(':').map(Number);
            return Math.max(width, height) / Math.min(width, height) <= 3;
        });
        updateSelectOptions(root.querySelector('#bbcf-image-aspect-ratio'), [option('auto', settings.imageAspectRatio, 'По пропорциям панели'), ...ratios.map(value => option(value, settings.imageAspectRatio))].join(''), settings.imageAspectRatio);
        updateSelectOptions(root.querySelector('#bbcf-image-resolution'), (imageMode === 'grok' ? ['1K', '2K'] : ['1K', '2K', '4K']).map(value => option(value, settings.imageSize)).join(''), settings.imageSize);
        const exact = root.querySelector('#bbcf-compatible-pixels');
        if (exact?.parentElement) exact.parentElement.hidden = settings.apiType !== 'openai-images' || imageMode !== 'compatible'
            || settings.openaiSize !== 'custom' || settings.sizePolicy !== 'forge';
        const eight = root.querySelector('#bbcf-image-size option[value="8K"]');
        if (eight) {
            eight.hidden = eight.disabled = settings.apiType !== 'gemini';
            root.querySelector('#bbcf-image-size').value = settings.imageSize;
        }
        const endpoint = root.querySelector('#bbcf-endpoint');
        if (endpoint) endpoint.placeholder = getEndpointPlaceholder(settings.apiType);
        const note = root.querySelector('#bbcf-provider-note');
        if (note) note.textContent = getProviderNote(settings.apiType, imageMode);
        updateModelPicker(root);
        refreshSettingsDashboard(root);
    }

    function syncImageConnectionProfileUi(root = document.getElementById(SETTINGS_ID), { forceName = false } = {}) {
        if (!root) return;
        const settings = getSettings();
        const active = getActiveImageConnectionProfile(settings);
        updateSelectOptions(root.querySelector('#bbcf-image-connection-profile'), buildImageConnectionProfileOptionsHtml(settings), settings.activeImageConnectionProfileId);
        const name = root.querySelector('#bbcf-image-connection-profile-name');
        if (name && document.activeElement !== name && (forceName || !name.value.trim())) name.value = active?.label || '';
        const deleteButton = root.querySelector('#bbcf-delete-image-connection-profile');
        if (deleteButton) deleteButton.disabled = !active;
        const updateButton = root.querySelector('#bbcf-save-image-connection-profile');
        if (updateButton) updateButton.disabled = !active;
    }

    function applyImageConnectionProfile(root = document.getElementById(SETTINGS_ID)) {
        invalidateModelRequests('activeImageConnectionProfileId');
        const settings = getSettings();
        const selectedId = String(root?.querySelector('#bbcf-image-connection-profile')?.value || '');
        const profile = settings.imageConnectionProfiles.find(item => item.id === selectedId);
        if (!profile) {
            settings.activeImageConnectionProfileId = '';
            saveSettings();
            syncImageConnectionProfileUi(root, { forceName: true });
            return;
        }

        applyImageConnectionProfileToSettings(settings, profile);
        modelPicker.close(root);
        settings.activeImageConnectionProfileId = profile.id;
        saveSettings();
        setImageConnectionControls(root, settings);
        syncProviderRows();
        syncImageConnectionProfileUi(root, { forceName: true });
        notifySuccess('Профиль генерации картинок применён.');
    }

    function saveImageConnectionProfile(root = document.getElementById(SETTINGS_ID), { asNew = false } = {}) {
        const settings = getSettings();
        const selectedId = settings.activeImageConnectionProfileId || String(root?.querySelector('#bbcf-image-connection-profile')?.value || '');
        const existingIndex = asNew ? -1 : settings.imageConnectionProfiles.findIndex(profile => profile.id === selectedId);
        if (!asNew && existingIndex < 0) return;
        const enteredName = asNew
            ? window.prompt('Название нового профиля', String(root?.querySelector('#bbcf-image-connection-profile-name')?.value || ''))
            : root?.querySelector('#bbcf-image-connection-profile-name')?.value;
        if (asNew && !enteredName?.trim()) return;
        const label = String(enteredName || '').trim()
            || (existingIndex >= 0 ? settings.imageConnectionProfiles[existingIndex].label : `Профиль картинок ${settings.imageConnectionProfiles.length + 1}`);
        const profile = {
            ...buildImageConnectionProfileSnapshot(settings),
            id: existingIndex >= 0 ? settings.imageConnectionProfiles[existingIndex].id : makeId('image-connection'),
            label,
        };
        if (existingIndex >= 0) settings.imageConnectionProfiles[existingIndex] = profile;
        else settings.imageConnectionProfiles.unshift(profile);
        settings.activeImageConnectionProfileId = profile.id;
        saveSettings();
        syncImageConnectionProfileUi(root, { forceName: true });
        refreshSettingsDashboard(root);
        notifySuccess(existingIndex >= 0 ? 'Профиль генерации картинок обновлён.' : 'Профиль генерации картинок сохранён.');
    }

    function deleteImageConnectionProfile(root = document.getElementById(SETTINGS_ID)) {
        const settings = getSettings();
        const selectedId = settings.activeImageConnectionProfileId || String(root?.querySelector('#bbcf-image-connection-profile')?.value || '');
        const profile = settings.imageConnectionProfiles.find(item => item.id === selectedId);
        if (!profile) return;
        if (!window.confirm(`Удалить профиль генерации картинок "${profile.label}"?`)) return;
        settings.imageConnectionProfiles = settings.imageConnectionProfiles.filter(item => item.id !== selectedId);
        settings.activeImageConnectionProfileId = '';
        saveSettings();
        syncImageConnectionProfileUi(root, { forceName: true });
        refreshSettingsDashboard(root);
        notifySuccess('Профиль генерации картинок удалён.');
    }

    function buildImageConnectionProfileSnapshot(settings) {
        return {
            apiType: settings.apiType,
            endpoint: settings.endpoint,
            apiKey: settings.apiKey,
            model: settings.model,
            availableModels: filterModelNamesForProvider(settings.availableModels, settings.apiType),
            sizePolicy: settings.sizePolicy,
            openaiSize: settings.openaiSize,
            compatiblePixels: settings.compatiblePixels || '',
            openaiQuality: settings.openaiQuality,
            openaiImageMode: settings.openaiImageMode,
            imageAspectRatio: settings.imageAspectRatio,
            openaiCustomSize: settings.openaiCustomSize,
            aspectRatio: settings.aspectRatio,
            imageSize: settings.imageSize,
            naisteraModel: settings.naisteraModel,
            naisteraAspectRatio: settings.naisteraAspectRatio,
            naisteraPreset: settings.naisteraPreset,
            promptFormat: settings.promptFormat,
            converterId: settings.converterId,
        };
    }

    function applyImageConnectionProfileToSettings(settings, profile) {
        settings.apiType = profile.apiType;
        settings.endpoint = profile.endpoint;
        settings.apiKey = profile.apiKey;
        settings.model = profile.model;
        settings.availableModels = filterModelNamesForProvider(profile.availableModels, profile.apiType);
        settings.sizePolicy = profile.sizePolicy || 'forge';
        settings.openaiSize = profile.openaiSize;
        settings.compatiblePixels = profile.compatiblePixels || '';
        settings.openaiQuality = profile.openaiQuality;
        settings.openaiImageMode = profile.openaiImageMode;
        settings.imageAspectRatio = profile.imageAspectRatio;
        settings.openaiCustomSize = profile.openaiCustomSize;
        settings.aspectRatio = profile.aspectRatio;
        settings.imageSize = profile.imageSize;
        settings.naisteraModel = profile.naisteraModel;
        settings.naisteraAspectRatio = profile.naisteraAspectRatio;
        settings.naisteraPreset = profile.naisteraPreset;
        settings.promptFormat = profile.promptFormat ?? settings.promptFormat;
        settings.converterId = profile.converterId ?? settings.converterId;
    }

    function setImageConnectionControls(root, settings) {
        setSettingsControlValue(root, '#bbcf-format', settings.promptFormat);
        setSettingsControlValue(root, '#bbcf-converter', settings.converterId);
        setSettingsControlValue(root, '#bbcf-api-type', settings.apiType);
        setSettingsControlValue(root, '#bbcf-endpoint', settings.endpoint);
        setSettingsControlValue(root, '#bbcf-api-key', settings.apiKey);
        setSettingsControlValue(root, '#bbcf-model', settings.model);
        setSettingsControlValue(root, '#bbcf-size-policy', settings.sizePolicy);
        setSettingsControlValue(root, '#bbcf-openai-size', settings.openaiSize);
        setSettingsControlValue(root, '#bbcf-compatible-pixels', settings.compatiblePixels);
        setSettingsControlValue(root, '#bbcf-openai-quality', settings.openaiQuality);
        setSettingsControlValue(root, '#bbcf-image-parameter-mode', settings.openaiImageMode);
        setSettingsControlValue(root, '#bbcf-image-aspect-ratio', settings.imageAspectRatio);
        setSettingsControlValue(root, '#bbcf-image-resolution', settings.imageSize);
        setSettingsControlValue(root, '#bbcf-openai-custom-size', settings.openaiCustomSize);
        setSettingsControlValue(root, '#bbcf-image-size', settings.imageSize);
        setSettingsControlValue(root, '#bbcf-naistera-model', settings.naisteraModel);
        setSettingsControlValue(root, '#bbcf-naistera-preset', settings.naisteraPreset);
    }

    function syncDraftConnectionRows() {
        const settings = getSettings();
        const root = document.getElementById(SETTINGS_ID);
        if (!root) return;
        const external = settings.draftConnectionMode !== 'sillytavern';
        root.querySelectorAll('.bbcf-draft-connection-row').forEach(node => node.classList.toggle('bbcf-hidden', !external));
        root.querySelectorAll('.bbcf-draft-tavern-profile-row').forEach(node => node.classList.toggle('bbcf-hidden', external));
        const endpoint = root.querySelector('#bbcf-draft-endpoint');
        if (endpoint) endpoint.placeholder = getDraftEndpointPlaceholder(settings.draftConnectionMode);
        const model = root.querySelector('#bbcf-draft-model');
        if (model) model.placeholder = getDraftModelPlaceholder(settings.draftConnectionMode);
        const datalist = root.querySelector('#bbcf-draft-model-options');
        if (datalist) datalist.innerHTML = buildDraftModelOptionsHtml(settings);
        updateSelectOptions(root.querySelector('#bbcf-draft-tavern-profile'), buildDraftTavernProfileOptionsHtml(settings), settings.draftTavernProfileId);
        const note = root.querySelector('#bbcf-draft-connection-note');
        if (note) note.textContent = getDraftConnectionNote(settings.draftConnectionMode);
        refreshSettingsDashboard(root);
    }

    function syncDraftConnectionProfileUi(root = document.getElementById(SETTINGS_ID), { forceName = false } = {}) {
        if (!root) return;
        const settings = getSettings();
        const active = getActiveDraftConnectionProfile(settings);
        updateSelectOptions(root.querySelector('#bbcf-draft-connection-profile'), buildDraftConnectionProfileOptionsHtml(settings), settings.activeDraftConnectionProfileId);
        const name = root.querySelector('#bbcf-draft-connection-profile-name');
        if (name && document.activeElement !== name && (forceName || !name.value.trim())) name.value = active?.label || '';
        const deleteButton = root.querySelector('#bbcf-delete-draft-connection-profile');
        if (deleteButton) deleteButton.disabled = !active;
        const updateButton = root.querySelector('#bbcf-save-draft-connection-profile');
        if (updateButton) updateButton.disabled = !active;
    }

    function applyDraftConnectionProfile(root = document.getElementById(SETTINGS_ID)) {
        invalidateModelRequests('activeDraftConnectionProfileId');
        const settings = getSettings();
        const selectedId = String(root?.querySelector('#bbcf-draft-connection-profile')?.value || '');
        const profile = settings.draftConnectionProfiles.find(item => item.id === selectedId);
        if (!profile) {
            settings.activeDraftConnectionProfileId = '';
            saveSettings();
            syncDraftConnectionProfileUi(root, { forceName: true });
            return;
        }
        settings.draftConnectionMode = profile.draftConnectionMode;
        settings.draftEndpoint = profile.draftEndpoint;
        settings.draftApiKey = profile.draftApiKey;
        settings.draftModel = profile.draftModel;
        settings.availableDraftModels = filterDraftModelNames(profile.availableDraftModels, profile.draftConnectionMode);
        settings.draftTemperature = profile.draftTemperature;
        settings.draftTavernProfileId = profile.draftTavernProfileId || '';
        settings.activeDraftConnectionProfileId = profile.id;
        saveSettings();
        setSettingsControlValue(root, '#bbcf-draft-connection-mode', settings.draftConnectionMode);
        setSettingsControlValue(root, '#bbcf-draft-endpoint', settings.draftEndpoint);
        setSettingsControlValue(root, '#bbcf-draft-api-key', settings.draftApiKey);
        setSettingsControlValue(root, '#bbcf-draft-model', settings.draftModel);
        setSettingsControlValue(root, '#bbcf-draft-temperature', settings.draftTemperature);
        setSettingsControlValue(root, '#bbcf-draft-tavern-profile', settings.draftTavernProfileId);
        syncDraftConnectionRows();
        syncDraftConnectionProfileUi(root, { forceName: true });
        notifySuccess('Профиль подключения применён.');
    }

    function saveDraftConnectionProfile(root = document.getElementById(SETTINGS_ID), { asNew = false } = {}) {
        const settings = getSettings();
        const selectedId = settings.activeDraftConnectionProfileId || String(root?.querySelector('#bbcf-draft-connection-profile')?.value || '');
        const existingIndex = asNew ? -1 : settings.draftConnectionProfiles.findIndex(profile => profile.id === selectedId);
        if (!asNew && existingIndex < 0) return;
        const enteredName = asNew
            ? window.prompt('Название нового профиля', String(root?.querySelector('#bbcf-draft-connection-profile-name')?.value || ''))
            : root?.querySelector('#bbcf-draft-connection-profile-name')?.value;
        if (asNew && !enteredName?.trim()) return;
        const label = String(enteredName || '').trim()
            || (existingIndex >= 0 ? settings.draftConnectionProfiles[existingIndex].label : `Профиль черновика ${settings.draftConnectionProfiles.length + 1}`);
        const profile = {
            id: existingIndex >= 0 ? settings.draftConnectionProfiles[existingIndex].id : makeId('draft-connection'),
            label,
            draftConnectionMode: settings.draftConnectionMode,
            draftEndpoint: settings.draftEndpoint,
            draftApiKey: settings.draftApiKey,
            draftModel: settings.draftModel,
            availableDraftModels: filterDraftModelNames(settings.availableDraftModels, settings.draftConnectionMode),
            draftTemperature: settings.draftTemperature,
            draftTavernProfileId: settings.draftTavernProfileId,
        };
        if (existingIndex >= 0) settings.draftConnectionProfiles[existingIndex] = profile;
        else settings.draftConnectionProfiles.unshift(profile);
        settings.activeDraftConnectionProfileId = profile.id;
        saveSettings();
        syncDraftConnectionProfileUi(root, { forceName: true });
        refreshSettingsDashboard(root);
        notifySuccess(existingIndex >= 0 ? 'Профиль подключения обновлён.' : 'Профиль подключения сохранён.');
    }

    function deleteDraftConnectionProfile(root = document.getElementById(SETTINGS_ID)) {
        const settings = getSettings();
        const selectedId = settings.activeDraftConnectionProfileId || String(root?.querySelector('#bbcf-draft-connection-profile')?.value || '');
        const profile = settings.draftConnectionProfiles.find(item => item.id === selectedId);
        if (!profile) return;
        if (!window.confirm(`Удалить профиль подключения "${profile.label}"?`)) return;
        settings.draftConnectionProfiles = settings.draftConnectionProfiles.filter(item => item.id !== selectedId);
        settings.activeDraftConnectionProfileId = '';
        saveSettings();
        syncDraftConnectionProfileUi(root, { forceName: true });
        refreshSettingsDashboard(root);
        notifySuccess('Профиль подключения удалён.');
    }

    function buildDraftTavernProfileOptionsHtml(settings, selected = settings.draftTavernProfileId) {
        const profiles = getSupportedTavernDraftProfiles();
        const current = option('', selected, 'Текущий профиль SillyTavern');
        const missing = selected && !profiles.some(profile => profile.id === selected)
            ? option(selected, selected, `Недоступный профиль: ${getDraftTavernProfileLabel(selected) || selected}`)
            : '';
        const saved = profiles.map(profile => option(profile.id, selected, profile.name || profile.id)).join('');
        return `${current}${missing}${saved}`;
    }

    function getSupportedTavernDraftProfiles() {
        try {
            return ConnectionManagerRequestService.getSupportedProfiles();
        } catch (error) {
            return [];
        }
    }

    function getDraftTavernProfileLabel(profileId) {
        const id = String(profileId || '');
        if (!id) return '';
        try {
            const profile = getContext()?.extensionSettings?.connectionManager?.profiles?.find(item => item.id === id);
            return profile?.name || '';
        } catch (error) {
            return '';
        }
    }

    function getDraftConnectionNote(mode) {
        if (mode === 'sillytavern') {
            const profileId = getSettings().draftTavernProfileId;
            const profile = profileId ? getSupportedTavernDraftProfiles().find(item => item.id === profileId) : null;
            if (profile) return `Используется сохранённый профиль SillyTavern: ${profile.name || profile.id}.`;
            if (profileId) return 'Выбранный профиль SillyTavern недоступен или не поддерживает текстовую генерацию.';
            return 'Используется текущая текстовая модель SillyTavern.';
        }
        if (mode === 'openai-chat') return 'OpenAI-compatible /chat/completions.';
        if (mode === 'gemini') return 'Gemini-compatible generateContent.';
        return '';
    }

    const modelPicker = createImageModelPicker({ getSettings, saveSettings, refreshSettingsDashboard });
    const { bind: bindImageModelPicker, update: updateModelPicker } = modelPicker;

    async function loadProviderModels({ button = null, silent = false } = {}) {
        const settings = getSettings();
        const requestId = ++modelRequestId;
        const requestSettings = { ...settings };
        const stale = current => requestId !== modelRequestId || imageKeys.some(key => current[key] !== requestSettings[key]);
        const previousHtml = button?.innerHTML;
        if (button) {
            button.disabled = true;
            button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        }
        try {
            if (!settings.apiKey && settings.apiType !== 'naistera') throw new Error('API key не настроен.');
            const models = await fetchProviderModels(requestSettings);
            const current = getSettings();
            if (stale(current)) return [];
            current.availableModels = models.length ? models : getKnownModelsForProvider(current.apiType);
            if (!current.model && current.model === requestSettings.model && current.availableModels.length) current.model = current.availableModels[0];
            saveSettings();
            updateModelPicker();
            const root = button?.closest?.('#' + SETTINGS_ID);
            if (root && current.apiType !== 'naistera') {
                refreshSettingsDashboard(root);
                root.querySelector('[data-check="image"]').textContent = 'Проверено · Сервер ответил на запрос списка моделей';
            }
            if (!silent) {
                notifySuccess(models.length ? `Найдено моделей: ${models.length}.` : 'Сервер ответил без списка моделей. Введи название вручную.');
            }
            return current.availableModels;
        } catch (error) {
            if (stale(getSettings())) return [];
            const note = button?.closest?.('#' + SETTINGS_ID)?.querySelector('[data-check="image"]');
            if (note) note.textContent = 'Не удалось получить список моделей';
            if (!silent) notifyError(error?.message || String(error));
            throw error;
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = previousHtml;
            }
        }
    }

    async function loadDraftModels({ button = null, silent = false } = {}) {
        const settings = { ...getSettings() };
        const requestId = ++draftModelRequestId;
        const keys = settings.draftEndpoint && settings.draftApiKey ? draftKeys : [...draftKeys, ...imageKeys];
        const stale = current => requestId !== draftModelRequestId || keys.some(key => current[key] !== settings[key]);
        const previousHtml = button?.innerHTML;
        if (settings.draftConnectionMode === 'sillytavern') {
            if (!silent) notifyInfo('Для этого режима используется модель SillyTavern.');
            return [];
        }
        if (button) {
            button.disabled = true;
            button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        }
        try {
            const models = await fetchDraftModels(settings);
            const current = getSettings();
            if (stale(current)) return [];
            if (!models.length) {
                if (!silent) notifyInfo('Список моделей недоступен. Модель можно вписать вручную.');
                return [];
            }
            current.availableDraftModels = models;
            if (!current.draftModel && current.draftModel === settings.draftModel) {
                current.draftModel = models[0];
                setSettingsControlValue(document.getElementById(SETTINGS_ID), '#bbcf-draft-model', current.draftModel);
            }
            saveSettings();
            syncDraftConnectionRows();
            syncDraftConnectionProfileUi();
            if (!silent) notifySuccess(`Черновик подключён. Моделей: ${models.length}.`);
            return models;
        } catch (error) {
            if (stale(getSettings())) return [];
            if (!silent) notifyError(error?.message || String(error));
            throw error;
        } finally {
            if (button) {
                button.disabled = false;
                button.innerHTML = previousHtml;
            }
        }
    }

    async function fetchProviderModels(settings) {
        if (settings.apiType === 'naistera') return getKnownModelsForProvider('naistera');
        if (settings.apiType.startsWith('openai')) {
            const result = await fetchJson(`${normalizeOpenAiBase(settings.endpoint)}/models`, {
                method: 'GET',
                headers: imageApiHeaders(settings),
            });
            return extractModelNames(result, settings.apiType);
        }
        if (settings.apiType === 'gemini') {
            const result = await fetchJson(normalizeGeminiModelsUrl(settings.endpoint), {
                method: 'GET',
                headers: geminiApiHeaders(settings),
            });
            return extractModelNames(result, settings.apiType);
        }
        return getKnownModelsForProvider(settings.apiType);
    }

    async function fetchDraftModels(settings) {
        const endpoint = settings.draftEndpoint || settings.endpoint;
        const apiKey = resolveDraftApiKey(settings);
        if (!endpoint) throw new Error('Endpoint черновика не настроен.');
        if (!apiKey) throw new Error('API key черновика не настроен.');
        if (settings.draftConnectionMode === 'openai-chat') {
            let result;
            try {
                result = await fetchJson(`${normalizeOpenAiBase(endpoint)}/models`, {
                    method: 'GET',
                    headers: draftApiHeaders(apiKey),
                });
            } catch (error) {
                if (isUnsupportedModelListError(error)) return [];
                throw error;
            }
            return filterDraftModelNames(extractModelNames(result, ''), settings.draftConnectionMode);
        }
        if (settings.draftConnectionMode === 'gemini') {
            const result = await fetchJson(normalizeGeminiModelsUrl(endpoint), {
                method: 'GET',
                headers: draftGeminiApiHeaders(endpoint, apiKey),
            });
            return filterDraftModelNames(extractModelNames(result, ''), settings.draftConnectionMode);
        }
        return [];
    }

    function isUnsupportedModelListError(error) {
        return [404, 405, 501].includes(error?.apiStatus) || apiErrorHints(error).modelListUnsupported;
    }

    return {
        bindImageModelPicker,
        applyDraftConnectionProfile,
        applyImageConnectionProfile,
        buildDraftTavernProfileOptionsHtml,
        deleteDraftConnectionProfile,
        deleteImageConnectionProfile,
        getDraftConnectionNote,
        getDraftTavernProfileLabel,
        getSupportedTavernDraftProfiles,
        invalidateModelRequests,
        loadDraftModels,
        loadProviderModels,
        saveDraftConnectionProfile,
        saveImageConnectionProfile,
        syncDraftConnectionProfileUi,
        syncDraftConnectionRows,
        syncImageConnectionProfileUi,
        syncProviderRows,
        updateModelPicker,
    };
}
