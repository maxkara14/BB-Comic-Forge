import { getIllustrationSource, illustrationDraft, illustrationRatios } from '../draft/illustration.js';
import { buildStyleOptionsHtml } from '../presets/view.js';
import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { option } from './html.js';

export function renderIllustrationForm() {
    return `
    <form class="bbcf-form bbcf-hidden" id="bbcf-illustration-form">
        <div class="bbcf-form-content">
            <section class="bbcf-moment">
                <strong id="bbcf-moment-name"></strong>
                <div id="bbcf-moment-text"></div>
            </section>
            <div class="bbcf-field">
                <label for="bbcf-art-instruction">Что подчеркнуть?</label>
                <textarea class="text_pole" id="bbcf-art-instruction" name="instruction" rows="2" placeholder="Например, момент у двери, крупный план, свет из дома"></textarea>
            </div>
            <div class="bbcf-art-options">
                <div class="bbcf-field"><label for="bbcf-art-style">Стиль</label><select class="text_pole" id="bbcf-art-style" name="stylePreset"></select></div>
                <div class="bbcf-field"><label for="bbcf-art-ratio">Формат</label><select class="text_pole" id="bbcf-art-ratio" name="aspectRatio"></select></div>
            </div>
            <div class="bbcf-field">
                <div class="bbcf-art-row">
                    <label for="bbcf-art-scene">Описание кадра</label>
                    <button class="menu_button" type="button" id="bbcf-art-ai"></button>
                </div>
                <textarea class="text_pole" id="bbcf-art-scene" name="scene" rows="5" placeholder="Оставь пустым, и AI выберет момент перед генерацией. Можно написать описание вручную."></textarea>
            </div>
            <details class="bbcf-advanced">
                <summary><i class="fa-solid fa-sliders"></i> Персонажи и настройки</summary>
                <div class="bbcf-advanced-body">
                    <div class="bbcf-art-row">
                        <span class="bbcf-hint" id="bbcf-art-refs"></span>
                        <button class="menu_button" id="bbcf-art-wardrobe" type="button"><i class="fa-solid fa-shirt"></i> Гардероб</button>
                    </div>
                    <div class="bbcf-field"><label for="bbcf-art-lock">Описание персонажей</label><textarea class="text_pole" rows="3" name="characterLock" id="bbcf-art-lock"></textarea></div>
                    <div class="bbcf-field"><label for="bbcf-art-negative">Negative Prompt</label><textarea class="text_pole" rows="2" name="negativePrompt" id="bbcf-art-negative"></textarea></div>
                    <div class="bbcf-field"><label for="bbcf-art-insert">Отправка</label><select class="text_pole" name="insertMode" id="bbcf-art-insert"><option value="new">Новым сообщением</option><option value="append_last">В последнее сообщение персонажа</option></select></div>
                </div>
            </details>
        </div>
        <div class="bbcf-toolbar bbcf-generate-toolbar">
            <span class="bbcf-generate-ready" id="bbcf-art-status" role="status"></span>
            <button type="submit" class="menu_button bbcf-primary"><i class="fa-solid fa-wand-magic-sparkles"></i> Создать иллюстрацию</button>
        </div>
    </form>`;
}

export function createIllustrationEditor(root, { getSettings, getScope, getChat, hashText, saveSettings, openWardrobeModal, onChange, onDraft, onGenerate, cancel }) {
    const form = root.querySelector('#bbcf-illustration-form');
    const ai = form.querySelector('#bbcf-art-ai');
    const status = form.querySelector('#bbcf-art-status');
    const submit = form.querySelector('[type=submit]');
    let scope, base, source;

    // Browsing another message is temporary until the first edit or a successful AI draft.
    function load(messageId, resume = false) {
        const settings = getSettings();
        const viewedId = resume && scope === getScope() ? source?.id : null;
        scope = getScope();
        const saved = settings.illustrationDrafts?.[scope];
        const chat = getChat();
        source = getIllustrationSource(chat, messageId ?? viewedId ?? saved?.sourceId, hashText);
        if (messageId == null && viewedId == null && saved?.sourceKey && source?.key !== saved.sourceKey) {
            source = getIllustrationSource(chat, null, hashText);
        }
        base = illustrationDraft(settings, saved, source);
        form.querySelector('#bbcf-moment-name').textContent = source ? `${source.name} · Сообщение #${source.id}` : 'Свой кадр';
        form.querySelector('#bbcf-moment-text').textContent = source?.text || 'Напиши описание кадра ниже.';
        form.querySelector('#bbcf-moment-text').scrollTop = 0;
        form.elements.stylePreset.innerHTML = buildStyleOptionsHtml(settings, base.stylePreset);
        form.elements.aspectRatio.innerHTML = illustrationRatios(settings).map(ratio => option(ratio, base.aspectRatio)).join('');
        for (const field of form.elements) {
            if (field.name) field.value = base[field.name] ?? '';
        }
        form.querySelector('.bbcf-form-content').scrollTop = 0;
        refreshReferences();
        updateBusy(false);
    }

    function refreshFormat() {
        const ratio = form.elements.aspectRatio.value;
        const [width, height] = ratio.split(':').map(Number);
        root.style.setProperty('--bbcf-art-width', Math.min(290, 300 * width / height) + 'px');
        root.style.setProperty('--bbcf-art-ratio', width + ' / ' + height);
        const label = root.querySelector('.bbcf-art-placeholder span');
        if (label) label.textContent = ratio;
    }

    function refreshReferences() {
        const settings = getSettings();
        const refs = [...settings.references, ...settings.styleReferences].filter(item => item.enabled && item.path);
        const outfits = settings.wardrobeEnabled ? getWardrobeActiveEntries(settings).length : 0;
        form.querySelector('#bbcf-art-refs').textContent = `Референсов — ${refs.length}, вещей — ${outfits}`;
    }

    function read() {
        return { ...base, ...Object.fromEntries(new FormData(form)) };
    }

    function save() {
        if (!base || scope !== getScope()) return;
        const settings = getSettings();
        settings.illustrationDrafts[scope] = read();
        saveSettings();
    }

    function updateBusy(busy) {
        const ready = Boolean(form.elements.scene.value.trim());
        ai.textContent = busy ? 'Отменить' : ready ? 'Уточнить с AI' : 'Черновик из чата';
        ai.disabled = !busy && !source && !ready && !form.elements.instruction.value.trim();
        submit.disabled = busy;
        status.textContent = busy ? 'Идёт генерация…' : ready ? 'По описанию кадра' : 'AI-черновик → картинка';
    }

    function validateSource() {
        if (scope !== getScope() || (source && getIllustrationSource(getChat(), source.id, hashText)?.key !== source.key)) {
            throw new Error('Сообщение изменилось. Открой его заново из чата.');
        }
        return source;
    }

    function applyScene(text) {
        form.elements.scene.value = text;
        form.elements.instruction.value = '';
        save();
        onChange();
    }

    form.addEventListener('input', () => {
        save();
        refreshFormat();
        updateBusy(submit.disabled);
        onChange();
    });
    form.querySelector('#bbcf-art-wardrobe').addEventListener('click', openWardrobeModal);
    ai.addEventListener('click', () => submit.disabled ? cancel() : onDraft());
    form.addEventListener('submit', event => {
        event.preventDefault();
        onGenerate();
    });
    return { load, read, validateSource, applyScene, updateBusy, refreshReferences, refreshFormat };
}
