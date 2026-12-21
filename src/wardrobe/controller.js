// Keeps wardrobe and reference-file UI behavior behind one controller while generation consumes selectors only.
import { SETTINGS_ID } from '../core/constants.js';
import { makeId } from '../core/id.js';
import {
    fetchUrlAsDataUrl,
    getImageFileFromPasteEvent,
    readClipboardImageFile,
    readFileAsDataUrl,
} from '../images/browser.js';
import { uploadReferenceImage } from '../images/storage.js';
import { getKnownModelsForProvider } from '../providers/models.js';
import {
    geminiApiHeaders,
    imageApiHeaders,
    normalizeGeminiGenerateUrl,
    normalizeOpenAiBase,
} from '../providers/request.js';
import { parseImageDataUrl } from '../providers/responses.js';
import { escapeHtml } from '../ui/html.js';
import { openReferenceEditor } from './reference-editor.js';
import { activateDialog } from '../ui/dialog-focus.js';
import {
    REFERENCE_SLOTS,
    WARDROBE_CATEGORIES,
    WARDROBE_CATEGORY_ORDER,
    WARDROBE_TARGETS,
} from './config.js';
import {
    normalizeReferences,
    normalizeStyleReferences,
    normalizeWardrobeAssignment,
    normalizeWardrobeItems,
} from './normalizers.js';
import {
    findWardrobeItem,
    getAllowedWardrobeCategories,
    getFilteredWardrobeItems,
    getWardrobeTagsForOwner,
} from './selectors.js';
import { buildWardrobeSummaryHtml, renderWardrobeModalHtml, renderWardrobeShellHtml } from './view.js';

