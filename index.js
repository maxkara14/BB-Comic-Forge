import {
    addOneMessage,
    eventSource,
    event_types,
    saveSettings as saveSillyTavernSettings,
    substituteParams,
    updateMessageBlock,
} from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { POPUP_RESULT, POPUP_TYPE, Popup } from '../../../popup.js';
import { ConnectionManagerRequestService } from '../../shared.js';
import {
    DRAFT_SYNC_FIELDS,
    FAB_ID,
    FAB_WRAPPER_ID,
    MAX_CONCURRENCY,
    MAX_PANELS,
    MODAL_ID,
    MODULE_NAME,
    SETTINGS_ID,
} from './src/core/constants.js';
import { previousImageLimit } from './src/providers/image-options.js';
import { clampInt } from './src/core/numbers.js';
import { uniqueStrings } from './src/core/strings.js';
import { splitLines } from './src/comic/syntax.js';
import { createPanelPlans, createSinglePagePanel } from './src/comic/planner.js';
import {
    buildStandaloneComicDocument,
    extractImagePathsFromHtml,
    makeShareHtml,
    safeFilename,
} from './src/comic/artifacts.js';
import { createComicHistoryStore } from './src/comic/history.js';
import { renderComicHistoryHtml } from './src/comic/history-view.js';
import { createComicLightbox } from './src/comic/lightbox.js';
import { bindComposition } from './src/ui/art-size.js';
import { activateDialog } from './src/ui/dialog-focus.js';
import { createComicPreviewController, pendingPreview } from './src/comic/preview.js';
import { createComicActions } from './src/comic/actions.js';
import { createPageExporter, showSavedPageImageNotice } from './src/comic/page-export.js';
import { createComicChatGateway, isCurrentInsertion } from './src/comic/chat.js';
import {
    buildComicHtml,
    buildPanelHtml,
    buildSingleComicHtml,
    getPanelLayoutFromElement,
    panelImageStyle,
    panelStyle,
} from './src/comic/render.js';
import { extractJsonObject } from './src/draft/parser.js';
import {
    formatDiagnostic,
    renderProgress,
    runQueue,
    startElapsedProgress,
    updateProgress,
    waitWithProgress,
} from './src/generation/progress.js';
import { createReferenceService } from './src/generation/references.js';
import { uploadGeneratedImage } from './src/images/storage.js';
import {
    describeLayoutIntent as resolveLayoutIntent,
    getBuiltinLayoutId,
} from './src/presets/resolvers.js';
import { createPresetSettingsController } from './src/presets/settings.js';
import { getKnownModelsForProvider } from './src/providers/models.js';
import { getImageApiLabel } from './src/providers/profiles.js';
import { resolveDraftApiKey } from './src/providers/request.js';
import { captureAutoTarget, captureChat, capturePanelRetry, createImageJob } from './src/generation/job.js';
import { combineAbortSignals, createCancellationError, isAbortError, requestJson, throwIfAborted } from './src/providers/transport.js';
import {
    describeImageRequest,
    getActiveDraftConnectionProfile,
    getActiveImageConnectionProfile,
} from './src/providers/view.js';
import { createProviderSettingsController } from './src/providers/settings.js';
import { DEFAULT_SETTINGS } from './src/settings/defaults.js';
import { normalizeBaseSettings } from './src/settings/normalize.js';
import { hydrateScopedSettings, legacyProfileChoices, linkLegacyProfile, persistCharacterLockProfileValue, persistWardrobeProfile } from './src/settings/profiles.js';
import { buildScopedProfileKey } from './src/settings/scope.js';
import { isDisclosureExpanded, setDisclosureExpanded, upgradeDisclosures } from './src/ui/disclosure.js';
import { decodeJsonAttr, encodeJsonAttr, escapeHtml, stripHtml } from './src/ui/html.js';
import { bindGenerationButtons, renderForgeHtml } from './src/ui/forge-view.js';
import { bindTagEditor } from './src/presets/tag-styles.js';
import { createIllustrationEditor } from './src/ui/illustration.js';
import { canIllustrate, createIllustrationPlan, illustrationMessages } from './src/draft/illustration.js';
import { bindFormat, bindGroups, syncFormat } from './src/ui/converter.js';
import { conversionPrompt, groupFields, parseGroups, tagSource, tagState } from './src/draft/converter.js';
import { usesTags, formatLabel } from './src/draft/formats.js';
import { validateComicTags } from './src/draft/tags.js';
import { bindCatalog } from './src/presets/view.js';
import { bindConnections, bindPresetCreators, bindSettingsNavigation, updateSettingsDashboard } from './src/ui/settings-dashboard.js';
import { bindRecipes, updateFormatBadge } from './src/ui/recipe.js';
import { renderSettingsHtml } from './src/ui/settings-view.js';
import { getWardrobeActiveEntries } from './src/wardrobe/selectors.js';
import { createWardrobeController } from './src/wardrobe/controller.js';
import { createDraftStateController } from './src/draft/state.js';
import { createAiDraftController } from './src/draft/ai.js';
import { createDraftActionsController } from './src/draft/actions.js';

const state = {
    modal: null,
    modalMinimized: false,
    generating: false,
    chatController: new AbortController(),
    sending: false,
    observer: null,
    autoRunning: false,
    lastAutoMessageId: null,
    lastAutoTriggerKey: null,
    generationAbortController: null,
    generationCancelRequested: false,
    generationCancelNotified: false,
    generationRunId: 0,
    lastComic: null,
    pendingComic: null,
    inactivePreview: null,
    editorKind: 'comic',
    editorScope: null,
    lightboxPopup: null,
    historyPreviewPreviousPendingComic: null,
    wardrobeModal: null,
    wardrobeOwner: 'char',
    wardrobeCategory: 'all',
    wardrobeTag: 'all',
    wardrobeEditingId: null,
};

const {
    bindReferenceSettings,
    openReferences,
    bindWardrobeRecoveryButtons,
    openWardrobeModal,
    refreshSettingsUi,
    renderWardrobeModal,
} = createWardrobeController({
    createSettingsUi,
    refreshSettingsDashboard,
    onWardrobeClose: () => {
        if (!state.modal?.isConnected) return;
        refreshForgeWorkflowSummary(state.modal);
        if (state.editorKind === 'illustration') state.modal.refreshArtGroups?.();
        refreshActivePrompt(state.modal);
    },
    fetchJson,
    getContext: () => SillyTavern.getContext(),
    getReferenceProfileKey,
    getSettings,
    notifyError: message => toastr.error(message, 'Comic Forge'),
    notifyInfo: message => toastr.info(message, 'Comic Forge'),
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    notifyWarning: message => toastr.warning(message, 'Comic Forge'),
    persistWardrobeAssignments,
    saveSettings,
    saveSettingsImmediately,
    state,
});

const previewReferences = createReferenceService({
    getSettings,
    getWardrobeActiveEntries,
});

const {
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
} = createPresetSettingsController({
    describeLayoutIntent,
    getSavedDraftProfileKey,
    getSettings,
    Popup,
    POPUP_RESULT,
    POPUP_TYPE,
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    notifyWarning: message => toastr.warning(message, 'Comic Forge'),
    persistCharacterLockProfile,
    refreshForgeWorkflowSummary,
    refreshSettingsDashboard,
    saveDraftFromModal: (...args) => saveDraftFromModal(...args),
    saveSettings,
    setSettingsControlValue,
    setValueSilent,
    state,
    syncDefaultDraftFields: (...args) => syncDefaultDraftFields(...args),
    updateSelectOptions,
    valueOf,
});

const {
    applySavedDraftToModal,
    bindDraftPersistence,
    getSavedDraft,
    readDraftFromModal,
    saveDraftFromModal,
    saveDraftToSettings,
    syncDefaultDraftField,
    syncDefaultDraftFields,
} = createDraftStateController({
    state,
    clampNumberInput,
    getLayoutPresetById,
    getSavedDraftProfileKey,
    getSettings,
    getStylePresetById,
    hasCommittedNumberInput,
    refreshForgeWorkflowSummary,
    saveSettings,
    setValueSilent,
    syncPresetUi,
    valueOf,
});

const {
    applyDraftConnectionProfile,
    applyImageConnectionProfile,
    buildDraftTavernProfileOptionsHtml,
    deleteDraftConnectionProfile,
    deleteImageConnectionProfile,
    getDraftTavernProfileLabel,
    getSupportedTavernDraftProfiles,
    invalidateModelRequests,
    loadDraftModels,
    loadProviderModels,
    bindImageModelPicker,
    saveDraftConnectionProfile,
    saveImageConnectionProfile,
    syncDraftConnectionProfileUi,
    syncDraftConnectionRows,
    syncImageConnectionProfileUi,
    syncProviderRows,
    updateModelPicker,
} = createProviderSettingsController({
    ConnectionManagerRequestService,
    fetchJson,
    getContext: () => SillyTavern.getContext(),
    getSettings,
    notifyError: message => toastr.error(message, 'Comic Forge'),
    notifyInfo: message => toastr.info(message, 'Comic Forge'),
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    refreshSettingsDashboard,
    saveSettings,
    setSettingsControlValue,
    updateSelectOptions,
});

const {
    describeIllustration,
    runCancellableDraftPrompt,
    fillDraftFromAi,
    runDraftPrompt,
} = createAiDraftController({
    ConnectionManagerRequestService,
    onDraftError: (root, api, panels, error) => {
        const progress = root.querySelector('#bbcf-progress');
        updateProgress(progress, 1, 'error', 'Ошибка черновика');
        offerDiagnostic(progress, 'draft', api, panels, error);
    },
    collectRecentChat,
    fetchJson,
    getContext: () => SillyTavern.getContext(),
    getSettings,
    getSupportedTavernDraftProfiles,
    getSavedDraftProfileKey,
    readDraftFromModal,
    notifyError: message => toastr.error(message, 'Comic Forge'),
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    refreshForgeWorkflowSummary,
    saveDraftFromModal,
    substituteParams,
});

const draftActions = createDraftActionsController({
    runAiDraft: handleAiDraftFromModal,
    cancelAiDraft: cancelActiveGeneration,
    isBusy: () => state.generating,
    getScopeKey: getSavedDraftProfileKey,
    getSavedDraft,
    saveDraftFromModal,
    refreshForgeWorkflowSummary,
});

const {
    getActiveComicRecord,
    getScopedComicHistory,
    isComicRecordForCurrentScope,
    rememberComic,
} = createComicHistoryStore({
    state,
    getSettings,
    getScopedProfileKey,
    saveSettings,
});

const { openComicLightbox } = createComicLightbox({ state, Popup, POPUP_TYPE });

const {
    bindComicActions,
    cleanupRenderedComics,
    installChatObserver,
    scheduleComicActionRefresh,
} = createComicActions({
    state,
    getChat: () => SillyTavern.getContext().chat,
    canOpenIllustration,
    openIllustration,
    openComicLightbox,
    regeneratePanel,
    regeneratePreviewPanel,
});

const {
    attachForgePreviewPanelControls,
    clearForgePreview,
    isHistoryPreviewMode,
    restoreCurrentPreview,
    setHistoryPreviewMode,
} = createComicPreviewController({
    state,
    bindComicActions,
    cancelActiveGeneration,
    cleanupRenderedComics,
    getSettings,
    notifyInfo: message => toastr.info(message, 'Comic Forge'),
    readDraftFromModal,
    regeneratePreviewPanel,
    updateFloatingButton,
    updateSendToChatButton,
});

const { savePreviewPageImage } = createPageExporter({
    state,
    isHistoryPreviewMode,
    notifyError: message => toastr.error(message, 'Comic Forge'),
    notifyInfo: message => toastr.info(message, 'Comic Forge'),
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    readDraftFromModal,
    rememberComic,
    renderComicHistory,
    saveImageToFile,
});

const {
    replacePanelHtmlInChat,
    sendPendingComicToChat,
} = createComicChatGateway({
    state,
    captureOwner,
    addOneMessage,
    eventSource,
    eventTypes: event_types,
    getContext: () => SillyTavern.getContext(),
    getCurrentCharacterName,
    getSettings,
    notifyError: message => toastr.error(message, 'Comic Forge'),
    notifyInfo: message => toastr.info(message, 'Comic Forge'),
    notifySuccess: message => toastr.success(message, 'Comic Forge'),
    readDraftFromModal: readActiveDraft,
    rememberComic,
    renderComicHistory,
    scheduleComicActionRefresh,
    updateFloatingButton,
    updateMessageBlock,
    updateSendToChatButton,
});

function captureOwner() {
    return captureChat(getScopedProfileKey, state.chatController.signal);
}

function forgeImageSettings(root) {
    const settings = getSettings();
    const form = root?.querySelector(root.dataset.kind === 'illustration' ? '#bbcf-illustration-form' : '#bbcf-draft-form');
    return form?.imageSettings?.(settings) ?? settings;
}

function startImageJob(root) {
    return createImageJob(forgeImageSettings(root), captureOwner());
}

initialize();

