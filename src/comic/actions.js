import { COMIC_PAGE_SELECTOR } from '../core/constants.js';

export function createComicActions(dependencies) {
    const {
        state,
        getChat,
        openComicLightbox,
        canOpenIllustration,
        openIllustration,
        regeneratePanel,
        regeneratePreviewPanel,
    } = dependencies;

    const boundActions = new WeakSet();

    function bindComicActions(root, chat) {
        if (!root) return;
        if (root.matches?.('#chat .mes[mesid]')) bindIllustrationButton(root, chat);
        else root.querySelectorAll('.mes[mesid]').forEach(row => bindIllustrationButton(row, chat));
        const chatMessages = new Set();
        getComicPages(root).forEach(page => {
            page.classList.add('bbcf-comic-page');
            page.style.position = 'relative';
            const chatMessage = page.closest('#chat .mes');
            if (chatMessage) {
                chatMessages.add(chatMessage);
                return;
            }
            if (page.querySelector('.bbcf-comic-zoom')) return;
            page.appendChild(createComicZoomButton(() => openComicLightbox(page)));
        });
        chatMessages.forEach(bindChatComicMessageButton);
        root.querySelectorAll('[data-bbcf-regen]').forEach(button => {
            if (button.dataset.bbcfBound === '1') return;
            button.dataset.bbcfBound = '1';
            button.addEventListener('click', async event => {
                event.preventDefault();
                event.stopPropagation();
                const forgeRoot = state.modal?.isConnected && state.modal.contains(button) ? state.modal : null;
                const preview = forgeRoot?.querySelector('#bbcf-preview-content');
                if (preview?.contains(button)) {
                    const panelNumber = Number(button.closest('.bbcf-panel')?.getAttribute('data-bbcf-panel'));
                    if (panelNumber) {
                        await regeneratePreviewPanel(forgeRoot, panelNumber, button);
                        return;
                    }
                }
                regeneratePanel(button);
            });
        });
    }

    function createComicZoomButton(onOpen) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bbcf-comic-action bbcf-comic-zoom';
        button.title = 'Увеличить изображение';
        button.setAttribute('aria-label', button.title);
        button.innerHTML = '<svg class="bbcf-comic-zoom-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="5.5"></circle><path d="M15 15l5 5"></path><path d="M10.5 7.5v6"></path><path d="M7.5 10.5h6"></path></svg>';
        bindTouchSafeAction(button, onOpen);
        return button;
    }

    function bindIllustrationButton(message, chat) {
        const actions = message.querySelector('.mes_buttons');
        if (!actions) return;
        const existing = actions.querySelector('.bbcf-illustrate');
        const getId = () => Number(message.getAttribute('mesid') || NaN);
        if (!canOpenIllustration(getId(), chat)) {
            existing?.remove();
            return;
        }
        if (existing && boundActions.has(existing)) return;
        existing?.remove();
        const button = document.createElement('button');
        boundActions.add(button);
        button.type = 'button';
        button.className = 'mes_button bbcf-illustrate fa-solid fa-image';
        button.title = 'Создать иллюстрацию в Comic Forge';
        button.setAttribute('aria-label', button.title);
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            openIllustration(getId(), button);
        });
        const extra = actions.querySelector('.extraMesButtons');
        if (extra) extra.after(button);
        else actions.appendChild(button);
    }

    function bindChatComicMessageButton(chatMessage) {
        const actions = chatMessage.querySelector('.mes_buttons');
        if (!actions || actions.querySelector('.bbcf-message-comic-zoom')) return;
        const button = document.createElement('div');
        boundActions.add(button);
        button.className = 'mes_button bbcf-message-comic-zoom';
        button.title = 'Увеличить изображение';
        button.setAttribute('aria-label', button.title);
        button.setAttribute('role', 'button');
        button.tabIndex = 0;
        button.innerHTML = '<svg class="bbcf-message-comic-zoom-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.5" cy="10.5" r="5.5"></circle><path d="M15 15l5 5"></path><path d="M10.5 7.5v6"></path><path d="M7.5 10.5h6"></path></svg>';
        const open = event => {
            event.preventDefault();
            event.stopPropagation();
            const pages = getComicPages(chatMessage);
            if (pages.length) openComicLightbox(pages[0], pages);
        };
        bindTouchSafeAction(button, open);
        button.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            open(event);
        });
        const extraButtons = actions.querySelector('.extraMesButtons');
        if (extraButtons?.nextSibling) {
            actions.insertBefore(button, extraButtons.nextSibling);
        } else {
            actions.appendChild(button);
        }
    }

    function bindTouchSafeAction(element, handler) {
        if (!element || typeof handler !== 'function') return;
        let suppressClickUntil = 0;
        const activate = event => {
            event.preventDefault();
            event.stopPropagation();
            suppressClickUntil = Date.now() + 450;
            handler(event);
        };

        element.addEventListener('pointerdown', event => {
            if (event.pointerType !== 'mouse') event.stopPropagation();
        }, { passive: true });
        element.addEventListener('touchstart', event => {
            event.stopPropagation();
        }, { passive: true });
        element.addEventListener('pointerup', event => {
            if (event.pointerType === 'mouse') return;
            if (Date.now() < suppressClickUntil) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            activate(event);
        });
        element.addEventListener('touchend', event => {
            if (Date.now() < suppressClickUntil) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            activate(event);
        }, { passive: false });
        element.addEventListener('click', event => {
            if (Date.now() < suppressClickUntil) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            activate(event);
        });
    }

    function getComicPages(root) {
        const pages = [];
        if (root.matches?.(COMIC_PAGE_SELECTOR)) pages.push(root);
        root.querySelectorAll?.(COMIC_PAGE_SELECTOR).forEach(page => pages.push(page));
        return pages;
    }

    const pendingRows = new Set();
    let refreshAll = false;
    let scheduled = false;

    function scheduleComicActionRefresh(row = null) {
        if (row === null) refreshAll = true;
        else if (!refreshAll) pendingRows.add(row);
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(refreshChatActions);
    }

    function refreshChatActions() {
        scheduled = false;
        const container = document.getElementById('chat');
        const rows = new Set();
        if (container && refreshAll) rows.add(container);
        else if (container) {
            for (const item of pendingRows) {
                const row = typeof item === 'number' ? container.querySelector(`.mes[mesid="${item}"]`) : item;
                if (row && container.contains(row)) rows.add(row);
            }
        }
        pendingRows.clear();
        refreshAll = false;
        if (!rows.size) return;
        const chat = getChat();
        for (const row of rows) {
            cleanupRenderedComics(row);
            bindComicActions(row, chat);
        }
    }

    function cleanupRenderedComics(root) {
        if (!root) return;
        root.querySelectorAll('.bbcf-comic-title span, .custom-bbcf-comic-title span').forEach(span => {
            const text = span.textContent?.trim() || '';
            if (/^(?:single image|\d+\s+panels?)$/i.test(text)) span.remove();
        });
        root.querySelectorAll('.bbcf-panel-action').forEach(button => button.remove());
        root.querySelectorAll('.bbcf-comic-action').forEach(button => button.remove());
        root.querySelectorAll('.bbcf-message-comic-zoom').forEach(button => {
            if (!boundActions.has(button) || !button.closest('.mes')?.querySelector(COMIC_PAGE_SELECTOR)) button.remove();
        });
        root.querySelectorAll('.bbcf-panel:not(.bbcf-panel-error)[data-bbcf-instruction], .custom-bbcf-panel:not(.custom-bbcf-panel-error)[data-bbcf-instruction]').forEach(panel => {
            panel.removeAttribute('data-bbcf-instruction');
        });
    }

    function installChatObserver() {
        const chat = document.getElementById('chat');
        if (!chat || state.observedChat === chat) return;
        state.observer?.disconnect();
        state.observedChat = chat;
        state.observer = new MutationObserver(mutations => {
            for (const mutation of mutations) {
                if (mutation.type === 'attributes') {
                    if (mutation.target.matches('.mes[mesid]')) scheduleComicActionRefresh(mutation.target);
                    else if (mutation.target.matches('.mes')) mutation.target.querySelector('.bbcf-illustrate')?.remove();
                    continue;
                }
                if (mutation.target.closest('.mes_text')) {
                    const row = mutation.target.closest('.mes[mesid]');
                    if (row) scheduleComicActionRefresh(row);
                    continue;
                }
                for (const node of mutation.addedNodes) {
                    if (node.nodeType !== 1 || boundActions.has(node)) continue;
                    const row = node.closest('.mes[mesid]');
                    if (row) scheduleComicActionRefresh(row);
                    else node.querySelectorAll('.mes[mesid]').forEach(scheduleComicActionRefresh);
                }
            }
        });
        state.observer.observe(chat, { childList: true, subtree: true, attributeFilter: ['mesid'] });
    }

    return {
        bindComicActions,
        cleanupRenderedComics,
        installChatObserver,
        scheduleComicActionRefresh,
    };
}
