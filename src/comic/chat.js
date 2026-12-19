import { MODULE_NAME } from '../core/constants.js';
import { extractImagePathsFromHtml, makeShareHtml } from './artifacts.js';

export function isCurrentInsertion(chat, insertion) {
    const { messageId, message, html } = insertion;
    return chat?.[messageId] === message && typeof message.mes === 'string' && message.mes.includes(html);
}

export function createComicChatGateway(dependencies) {
    const {
        state,
        captureOwner,
        addOneMessage,
        cleanupRenderedComics,
        eventSource,
        eventTypes,
        getContext,
        getCurrentCharacterName,
        getSettings,
        notifyError,
        notifyInfo,
        readDraftFromModal,
        rememberComic,
        renderComicHistory,
        scheduleComicActionRefresh,
        updateFloatingButton,
        updateMessageBlock,
        updateSendToChatButton,
    } = dependencies;

    async function insertComicIntoChat(html, mode, targetMessageId, onInserted) {
        const checkOwner = captureOwner();
        const context = getContext();
        if (!Array.isArray(context.chat)) throw new Error('Чат не открыт.');
        if (mode === 'append_last' && context.chat.length) {
            const messageId = Number.isInteger(targetMessageId) ? targetMessageId : findLastCharacterMessageId(context.chat);
            const message = context.chat[messageId];
            if (message && !message.is_user) {
                message.mes = `${String(message.mes || '').trim()}\n\n${html}`.trim();
                if (message.extra?.display_text) {
                    message.extra.display_text = `${String(message.extra.display_text || '').trim()}\n\n${html}`.trim();
                }
                onInserted(messageId, message);
                updateMessageBlock(messageId, message);
                cleanupRenderedComics(document.getElementById('chat') || document.body);
                await eventSource.emit(eventTypes.MESSAGE_UPDATED, messageId);
                checkOwner();
                return;
            }
        }
        const message = {
            name: getCurrentCharacterName() || 'Comic Forge',
            is_user: false,
            is_system: false,
            send_date: new Date().toISOString(),
            mes: html,
            extra: {
                from: MODULE_NAME,
            },
        };
        context.chat.push(message);
        const messageId = context.chat.length - 1;
        onInserted(messageId, message);
        await eventSource.emit(eventTypes.MESSAGE_RECEIVED, messageId);
        checkOwner();
        addOneMessage(message);
        cleanupRenderedComics(document.getElementById('chat') || document.body);
        await eventSource.emit(eventTypes.CHARACTER_MESSAGE_RENDERED, messageId);
        checkOwner();
    }

    function findLastCharacterMessageId(chat) {
        if (!Array.isArray(chat)) return -1;
        for (let index = chat.length - 1; index >= 0; index--) {
            const message = chat[index];
            if (message && !message.is_user) return index;
        }
        return chat.length - 1;
    }

    async function sendPendingComicToChat(root, { targetMessageId = null } = {}) {
        if (state.sending || state.generating) return;
        if (!state.pendingComic?.html) {
            notifyInfo('Сначала сгенерируй изображение в кузнице.');
            return;
        }
        const button = root.querySelector('#bbcf-send-to-chat');
        const previousHtml = button?.innerHTML;
        const pending = state.pendingComic;
        try {
            state.sending = true;
            if (button) {
                button.disabled = true;
                button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i><span>Сохраняю...</span>';
            }
            if (pending.insertion) {
                await saveInsertion(root, pending);
                return;
            }
            const previewHtml = root.querySelector('#bbcf-preview-content')?.innerHTML || pending.html;
            const html = makeShareHtml(previewHtml);
            if (!extractImagePathsFromHtml(html).length) {
                notifyInfo('Нет готовых изображений для отправки.');
                return;
            }
            const currentDraft = readDraftFromModal(root);
            const pendingDraft = pending.draft || {};
            const insertMode = currentDraft.insertMode || pendingDraft.insertMode || getSettings().insertMode;
            const historyDraft = pending.fromHistory
                ? { ...pendingDraft, generationMode: pendingDraft.generationMode || pendingDraft.mode, insertMode }
                : { ...pendingDraft, ...currentDraft, insertMode };
            const checkOwner = captureOwner();
            // Record the local insertion before host hooks can fail. Retry only the save.
            await insertComicIntoChat(html, insertMode, targetMessageId, (messageId, message) => {
                pending.html = html;
                pending.insertion = { messageId, message, html, checkOwner, historyDraft, recorded: false };
            });
            checkOwner();
            scheduleComicActionRefresh();
            await saveInsertion(root, pending);
        } catch (error) {
            if (error?.name === 'AbortError') return;
            notifyError(pending.insertion
                ? 'Изображение уже добавлено. Не удалось завершить сохранение. Повтори сохранение без повторной вставки.'
                : 'Не удалось добавить изображение в чат.');
        } finally {
            state.sending = false;
            if (button) {
                button.disabled = false;
                button.innerHTML = previousHtml;
            }
            updateSendToChatButton(root);
            updateFloatingButton();
        }
    }

    async function saveInsertion(root, pending) {
        const { checkOwner, messageId, html, historyDraft } = pending.insertion;
        checkOwner();
        const context = getContext();
        if (!isCurrentInsertion(context.chat, pending.insertion)) {
            notifyInfo('Сообщение изменилось. Повторное сохранение отменено.');
            return;
        }
        await saveCurrentChat(context);
        checkOwner();
        if (state.pendingComic !== pending || !isCurrentInsertion(getContext().chat, pending.insertion)) return;
        // SillyTavern resolves even on timeout. History tracks insertion, not disk persistence.
        if (!pending.insertion.recorded) {
            const record = rememberComic(historyDraft, html, { historyId: pending.historyId, messageId });
            pending.historyId = record.id;
            pending.insertion.recorded = true;
            renderComicHistory(root);
        }
        notifyInfo('Изображение в чате. SillyTavern получил запрос на сохранение, но не подтверждает запись.');
    }

    async function saveCurrentChat(context) {
        if (typeof context.saveChat !== 'function') throw new Error('Сохранение чата недоступно.');
        try {
            await context.saveChat();
        } catch {
            throw new Error('SillyTavern не смог сохранить чат.');
        }
    }

    async function replacePanelHtmlInChat(figure, oldOuterHtml) {
        const messageElement = figure.closest('.mes');
        const messageId = Number(messageElement?.getAttribute('mesid'));
        const context = getContext();
        const message = Number.isInteger(messageId) ? context.chat?.[messageId] : null;
        if (!message) return;
        const newOuterHtml = figure.outerHTML;
        const replace = value => {
            if (typeof value !== 'string') return value;
            const doc = new DOMParser().parseFromString(value, 'text/html');
            const panelNumber = figure.getAttribute('data-bbcf-panel');
            const target = panelNumber
                ? Array.from(doc.querySelectorAll('.bbcf-panel')).find(panel => panel.getAttribute('data-bbcf-panel') === panelNumber)
                : null;
            if (target) {
                target.outerHTML = newOuterHtml;
                return doc.body.innerHTML;
            }
            return oldOuterHtml ? value.split(oldOuterHtml).join(newOuterHtml) : value;
        };
        message.mes = replace(message.mes);
        if (message.extra?.display_text) message.extra.display_text = replace(message.extra.display_text);
        await saveCurrentChat(context);
    }

    return {
        replacePanelHtmlInChat,
        sendPendingComicToChat,
    };
}