function initialize() {
    getSettings();
    const context = SillyTavern.getContext();
    const readyEvent = context?.event_types?.APP_READY || event_types.APP_READY;
    const chatChangedEvent = context?.event_types?.CHAT_CHANGED || event_types.CHAT_CHANGED;
    setTimeout(bootstrapUi, 0);
    context.eventSource?.on?.(readyEvent, () => {
        bootstrapUi();
    });
    if (chatChangedEvent) {
        context.eventSource?.on?.(chatChangedEvent, handleContextChanged);
    }
    context.eventSource?.on?.(event_types.CHARACTER_MESSAGE_RENDERED, (messageId, type) => {
        const id = resolveMessageId(messageId);
        const signal = state.chatController.signal;
        const target = captureAutoTarget(SillyTavern.getContext(), id, type, signal);
        setTimeout(() => {
            if (!signal.aborted) handleCharacterMessageRendered(id, type, target);
        }, 0);
    });
    window.BBComicForge = {
        open: openForgeModal,
        settings: getSettings,
        generateFromDraft: generateFromDraft,
    };
}

function bootstrapUi() {
    createSettingsUi();
    updateFloatingButton();
    scheduleComicActionRefresh();
    installChatObserver();
}

function handleCharacterMessageRendered(messageId, type, target) {
    if (messageId >= 0) scheduleComicActionRefresh(messageId);
    if (target?.(SillyTavern.getContext())) void runAutoComicAfterMessage(messageId, type, target);
}

function handleContextChanged() {
    state.referenceModal?.closeEditor();
    state.modal?.querySelector('.bbcf-size-pop:popover-open')?.hidePopover();
    state.chatController.abort(createCancellationError());
    state.chatController = new AbortController();
    if (state.generating) cancelActiveGeneration();
    state.pendingComic = null;
    state.inactivePreview = null;
    state.historyPreviewPreviousPendingComic = null;
    state.lastComic = null;
    state.editorScope = getScopedProfileKey();
    getSettings();
    state.lastAutoTriggerKey = null;
    refreshSettingsUi();
    refreshModalForCurrentContext();
    installChatObserver();
    scheduleComicActionRefresh();
    updateFloatingButton();
    if (state.wardrobeModal?.isConnected) renderWardrobeModal();
}

function refreshModalForCurrentContext() {
    if (!state.modal?.isConnected) return;
    const settings = getSettings();
    applySavedDraftToModal(state.modal, getSavedDraft(settings));
    for (const form of state.modal.querySelectorAll('.bbcf-form')) form.syncRecipe?.(settings, true);
    draftActions.reset(state.modal);
    state.pendingComic = null;
    setHistoryPreviewMode(state.modal, false);
    selectEditor(state.modal, state.editorKind);
    renderComicHistory(state.modal);
}

async function runAutoComicAfterMessage(rawMessageId, renderType, target) {
    const settings = getSettings();
    if (!settings.enabled || !settings.autoMode || state.autoRunning || state.generating || state.sending) return;
    if (renderType === 'first_message') return;
    const messageId = resolveMessageId(rawMessageId);
    if (!Number.isInteger(messageId)) return;
    const context = SillyTavern.getContext();
    const chat = Array.isArray(context.chat) ? context.chat : [];
    const message = chat[messageId] || null;
    if (!message || message.is_user || message.is_system || message.extra?.from === MODULE_NAME) return;
    if (!hasUserMessageBefore(chat, messageId)) return;
    const triggerKey = getAutoTriggerKey(messageId, message, renderType);
    if (state.lastAutoTriggerKey === triggerKey) return;
    state.lastAutoMessageId = messageId;
    state.lastAutoTriggerKey = triggerKey;
    state.autoRunning = true;
    state.generating = true;
    const controller = startGenerationSession();
    updateFloatingButton();
    toastr.info('Comic Forge: авто-генерация комикса запущена.', 'Comic Forge');
    let root = null;
    try {
        const job = startImageJob();
        root = ensureForgeModalForAutomation();
        const autoDefaults = getSavedDraft({ ...job.settings, savedDraft: null });
        delete autoDefaults.manualFields;
        const editorSnapshot = JSON.stringify(readDraftFromModal(root));
        const revision = root.bbcfDraftRevision;
        renderProgress(root.querySelector('#bbcf-progress'), [{ number: 1, title: 'Черновик' }]);
        updateProgress(root.querySelector('#bbcf-progress'), 1, 'running', 'Черновик из чата');
        const draft = await fillDraftFromAi(root, { throwErrors: true, signal: controller.signal, target, autoDefaults });
        throwIfGenerationStale(controller);
        job.checkOwner();
        if (!target(SillyTavern.getContext())) {
            toastr.info('Исходное сообщение изменилось. Автогенерация остановлена.', 'Comic Forge');
            return;
        }
        if (!draft.scene.trim()) throw new Error('AI-черновик не заполнил сцену.');
        state.generating = false;
        finishGenerationSession(controller);
        const result = await handleGenerateFromModal(root, 'image', job, { draft, editorSnapshot, target });
        if (result?.completed && !result.failed && result === state.pendingComic && !result.insertion) {
            job.checkOwner();
            if (!target(SillyTavern.getContext())) {
                toastr.info('Ответ изменился. Комикс оставлен в превью без отправки.', 'Comic Forge');
                return;
            }
            if (root.bbcfDraftRevision !== revision || JSON.stringify(readDraftFromModal(root)) !== editorSnapshot) {
                toastr.info('Черновик изменён. Автокомикс оставлен в превью без отправки.', 'Comic Forge');
                return;
            }
            const manualFields = DRAFT_SYNC_FIELDS.filter(key => draft[key] !== autoDefaults[key]);
            applySavedDraftToModal(root, draft);
            draftActions.discardUndo(root);
            saveDraftToSettings(draft, { replaceManualFields: manualFields });
            result.editorSnapshot = undefined;
            refreshActivePrompt(root);
            await sendPendingComicToChat(root, { targetMessageId: messageId });
        }
    } catch (error) {
        if (isAbortError(error) || state.generationCancelRequested) {
            console.info('[BB Comic Forge] auto comic cancelled');
        } else {
            console.error('[BB Comic Forge] auto comic failed', { apiStatus: error?.apiStatus });
            toastr.error(error?.message || String(error), 'Comic Forge');
        }
    } finally {
        if (state.generationAbortController === controller) state.generating = false;
        finishGenerationSession(controller);
        state.autoRunning = false;
        updateFloatingButton();
    }
}

function hasUserMessageBefore(chat, messageId) {
    for (let index = 0; index < messageId; index++) {
        const message = chat[index];
        if (message?.is_user && !message?.is_system) return true;
    }
    return false;
}

function getAutoTriggerKey(messageId, message, renderType = '') {
    return [
        messageId,
        renderType || '',
        message?.swipe_id ?? 0,
        message?.send_date || '',
        message?.gen_finished || '',
        hashText(String(message?.mes || '')),
    ].join('|');
}

function hashText(text) {
    let hash = 0;
    for (let index = 0; index < text.length; index++) {
        hash = ((hash << 5) - hash + text.charCodeAt(index)) | 0;
    }
    return `${text.length}:${hash}`;
}

function resolveMessageId(value) {
    if (Number.isInteger(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isInteger(parsed)) return parsed;
    }
    if (value && typeof value === 'object') {
        return resolveMessageId(value.messageId ?? value.mesid ?? value.id ?? value.index);
    }
    return -1;
}

function getSettings() {
    if (!extension_settings[MODULE_NAME]) {
        extension_settings[MODULE_NAME] = structuredClone(DEFAULT_SETTINGS);
    }
    const settings = extension_settings[MODULE_NAME];
    let dirty = normalizeBaseSettings(settings, getDraftTavernProfileLabel);
    dirty = hydrateScopedSettings(settings, getScopedProfileKey()) || dirty;
    if (dirty) saveSettings();
    return settings;
}

function persistWardrobeAssignments(settings) {
    persistWardrobeProfile(settings, getWardrobeProfileKey());
}

function persistCharacterLockProfile(settings) {
    persistCharacterLockProfileValue(settings, getCharacterLockProfileKey());
}

function saveSettings() {
    SillyTavern.getContext().saveSettingsDebounced();
}

let immediateSettingsSavePromise = Promise.resolve();

function saveSettingsImmediately() {
    immediateSettingsSavePromise = immediateSettingsSavePromise
        .catch(() => undefined)
        .then(() => saveSillyTavernSettings());
    return immediateSettingsSavePromise;
}

function getSettingsDashboardState(settings = getSettings()) {
    const imageProfile = getActiveImageConnectionProfile(settings);
    const draftProfile = getActiveDraftConnectionProfile(settings);
    const changed = profile => profile && Object.keys(profile).some(key =>
        !['id', 'label', 'availableModels', 'availableDraftModels'].includes(key) && settings[key] !== profile[key]);
    const activeDraft = getSavedDraft(settings);
    const style = getStylePresetById(activeDraft.stylePreset, settings);
    const layout = getLayoutPresetById(activeDraft.layout, settings);
    const enabledReferences = settings.references.filter(reference => reference.enabled && reference.path).length;
    const styleReferences = settings.styleReferences.filter(reference => reference.enabled && (reference.path || reference.description)).length;
    const activeWardrobe = settings.wardrobeEnabled ? getWardrobeActiveEntries(settings).length : 0;
    const imageNeedsModel = settings.apiType !== 'naistera';
    const imageReady = Boolean(settings.apiKey
        && (!imageNeedsModel || settings.model)
        && (settings.endpoint || settings.apiType === 'naistera'));
    const selectedTavernDraftProfileExists = !settings.draftTavernProfileId
        || getSupportedTavernDraftProfiles().some(profile => profile.id === settings.draftTavernProfileId);
    const draftReady = settings.draftConnectionMode === 'sillytavern'
        ? selectedTavernDraftProfileExists
        : Boolean(settings.draftModel && (settings.draftEndpoint || settings.endpoint) && resolveDraftApiKey(settings));
    return {
        imageReady,
        imageDirty: changed(imageProfile),
        draftDirty: changed(draftProfile),
        imageTitle: imageProfile?.label || (settings.apiType === 'naistera' ? settings.naisteraModel : settings.model) || getImageApiLabel(settings.apiType),
        draftReady,
        draftTitle: draftProfile?.label || (settings.draftConnectionMode === 'sillytavern' ? getDraftTavernProfileLabel(settings.draftTavernProfileId) || 'SillyTavern' : settings.draftModel || 'Черновик'),
        recipeMeta: [
            usesTags(activeDraft.promptFormat) ? formatLabel(activeDraft.promptFormat) : style?.label,
            layout?.label || activeDraft.layout,
            `${activeDraft.panelCount} пан.`,
            activeDraft.generationMode === 'single' ? 'экономно' : 'по панелям',
        ].filter(Boolean).join(' · '),
        referenceMeta: enabledReferences || activeWardrobe || styleReferences
            ? `${enabledReferences} персонажей · ${styleReferences} рисовки · ${activeWardrobe} вещей`
            : 'Персонажи, рисовка и гардероб',
    };
}

function refreshSettingsDashboard(root = document.getElementById(SETTINGS_ID)) {
    if (!root) return;
    const settings = getSettings();
    const dashboard = getSettingsDashboardState(settings);
    updateSettingsDashboard(root, settings, dashboard);
    syncFormat(root, settings);
}

function createSettingsUi() {
    if (document.getElementById(SETTINGS_ID)) return;
    const container = document.getElementById('extensions_settings');
    if (!container) return;
    const settings = getSettings();
    const wrapper = document.createElement('div');
    wrapper.id = SETTINGS_ID;
    wrapper.className = 'inline-drawer';
    wrapper.innerHTML = renderSettingsHtml(settings, {
        draftTavernProfileOptionsHtml: buildDraftTavernProfileOptionsHtml(settings),
    });
    container.appendChild(wrapper);
    upgradeDisclosures(wrapper);
    bindSettingsUi(wrapper);
    syncProviderRows();
    syncImageConnectionProfileUi(wrapper);
    syncDraftConnectionRows();
    syncDraftConnectionProfileUi(wrapper);
    syncDraftPromptPresetUi();
    refreshSettingsDashboard(wrapper);
}

function bindLegacyProfile(root) {
    const scope = getScopedProfileKey();
    const choices = legacyProfileChoices(getSettings(), SillyTavern.getContext());
    if (!choices.length) return;
    const select = root.querySelector('#bbcf-legacy-choice');
    for (const choice of choices) select.add(new Option(choice.label, choice.key));
    const showSelection = () => {
        const title = choices.find(item => item.key === select.value)?.title;
        const context = SillyTavern.getContext();
        const chat = context.chatId || context.name2 || 'текущий чат';
        root.querySelector('#bbcf-legacy-summary').textContent = [
            title && `Найдено «${String(title).slice(0, 80)}».`,
            `Восстановление в чате «${chat}».`,
        ].filter(Boolean).join(' ');
    };
    select.addEventListener('change', showSelection);
    showSelection();
    root.querySelector('#bbcf-legacy-profile').classList.remove('bbcf-hidden');
    root.querySelector('#bbcf-link-legacy').addEventListener('click', () => {
        if (scope !== getScopedProfileKey() || state.generating || state.sending) {
            toastr.info('Дождись завершения текущей операции и открой настройки чата заново.', 'Comic Forge');
            return;
        }
        const settings = getSettings();
        const context = SillyTavern.getContext();
        const choice = legacyProfileChoices(settings, context).find(item => item.key === select.value);
        if (!choice) {
            refreshSettingsUi();
            return;
        }
        const chat = context.chatId || context.name2 || 'текущий чат';
        const prompt = [
            `Восстановить данные в чате «${chat}»?`,
            choice.title ? `${choice.label} · «${choice.title}»` : choice.label,
            'В старой версии названия чатов сокращались и могли совпадать. Продолжай, только если узнаёшь запись.',
            'Будут скопированы только отсутствующие разделы. Старая история останется доступна для просмотра. Исходные записи сохранятся.',
        ].join('\n\n');
        if (!window.confirm(prompt) || scope !== getScopedProfileKey()) return;
        if (!linkLegacyProfile(settings, context, choice.key)) return;
        saveSettings();
        refreshSettingsUi();
        refreshModalForCurrentContext();
        toastr.success('Данные восстановлены в текущем чате.', 'Comic Forge');
    });
}

