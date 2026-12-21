import { getImageFileFromPasteEvent, readClipboardImageFile, readFileAsDataUrl } from '../images/browser.js';
import { activateDialog } from '../ui/dialog-focus.js';
import { buildReferenceSettingsHtml } from './view.js';

// Keep edits local until every file is ready and the original editor still owns this chat.
export async function commitReferenceEdits(changes, current, upload, apply) {
    for (const [id, patch] of changes) {
        if (!current()) return false;
        if (patch.path?.startsWith('data:')) patch.path = await upload(patch.path, id);
    }
    if (!current()) return false;
    if (changes.size) apply(changes);
    return true;
}

export function openReferenceEditor({ trigger, settings, signal, getReferenceProfileKey,
    saveReferenceImageToFile, syncReferenceCard, notifyError, apply, onClose }) {
    const owner = getReferenceProfileKey();
    const groups = structuredClone([settings.references, settings.styleReferences]);
    const changes = new Map();
    const root = document.createElement('div');
    root.className = 'bbcf-wardrobe-modal-root bbcf-reference-editor';
    root.innerHTML = `<section class="bbcf-wardrobe-modal" role="dialog" aria-modal="true" aria-label="Референсы" tabindex="-1">
        <header><strong><i class="fa-solid fa-images"></i> Референсы</strong>
            <button type="button" class="menu_button" data-close aria-label="Отменить изменения"><i class="fa-solid fa-xmark"></i></button></header>
        <div class="bbcf-ref-tabs">
            <button class="menu_button" type="button"><i class="fa-solid fa-user"></i> Персонажи <span></span></button>
            <button class="menu_button" type="button"><i class="fa-solid fa-palette"></i> Рисовка <span></span></button>
        </div>
        ${groups.map((references, i) => `<div class="bbcf-ref-body" hidden>
            <small>${i ? 'Линии, цвет и свет. Примеры общие для всех чатов.' : 'Внешность персонажей в этом чате.'}</small>
            ${buildReferenceSettingsHtml({ references })}
        </div>`).join('')}
        <footer><span aria-live="polite"></span><button type="button" class="menu_button bbcf-primary" data-apply>Готово</button></footer>
    </section>`;
    const tabs = Array.from(root.querySelectorAll('.bbcf-ref-tabs button'));
    const panels = root.querySelectorAll('.bbcf-ref-body');
    const done = root.querySelector('[data-apply]');
    const dialog = root.querySelector('section');
    let saving = false;
    let reading = 0;
    const current = () => root.isConnected && !signal.aborted && getReferenceProfileKey() === owner;
    function close() {
        onClose();
        root.remove();
        root.releaseFocus?.();
    }
    root.closeEditor = close;
    root.querySelector('[data-close]').onclick = close;
    function refresh() {
        const counts = groups.map(group => group.filter(ref => ref.enabled && ref.path).length);
        tabs.forEach((tab, i) => { tab.querySelector('span').textContent = counts[i]; });
        root.querySelector('footer span').textContent = 'Выбрано изображений · ' + (counts[0] + counts[1]);
        done.disabled = reading > 0 || saving;
    }
    tabs.forEach((tab, index) => {
        tab.onclick = () => tabs.forEach((button, i) => {
            button.setAttribute('aria-pressed', String(i === index));
            panels[i].hidden = i !== index;
        });
        panels[index].querySelectorAll('.bbcf-ref-card').forEach((card, j) => {
            const ref = groups[index][j];
            let revision = 0;
            function change(patch) {
                Object.assign(ref, patch);
                changes.set(ref.id, { ...changes.get(ref.id), ...patch });
                if ('path' in patch) syncReferenceCard(card, ref);
                card.querySelector('.bbcf-ref-enabled').checked = ref.enabled;
                refresh();
            }
            async function preview(file) {
                const request = ++revision;
                reading++;
                refresh();
                try {
                    const data = await readFileAsDataUrl(await file);
                    if (current() && request === revision) change({ path: data, enabled: true });
                } catch {
                    if (current() && request === revision) notifyError('Не удалось прочитать изображение.');
                } finally {
                    reading--;
                    refresh();
                }
            }
            const input = card.querySelector('.bbcf-ref-file');
            card.querySelector('.bbcf-ref-upload').onclick = () => input.click();
            input.onchange = () => {
                if (input.files[0]) preview(input.files[0]);
                input.value = '';
            };
            card.querySelector('.bbcf-ref-paste').onclick = () => preview(readClipboardImageFile());
            card.onpaste = event => {
                const file = getImageFileFromPasteEvent(event);
                if (file) { event.preventDefault(); preview(file); }
            };
            card.querySelector('.bbcf-ref-clear').onclick = () => { revision++; change({ path: '' }); };
            card.querySelector('.bbcf-ref-enabled').onchange = event => change({ enabled: event.target.checked });
            for (const key of ['name', 'description']) {
                card.querySelector('.bbcf-ref-' + key).oninput = event => change({ [key]: event.target.value });
            }
        });
    });
    done.onclick = async () => {
        if (!current() || saving || reading) return;
        saving = true;
        dialog.inert = true;
        done.textContent = 'Сохраняю…';
        try {
            if (await commitReferenceEdits(changes, current, saveReferenceImageToFile, apply)) close();
        } catch {
            if (current()) notifyError('Не удалось сохранить референсы. Попробуй ещё раз.');
        } finally {
            dialog.inert = false;
            saving = false;
            done.textContent = 'Готово';
        }
    };
    document.body.appendChild(root);
    tabs[0].click();
    refresh();
    activateDialog(root, { trigger, initial: '.bbcf-ref-tabs button', close: () => { if (!saving) close(); } });
    return root;
}