export function createWardrobeController(dependencies) {
    const {
        createSettingsUi,
        fetchJson,
        getContext,
        getReferenceProfileKey,
        getSettings,
        notifyError,
        notifyInfo,
        notifySuccess,
        notifyWarning,
        onWardrobeClose,
        refreshSettingsDashboard,
        persistWardrobeAssignments,
        saveSettings,
        saveSettingsImmediately,
        state,
    } = dependencies;

    function openReferences(event) {
        if (state.referenceModal?.isConnected) return;
        const settings = getSettings();
        state.referenceModal = openReferenceEditor({
            trigger: event.currentTarget, settings, signal: state.chatController.signal,
            getReferenceProfileKey, saveReferenceImageToFile, syncReferenceCard, notifyError,
            onClose: () => { state.referenceModal = null; },
            apply(changes) {
                for (const [id, patch] of changes) {
                    if ('path' in patch) uploads.delete(id);
                    updateReference(id, patch, { batch: true });
                }
                saveSettings();
                refreshSettingsDashboard();
                state.modal?.artEditor?.refreshReferences();
                onWardrobeClose();
            },
        });
    }

    function openWardrobeModal(event) {
        if (state.wardrobeModal?.isConnected) return;
        const root = document.createElement('div');
        root.className = 'bbcf-wardrobe-modal-root';
        root.innerHTML = renderWardrobeShellHtml();
        document.body.appendChild(root);
        state.wardrobeModal = root;
        root.querySelectorAll('[data-bbcf-wardrobe-close]').forEach(node => node.addEventListener('click', closeWardrobeModal));
        renderWardrobeModal();
        activateDialog(root, {
            initial: '.bbcf-modal-close', trigger: event?.currentTarget, close: closeWardrobeModal,
            covered: () => Boolean(state.lightboxPopup),
        });
    }

    let descriptionController;
    function closeWardrobeModal() {
        descriptionController?.abort();
        const root = state.wardrobeModal;
        root?.remove();
        state.wardrobeModal = null;
        state.wardrobeEditingId = null;
        refreshWardrobeSummary();
        onWardrobeClose?.();
        root?.releaseFocus?.();
    }

    function renderWardrobeModal() {
        descriptionController?.abort();
        const root = state.wardrobeModal;
        const body = root?.querySelector('.bbcf-wardrobe-modal-body');
        if (!body) return;
        const settings = getSettings();
        if (!REFERENCE_SLOTS.some(owner => owner.id === state.wardrobeOwner)) state.wardrobeOwner = 'char';
        const owner = REFERENCE_SLOTS.find(slot => slot.id === state.wardrobeOwner) || REFERENCE_SLOTS[0];
        const assignment = settings.wardrobeAssignments[owner.id] || normalizeWardrobeAssignment();
        const allowedCategories = getAllowedWardrobeCategories(assignment.mode);
        if (state.wardrobeCategory !== 'all' && !allowedCategories.includes(state.wardrobeCategory)) {
            state.wardrobeCategory = 'all';
        }
        const visibleItems = getFilteredWardrobeItems(settings, owner.id, state.wardrobeCategory, state.wardrobeTag);
        const tags = getWardrobeTagsForOwner(settings, owner.id);
        if (state.wardrobeTag !== 'all' && !tags.includes(state.wardrobeTag)) state.wardrobeTag = 'all';
        body.innerHTML = renderWardrobeModalHtml({
            settings,
            owner,
            assignment,
            category: state.wardrobeCategory,
            tag: state.wardrobeTag,
            tags,
            editingId: state.wardrobeEditingId,
            visibleItems,
            showSlots: body.querySelector('.bbcf-equipped')?.open ?? !globalThis.matchMedia?.('(max-width: 860px)').matches,
        });
        bindWardrobeModalEvents(body);
        if (state.wardrobeEditingId) body.querySelector('#bbcf-wardrobe-editor-name')?.focus?.();
    }

    // A clear or a newer selection invalidates the previous upload for the slot.
    const uploads = new Map();
    function beginUpload(id) {
        const shared = normalizeStyleReferences(getSettings().styleReferences).some(item => item.id === id);
        const scope = getReferenceProfileKey();
        const session = state?.chatController?.signal;
        const token = Symbol(id);
        uploads.set(id, token);
        return () => uploads.get(id) === token && (shared || (!session?.aborted && scope === getReferenceProfileKey()));
    }

    function bindReferenceSettings(root) {
        root.querySelectorAll('.bbcf-ref-card').forEach(card => {
            bindReferenceImageFallbacks(card);
            const id = card.getAttribute('data-bbcf-ref');
            if (!id) return;
            const fileInput = card.querySelector('.bbcf-ref-file');
            card.querySelector('.bbcf-ref-upload')?.addEventListener('click', () => fileInput?.click());
            card.querySelector('.bbcf-ref-paste')?.addEventListener('click', async event => {
                await pasteReferenceImageFromClipboard(id, card, event.currentTarget);
            });
            card.addEventListener('paste', async event => {
                const file = getImageFileFromPasteEvent(event);
                if (!file) return;
                event.preventDefault();
                try {
                    await saveReferenceImageFile(file, id, card);
                } catch (error) {
                    console.error('[BB Comic Forge] reference paste failed', error);
                    notifyError(error?.message || String(error));
                }
            });
            fileInput?.addEventListener('change', async () => {
                const file = fileInput.files?.[0];
                if (!file) return;
                try {
                    await saveReferenceImageFile(file, id, card);
                } catch (error) {
                    console.error('[BB Comic Forge] reference upload failed', error);
                    notifyError(error?.message || String(error));
                } finally {
                    fileInput.value = '';
                }
            });
            card.querySelector('.bbcf-ref-clear')?.addEventListener('click', () => {
                uploads.delete(id);
                const ref = updateReference(id, { path: '' }, { immediate: true });
                syncReferenceCard(card, ref);
                notifyInfo('Референс очищен.');
            });
            card.querySelector('.bbcf-ref-enabled')?.addEventListener('change', event => {
                updateReference(id, { enabled: Boolean(event.target.checked) });
            });
            card.querySelector('.bbcf-ref-name')?.addEventListener('input', event => {
                updateReference(id, { name: String(event.target.value || '') });
            });
            card.querySelector('.bbcf-ref-description')?.addEventListener('input', event => {
                updateReference(id, { description: String(event.target.value || '') });
            });
        });
    }

    async function pasteReferenceImageFromClipboard(id, card, button = null) {
        try {
            await withBusyButton(button, '<i class="fa-solid fa-spinner fa-spin"></i><span>Вставляю...</span>', async () => {
                const current = beginUpload(id);
                const file = await readClipboardImageFile();
                if (current()) await saveReferenceImageFile(file, id, card, current);
            });
        } catch (error) {
            console.error('[BB Comic Forge] reference paste failed', error);
            notifyError(error?.message || String(error));
        }
    }

    async function saveReferenceImageFile(file, id, card, current = beginUpload(id)) {
        const dataUrl = await readFileAsDataUrl(file);
        if (!current()) return;
        const path = await saveReferenceImageToFile(dataUrl, id);
        if (!current()) return;
        const ref = updateReference(id, { path }, { immediate: true });
        syncReferenceCard(card, ref);
        notifySuccess('Референс сохранён.');
        return path;
    }

    function syncReferenceCard(card, ref) {
        if (!card || !ref) return;
        const thumb = card.querySelector('.bbcf-ref-thumb');
        if (thumb) {
            thumb.classList.toggle('has-image', Boolean(ref.path));
            thumb.classList.remove('is-broken');
            thumb.removeAttribute('title');
            thumb.innerHTML = ref.path
                ? `<img src="${escapeHtml(ref.path)}" alt="${escapeHtml(ref.label)}" data-bbcf-ref-image>`
                : `<i class="fa-solid ${ref.kind === 'style' ? 'fa-palette' : 'fa-user'}"></i>`;
            bindReferenceImageFallbacks(card);
        }
        const name = card.querySelector('[data-bbcf-style-name]');
        if (name) name.textContent = ref.name || ref.label;
        const status = card.querySelector('[data-bbcf-style-status]');
        if (status) status.textContent = ref.path ? 'Изображение добавлено' : ref.description ? 'Текстовое описание' : 'Добавить изображение';
        const clearButton = card.querySelector('.bbcf-ref-clear');
        if (clearButton) clearButton.disabled = !ref.path;
    }

    function bindReferenceImageFallbacks(root) {
        root.querySelectorAll('[data-bbcf-ref-image]').forEach(image => {
            if (image.dataset.bbcfErrorBound) return;
            image.dataset.bbcfErrorBound = '1';
            image.addEventListener('error', () => showBrokenReferenceThumb(image), { once: true });
            if (image.complete && !image.naturalWidth) showBrokenReferenceThumb(image);
        });
    }

    function showBrokenReferenceThumb(image) {
        const thumb = image.closest('.bbcf-ref-thumb');
        if (!thumb) return;
        thumb.classList.remove('has-image');
        thumb.classList.add('is-broken');
        thumb.title = 'Файл референса не найден в хранилище SillyTavern.';
        thumb.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
    }

    function bindWardrobeRecoveryButtons(root) {
        root.querySelectorAll('[data-bbcf-wardrobe-recover]').forEach(button => {
            button.addEventListener('click', () => recoverWardrobeReferenceFiles(button));
        });
    }

    async function recoverWardrobeReferenceFiles(button = null) {
        try {
            await withBusyButton(button, '<i class="fa-solid fa-spinner fa-spin"></i><span>Ищу...</span>', async () => {
                const settings = getSettings();
                const storedPaths = await listStoredReferenceImagePaths();
                const knownPaths = getKnownStoredReferencePaths(settings);
                const orphanWardrobePaths = storedPaths
                    .map(normalizeStoredImagePath)
                    .filter(path => isWardrobeUploadPath(path) && !knownPaths.has(path));
                const imported = orphanWardrobePaths.map(path => buildRecoveredWardrobeItem(path));

                if (imported.length) {
                    settings.wardrobeItems = normalizeWardrobeItems([...imported, ...settings.wardrobeItems]);
                    await saveSettingsImmediately();
                    refreshWardrobeSummary();
                    if (state.wardrobeModal?.isConnected) renderWardrobeModal();
                    notifySuccess(`Восстановлено вещей: ${imported.length}.`);
                } else {
                    notifyInfo('Новых гардеробных картинок не найдено.');
                }

                const brokenPaths = getBrokenStoredReferencePaths(settings, storedPaths);
                const brokenWardrobePaths = getBrokenWardrobeReferencePaths(settings, storedPaths);
                if (brokenPaths.length) {
                    console.warn('[BB Comic Forge] stored reference paths point to missing files', brokenPaths);
                }
                if (brokenWardrobePaths.length) {
                    notifyWarning(`В гардеробе есть битые ссылки на файлы: ${brokenWardrobePaths.length}. Их можно вернуть только из бэкапа user/images.`);
                }
            });
        } catch (error) {
            console.error('[BB Comic Forge] wardrobe recovery failed', error);
            notifyError(error?.message || String(error));
        }
    }

    async function listStoredReferenceImagePaths() {
        const context = getContext();
        const response = await fetch('/api/images/list', {
            method: 'POST',
            headers: context.getRequestHeaders(),
            body: JSON.stringify({
                folder: 'bbcf_refs',
                sortField: 'date',
                sortOrder: 'desc',
            }),
        });
        if (!response.ok) throw new Error(`Не удалось получить список референсов. HTTP ${response.status}.`);
        const files = await response.json().catch(() => { throw new Error('Некорректный список референсов.'); });
        return (Array.isArray(files) ? files : [])
            .map(file => normalizeStoredImagePath(`/user/images/bbcf_refs/${file}`))
            .filter(isBbcfReferencePath);
    }

    function getKnownStoredReferencePaths(settings = getSettings()) {
        const paths = new Set();
        const addPath = value => {
            const path = normalizeStoredImagePath(value);
            if (path) paths.add(path);
        };
        normalizeReferences(settings.references).forEach(ref => addPath(ref.path));
        normalizeStyleReferences(settings.styleReferences).forEach(ref => addPath(ref.path));
        Object.values(settings.referenceProfiles || {}).forEach(profile => {
            normalizeReferences(profile).forEach(ref => addPath(ref.path));
        });
        normalizeWardrobeItems(settings.wardrobeItems).forEach(item => addPath(item.path));
        return paths;
    }

    function getBrokenStoredReferencePaths(settings, storedPaths) {
        const available = new Set(storedPaths.map(normalizeStoredImagePath));
        return [...getKnownStoredReferencePaths(settings)]
            .filter(path => isBbcfReferencePath(path) && !available.has(path));
    }

    function getBrokenWardrobeReferencePaths(settings, storedPaths) {
        const available = new Set(storedPaths.map(normalizeStoredImagePath));
        return normalizeWardrobeItems(settings.wardrobeItems)
            .map(item => normalizeStoredImagePath(item.path))
            .filter(path => isBbcfReferencePath(path) && !available.has(path));
    }

    function buildRecoveredWardrobeItem(path) {
        const createdAt = parseBbcfUploadTimestamp(path) || Date.now();
        const date = new Date(createdAt);
        const label = Number.isFinite(date.getTime())
            ? date.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })
            : '';
        return {
            id: makeId('wardrobe-item'),
            name: label ? `Восстановленный образ ${label}` : 'Восстановленный образ',
            description: '',
            path,
            category: 'full',
            target: 'all',
            tags: ['восстановлено'],
            favorite: false,
            createdAt,
        };
    }

    function parseBbcfUploadTimestamp(path) {
        const fileName = String(path || '').split('/').pop() || '';
        const match = fileName.match(/bbcf_ref_[a-z0-9_]+_(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z/i);
        if (!match) return 0;
        const timestamp = Date.parse(`${match[1]}:${match[2]}:${match[3]}.${match[4]}Z`);
        return Number.isFinite(timestamp) ? timestamp : 0;
    }

    function normalizeStoredImagePath(path) {
        const normalized = String(path || '').trim().replace(/\\/g, '/');
        if (!normalized) return '';
        return normalized.startsWith('/') ? normalized : `/${normalized}`;
    }

    function isBbcfReferencePath(path) {
        return /^\/user\/images\/bbcf_refs\/[^/]+$/i.test(normalizeStoredImagePath(path));
    }

    function isWardrobeUploadPath(path) {
        return /^\/user\/images\/bbcf_refs\/bbcf_ref_wardrobe_item_/i.test(normalizeStoredImagePath(path));
    }

    function bindWardrobeModalEvents(root) {
        bindWardrobeRecoveryButtons(root);
        const selectOwner = id => {
            state.wardrobeOwner = id || 'char';
            state.wardrobeEditingId = null;
            state.wardrobeTag = 'all';
            renderWardrobeModal();
        };
        root.querySelector('.bbcf-wardrobe-owner-select')?.addEventListener('change', event => selectOwner(event.target.value));
        root.querySelectorAll('[data-bbcf-wardrobe-owner]').forEach(button => {
            button.addEventListener('click', () => selectOwner(button.dataset.bbcfWardrobeOwner));
        });
        root.querySelectorAll('[data-bbcf-wardrobe-mode]').forEach(button => {
            button.addEventListener('click', () => {
                const settings = getSettings();
                const assignment = settings.wardrobeAssignments[state.wardrobeOwner] || normalizeWardrobeAssignment();
                assignment.mode = button.getAttribute('data-bbcf-wardrobe-mode') === 'parts' ? 'parts' : 'full';
                if (assignment.mode === 'full') {
                    assignment.top = '';
                    assignment.bottom = '';
                    assignment.shoes = '';
                } else {
                    assignment.full = '';
                }
                settings.wardrobeAssignments[state.wardrobeOwner] = assignment;
                if (state.wardrobeCategory !== 'all' && !getAllowedWardrobeCategories(assignment.mode).includes(state.wardrobeCategory)) {
                    state.wardrobeCategory = 'all';
                }
                state.wardrobeTag = 'all';
                persistWardrobeAssignments(settings);
                saveSettings();
                renderWardrobeModal();
            });
        });
        root.querySelectorAll('[data-bbcf-wardrobe-category]').forEach(button => {
            button.addEventListener('click', () => {
                state.wardrobeCategory = button.getAttribute('data-bbcf-wardrobe-category') || 'all';
                state.wardrobeTag = 'all';
                renderWardrobeModal();
            });
        });
        root.querySelectorAll('[data-bbcf-wardrobe-tag]').forEach(button => {
            button.addEventListener('click', () => {
                state.wardrobeTag = button.getAttribute('data-bbcf-wardrobe-tag') || 'all';
                renderWardrobeModal();
            });
        });
        root.querySelector('#bbcf-wardrobe-new')?.addEventListener('click', () => {
            state.wardrobeEditingId = 'new';
            renderWardrobeModal();
        });
        root.querySelectorAll('[data-bbcf-wardrobe-equip]').forEach(button => {
            button.addEventListener('click', () => {
                equipWardrobeItem(button.getAttribute('data-bbcf-wardrobe-equip'));
                renderWardrobeModal();
            });
        });
        root.querySelectorAll('[data-bbcf-wardrobe-clear]').forEach(button => {
            button.addEventListener('click', () => {
                clearWardrobeSlot(button.getAttribute('data-bbcf-wardrobe-clear'));
                renderWardrobeModal();
            });
        });
        root.querySelectorAll('[data-bbcf-wardrobe-edit]').forEach(button => {
            button.addEventListener('click', () => {
                state.wardrobeEditingId = button.getAttribute('data-bbcf-wardrobe-edit');
                renderWardrobeModal();
            });
        });
        root.querySelectorAll('[data-bbcf-wardrobe-delete]').forEach(button => {
            button.addEventListener('click', () => {
                deleteWardrobeItem(button.getAttribute('data-bbcf-wardrobe-delete'));
                renderWardrobeModal();
            });
        });
        bindWardrobeEditor(root);
    }

    function bindWardrobeEditor(root) {
        const form = root.querySelector('#bbcf-wardrobe-editor');
        if (!form) return;
        const fileInput = form.querySelector('#bbcf-wardrobe-editor-file');
        const submit = form.querySelector('[type="submit"]');
        const describe = form.querySelector('#bbcf-wardrobe-editor-describe');
        const pathInput = form.querySelector('#bbcf-wardrobe-editor-path');
        const editingId = state.wardrobeEditingId;
        let selection = 0;
        let describing = false;

        // A new form is a new editing session, even when reopening the same item.
        async function selectImage(file) {
            descriptionController?.abort();
            const request = ++selection;
            const current = () => form.isConnected && state.wardrobeEditingId === editingId && selection === request;
            submit.disabled = true;
            describe.disabled = true;
            form.setAttribute('aria-busy', 'true');
            try {
                const image = file ?? await readClipboardImageFile();
                if (!current()) return;
                const dataUrl = await readFileAsDataUrl(image);
                if (!current()) return;
                const path = await saveReferenceImageToFile(dataUrl, 'wardrobe_item');
                if (!current()) return;
                const preview = form.querySelector('.bbcf-wardrobe-editor-preview');
                const thumbnail = document.createElement('img');
                thumbnail.alt = '';
                thumbnail.src = path;
                preview.querySelector('img, i.fa-camera').replaceWith(thumbnail);
                preview.classList.add('has-image');
                pathInput.value = path;
            } catch (error) {
                if (current()) notifyError(error?.message || 'Не удалось загрузить фото вещи.');
            } finally {
                if (current()) {
                    submit.disabled = false;
                    describe.disabled = describing || !pathInput.value;
                    form.removeAttribute('aria-busy');
                }
            }
        }

        form.querySelector('#bbcf-wardrobe-editor-upload').addEventListener('click', () => fileInput.click());
        form.querySelector('#bbcf-wardrobe-editor-paste').addEventListener('click', event =>
            withBusyButton(event.currentTarget, '<i class="fa-solid fa-spinner fa-spin"></i><span>Вставляю...</span>', () => selectImage()));
        form.addEventListener('paste', event => {
            const file = getImageFileFromPasteEvent(event);
            if (!file) return;
            event.preventDefault();
            return selectImage(file);
        });
        fileInput.addEventListener('change', () => {
            const file = fileInput.files?.[0];
            fileInput.value = '';
            if (file) return selectImage(file);
        });
        form.querySelector('#bbcf-wardrobe-editor-cancel').addEventListener('click', () => {
            state.wardrobeEditingId = null;
            renderWardrobeModal();
        });
        const categoryInput = form.querySelector('#bbcf-wardrobe-editor-category');
        categoryInput.addEventListener('change', () => descriptionController?.abort());
        describe.addEventListener('click', async () => {
            const controller = new AbortController();
            descriptionController = controller;
            const { apiType, model, endpoint, apiKey, activeImageConnectionProfileId } = getSettings();
            const profile = { apiType, model, endpoint, apiKey, activeImageConnectionProfileId };
            const path = pathInput.value;
            const request = selection;
            const textarea = form.querySelector('#bbcf-wardrobe-editor-description');
            const originalText = textarea.value;
            const category = form.querySelector('#bbcf-wardrobe-editor-category').value || 'full';
            const current = () => {
                if (controller.signal.aborted || !form.isConnected || selection !== request
                    || categoryInput.value !== category || pathInput.value !== path || state.wardrobeEditingId !== editingId) return false;
                const settings = getSettings();
                return Object.keys(profile).every(key => profile[key] === settings[key]);
            };
            describing = true;
            try {
                const description = await withBusyButton(describe, '<i class="fa-solid fa-spinner fa-spin"></i><span>Описываю</span>',
                    () => describeWardrobeImage(path, category, profile, current, controller.signal));
                if (current() && textarea.value === originalText) {
                    textarea.value = description;
                    notifySuccess('Описание готово.');
                }
            } catch (error) {
                if (current()) notifyError(error?.message || String(error));
            } finally {
                if (descriptionController === controller) descriptionController = null;
                describing = false;
                describe.disabled = submit.disabled || !pathInput.value;
            }
        });
        form.addEventListener('submit', event => {
            event.preventDefault();
            if (submit.disabled || !form.isConnected || state.wardrobeEditingId !== editingId) return;
            saveWardrobeEditor(form);
            renderWardrobeModal();
        });
    }

    function updateReference(id, patch, options = {}) {
        const settings = getSettings();
        const style = normalizeStyleReferences(settings.styleReferences).some(item => item.id === id);
        if (style) settings.styleReferences = normalizeStyleReferences(settings.styleReferences);
        const ref = (style ? settings.styleReferences : settings.references).find(item => item.id === id);
        if (!ref) return null;
        Object.assign(ref, patch);
        if (!style) settings.referenceProfiles[getReferenceProfileKey()] = structuredClone(settings.references);
        if (style || options.batch) document.querySelectorAll(`[data-bbcf-ref="${id}"]`).forEach(card => {
            syncReferenceCard(card, ref);
            const enabled = card.querySelector('.bbcf-ref-enabled');
            if (enabled) enabled.checked = ref.enabled;
            for (const field of ['name', 'description']) {
                const input = card.querySelector(`.bbcf-ref-${field}`);
                if (input && input.value !== ref[field]) input.value = ref[field];
            }
        });
        if (options.batch) return ref;
        if (options.immediate) void saveSettingsImmediately();
        else saveSettings();
        return ref;
    }

    function saveWardrobeEditor(form) {
        const settings = getSettings();
        const isNew = state.wardrobeEditingId === 'new';
        const id = isNew ? makeId('wardrobe-item') : state.wardrobeEditingId;
        const name = String(form.querySelector('#bbcf-wardrobe-editor-name')?.value || '').trim() || 'Новый образ';
        const item = {
            id,
            name,
            description: String(form.querySelector('#bbcf-wardrobe-editor-description')?.value || '').trim(),
            path: String(form.querySelector('#bbcf-wardrobe-editor-path')?.value || '').trim(),
            category: form.querySelector('#bbcf-wardrobe-editor-category')?.value || 'full',
            target: form.querySelector('#bbcf-wardrobe-editor-target')?.value || 'all',
            tags: String(form.querySelector('#bbcf-wardrobe-editor-tags')?.value || '').split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 8),
            favorite: false,
            createdAt: Date.now(),
        };
        if (!WARDROBE_CATEGORIES[item.category]) item.category = 'full';
        if (!WARDROBE_TARGETS[item.target]) item.target = 'all';
        const index = settings.wardrobeItems.findIndex(entry => entry.id === id);
        if (index >= 0) {
            item.favorite = Boolean(settings.wardrobeItems[index].favorite);
            item.createdAt = settings.wardrobeItems[index].createdAt || item.createdAt;
            settings.wardrobeItems[index] = item;
        } else {
            settings.wardrobeItems.unshift(item);
        }
        state.wardrobeEditingId = null;
        void saveSettingsImmediately();
        refreshWardrobeSummary();
    }

    function equipWardrobeItem(id) {
        const settings = getSettings();
        const item = findWardrobeItem(settings, id);
        if (!item) return;
        const assignment = settings.wardrobeAssignments[state.wardrobeOwner] || normalizeWardrobeAssignment();
        if (['top', 'bottom', 'shoes'].includes(item.category)) {
            assignment.mode = 'parts';
            assignment.full = '';
        }
        if (item.category === 'full') {
            assignment.mode = 'full';
            assignment.top = '';
            assignment.bottom = '';
            assignment.shoes = '';
        }
        assignment[item.category] = assignment[item.category] === item.id ? '' : item.id;
        settings.wardrobeAssignments[state.wardrobeOwner] = assignment;
        persistWardrobeAssignments(settings);
        saveSettings();
        refreshWardrobeSummary();
    }

    function clearWardrobeSlot(category) {
        const settings = getSettings();
        const assignment = settings.wardrobeAssignments[state.wardrobeOwner] || normalizeWardrobeAssignment();
        if (WARDROBE_CATEGORIES[category]) {
            assignment[category] = '';
            settings.wardrobeAssignments[state.wardrobeOwner] = assignment;
            persistWardrobeAssignments(settings);
            saveSettings();
            refreshWardrobeSummary();
        }
    }

    function deleteWardrobeItem(id) {
        if (!id) return;
        const settings = getSettings();
        const item = findWardrobeItem(settings, id);
        if (!item) return;
        if (!confirm(`Удалить «${item.name}» из гардероба?`)) return;
        settings.wardrobeItems = settings.wardrobeItems.filter(entry => entry.id !== id);
        for (const assignment of Object.values(settings.wardrobeAssignments)) {
            for (const category of WARDROBE_CATEGORY_ORDER) {
                if (assignment?.[category] === id) assignment[category] = '';
            }
        }
        for (const assignments of Object.values(settings.wardrobeProfiles || {})) {
            for (const assignment of Object.values(assignments || {})) {
                for (const category of WARDROBE_CATEGORY_ORDER) {
                    if (assignment?.[category] === id) assignment[category] = '';
                }
            }
        }
        persistWardrobeAssignments(settings);
        saveSettings();
        refreshWardrobeSummary();
    }

    async function describeWardrobeImage(path, category, settings, current, signal) {
        if (!settings.apiKey) throw new Error('Для описания нужен API key.');
        const model = settings.model || getKnownModelsForProvider(settings.apiType)[0];
        if (!model && settings.apiType !== 'naistera') throw new Error('Выбери модель для описания.');
        const dataUrl = await fetchUrlAsDataUrl(path, signal);
        if (!current()) return;
        const parsed = parseImageDataUrl(dataUrl);
        const prompt = getWardrobeDescriptionPrompt(category);
        if (settings.apiType === 'gemini') {
            const endpoint = settings.endpoint || 'https://generativelanguage.googleapis.com';
            const result = await fetchJson(normalizeGeminiGenerateUrl(endpoint, model), {
                method: 'POST',
                signal,
                headers: geminiApiHeaders({ ...settings, endpoint }),
                body: JSON.stringify({
                    contents: [{
                        role: 'user',
                        parts: [
                            { inlineData: { mimeType: `image/${parsed.subtype}`, data: parsed.base64Data } },
                            { text: prompt },
                        ],
                    }],
                    generationConfig: { responseModalities: ['TEXT'], maxOutputTokens: 220 },
                }),
            });
            const text = (result?.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('\n').trim();
            return cleanWardrobeDescription(text);
        }
        if (settings.apiType === 'openai-chat') {
            if (!settings.endpoint) throw new Error('Для OpenAI chat укажи endpoint.');
            const result = await fetchJson(`${normalizeOpenAiBase(settings.endpoint)}/chat/completions`, {
                method: 'POST',
                signal,
                headers: imageApiHeaders(settings),
                body: JSON.stringify({
                    model,
                    messages: [{
                        role: 'user',
                        content: [
                            { type: 'text', text: prompt },
                            { type: 'image_url', image_url: { url: dataUrl } },
                        ],
                    }],
                    max_tokens: 220,
                    stream: false,
                }),
            });
            return cleanWardrobeDescription(result?.choices?.[0]?.message?.content || '');
        }
        throw new Error('Этот тип API не умеет описывать картинки. Используй Gemini или OpenAI chat.');
    }

    function getWardrobeDescriptionPrompt(category) {
        if (category === 'hair') {
            return 'Describe only the hairstyle in this image for an image generation prompt. Mention hair length, shape, styling, ornaments, and visible state. English only. Maximum 35 words. No preamble.';
        }
        if (category === 'accessories') {
            return 'Describe only the accessories in this image for an image generation prompt. Mention object type, material, color, placement, and style. English only. Maximum 45 words. No preamble.';
        }
        return 'Describe the visible outfit in this image for an image generation prompt. Mention garment names, fabric, fit, colors, details, accessories, and clothing condition. English only. Maximum 70 words. No preamble.';
    }

    function cleanWardrobeDescription(value) {
        const text = String(value || '')
            .replace(/^["'`\s]+|["'`\s]+$/g, '')
            .replace(/^(Here is|Here are|This image shows|The image shows|It shows|I see)\s*:?\s*/i, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!text) throw new Error('API не вернул описание.');
        return text.slice(0, 700);
    }

    function refreshWardrobeSummary() {
        if (state.editorKind === 'illustration') state.modal?.artEditor?.refreshReferences();
        const root = document.getElementById(SETTINGS_ID);
        const summary = root?.querySelector?.('.bbcf-wardrobe-summary');
        if (summary) summary.innerHTML = buildWardrobeSummaryHtml(getSettings());
        if (root) refreshSettingsDashboard?.(root);
    }

    function refreshSettingsUi() {
        if (state.editorKind === 'illustration') state.modal?.artEditor?.refreshReferences();
        document.getElementById(SETTINGS_ID)?.remove();
        createSettingsUi();
    }

    async function withBusyButton(button, busyHtml, task) {
        const previousHtml = button?.innerHTML;
        const previousDisabled = button?.disabled;
        if (button) {
            button.disabled = true;
            button.innerHTML = busyHtml;
        }
        try {
            return await task();
        } finally {
            if (button) {
                button.disabled = previousDisabled;
                button.innerHTML = previousHtml;
            }
        }
    }

    async function saveReferenceImageToFile(dataUrl, slotId) {
        return uploadReferenceImage(dataUrl, slotId, {
            getContext: () => getContext(),
        });
    }

    return {
        bindReferenceSettings,
        openReferences,
        bindWardrobeRecoveryButtons,
        openWardrobeModal,
        refreshSettingsUi,
        renderWardrobeModal,
    };
}