function bindSettingsUi(root) {
    bindSettingsNavigation(root);
    bindConnections(root, getSettings);
    bindFormat(root, { getSettings, saveSettings, apply(format, converter) {
        const modal = state.modal;
        if (!modal?.isConnected || state.generating) return toastr.info('Сначала открой черновик и заверши генерацию.', 'Comic Forge');
        const prefix = state.editorKind === 'illustration' ? 'art' : 'draft';
        for (const [key, value] of [['format', format], ['converter', converter]]) {
            const field = modal.querySelector('#bbcf-' + prefix + '-' + key);
            field.value = value;
            field.dispatchEvent(new Event('input', { bubbles: true }));
        }
        openForgeModal();
    } });
    bindLegacyProfile(root);
    bindImageModelPicker(root);
    root.querySelector('[data-setup-action]').addEventListener('click', () => {
        const tab = getSettingsDashboardState().imageReady ? 'draft' : 'image';
        setDisclosureExpanded(root.querySelector('#bbcf-image-settings'), true);
        root.querySelector('[data-connection="' + tab + '"]').click();
    });
    root.querySelector('#bbcf-open-modal').addEventListener('click', () => {
        if (root.dataset.firstArt && !state.modal) state.editorKind = 'illustration';
        delete root.dataset.firstArt;
        openForgeModal();
    });
    root.querySelector('#bbcf-quick-wardrobe').addEventListener('click', openWardrobeModal);
    root.addEventListener('change', () => setTimeout(() => refreshSettingsDashboard(root), 0));
    root.querySelector('#bbcf-test-api')?.addEventListener('click', testApiSettings);
    for (const [selector, load] of [['#bbcf-load-models', loadProviderModels], ['#bbcf-load-draft-models', loadDraftModels]]) {
        root.querySelector(selector)?.addEventListener('click', async event => {
            try {
                await load({ button: event.currentTarget });
            } catch {
                // The controller already displayed the connection error.
            }
        });
    }
    root.querySelector('#bbcf-test-draft-api')?.addEventListener('click', testDraftSettings);
    root.querySelector('#bbcf-open-wardrobe')?.addEventListener('click', openWardrobeModal);
    bindWardrobeRecoveryButtons(root);
    root.querySelector('#bbcf-image-connection-profile')?.addEventListener('change', () => applyImageConnectionProfile(root));
    root.querySelector('#bbcf-save-image-connection-profile')?.addEventListener('click', () => saveImageConnectionProfile(root));
    root.querySelector('#bbcf-new-image-connection-profile')?.addEventListener('click', () => saveImageConnectionProfile(root, { asNew: true }));
    root.querySelector('#bbcf-delete-image-connection-profile')?.addEventListener('click', () => deleteImageConnectionProfile(root));
    root.querySelector('#bbcf-draft-connection-profile')?.addEventListener('change', () => applyDraftConnectionProfile(root));
    root.querySelector('#bbcf-save-draft-connection-profile')?.addEventListener('click', () => saveDraftConnectionProfile(root));
    root.querySelector('#bbcf-new-draft-connection-profile')?.addEventListener('click', () => saveDraftConnectionProfile(root, { asNew: true }));
    root.querySelector('#bbcf-delete-draft-connection-profile')?.addEventListener('click', () => deleteDraftConnectionProfile(root));
    bindPresetLibraryActions(root, { source: 'settings' });
    bindCatalog(root, getSettings);
    bindPresetDeleteActions(root);
    bindReferenceSettings(root);
    bindSettingInput(root, '#bbcf-enabled', 'enabled', 'checked', () => {
        updateFloatingButton();
        scheduleComicActionRefresh();
    });
    bindSettingInput(root, '#bbcf-show-fab', 'showFab', 'checked', () => updateFloatingButton());
    bindSettingInput(root, '#bbcf-auto-mode', 'autoMode', 'checked');
    bindSettingInput(root, '#bbcf-wardrobe-enabled', 'wardrobeEnabled', 'checked');
    bindSettingInput(root, '#bbcf-wardrobe-desc', 'wardrobeSendDescription', 'checked');
    bindSettingInput(root, '#bbcf-wardrobe-images', 'wardrobeSendImages', 'checked');
    bindSettingInput(root, '#bbcf-api-type', 'apiType', 'value', () => {
        const settings = getSettings();
        settings.availableModels = getKnownModelsForProvider(settings.apiType);
        if (!settings.model && settings.availableModels.length) settings.model = settings.availableModels[0];
        saveSettings();
        updateModelPicker(root);
        syncProviderRows();
        syncImageConnectionProfileUi(root);
    });
    bindSettingInput(root, '#bbcf-draft-connection-mode', 'draftConnectionMode', 'value', () => {
        const settings = getSettings();
        settings.availableDraftModels = [];
        if (settings.draftConnectionMode === 'sillytavern') settings.draftModel = '';
        saveSettings();
        syncDraftConnectionRows();
        syncDraftConnectionProfileUi(root);
    });
    bindSettingInput(root, '#bbcf-draft-endpoint', 'draftEndpoint');
    bindSettingInput(root, '#bbcf-draft-api-key', 'draftApiKey');
    bindSettingInput(root, '#bbcf-draft-model', 'draftModel');
    bindSettingInput(root, '#bbcf-draft-temperature', 'draftTemperature');
    bindSettingInput(root, '#bbcf-draft-tavern-profile', 'draftTavernProfileId', 'value', () => syncDraftConnectionRows());
    bindSettingInput(root, '#bbcf-endpoint', 'endpoint');
    bindSettingInput(root, '#bbcf-api-key', 'apiKey');
    bindSettingInput(root, '#bbcf-size-policy', 'sizePolicy', 'value', syncProviderRows);
    bindSettingInput(root, '#bbcf-openai-size', 'openaiSize');
    bindSettingInput(root, '#bbcf-compatible-pixels', 'compatiblePixels');
    bindSettingInput(root, '#bbcf-openai-quality', 'openaiQuality');
    bindSettingInput(root, '#bbcf-image-parameter-mode', 'openaiImageMode', 'value', () => {
        syncProviderRows();
        saveSettings();
    });
    bindSettingInput(root, '#bbcf-image-aspect-ratio', 'imageAspectRatio');
    bindSettingInput(root, '#bbcf-image-resolution', 'imageSize');
    bindSettingInput(root, '#bbcf-openai-custom-size', 'openaiCustomSize');
    bindSettingInput(root, '#bbcf-image-size', 'imageSize');
    bindSettingInput(root, '#bbcf-naistera-model', 'naisteraModel');
    bindSettingInput(root, '#bbcf-naistera-preset', 'naisteraPreset');
    bindSettingInput(root, '#bbcf-timeout', 'timeoutMs', 'seconds');
    bindSettingInput(root, '#bbcf-generation-mode', 'generationMode', 'value', () => syncDefaultDraftField('generationMode'));
    bindSettingInput(root, '#bbcf-insert-mode', 'insertMode', 'value', () => syncDefaultDraftField('insertMode'));
    bindSettingInput(root, '#bbcf-cooldown', 'requestCooldownMs', 'cooldownSeconds');
    bindSettingInput(root, '#bbcf-panel-count', 'panelCount', 'int', () => syncDefaultDraftField('panelCount'));
    bindSettingInput(root, '#bbcf-concurrency', 'concurrency', 'int');
    bindSettingInput(root, '#bbcf-context-messages', 'contextMessages', 'int');
    bindSettingInput(root, '#bbcf-inject-chat-context-image', 'injectChatContextToImagePrompt', 'checked');
    bindSettingInput(root, '#bbcf-previous-image-count', 'previousImageCount', 'int');
    bindSettingInput(root, '#bbcf-layout', 'layout', 'value', () => syncDefaultDraftField('layout'));
    bindSettingInput(root, '#bbcf-style-preset', 'stylePreset', 'value', () => syncDefaultDraftField('stylePreset'));
    bindSettingInput(root, '#bbcf-format', 'promptFormat', 'value', () => refreshSettingsDashboard(root));
    bindSettingInput(root, '#bbcf-converter', 'converterId', 'value', () => refreshSettingsDashboard(root));
    bindSettingInput(root, '#bbcf-style-tags', 'styleTags', 'value', () => syncDefaultDraftField('styleTags'));
    bindSettingInput(root, '#bbcf-custom-style', 'customPrompt', 'value', () => {
        syncDefaultDraftField('customPrompt');
    });
    bindPresetCreators(root, getSettings, { style: saveStyleFromSettings, layout: saveLayoutFromSettings });
    root.querySelector('#bbcf-reset-page-defaults')?.addEventListener('click', () => resetDefaultPageSettings(root));
    bindSettingInput(root, '#bbcf-character-lock', 'characterLock', 'value', () => syncDefaultDraftField('characterLock'));
    bindSettingInput(root, '#bbcf-default-panel-notes', 'defaultPanelNotes', 'value', () => syncDefaultDraftField('panelNotes'));
    bindSettingInput(root, '#bbcf-default-bubbles', 'defaultBubbles', 'value', () => syncDefaultDraftField('bubbles'));
    bindSettingInput(root, '#bbcf-default-inserts', 'defaultInserts', 'value', () => syncDefaultDraftField('inserts'));
    bindSettingInput(root, '#bbcf-default-sfx', 'defaultSfx', 'value', () => syncDefaultDraftField('sfx'));
    bindSettingInput(root, '#bbcf-negative', 'negativePrompt', 'value', () => {
        syncDefaultDraftField('negativePrompt');
    });
    bindSettingInput(root, '#bbcf-draft-prompt', 'draftPrompt');
    bindSettingInput(root, '#bbcf-illustration-prompt', 'illustrationPrompt');
}

function resetDefaultPageSettings(root) {
    if (!window.confirm('Сбросить настройки страницы, глубину контекста и обе инструкции AI-черновика? Подключения, сохранённые пресеты, референсы, гардероб и история не изменятся.')) return;
    const settings = getSettings();
    const defaults = DEFAULT_SETTINGS;
    settings.generationMode = defaults.generationMode;
    settings.insertMode = defaults.insertMode;
    settings.panelCount = defaults.panelCount;
    settings.concurrency = defaults.concurrency;
    settings.requestCooldownMs = defaults.requestCooldownMs;
    settings.contextMessages = defaults.contextMessages;
    settings.injectChatContextToImagePrompt = defaults.injectChatContextToImagePrompt;
    settings.previousImageCount = defaults.previousImageCount;
    settings.layout = defaults.layout;
    settings.stylePreset = defaults.stylePreset;
    settings.characterLock = defaults.characterLock;
    settings.customPrompt = defaults.customPrompt;
    settings.promptFormat = defaults.promptFormat;
    settings.styleTags = defaults.styleTags;
    settings.negativePrompt = defaults.negativePrompt;
    settings.defaultPanelNotes = defaults.defaultPanelNotes;
    settings.defaultBubbles = defaults.defaultBubbles;
    settings.defaultInserts = defaults.defaultInserts;
    settings.defaultSfx = defaults.defaultSfx;
    settings.draftPrompt = defaults.draftPrompt;
    settings.illustrationPrompt = defaults.illustrationPrompt;
    settings.activeDraftPromptPresetId = '';
    setSettingsControlValue(root, '#bbcf-generation-mode', settings.generationMode);
    setSettingsControlValue(root, '#bbcf-insert-mode', settings.insertMode);
    setSettingsControlValue(root, '#bbcf-panel-count', settings.panelCount);
    setSettingsControlValue(root, '#bbcf-concurrency', settings.concurrency);
    setSettingsControlValue(root, '#bbcf-cooldown', Math.round(settings.requestCooldownMs / 1000));
    setSettingsControlValue(root, '#bbcf-context-messages', settings.contextMessages);
    setSettingsControlValue(root, '#bbcf-inject-chat-context-image', settings.injectChatContextToImagePrompt);
    setSettingsControlValue(root, '#bbcf-previous-image-count', settings.previousImageCount);
    setSettingsControlValue(root, '#bbcf-layout', settings.layout);
    setSettingsControlValue(root, '#bbcf-style-preset', settings.stylePreset);
    setSettingsControlValue(root, '#bbcf-character-lock', settings.characterLock);
    setSettingsControlValue(root, '#bbcf-custom-style', settings.customPrompt);
    setSettingsControlValue(root, '#bbcf-format', settings.promptFormat);
    setSettingsControlValue(root, '#bbcf-style-tags', settings.styleTags);
    setSettingsControlValue(root, '#bbcf-default-panel-notes', settings.defaultPanelNotes);
    setSettingsControlValue(root, '#bbcf-default-bubbles', settings.defaultBubbles);
    setSettingsControlValue(root, '#bbcf-default-inserts', settings.defaultInserts);
    setSettingsControlValue(root, '#bbcf-default-sfx', settings.defaultSfx);
    setSettingsControlValue(root, '#bbcf-negative', settings.negativePrompt);
    setSettingsControlValue(root, '#bbcf-draft-prompt', settings.draftPrompt);
    setSettingsControlValue(root, '#bbcf-illustration-prompt', settings.illustrationPrompt);
    persistCharacterLockProfile(settings);
    saveSettings();
    syncDraftPromptPresetUi();
    syncDefaultDraftFields(DRAFT_SYNC_FIELDS);
    toastr.success('Настройки страницы по умолчанию восстановлены.', 'Comic Forge');
}

function setSettingsControlValue(root, selector, value) {
    const input = root?.querySelector?.(selector);
    if (!input) return;
    if (input instanceof HTMLInputElement && input.type === 'checkbox') {
        input.checked = Boolean(value);
        return;
    }
    input.value = String(value ?? '');
}

function bindSettingInput(root, selector, key, mode = 'value', after = null) {
    const input = root.querySelector(selector);
    if (!input) return;
    input.addEventListener('change', () => {
        const settings = getSettings();
        if (mode === 'checked') settings[key] = Boolean(input.checked);
        else if (mode === 'int') settings[key] = clampNumberInput(input, Number(input.value));
        else if (mode === 'seconds') settings[key] = Math.max(30, Number(input.value) || 180) * 1000;
        else if (mode === 'cooldownSeconds') settings[key] = Math.max(0, Number(input.value) || 0) * 1000;
        else settings[key] = input.value;
        invalidateModelRequests(key);
        if (key === 'characterLock') persistCharacterLockProfile(settings);
        const normalized = getSettings();
        if (mode === 'int') input.value = String(normalized[key]);
        else if (mode === 'seconds') input.value = String(Math.round(normalized[key] / 1000));
        else if (mode === 'cooldownSeconds') input.value = String(Math.round(normalized[key] / 1000));
        saveSettings();
        if (typeof after === 'function') after();
    });
    input.addEventListener('input', () => {
        let shouldRunAfter = false;
        if (mode === 'int') {
            if (!hasCommittedNumberInput(input)) return;
            const settings = getSettings();
            settings[key] = clampNumberInput(input, Number(input.value));
            saveSettings();
            shouldRunAfter = true;
        } else if (mode === 'seconds' || mode === 'cooldownSeconds') {
            if (!hasCommittedNumberInput(input)) return;
            const settings = getSettings();
            const seconds = clampNumberInput(input, Number(input.value) || (mode === 'seconds' ? 180 : 0));
            settings[key] = seconds * 1000;
            saveSettings();
            shouldRunAfter = true;
        } else if (input.tagName === 'TEXTAREA' || input.type === 'text' || input.type === 'password') {
            const settings = getSettings();
            settings[key] = input.value;
            invalidateModelRequests(key);
            saveSettings();
        }
        if (shouldRunAfter && typeof after === 'function') after();
    });
}

function hasCommittedNumberInput(input) {
    if (!(input instanceof HTMLInputElement) || input.type !== 'number') return true;
    const raw = String(input.value || '').trim();
    return raw !== '' && Number.isFinite(Number(raw));
}

function clampNumberInput(input, fallback = 0) {
    const min = input.min === '' ? Number.NEGATIVE_INFINITY : Number(input.min);
    const max = input.max === '' ? Number.POSITIVE_INFINITY : Number(input.max);
    return clampInt(input.value, Number.isFinite(min) ? min : Number.NEGATIVE_INFINITY, Number.isFinite(max) ? max : Number.POSITIVE_INFINITY, fallback);
}

function updateSelectOptions(select, html, value) {
    if (!select) return;
    select.innerHTML = html;
    select.value = value || '';
    if (select.value !== value && select.options.length) select.selectedIndex = 0;
}

function updateFloatingButton() {
    if (state.modal?.isConnected) {
        state.modal.updateGenerationButtons?.(Boolean(state.generationAbortController?.imageRun), state.generationCancelRequested);
        draftActions.updateBusy(state.modal);
        state.modal.querySelectorAll('[data-convert="convert"], [data-convert="keep"]').forEach(button => {
            button.disabled = state.generating && !button.dataset.pending;
        });
        state.modal.querySelectorAll('[data-bbcf-kind], [data-binding], [data-destination], #bbcf-draft-preset').forEach(button => { button.disabled = state.generating; });
        state.modal.querySelector('#bbcf-art-preset').inert = state.generating;
        state.modal.querySelectorAll('[data-bbcf-history-preview]').forEach(button => { button.disabled = state.generating; });
        if (state.editorKind === 'illustration') state.modal.artEditor.updateBusy(state.generating, Boolean(state.generationAbortController?.imageRun));
    }
    const settings = getSettings();
    let button = document.getElementById(FAB_ID);
    let wrapper = document.getElementById(FAB_WRAPPER_ID);
    if (!settings.enabled || !settings.showFab) {
        button?.remove();
        wrapper?.remove();
        return;
    }
    const host = findChatButtonHost();
    const useChatLauncher = host !== document.body;
    if (useChatLauncher && !wrapper) {
        wrapper = document.createElement('div');
        wrapper.id = FAB_WRAPPER_ID;
    } else if (!useChatLauncher && wrapper) {
        wrapper.remove();
        wrapper = null;
    }
    if (!button) {
        button = document.createElement('button');
        button.id = FAB_ID;
        button.type = 'button';
        button.title = 'BB Comic Forge';
        button.addEventListener('click', openForgeModal);
    }
    if (state.generating) {
        button.title = 'Comic Forge: генерация идёт';
        button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Comic</span>';
    } else if (state.pendingComic?.html && !state.pendingComic.insertion) {
        button.title = 'Comic Forge: изображение готово';
        button.innerHTML = '<i class="fa-solid fa-circle-check"></i><span>Comic</span>';
    } else {
        button.title = 'BB Comic Forge';
        button.innerHTML = '<i class="fa-solid fa-book-open"></i><span>Comic</span>';
    }
    button.classList.toggle('bbcf-generating', state.generating);
    button.classList.toggle('bbcf-ready', Boolean(state.pendingComic?.html && !state.pendingComic.insertion));
    button.classList.toggle('bbcf-chat-launcher', useChatLauncher);
    placeChatLauncherButton(button, host, wrapper);
}

function findChatButtonHost() {
    return document.getElementById('options_button')?.parentElement
        || document.getElementById('send_form')?.parentElement
        || document.body;
}

function placeChatLauncherButton(button, host, wrapper = null) {
    const launcher = wrapper || button;
    if (wrapper && button.parentElement !== wrapper) {
        wrapper.appendChild(button);
    }

    const optionsButton = document.getElementById('options_button');
    if (optionsButton?.parentElement === host) {
        const next = optionsButton.nextSibling;
        if (launcher.parentElement !== host || launcher.previousSibling !== optionsButton) {
            host.insertBefore(launcher, next);
        }
        return;
    }
    const sendForm = document.getElementById('send_form');
    if (sendForm?.parentElement === host) {
        if (launcher.parentElement !== host || launcher.nextSibling !== sendForm) {
            host.insertBefore(launcher, sendForm);
        }
        return;
    }
    if (launcher.parentElement !== host) host.appendChild(launcher);
}

function getSelectedControlLabel(root, selector, fallback = '') {
    const select = root?.querySelector(selector);
    return select?.selectedOptions?.[0]?.textContent?.trim() || fallback;
}

function refreshForgeWorkflowSummary(root = state.modal) {
    if (!root?.isConnected) return;
    if (root.dataset.kind === 'comic') root.schedulePromptPreview?.();
    root.refreshRecipe?.();
    updateRetryButton(root);
    const settings = getSettings();
    const panelCount = clampInt(valueOf(root, '#bbcf-draft-count'), 1, MAX_PANELS, settings.panelCount);
    const generationMode = valueOf(root, '#bbcf-draft-mode') === 'single' ? 'экономно' : 'по панелям';
    root.refreshComicGroups?.();
    const format = valueOf(root, '#bbcf-draft-format');
    const tagged = usesTags(format);
    root.querySelectorAll('[data-bbcf-tags]').forEach(node => node.classList.toggle('bbcf-hidden', !tagged));
    root.querySelector('[data-bbcf-prose]')?.classList.toggle('bbcf-hidden', tagged);
    const styleLabel = tagged ? formatLabel(format) : getSelectedControlLabel(root, '#bbcf-draft-style', getStylePresetById(settings.stylePreset, settings)?.label || 'Стиль');
    const setSummary = (selector, value) => {
        const node = root.querySelector(selector);
        if (node) node.textContent = value;
    };
    setSummary('#bbcf-draft-context', settings.contextMessages ? `Контекст · до ${settings.contextMessages} сообщ.` : 'Без текста чата');
    setSummary('#bbcf-forge-page-summary', `${styleLabel} · ${generationMode}`);
    updateFormatBadge(root.querySelector('#bbcf-forge-tuning-summary'), format);
    const characterText = valueOf(root, '#bbcf-draft-lock').trim();
    setSummary('#bbcf-forge-character-summary', characterText ? 'Есть описание' : '');
    const countLines = id => splitLines(valueOf(root, '#bbcf-draft-' + id)).length;
    const notes = countLines(tagged ? 'panel-tags' : 'notes');
    const lines = countLines('bubbles') + countLines('sfx');
    setSummary('#bbcf-forge-panel-summary', notes ? `${notes} из ${panelCount}` : 'Нет плана');
    setSummary('#bbcf-comic-lines', format === 'tags' ? 'Не отправляются' : lines ? 'Строк · ' + lines : 'Без текста');

    const sceneReady = Boolean(valueOf(root, '#bbcf-draft-scene').trim());
    const ready = root.querySelector('.bbcf-generate-ready');
    if (ready) {
        ready.classList.toggle('needs-attention', !sceneReady);
        ready.innerHTML = sceneReady
            ? '<i class="fa-solid fa-circle-check"></i><span>Черновик сохраняется автоматически</span>'
            : '<i class="fa-solid fa-circle-exclamation"></i><span>Добавь сцену или создай черновик из чата</span>';
    }
}

function setForgeMobileView(root, view = 'editor') {
    if (!root?.isConnected) return;
    const nextView = view === 'preview' ? 'preview' : 'editor';
    root.dataset.mobileView = nextView;
    root.querySelectorAll('[data-bbcf-mobile-view]').forEach(button => {
        const isActive = button.dataset.bbcfMobileView === nextView;
        button.classList.toggle('is-active', isActive);
        button.setAttribute('aria-selected', String(isActive));
    });
}

function canOpenIllustration(id, chat = SillyTavern.getContext().chat) {
    return extension_settings[MODULE_NAME]?.enabled && canIllustrate(chat?.[id]);
}

function openIllustration(messageId, trigger) {
    if (!canOpenIllustration(messageId)) return;
    if (state.generating || state.autoRunning || state.sending) {
        toastr.info('Дождись завершения текущей генерации.', 'Comic Forge');
        return;
    }
    openForgeModal({ messageId, trigger });
}

function readActiveDraft(root) {
    return root.dataset.kind === 'illustration' ? root.artEditor.read() : readDraftFromModal(root);
}

function refreshActivePrompt(root) {
    root.refreshRecipe?.();
    updateFinalPromptCopyAllVisibility(root);
    const disclosure = root.querySelector('#bbcf-final-prompt-details');
    if (isDisclosureExpanded(disclosure)) renderFinalPromptPreview(root);
}

function selectEditor(root, kind, messageId) {
    const art = kind === 'illustration';
    const switching = state.editorKind !== kind;
    if (isHistoryPreviewMode(root)) restoreCurrentPreview(root);
    if (switching) {
        [state.pendingComic, state.inactivePreview] = [state.inactivePreview, state.pendingComic];
    }
    state.editorKind = root.dataset.kind = kind;
    if (art) {
        root.artEditor.load(messageId, switching);
        const draft = root.artEditor.read();
        const pending = state.pendingComic;
        // Appending an illustration to its source changes the source hash, but the save is still retryable.
        const appended = pending?.insertion && pending.draft?.sourceId === draft.sourceId
            && pending.insertion.messageId === draft.sourceId && isCurrentInsertion(SillyTavern.getContext().chat, pending.insertion);
        if (pending?.draft?.sourceKey !== draft.sourceKey && !appended) state.pendingComic = null;
    }
    root.querySelectorAll('[data-bbcf-kind]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.bbcfKind === kind));
    });
    root.querySelector('#bbcf-draft-form').classList.toggle('bbcf-hidden', art);
    root.querySelector('#bbcf-illustration-form').classList.toggle('bbcf-hidden', !art);
    root.querySelector('[data-bbcf-mobile-view="editor"]').setAttribute('aria-controls', art ? 'bbcf-illustration-form' : 'bbcf-draft-form');
    root.querySelector('#bbcf-progress').replaceChildren();
    root.showResult('preview');
    restoreCurrentPreview(root);
    refreshActivePrompt(root);
    setForgeMobileView(root, 'editor');
}

function focusForge(root, options) {
    if (root.releaseFocus) return;
    const art = state.editorKind === 'illustration';
    const field = art ? '#bbcf-art-scene' : '#bbcf-draft-scene';
    activateDialog(root, {
        trigger: options?.trigger || options?.currentTarget,
        initial: window.matchMedia('(pointer: coarse)').matches ? '[data-bbcf-kind][aria-pressed="true"]' : field,
        close: closeForgeModal,
        covered: () => Boolean(root.querySelector('.bbcf-size-pop:popover-open') || state.referenceModal?.isConnected || state.wardrobeModal?.isConnected || state.lightboxPopup),
        fallback: () => document.getElementById(FAB_ID),
    });
}

function openForgeModal(options = {}) {
    if (!getSettings().enabled) {
        toastr.warning('BB Comic Forge отключен в настройках.', 'Comic Forge');
        return;
    }
    const messageId = options?.messageId;
    if (state.modal?.isConnected) {
        state.modal.classList.remove('bbcf-minimized');
        state.modalMinimized = false;
        if (Number.isInteger(messageId) && !state.generating) selectEditor(state.modal, 'illustration', messageId);
        else if (state.editorKind === 'illustration') state.modal.artEditor.refreshSizes();
        updateRetryButton(state.modal);
        refreshActivePrompt(state.modal);
        updateFloatingButton();
        if (!options?.minimized) focusForge(state.modal, options);
        return;
    }
    const startMinimized = options?.minimized === true;
    const settings = getSettings();
    const savedDraft = getSavedDraft(settings);
    const root = document.createElement('div');
    root.id = MODAL_ID;
    root.className = 'bbcf-modal-root';
    root.innerHTML = renderForgeHtml(settings, savedDraft);
    root.updateGenerationButtons = bindGenerationButtons(root, () => {
        const controller = state.generationAbortController;
        if (!controller?.imageRun || controller.signal.aborted) return;
        controller.keepPreview = true;
        cancelActiveGeneration();
    });
    document.body.appendChild(root);
    state.modal = root;
    if (state.editorScope !== getScopedProfileKey()) {
        state.pendingComic = state.inactivePreview = null;
        state.editorScope = getScopedProfileKey();
    }
    root.tagEditors = {};
    for (const editor of root.querySelectorAll('[data-tag-editor]')) {
        const key = editor.dataset.tagEditor;
        root.tagEditors[key] = bindTagEditor(editor, {
            getSettings, saveSettings, initial: key === 'draft' ? savedDraft.styleTags : '',
            onSaved: () => root.tagEditors[key === 'art' ? 'draft' : 'art'].refresh(),
        });
    }
    root.querySelectorAll('.bbcf-reference-launch').forEach(button => button.addEventListener('click', openReferences));
    root.querySelector('#bbcf-comic-wardrobe').addEventListener('click', openWardrobeModal);
    bindComposition(root.querySelector('#bbcf-illustration-form'), 'art');
    bindComposition(root.querySelector('#bbcf-draft-form'), 'draft');
    bindRecipes(root, {
        getSettings, readDraft: readActiveDraft,
        refresh: () => { refreshActivePrompt(root); updateRetryButton(root); },
    });
    root.querySelector('#bbcf-forge-settings').onclick = () => {
        const panel = document.getElementById(SETTINGS_ID);
        if (!panel) return;
        minimizeForgeModal();
        document.querySelector('#extensions-settings-button .closedIcon')?.click();
        if (getComputedStyle(panel.querySelector('.inline-drawer-content')).display === 'none') panel.querySelector('.inline-drawer-toggle').click();
        requestAnimationFrame(() => panel.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };
    root.artEditor = createIllustrationEditor(root, {
        getSettings, getScope: getScopedProfileKey, getChat: () => SillyTavern.getContext().chat || [],
        hashText, saveSettings, openWardrobeModal, cancel: cancelActiveGeneration,
        onChange: sourceChanged => {
            if (sourceChanged) {
                state.pendingComic = null;
                setHistoryPreviewMode(root, false);
                restoreCurrentPreview(root);
            }
            refreshActivePrompt(root);
        },
        onDraft: () => handleGenerateFromModal(root, 'draft'),
        onGenerate: () => handleGenerateFromModal(root),
    });
    root.querySelectorAll('[data-bbcf-kind]').forEach(button => button.addEventListener('click', () => {
        if (!state.generating && !state.sending && button.dataset.bbcfKind !== state.editorKind) {
            selectEditor(root, button.dataset.bbcfKind);
        }
    }));
    upgradeDisclosures(root);
    root.comicTags = savedDraft.tagBundle || (savedDraft.panelTags.trim() ? { source: tagSource(savedDraft, settings), manual: true } : undefined);
    root.querySelector('#bbcf-draft-panel-tags').value = savedDraft.panelTags;
    for (const art of [false, true]) {
        const form = root.querySelector(art ? '#bbcf-illustration-form' : '#bbcf-draft-form');
        bindFormat(form, { getSettings, saveSettings });
        root[art ? 'refreshArtGroups' : 'refreshComicGroups'] = bindGroups(form, {
            getSettings,
            read: () => art ? root.artEditor.read() : readDraftFromModal(root),
            commit: fields => commitTags(root, art, fields),
            convert: () => handleGenerateFromModal(root, 'tags'),
            cancel: cancelActiveGeneration,
        });
    }
    root.querySelectorAll('[data-bbcf-close]').forEach(node => node.addEventListener('click', closeForgeModal));
    root.querySelector('#bbcf-modal-minimize')?.addEventListener('click', minimizeForgeModal);
    root.querySelectorAll('[data-bbcf-mobile-view]').forEach(button => button.addEventListener('click', () => setForgeMobileView(root, button.dataset.bbcfMobileView)));
    bindDraftPersistence(root);
    bindComicUtilityActions(root);
    bindFinalPromptPreview(root);
    renderComicHistory(root);
    draftActions.bind(root);
    root.querySelector('#bbcf-art-save-style')?.addEventListener('click', () => saveStyleFromDraft(root, true));
    root.querySelector('#bbcf-art-save-layout')?.addEventListener('click', () => saveLayoutFromDraft(root, true));
    root.querySelector('#bbcf-draft-save-style')?.addEventListener('click', () => saveStyleFromDraft(root));
    root.querySelector('#bbcf-draft-save-layout')?.addEventListener('click', () => saveLayoutFromDraft(root));
    bindPresetLibraryActions(root, { source: 'forge' });
    bindCatalog(root, getSettings);
    bindPresetDeleteActions(root);
    root.querySelector('#bbcf-draft-form')?.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented || event.target.tagName !== 'INPUT') return;
        // An implicit form submit would start a potentially paid generation.
        event.preventDefault();
        if (event.target.id === 'bbcf-draft-save-style-name') root.querySelector('#bbcf-draft-save-style').click();
    });
    root.querySelector('#bbcf-draft-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        await handleGenerateFromModal(root);
    });
    root.querySelector('#bbcf-draft-form')?.addEventListener('input', () => refreshForgeWorkflowSummary(root));
    root.querySelector('#bbcf-draft-form')?.addEventListener('change', () => refreshForgeWorkflowSummary(root));
    syncDraftPromptPresetUi();
    refreshForgeWorkflowSummary(root);
    selectEditor(root, Number.isInteger(messageId) ? 'illustration' : state.editorKind, messageId);
    if (startMinimized) {
        root.classList.add('bbcf-minimized');
        state.modalMinimized = true;
        updateFloatingButton();
    } else focusForge(root, options);
}

function ensureForgeModalForAutomation() {
    if (!state.modal?.isConnected) openForgeModal({ minimized: true });
    if (state.editorKind !== 'comic') selectEditor(state.modal, 'comic');
    return state.modal;
}

function closeForgeModal() {
    if (state.generating) {
        const shouldCancel = window.confirm('Генерация уже идет. Закрыть кузницу и отменить ее? Если нужно оставить генерацию в фоне, нажми "Отмена" и сверни окно.');
        if (!shouldCancel) return;
        cancelActiveGeneration();
    }
    if (state.modal?.isConnected && state.editorKind !== 'illustration') saveDraftFromModal(state.modal, { onlyExisting: true });
    if (state.pendingComic?.fromHistory) {
        state.pendingComic = state.historyPreviewPreviousPendingComic;
        state.historyPreviewPreviousPendingComic = null;
    }
    const root = state.modal;
    state.referenceModal?.closeEditor();
    clearTimeout(root?.promptPreviewTimer);
    root?.remove();
    state.modal = null;
    state.modalMinimized = false;
    updateFloatingButton();
    root?.releaseFocus?.();
}

function minimizeForgeModal() {
    if (!state.modal?.isConnected) return;
    if (state.editorKind === 'comic') saveDraftFromModal(state.modal, { onlyExisting: true });
    state.modal.classList.add('bbcf-minimized');
    state.modalMinimized = true;
    updateFloatingButton();
    state.modal.releaseFocus?.();
}

function startImageSession(root) {
    const controller = startGenerationSession();
    controller.imageRun = true;
    controller.signal.addEventListener('abort', () => {
        root.updateGenerationButtons(true, true);
        root.querySelectorAll('.bbcf-progress-row:not([data-state="done"]):not([data-state="error"])')
            .forEach(row => updateProgress(root.querySelector('#bbcf-progress'), row.dataset.panel, 'error', 'Отменено'));
    }, { once: true });
    return controller;
}

function startGenerationSession() {
    state.modal?.querySelector('#bbcf-progress')?.replaceChildren();
    const controller = new AbortController();
    controller.bbcfRunId = ++state.generationRunId;
    state.generationAbortController = controller;
    state.generationCancelRequested = false;
    state.generationCancelNotified = false;
    return controller;
}

function finishGenerationSession(controller) {
    if (state.generationAbortController !== controller) return;
    state.generationAbortController = null;
    state.generationCancelRequested = false;
    state.generationCancelNotified = false;
}

function cancelActiveGeneration() {
    state.generationCancelRequested = true;
    if (!state.generationCancelNotified) {
        toastr.warning('Генерация отменена.', 'Comic Forge');
        state.generationCancelNotified = true;
    }
    const controller = state.generationAbortController;
    if (controller && !controller.signal.aborted) {
        controller.abort(createCancellationError());
    }
}

function throwIfGenerationStale(controller) {
    throwIfAborted(controller?.signal);
    if (!controller || state.generationAbortController !== controller) throw createCancellationError();
}

async function handleAiDraftFromModal(root, options = {}) {
    if (state.generating) return false;
    const controller = startGenerationSession();
    const scope = getSavedDraftProfileKey();
    const chat = SillyTavern.getContext().chat;
    state.generating = true;
    updateFloatingButton();
    updateSendToChatButton(root);
    try {
        return await fillDraftFromAi(root, { ...options, signal: controller.signal });
    } finally {
        finishGenerationSession(controller);
        state.generating = false;
        if (scope !== getSavedDraftProfileKey() || chat !== SillyTavern.getContext().chat) refreshModalForCurrentContext();
        updateFloatingButton();
        updateSendToChatButton(root);
    }
}

function commitTags(root, art, fields) {
    if (art) return root.artEditor.setTags(fields);
    root.comicTags = fields.tagBundle;
    const input = root.querySelector('#bbcf-draft-panel-tags');
    input.value = fields.panelTags;
    input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function convertDraft(draft, settings, signal) {
    const source = tagSource(draft, settings);
    const raw = await runCancellableDraftPrompt(conversionPrompt(draft, settings), signal, { isolated: true });
    throwIfAborted(signal);
    const frames = parseGroups(raw, draft.panelCount || 1);
    return groupFields({ source, frames }, draft.generationMode === 'illustration');
}

async function handleGenerateFromModal(root, action = 'image', job = startImageJob(root), automatic = null) {
    if (state.generating || state.sending) return;
    let draft = automatic?.draft ?? readActiveDraft(root);
    const art = draft.generationMode === 'illustration';
    let stage = 'setup';
    const scope = getScopedProfileKey();
    if (!art && !draft.scene.trim()) {
        toastr.warning('Опиши сцену для комикса.', 'Comic Forge');
        return;
    }
    const controller = action === 'image' ? startImageSession(root) : startGenerationSession();
    const chatSignal = state.chatController.signal;
    const previous = isHistoryPreviewMode(root) ? state.historyPreviewPreviousPendingComic : state.pendingComic;
    try {
        state.generating = true;
        updateSendToChatButton(root);
        updateFloatingButton();
        if (art) {
            const source = root.artEditor.validateSource();
            if (action === 'image') validateGenerationSettings(job.settings);
            const needsDraft = !draft.scene.trim() && !(usesTags(draft.promptFormat) && draft.sceneTags.trim());
            if (action === 'draft' || needsDraft) {
                stage = 'draft';
                const result = await describeIllustration(draft, source, controller.signal);
                throwIfGenerationStale(controller);
                root.artEditor.validateSource();
                if (JSON.stringify(root.artEditor.read()) !== JSON.stringify(draft)) {
                    throw new Error('Описание изменено во время запроса. Твои правки сохранены.');
                }
                root.artEditor.applyScene(result);
                if (action === 'draft') return;
                draft = root.artEditor.read();
            }
        }
        if (usesTags(draft.promptFormat)) {
            const form = root.querySelector(art ? '#bbcf-illustration-form' : '#bbcf-draft-form');
            const status = tagState(draft, job.settings);
            if (status === 'stale' && action !== 'tags') throw new Error('Теги устарели. Обнови их или выбери «Оставить мои».');
            if (status === 'empty' || action === 'tags') {
                stage = 'draft';
                const snapshot = JSON.stringify(draft);
                if (!automatic) form.querySelector('[data-tag-state]').textContent = 'Преобразую в теги…';
                const fields = await convertDraft(draft, job.settings, controller.signal);
                throwIfGenerationStale(controller);
                job.checkOwner();
                if (automatic) {
                    if (!automatic.target(SillyTavern.getContext())) throw createCancellationError();
                    Object.assign(draft, fields);
                } else {
                    if (art) root.artEditor.validateSource();
                    if (!root.isConnected || snapshot !== JSON.stringify(readActiveDraft(root))
                        || fields.tagBundle.source !== tagSource(draft, getSettings())) {
                        throw new Error('Исходные данные изменились. Прежние теги сохранены.');
                    }
                    commitTags(root, art, fields);
                    draft = readActiveDraft(root);
                    if (action === 'tags') {
                        setDisclosureExpanded(form.querySelector('[data-groups]'), true);
                        return;
                    }
                }
            }
        }
        if (!art && !automatic) {
            validateComicTags(draft);
            saveDraftToSettings(draft);
        }
        state.pendingComic = null;
        setHistoryPreviewMode(root, false);
        updateSendToChatButton(root);
        const preview = root.querySelector('#bbcf-preview-content');
        preview.replaceChildren();
        stage = 'image';
        const result = await generateResult(draft, {
            job,
            progressRoot: root.querySelector('#bbcf-progress'),
            previewRoot: preview,
            signal: controller.signal,
            onInterrupted(panels, plans, paths) {
                if (!controller.keepPreview || !root.isConnected || chatSignal.aborted || scope !== getScopedProfileKey()) return;
                job.checkOwner();
                const partial = panelResult(draft, plans, panels, job.settings, paths);
                preview.innerHTML = partial.html;
                bindComicActions(preview);
                state.pendingComic = pendingPreview(draft, preview, { ...partial, editorSnapshot: automatic?.editorSnapshot });
                attachForgePreviewPanelControls(root);
                root.showResult('preview');
                setForgeMobileView(root, 'preview');
            },
        });
        throwIfGenerationStale(controller);
        job.checkOwner();
        state.pendingComic = pendingPreview(draft, preview, { ...result, editorSnapshot: automatic?.editorSnapshot });
        attachForgePreviewPanelControls(root);
        updateSendToChatButton(root);
        updateFloatingButton();
        if (!result.completed) {
            toastr.error('Не создано ни одного изображения. Проверь подключение и повтори запрос.', 'Comic Forge');
        } else if (result.failed) {
            toastr.warning('Часть панелей не готова. Повтори их или отправь только готовые вручную.', 'Comic Forge');
        } else {
            toastr.success(art ? 'Иллюстрация готова.' : 'Комикс готов. Проверь превью и отправь его в чат.', 'Comic Forge');
        }
        root.showResult('preview');
        setForgeMobileView(root, 'preview');
        return state.pendingComic;
    } catch (error) {
        if (isAbortError(error) || state.generationCancelRequested) {
            if (controller.keepPreview && stage === 'image' && !state.pendingComic
                && root.isConnected && !chatSignal.aborted && scope === getScopedProfileKey()) {
                state.pendingComic = previous;
                restoreCurrentPreview(root);
            }
            console.info('[BB Comic Forge] generation cancelled');
            if (!state.generationCancelNotified && root?.isConnected) {
                toastr.info('Генерация отменена.', 'Comic Forge');
                state.generationCancelNotified = true;
            }
        } else {
            const api = stage === 'draft' ? job.settings.draftConnectionMode : job.settings.apiType;
            offerDiagnostic(root.querySelector('#bbcf-progress'), stage, api, art ? 1 : draft.panelCount, error);
            console.error('[BB Comic Forge] generation failed', { apiStatus: error?.apiStatus, run: controller.bbcfRunId });
            toastr.error(error?.message || String(error), 'Comic Forge');
        }
    } finally {
        finishGenerationSession(controller);
        state.generating = false;
        if (scope !== getScopedProfileKey()) refreshModalForCurrentContext();
        else if (root.isConnected && !automatic) (art ? root.refreshArtGroups : root.refreshComicGroups)();
        updateSendToChatButton(root);
        updateFloatingButton();
    }
}

function setValueSilent(root, selector, value) {
    const input = root?.querySelector?.(selector);
    if (!input) return;
    input.value = String(value ?? '');
}

function valueOf(root, selector) {
    return String(root?.querySelector?.(selector)?.value || '');
}

async function generateFromDraft(draft, ui = {}) {
    const { signal, cleanup } = combineAbortSignals(ui.signal, state.chatController.signal);
    try {
        const job = startImageJob();
        if (usesTags(draft.promptFormat)) {
            const status = tagState(draft, job.settings);
            if (status === 'stale') throw new Error('Обнови теги черновика.');
            if (status === 'empty') draft = { ...draft, ...await convertDraft(draft, job.settings, signal) };
        }
        const result = await generateResult(draft, { ...ui, signal, job });
        if (!result.completed) throw new Error('Не создано ни одного изображения.');
        return makeShareHtml(result.html);
    } finally {
        cleanup();
    }
}

async function generateResult(draft, ui) {
    const { settings, checkOwner } = ui.job;
    checkOwner();
    validateGenerationSettings(settings);
    throwIfAborted(ui.signal);
    const mode = draft.generationMode || settings.generationMode;
    const single = mode === 'single' || mode === 'illustration';
    const plans = mode === 'illustration' ? [] : buildPanelPlans(draft, ui.job);
    renderProgress(ui.progressRoot, single ? [{ number: 1, illustration: mode === 'illustration' }] : plans);
    const result = single
        ? await generateSingleImageComic(draft, plans, ui)
        : await generatePanelComic(draft, plans, ui);
    throwIfAborted(ui.signal);
    checkOwner();
    if (ui.previewRoot) {
        ui.previewRoot.innerHTML = result.html;
        bindComicActions(ui.previewRoot);
    }
    return result;
}

async function generatePanelComic(draft, plans, ui = {}) {
    const { settings } = ui.job;
    const chatContextPaths = getRecentChatImagePaths(settings);
    const panels = await generatePanels(plans, ui, chatContextPaths);
    return panelResult(draft, plans, panels, settings, chatContextPaths);
}

function panelResult(draft, plans, panels, settings, chatContextPaths) {
    const failed = plans.filter((_, index) => !panels[index]?.imagePath);
    return {
        html: buildComicHtml(draft, panels),
        completed: plans.length - failed.length,
        failed: failed.length,
        retry: failed.length ? capturePanelRetry(settings, draft, failed, chatContextPaths) : undefined,
    };
}

async function generatePanels(plans, ui, chatContextPaths) {
    const generated = [];
    try {
        await runPanelWorkers(plans, ui, chatContextPaths, generated);
    } catch (error) {
        if (ui.signal?.aborted && ui.onInterrupted && generated.some(panel => panel?.imagePath)) {
            const panels = plans.map(plan => generated[plan.number - 1] ?? { ...plan, error: 'Отменено' });
            ui.onInterrupted(panels, plans, chatContextPaths);
        }
        throw error;
    }
    return generated.filter(Boolean);
}

async function runPanelWorkers(plans, ui, chatContextPaths, generated) {
    const { settings, generatePanelImage, checkOwner } = ui.job;
    const cooldown = settings.requestCooldownMs || 0;
    const concurrency = clampInt(settings.concurrency, 1, MAX_CONCURRENCY, DEFAULT_SETTINGS.concurrency);
    const useSequentialCooldown = cooldown > 0;
    const worker = async (panel, index = 0) => {
        throwIfAborted(ui.signal);
        if (useSequentialCooldown && index > 0) {
            await waitWithProgress(cooldown, label => updateProgress(ui.progressRoot, panel.number, 'waiting', label), ui.signal);
        }
        throwIfAborted(ui.signal);
        updateProgress(ui.progressRoot, panel.number, 'running', 'Запрос отправлен');
        const stopTimer = startElapsedProgress(ui.progressRoot, panel.number, 'Генерация');
        let stage = 'image';
        try {
            const dataUrl = await generatePanelImage({ ...panel, previousImagePaths: chatContextPaths }, status => updateProgress(ui.progressRoot, panel.number, 'running', status), ui.signal);
            stopTimer();
            throwIfAborted(ui.signal);
            updateProgress(ui.progressRoot, panel.number, 'running', 'Сохранение');
            checkOwner();
            stage = 'upload';
            const imagePath = await saveImageToFile(dataUrl, panel.number, ui.signal);
            checkOwner();
            generated[panel.number - 1] = { ...panel, imagePath };
            updateProgress(ui.progressRoot, panel.number, 'done', 'Готово');
        } catch (error) {
            stopTimer();
            if (isAbortError(error)) {
                updateProgress(ui.progressRoot, panel.number, 'error', 'Отменено');
                throw error;
            }
            if (!ui.signal?.aborted) offerDiagnostic(ui.progressRoot, stage, settings.apiType, plans.length, error);
            generated[panel.number - 1] = { ...panel, error: error?.message || String(error) };
            updateProgress(ui.progressRoot, panel.number, 'error', error?.message || 'Ошибка');
        }
    };
    if (useSequentialCooldown) {
        for (const [index, panel] of plans.entries()) await worker(panel, index);
    } else {
        await runQueue(plans, concurrency, panel => worker(panel, panel.number - 1), (panel, error) => {
            if (isAbortError(error)) return;
            generated[panel.number - 1] = { ...panel, error: error?.message || String(error) };
            updateProgress(ui.progressRoot, panel.number, 'error', error?.message || 'Ошибка');
        });
    }
}

async function generateSingleImageComic(draft, plans, ui = {}) {
    const { settings, generatePanelImage, checkOwner } = ui.job;
    const panel = {
        ...buildSinglePagePanel(draft, plans, ui.job),
        previousImagePaths: getRecentChatImagePaths(settings, draft.sourceId),
    };
    updateProgress(ui.progressRoot, 1, 'running', panel.illustration ? 'Иллюстрация' : 'Запрос одной страницей');
    const stopTimer = startElapsedProgress(ui.progressRoot, 1, 'Генерация');
    let stage = 'image';
    try {
        throwIfAborted(ui.signal);
        const dataUrl = await generatePanelImage(panel, status => updateProgress(ui.progressRoot, 1, 'running', status), ui.signal);
        stopTimer();
        throwIfAborted(ui.signal);
        updateProgress(ui.progressRoot, 1, 'running', 'Сохранение');
        checkOwner();
        stage = 'upload';
        const imagePath = await saveImageToFile(dataUrl, 0, ui.signal);
        checkOwner();
        updateProgress(ui.progressRoot, 1, 'done', 'Готово');
        return { html: buildSingleComicHtml(draft, { ...panel, imagePath }), completed: 1, failed: 0 };
    } catch (error) {
        stopTimer();
        if (isAbortError(error)) {
            updateProgress(ui.progressRoot, 1, 'error', 'Отменено');
            throw error;
        }
        if (!ui.signal?.aborted) offerDiagnostic(ui.progressRoot, stage, settings.apiType, plans.length || 1, error);
        updateProgress(ui.progressRoot, 1, 'error', error?.message || 'Ошибка');
        throw error;
    }
}

function buildPanelPlans(draft, job) {
    validateComicTags(draft);
    return createPanelPlans(draft, getComicPlanningContext(job));
}

function buildSinglePagePanel(draft, plans, job) {
    if (draft.generationMode === 'illustration') {
        return createIllustrationPlan(draft, getComicPlanningContext(job, draft.sourceId, true));
    }
    return createSinglePagePanel(draft, plans, getComicPlanningContext(job));
}

function getComicPlanningContext(job, sourceId, illustration = false) {
    const settings = job?.settings ?? forgeImageSettings(state.modal);
    const refs = job?.refs ?? previewReferences;
    return {
        settings,
        recentContext: settings.injectChatContextToImagePrompt
            ? collectRecentChat(settings.contextMessages, Number.isInteger(sourceId) ? sourceId + 1 : undefined, illustration)
            : '',
        referenceLock: refs.buildReferencePromptBlock(illustration),
        wardrobeLock: refs.buildWardrobePromptBlock(illustration),
        resolveStylePreset: styleId => getStylePresetById(styleId, settings),
        resolveLayoutPreset: layoutId => getLayoutPresetById(layoutId, settings),
        resolveLayoutIntent: (layout, number, total) => resolveLayoutIntent(layout, number, total, settings),
    };
}

function describeLayoutIntent(layout, number, total) {
    return resolveLayoutIntent(layout, number, total, getSettings());
}

function validateGenerationSettings(settings = getSettings()) {
    if (settings.invalidResolution) throw new Error('Разрешение недоступно. Выбери другое в Кузнице.');
    if (settings.missingImageProfile) throw new Error('Профиль пресета недоступен. Выбери подключение в Кузнице.');
    if (!settings.endpoint && settings.apiType !== 'naistera') throw new Error('Endpoint не настроен.');
    if (!settings.apiKey) throw new Error('API key не настроен.');
    if (settings.apiType !== 'naistera' && !settings.model) throw new Error('Модель не настроена.');
}

async function fetchJson(url, options = {}) {
    return requestJson(url, options, getSettings().timeoutMs);
}

async function saveImageToFile(dataUrl, panelNumber = 0, signal = null) {
    return uploadGeneratedImage(dataUrl, panelNumber, signal, {
        getContext: () => SillyTavern.getContext(),
        getCharacterName: () => getCurrentCharacterName(),
    });
}

function getRecentChatImagePaths(settings, sourceId) {
    const max = previousImageLimit(settings);
    if (!max) return [];
    const context = SillyTavern.getContext();
    const chat = Array.isArray(context.chat) ? context.chat : [];
    const paths = [];
    const last = Number.isInteger(sourceId) ? Math.min(sourceId, chat.length - 1) : chat.length - 1;
    for (let index = last; index >= 0; index--) {
        for (const path of extractImagePathsFromMessage(chat[index])) {
            if (path && !paths.includes(path)) paths.push(path);
            if (paths.length >= max) return paths;
        }
    }
    return paths;
}

function extractImagePathsFromMessage(message) {
    if (!message || typeof message !== 'object') return [];
    const paths = [
        ...extractImagePathsFromHtml(message.mes || ''),
        ...extractImagePathsFromHtml(message.extra?.display_text || ''),
        ...extractMarkdownImagePaths(message.mes || ''),
        ...extractMarkdownImagePaths(message.extra?.display_text || ''),
        ...extractMediaImagePaths(message.extra?.media),
    ];
    return uniqueStrings(paths.filter(isUsableImagePath));
}

function extractMarkdownImagePaths(text) {
    const paths = [];
    const regex = /!\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    let match;
    while ((match = regex.exec(String(text || '')))) paths.push(match[1]);
    return paths;
}

function extractMediaImagePaths(media) {
    if (!Array.isArray(media)) return [];
    return media
        .filter(item => String(item?.type || '').toLowerCase() === 'image')
        .map(item => item.url || item.path || item.src)
        .filter(Boolean);
}

function isUsableImagePath(path) {
    const value = String(path || '').trim();
    if (!value) return false;
    return /^data:image\//i.test(value)
        || /^https?:\/\//i.test(value)
        || /^\/?user\/images\//i.test(value)
        || /\.(?:png|jpe?g|webp|gif)(?:[?#].*)?$/i.test(value);
}

function bindComicUtilityActions(root) {
    root.querySelector('#bbcf-retry-failed').addEventListener('click', () => retryFailedPanels(root));
    root.querySelector('#bbcf-send-to-chat')?.addEventListener('click', async () => {
        await sendPendingComicToChat(root);
    });
    root.querySelector('#bbcf-save-page-image')?.addEventListener('click', async () => {
        await savePreviewPageImage(root);
    });
    root.showResult = tab => {
        root.querySelector('#bbcf-preview-panel').dataset.resultTab = tab;
        for (const button of root.querySelectorAll('[data-result]')) {
            button.setAttribute('aria-pressed', String(tab === button.dataset.result));
        }
        root.querySelector('#bbcf-history-panel').classList.toggle('bbcf-hidden', tab !== 'history');
        setDisclosureExpanded(root.querySelector('#bbcf-final-prompt-details'), tab === 'prompt');
        if (tab === 'history') renderComicHistory(root);
    };
    for (const button of root.querySelectorAll('[data-result]')) {
        button.onclick = () => root.showResult(button.dataset.result);
    }
    root.querySelector('#bbcf-close-history-preview')?.addEventListener('click', () => {
        restoreCurrentPreview(root);
    });
    root.querySelector('#bbcf-clear-preview')?.addEventListener('click', () => {
        clearForgePreview(root);
    });
}

function bindFinalPromptPreview(root) {
    const disclosure = root.querySelector('#bbcf-final-prompt-details');
    updateFinalPromptCopyAllVisibility(root);
    root.schedulePromptPreview = () => {
        clearTimeout(root.promptPreviewTimer);
        if (!isDisclosureExpanded(disclosure)) return;
        root.promptPreviewTimer = setTimeout(() => {
            if (root.isConnected && root.dataset.kind === 'comic' && isDisclosureExpanded(disclosure)) {
                renderFinalPromptPreview(root);
            }
        }, 120);
    };
    disclosure?.addEventListener('bbcf:toggle', () => {
        if (isDisclosureExpanded(disclosure)) renderFinalPromptPreview(root);
    });

    root.querySelector('#bbcf-draft-mode')?.addEventListener('change', () => updateFinalPromptCopyAllVisibility(root));

    root.querySelector('#bbcf-refresh-final-prompt')?.addEventListener('click', () => {
        renderFinalPromptPreview(root);
    });

    root.querySelector('#bbcf-copy-final-prompt')?.addEventListener('click', async () => {
        const items = renderFinalPromptPreview(root);
        const text = joinFinalPromptPreviewItems(items);
        if (!text) return;
        await copyText(text, 'Prompt изображения скопирован.');
    });

    root.querySelector('#bbcf-final-prompt-list')?.addEventListener('click', async (event) => {
        const button = event.target?.closest?.('[data-bbcf-copy-image-prompt]');
        if (!button) return;
        const items = renderFinalPromptPreview(root);
        const index = Number(button.getAttribute('data-bbcf-copy-image-prompt'));
        const item = items[index];
        if (!item?.text) return;
        await copyText(item.text, `${item.label} скопирован.`);
    });
}

function updateFinalPromptCopyAllVisibility(root, draft = readActiveDraft(root)) {
    const button = root?.querySelector('#bbcf-copy-final-prompt');
    if (!button) return;
    button.classList.toggle('bbcf-hidden', draft.generationMode !== 'panels');
}

function renderFinalPromptPreview(root) {
    clearTimeout(root.promptPreviewTimer);
    const list = root?.querySelector('#bbcf-final-prompt-list');
    if (!list) return [];

    try {
        const draft = readActiveDraft(root);
        updateFinalPromptCopyAllVisibility(root, draft);
        const chat = SillyTavern.getContext().chat || [];
        const settings = forgeImageSettings(root);
        const end = Number.isInteger(draft.sourceId) ? draft.sourceId + 1 : chat.length;
        const count = draft.sourceMode === 'manual' ? 0 : draft.generationMode === 'illustration'
            ? illustrationMessages(chat, settings.contextMessages, end).length : chat.length;
        root.querySelector('#bbcf-image-destination').textContent = describeImageRequest(settings, draft.promptFormat === 'tags' ? 0 : count);
        const items = buildFinalPromptPreviewItems(draft, settings);
        if (!items.length) {
            list.innerHTML = root.dataset.kind === 'illustration'
                ? '<pre class="bbcf-final-prompt-placeholder">Сначала собери черновик из чата или опиши кадр вручную.</pre>'
                : '<pre class="bbcf-final-prompt-placeholder">Prompt изображения пустой.</pre>';
            return items;
        }
        list.innerHTML = items.map((item, index) => `
            <article class="bbcf-final-prompt-card">
                <div class="bbcf-final-prompt-card-head">
                    <b>${escapeHtml(item.label)}</b>
                    <button class="menu_button" type="button" data-bbcf-copy-image-prompt="${index}"><i class="fa-solid fa-copy"></i><span>Копировать</span></button>
                </div>
                <pre>${escapeHtml(item.text)}</pre>
            </article>
        `).join('');
        return items;
    } catch (error) {
        console.warn('[BB Comic Forge] final prompt preview failed', error);
        list.innerHTML = `<pre class="bbcf-final-prompt-placeholder">Не удалось собрать prompt изображения: ${escapeHtml(error?.message || String(error))}</pre>`;
        return [];
    }
}

function buildFinalPromptPreviewItems(draft, settings = forgeImageSettings(state.modal)) {
    if (draft.generationMode === 'illustration') {
        if (usesTags(draft.promptFormat) ? !draft.sceneTags.trim() : !draft.scene.trim()) return [];
        return [{ label: 'Иллюстрация', text: buildProviderPromptPreview(buildSinglePagePanel(draft), settings) }];
    }
    const plans = buildPanelPlans(draft);
    const prompts = draft.generationMode === 'single'
        ? [buildSinglePagePanel(draft, plans)]
        : plans;

    return prompts.map(panel => ({
        label: panel.singlePage ? 'Страница целиком' : `Панель ${panel.number}`,
        text: buildProviderPromptPreview(panel, settings),
    }));
}

function joinFinalPromptPreviewItems(items = []) {
    if (!items.length) return '';
    if (items.length === 1) return items[0].text || '';
    return items
        .map(item => `### ${item.label}\n${item.text || ''}`)
        .join('\n\n---\n\n');
}

function buildProviderPromptPreview(panel, settings) {
    const prompt = previewReferences.buildFullPrompt(panel);
    if (panel.strictTags) return prompt;
    if (settings.apiType === 'openai-images') {
        if (['gpt-image-2', 'gpt-image-2.5', 'grok'].includes(settings.openaiImageMode)) return prompt;
        return `${prompt}\n\nAspect ratio target: ${panel.aspectRatio}.`;
    }
    if (settings.apiType === 'openai-chat') {
        return `${prompt}\n\n[aspect_ratio: ${panel.aspectRatio}] [image_size: ${panel.imageSize || settings.imageSize}]`;
    }
    return prompt;
}

function updateSendToChatButton(root) {
    const button = root?.querySelector('#bbcf-send-to-chat');
    if (!button) return;
    updateRetryButton(root);
    const insertion = state.pendingComic?.insertion;
    const retry = insertion?.saveFailed;
    const added = Boolean(insertion && !retry);
    const canSend = Boolean(state.pendingComic?.html);
    button.classList.toggle('bbcf-hidden', !canSend);
    button.disabled = state.generating || state.sending || !canSend || added;
    if (state.sending) return;
    if (added) {
        button.title = 'Изображение добавлено в чат';
        button.querySelector('span').textContent = 'Добавлено в чат';
        button.querySelector('i').className = 'fa-solid fa-check';
    } else {
        button.title = retry ? 'Повторить сохранение чата без новой вставки' : 'Отправить изображение в чат';
        button.querySelector('span').textContent = retry ? 'Повторить сохранение' : 'Отправить в чат';
        button.querySelector('i').className = retry ? 'fa-solid fa-floppy-disk' : 'fa-solid fa-paper-plane';
    }
}

// A partial automatic page has its own plan until the user edits the visible draft.
function readPanelDraft(root) {
    const current = readDraftFromModal(root);
    const pending = state.pendingComic;
    return pending?.editorSnapshot && JSON.stringify(current) === pending.editorSnapshot ? pending.draft : current;
}

function getPanelRetry(root) {
    const pending = state.pendingComic;
    if (!pending?.retry || pending.insertion || root.dataset.kind !== 'comic') return null;
    const failed = root.querySelectorAll('#bbcf-preview-content .bbcf-panel-error');
    const numbers = new Set(Array.from(failed, panel => Number(panel.dataset.bbcfPanel)));
    return pending.retry(forgeImageSettings(root), readPanelDraft(root), numbers);
}

function updateRetryButton(root) {
    const button = root.querySelector('#bbcf-retry-failed');
    if (!button) return;
    const retry = getPanelRetry(root);
    button.classList.toggle('bbcf-hidden', !retry);
    button.disabled = state.generating || state.sending || !retry;
    if (retry) button.querySelector('span').textContent = `Повторить неудачные (${retry.plans.length})`;
}

async function retryFailedPanels(root) {
    if (state.generating || state.sending) return;
    const pending = state.pendingComic;
    const retry = getPanelRetry(root);
    if (!retry) {
        updateRetryButton(root);
        toastr.info('Настройки изменились. Повтори нужные панели по одной.', 'Comic Forge');
        return;
    }
    const preview = root.querySelector('#bbcf-preview-content');
    const progressRoot = root.querySelector('#bbcf-progress');
    const controller = startImageSession(root);
    try {
        state.generating = true;
        updateSendToChatButton(root);
        updateFloatingButton();
        const job = startImageJob(root);
        validateGenerationSettings(job.settings);
        renderProgress(progressRoot, retry.plans);
        function mergePanels(panels) {
            job.checkOwner();
            if (!preview.isConnected || state.pendingComic !== pending) return false;
            for (const panel of panels) {
                if (!panel.imagePath) continue;
                const figure = preview.querySelector(`.bbcf-panel-error[data-bbcf-panel="${panel.number}"]`);
                if (figure) figure.outerHTML = buildPanelHtml(panel, getPanelLayoutFromElement(figure)).trim();
            }
            refreshPanelPreview(root, pending.draft, preview);
            return true;
        }
        const panels = await generatePanels(retry.plans, {
            job, progressRoot, signal: controller.signal,
            onInterrupted(panels) { if (controller.keepPreview) mergePanels(panels); },
        }, retry.previousImagePaths);
        throwIfGenerationStale(controller);
        if (!mergePanels(panels)) return;
        const remaining = state.pendingComic.failed;
        if (remaining) toastr.warning(`Осталось неудачных панелей: ${remaining}.`, 'Comic Forge');
        else toastr.success('Все панели готовы. Проверь превью перед отправкой.', 'Comic Forge');
    } catch (error) {
        if (!isAbortError(error)) toastr.error(error.message, 'Comic Forge');
    } finally {
        finishGenerationSession(controller);
        state.generating = false;
        updateSendToChatButton(root);
        updateFloatingButton();
    }
}

function refreshPanelPreview(root, draft, preview) {
    cleanupRenderedComics(preview);
    bindComicActions(preview);
    const { retry, editorSnapshot } = state.pendingComic || {};
    state.pendingComic = pendingPreview(draft, preview, { retry, editorSnapshot });
    attachForgePreviewPanelControls(root);
}

async function regeneratePreviewPanel(root, panelNumber, button) {
    if (state.generating || state.sending || button?.classList.contains('is-busy')) return;
    const preview = root.querySelector('#bbcf-preview-content');
    const oldFigure = preview?.querySelector(`.bbcf-panel[data-bbcf-panel="${panelNumber}"]`);
    if (!preview || !oldFigure) return;
    const draft = readPanelDraft(root);
    if ((draft.generationMode || getSettings().generationMode) === 'single') {
        toastr.info('В режиме одной картинки лучше перегенерировать страницу целиком.', 'Comic Forge');
        return;
    }
    const controller = startImageSession(root);
    try {
        state.generating = true;
        updateFloatingButton();
        button?.classList.add('is-busy');
        if (draft !== state.pendingComic?.draft) saveDraftToSettings(draft);
        const job = startImageJob(root);
        validateGenerationSettings(job.settings);
        if (usesTags(draft.promptFormat) && tagState(draft, job.settings) === 'stale') throw new Error('Сначала обнови теги или выбери «Оставить мои».');
        const plans = buildPanelPlans(draft, job);
        const plan = plans.find(panel => panel.number === panelNumber);
        if (!plan) throw new Error(`Panel ${panelNumber} is not in this draft.`);
        plan.previousImagePaths = getRecentChatImagePaths(job.settings);
        renderProgress(root.querySelector('#bbcf-progress'), [plan]);
        updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'running', 'Запрос отправлен');
        const stopTimer = startElapsedProgress(root.querySelector('#bbcf-progress'), panelNumber, 'Перегенерация');
        let stage = 'image';
        let imagePath = '';
        try {
            const dataUrl = await job.generatePanelImage(plan, status => updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'running', status), controller.signal);
            stopTimer();
            throwIfGenerationStale(controller);
            updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'running', 'Сохранение');
            stage = 'upload';
            imagePath = await saveImageToFile(dataUrl, panelNumber, controller.signal);
            job.checkOwner();
            throwIfGenerationStale(controller);
            updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'done', 'Готово');
        } catch (error) {
            stopTimer();
            if (!controller.signal.aborted) offerDiagnostic(root.querySelector('#bbcf-progress'), stage, job.settings.apiType, 1, error);
            throw error;
        }
        throwIfGenerationStale(controller);
        if (!root?.isConnected || !preview?.isConnected || !oldFigure?.isConnected) throw createCancellationError();
        oldFigure.outerHTML = buildPanelHtml({ ...plan, imagePath }, getPanelLayoutFromElement(oldFigure)).trim();
        refreshPanelPreview(root, draft, preview);
        updateSendToChatButton(root);
        updateFloatingButton();
        toastr.success(`Панель ${panelNumber} обновлена в превью.`, 'Comic Forge');
    } catch (error) {
        if (isAbortError(error) || state.generationCancelRequested) {
            updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'error', 'Отменено');
            console.info('[BB Comic Forge] preview panel regeneration cancelled');
            if (!state.generationCancelNotified && root?.isConnected) {
                toastr.info('Генерация отменена.', 'Comic Forge');
                state.generationCancelNotified = true;
            }
        } else {
            updateProgress(root.querySelector('#bbcf-progress'), panelNumber, 'error', error?.message || 'Ошибка');
            console.error('[BB Comic Forge] preview panel regeneration failed', { apiStatus: error?.apiStatus, panelNumber });
            toastr.error(error?.message || String(error), 'Comic Forge');
        }
    } finally {
        finishGenerationSession(controller);
        state.generating = false;
        button?.classList.remove('is-busy');
        updateSendToChatButton(root);
        updateFloatingButton();
    }
}
function renderComicHistory(root) {
    const panel = root.querySelector('#bbcf-history-panel');
    if (!panel) return;
    const history = getScopedComicHistory();
    panel.innerHTML = renderComicHistoryHtml(history, getScopedProfileKey());
    if (!history.length) return;
    panel.querySelector('[data-bbcf-history-clear]')?.addEventListener('click', () => {
        const settings = getSettings();
        const profileKey = getScopedProfileKey();
        const count = settings.comicHistory.filter(record => record?.profileKey === profileKey).length;
        if (!window.confirm(`Очистить историю этого чата? Записей к удалению — ${count}. Файлы и сообщения сохранятся.`)) return;
        settings.comicHistory = settings.comicHistory.filter(record => record?.profileKey !== profileKey);
        state.lastComic = null;
        saveSettings();
        if (isHistoryPreviewMode(root)) {
            restoreCurrentPreview(root);
        }
        renderComicHistory(root);
        toastr.success('История кузницы очищена.', 'Comic Forge');
    });
    panel.querySelectorAll('.bbcf-history-card').forEach(card => {
        const record = history.find(item => item.id === card.dataset.bbcfHistoryId);
        if (!record) return;
        const show = card.querySelector('[data-bbcf-history-preview]');
        show.disabled = state.generating;
        show.addEventListener('click', () => {
            if (state.generating) return;
            state.lastComic = record;
            if (!isHistoryPreviewMode(root)) {
                state.historyPreviewPreviousPendingComic = state.pendingComic;
            }
            state.pendingComic = {
                draft: record,
                html: makeShareHtml(record.html),
                historyId: record.id,
                savedPngPath: record.savedPngPath || '',
                fromHistory: true,
            };
            const preview = root.querySelector('#bbcf-preview-content');
            if (preview) {
                preview.innerHTML = state.pendingComic.html;
                cleanupRenderedComics(preview);
                bindComicActions(preview);
                if (record.savedPngPath) showSavedPageImageNotice(root, record.savedPngPath);
            }
            root.showResult?.('preview');
            setHistoryPreviewMode(root, true);
            updateSendToChatButton(root);
            updateFloatingButton();
        });
        card.querySelector('[data-bbcf-history-delete]')?.addEventListener('click', () => {
            const settings = getSettings();
            settings.comicHistory = (settings.comicHistory || []).filter(item => item.id !== record.id);
            if (state.lastComic?.id === record.id) state.lastComic = null;
            if (state.pendingComic?.fromHistory && state.pendingComic.historyId === record.id) {
                restoreCurrentPreview(root);
            }
            saveSettings();
            renderComicHistory(root);
            toastr.success('Запись удалена из истории.', 'Comic Forge');
        });
    });
}
function offerDiagnostic(progress, stage, apiType, panels, error) {
    if (!progress?.isConnected || isAbortError(error) || progress.querySelector('#bbcf-copy-diagnostic')) return;
    const version = SillyTavern.getContext().getExtensionManifest?.(MODULE_NAME)?.version;
    const button = document.createElement('button');
    button.id = 'bbcf-copy-diagnostic';
    button.type = 'button';
    button.className = 'menu_button';
    button.textContent = 'Скопировать диагностику';
    button.title = 'Версия, этап, тип API, HTTP-статус и число панелей. Без текста и настроек.';
    const text = formatDiagnostic({ version, stage, apiType, status: error?.apiStatus, panels });
    button.addEventListener('click', copyText.bind(null, text, 'Диагностика скопирована.'));
    progress.appendChild(button);
}

async function copyText(text, successMessage) {
    if (await writeClipboardText(text)) toastr.success(successMessage, 'Comic Forge');
    else toastr.warning('Не удалось скопировать текст. Проверь доступ к буферу обмена.', 'Comic Forge');
}

async function writeClipboardText(text) {
    const value = String(text || '');
    if (navigator.clipboard?.writeText) {
        try {
            await navigator.clipboard.writeText(value);
            return true;
        } catch {
            console.warn('[BB Comic Forge] navigator clipboard failed, trying fallback');
        }
    }
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    const previous = document.activeElement;
    try {
        textarea.select();
        return document.execCommand('copy');
    } catch {
        return false;
    } finally {
        textarea.remove();
        previous?.focus({ preventScroll: true });
    }
}

function downloadTextFile(filename, text) {
    const blob = new Blob([String(text || '')], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function regeneratePanel(button) {
    const figure = button.closest('.bbcf-panel');
    let img = figure?.querySelector('img');
    if (!figure || button.classList.contains('is-busy')) return;
    let data;
    try {
        data = decodeJsonAttr(figure.dataset.bbcfInstruction || '');
    } catch (error) {
        toastr.error('Не удалось прочитать prompt панели.', 'Comic Forge');
        return;
    }
    const oldOuterHtml = figure.outerHTML;
    const status = document.createElement('div');
    status.className = 'bbcf-regen-status';
    status.textContent = 'Перегенерация панели...';
    figure.appendChild(status);
    button.classList.add('is-busy');
    try {
        const job = startImageJob();
        const panel = {
            number: Number(data.panelNumber) || Number(figure.dataset.bbcfPanel) || 1,
            prompt: data.prompt,
            strictTags: data.strictTags === true,
            stylePrompt: data.stylePrompt,
            negativePrompt: data.negativePrompt,
            aspectRatio: data.aspectRatio || '1:1',
            imageSize: data.imageSize || job.settings.imageSize,
            singlePage: Boolean(data.singlePage),
            previousImagePaths: getRecentChatImagePaths(job.settings),
        };
        const signal = state.chatController.signal;
        const dataUrl = await job.generatePanelImage(panel, text => { status.textContent = text || 'Перегенерация панели...'; }, signal);
        if (!figure.isConnected) return;
        status.textContent = 'Сохранение...';
        const newSrc = await saveImageToFile(dataUrl, panel.number, signal);
        job.checkOwner();
        if (!figure.isConnected) return;
        if (!img) {
            figure.querySelector('.bbcf-panel-error-body')?.remove();
            img = document.createElement('img');
            img.alt = `${data.title || 'Comic page'} panel ${panel.number}`;
            img.loading = 'lazy';
            figure.prepend(img);
            figure.classList.remove('bbcf-panel-error');
        }
        img.setAttribute('src', newSrc);
        img.setAttribute('style', panelImageStyle());
        figure.setAttribute('style', panelStyle(getPanelLayoutFromElement(figure), panel.number));
        figure.removeAttribute('data-bbcf-instruction');
        status.remove();
        await replacePanelHtmlInChat(figure, oldOuterHtml);
        job.checkOwner();
        const preview = state.modal?.querySelector('#bbcf-preview-content');
        if (preview?.contains(figure)) {
            cleanupRenderedComics(preview);
            bindComicActions(preview);
            state.pendingComic = {
                draft: state.pendingComic?.draft || readDraftFromModal(state.modal),
                html: makeShareHtml(preview.innerHTML),
            };
            attachForgePreviewPanelControls(state.modal);
            updateSendToChatButton(state.modal);
        }
        toastr.success(`Панель ${panel.number} обновлена.`, 'Comic Forge');
    } catch (error) {
        if (isAbortError(error)) return;
        console.error('[BB Comic Forge] panel regeneration failed', { apiStatus: error?.apiStatus });
        toastr.error(error?.message || String(error), 'Comic Forge');
    } finally {
        status.remove();
        button.classList.remove('is-busy');
    }
}

async function testApiSettings(event) {
    const button = event.currentTarget;
    const note = button.nextElementSibling;
    try {
        validateGenerationSettings();
    } catch (error) {
        note.textContent = 'Заполни обязательные поля подключения.';
        toastr.error(error?.message || String(error), 'Comic Forge');
        return;
    }
    if (getSettings().apiType === 'naistera') {
        note.textContent = 'Поля заполнены. Доступ к Naistera не проверялся.';
        return;
    }
    note.textContent = 'Проверяю доступ к списку моделей…';
    await loadProviderModels({ button }).catch(() => {});
}

async function testDraftSettings(event) {
    const button = event.currentTarget;
    const note = button.nextElementSibling;
    const pending = 'Ожидаю ответ модели…';
    button.disabled = true;
    note.textContent = pending;
    try {
        const raw = await runDraftPrompt('Return exactly this JSON object and nothing else: {"ok":true}', null, { isolated: true });
        if (note.textContent !== pending || !button.isConnected) return;
        const parsed = extractJsonObject(raw);
        if (parsed?.ok !== true) throw new Error('Черновик ответил, но JSON-тест не совпал.');
        note.textContent = 'Проверено · Получен корректный JSON';
        toastr.success('Черновик отвечает корректным JSON.', 'Comic Forge');
    } catch (error) {
        if (note.textContent !== pending || !button.isConnected) return;
        note.textContent = 'Ошибка проверки черновика';
        toastr.error(error?.message || String(error), 'Comic Forge');
    } finally {
        button.disabled = false;
    }
}

function collectRecentChat(count, end, illustration = false) {
    const context = SillyTavern.getContext();
    const chat = Array.isArray(context.chat) ? context.chat : [];
    const max = clampInt(count, 0, 20, getSettings().contextMessages);
    if (!max || !chat.length) return '';
    const limit = end ?? chat.length;
    const messages = illustration ? illustrationMessages(chat, max, limit) : chat.slice(Math.max(0, limit - max), limit);
    const lines = [];
    let remaining = 5000;
    for (let i = messages.length - 1; i >= 0; i--) {
        const message = messages[i];
        const name = message?.name || (message?.is_user ? 'User' : 'Assistant');
        const line = `${name}: ${stripHtml(message?.mes || '').slice(0, 1200)}`;
        if (line.length > remaining && lines.length) break;
        lines.unshift(line.slice(0, remaining));
        remaining -= line.length + 2;
    }
    return lines.join('\n\n');
}

function getCurrentCharacterName() {
    const context = SillyTavern.getContext();
    if (context.characterId !== undefined && context.characters?.[context.characterId]) {
        return context.characters[context.characterId].name || '';
    }
    return context.name2 || '';
}

function getReferenceProfileKey() {
    return getScopedProfileKey();
}

function getWardrobeProfileKey() {
    return getScopedProfileKey();
}

function getCharacterLockProfileKey() {
    return getScopedProfileKey();
}

function getSavedDraftProfileKey() {
    return getScopedProfileKey();
}

function getScopedProfileKey() {
    return buildScopedProfileKey(SillyTavern.getContext());
}
