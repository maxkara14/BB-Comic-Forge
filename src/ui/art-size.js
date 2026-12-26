import { illustrationDraft } from '../draft/illustration.js';
import { artResolutions, buildImageRequestOptions, comicImageSettings, pixelRatio } from '../providers/image-options.js';
import { getLayoutPresetById, getBuiltinSinglePageAspectRatio } from '../presets/resolvers.js';
import { layoutThumbnail } from '../presets/view.js';

export function compositionControls(key, layoutFields) {
    const menu = (id, icon, label, content) => `
        <div class="bbcf-size-choice">
            <button type="button" class="menu_button" data-pick="${id}" popovertarget="bbcf-${key}-${id}-pop">
                <i class="fa-solid fa-${icon}"></i><span>${label}<strong></strong></span><i class="fa-solid fa-chevron-down"></i>
            </button>
            <div class="bbcf-size-pop" id="bbcf-${key}-${id}-pop" popover="auto" role="dialog" aria-label="${label}">
                <div class="bbcf-art-row"><b>${label}</b>
                    <button class="menu_button" type="button" aria-label="Закрыть" popovertarget="bbcf-${key}-${id}-pop" popovertargetaction="hide"><i class="fa-solid fa-xmark"></i></button>
                </div>
                ${content}
            </div>
        </div>`;
    return `<div class="bbcf-composition">
        ${menu('layout', 'table-cells-large', key === 'art' ? 'Пропорции' : 'Макет страницы', layoutFields + '<div data-tiles></div>')}
        ${menu('size', 'expand', 'Разрешение', `
            <small data-scope></small>
            <div data-tiers></div>
            <div class="bbcf-exact" hidden>
                <input class="text_pole" type="number" min="1" max="99999" aria-label="Ширина в пикселях">
                <button type="button" class="menu_button" data-lock aria-label="Сохранять пропорции" aria-pressed="true"><i class="fa-solid fa-link"></i></button>
                <input class="text_pole" type="number" min="1" max="99999" aria-label="Высота в пикселях">
                <button type="button" class="menu_button" data-confirm>Готово</button>
            </div>
            <small role="alert"></small>`)}
    </div>`;
}

function fire(field) {
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
}

function place(button, popup) {
    const box = button.getBoundingClientRect();
    const left = Math.min(innerWidth - popup.offsetWidth - 8, Math.max(8, box.left));
    const below = innerHeight - box.bottom;
    const top = below >= popup.offsetHeight + 8 || below >= box.top
        ? box.bottom + 5 : box.top - popup.offsetHeight - 5;
    popup.style.left = left + 'px';
    popup.style.top = Math.max(8, Math.min(top, innerHeight - popup.offsetHeight - 8)) + 'px';
}

function choice(list, title, active, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu_button';
    button.textContent = title;
    button.setAttribute('aria-pressed', String(active));
    button.onclick = action;
    list.append(button);
    return button;
}

function resetButton(parent) {
    const button = document.createElement('button');
    button.type = 'button';
    button.hidden = true;
    button.className = 'menu_button bbcf-reset-one';
    button.innerHTML = '<i class="fa-solid fa-arrow-rotate-left"></i>';
    parent.append(button);
    return (dirty, target, action) => {
        button.hidden = !dirty;
        button.title = 'Вернуть ' + target;
        button.setAttribute('aria-label', button.title);
        button.onclick = action;
    };
}

export function bindComposition(form, key) {
    const art = key === 'art';
    const find = selector => form.querySelector(selector);
    const field = name => find('#bbcf-' + key + '-' + name);
    const layout = field(art ? 'ratio' : 'layout');
    const size = art ? form.elements.artResolution : field('resolution');
    const layoutButton = find('[data-pick="layout"]');
    const sizeButton = find('[data-pick="size"]');
    const tiles = find('[data-tiles]');
    const tiers = find('[data-tiers]');
    const exact = find('.bbcf-exact');
    const [width, height] = exact.querySelectorAll('input');
    const lock = find('[data-lock]');
    const message = find('.bbcf-size-pop [role="alert"]');
    const resetLayout = resetButton(layoutButton.parentElement);
    const resetSize = resetButton(sizeButton.parentElement);
    const resets = ['style', 'style-tags', 'format', 'converter'].map(name => {
        const input = field(name);
        const parent = name === 'format' ? input.previousElementSibling : find('label[for="' + input.id + '"]');
        return { input, update: resetButton(parent), name };
    });
    let config, draft, profile, ratio, current;
    function setSize(value, pixels = '') {
        if (art) form.elements.artPixels.value = pixels;
        size.value = art ? value : pixels || value;
        fire(size);
    }
    function dimensions(value, pixels = '') {
        const settings = art ? profile : comicImageSettings(profile, pixels || value);
        if (settings.invalidResolution) throw new Error('Проверь разрешение подключения.');
        if (settings.apiType !== 'openai-images') return value || settings.imageSize;
        const options = buildImageRequestOptions(settings, {
            illustration: art, aspectRatio: ratio, artResolution: value, artPixels: pixels,
        });
        if (options.resolution) return options.resolution.toUpperCase();
        if (!options.size) return 'Без size';
        if (options.size === 'auto') return 'Авто';
        if (!art && draft.generationMode === 'panels' && /K$/.test(settings.openaiSize)) return settings.openaiSize + ' · По макету';
        return options.size.replace('x', '×');
    }
    function selectLayout(value) {
        layout.value = value;
        if (art && size.value === 'custom') {
            const [x, y] = value.split(':').map(Number);
            const edge = Math.max(...form.elements.artPixels.value.split('x').map(Number));
            const side = n => Math.max(16, Math.round(edge * n / Math.max(x, y) / 16) * 16);
            form.elements.artPixels.value = side(x) + 'x' + side(y);
        }
        fire(layout);
    }
    function populateLayouts() {
        tiles.replaceChildren();
        for (const option of layout.options) {
            if (!option.value || option.disabled) continue;
            const button = choice(tiles, art ? option.value : option.textContent, option.selected, () => {
                selectLayout(option.value);
                tiles.closest('[popover]').hidePopover();
            });
            if (art) {
                const [x, y] = option.value.split(':').map(Number);
                const box = document.createElement('span');
                box.style.width = 32 * x / Math.max(x, y) + 'px';
                box.style.height = 32 * y / Math.max(x, y) + 'px';
                button.prepend(box);
            } else {
                const preset = getLayoutPresetById(option.value, config);
                if (preset) button.insertAdjacentHTML('afterbegin', layoutThumbnail(option.value, preset.pattern, draft.panelCount));
            }
        }
    }
    const sizePop = tiers.closest('[popover]');
    function populateSizes() {
        tiers.replaceChildren();
        width.disabled = height.disabled = true;
        exact.hidden = true;
        message.textContent = '';
        const choices = artResolutions(profile);
        find('[data-scope]').textContent = !choices.length ? 'Размер задаётся подключением'
            : art ? 'Один кадр' : draft.generationMode === 'panels' ? 'Для каждой панели' : 'Страница целиком';
        for (const value of ['', ...choices]) {
            const custom = value === 'custom';
            const button = choice(tiers, custom ? 'Своё…' : value || 'По умолчанию', value === current, () => {
                if (!custom) {
                    setSize(value);
                    sizePop.hidePopover();
                    return;
                }
                width.disabled = height.disabled = false;
                exact.hidden = false;
                const pixels = art ? draft.artPixels : size.value;
                let initial = current === 'custom' ? pixels : '';
                if (!initial) {
                    try { initial = dimensions(current); } catch { initial = ''; }
                }
                [width.value, height.value] = /^\d+[×x]\d+$/.test(initial) ? initial.split(/[×x]/) : ['1024', '1024'];
                place(sizeButton, sizePop);
                width.focus();
            });
            const detail = document.createElement('small');
            try { detail.textContent = custom ? 'Ширина × высота' : dimensions(value); }
            catch { detail.textContent = 'Проверь размер'; }
            if (detail.textContent !== value) button.append(detail);
        }
    }
    function scale(input) {
        message.textContent = '';
        if (!input.value || lock.getAttribute('aria-pressed') !== 'true') return;
        const [x, y] = ratio.split(':').map(Number);
        if (input === width) height.value = Math.round(input.value * y / x);
        else width.value = Math.round(input.value * x / y);
    }
    width.oninput = () => scale(width);
    height.oninput = () => scale(height);
    lock.onclick = () => {
        const locked = lock.getAttribute('aria-pressed') !== 'true';
        lock.setAttribute('aria-pressed', String(locked));
        lock.firstElementChild.className = 'fa-solid ' + (locked ? 'fa-link' : 'fa-link-slash');
        scale(width);
    };
    find('[data-confirm]').onclick = () => {
        const pixels = width.value + 'x' + height.value;
        try { dimensions('custom', pixels); }
        catch (error) { message.textContent = error.message; place(sizeButton, sizePop); return; }
        setSize('custom', pixels);
        sizePop.hidePopover();
    };
    for (const button of [layoutButton, sizeButton]) {
        const pop = button.parentElement.querySelector('[popover]');
        pop.addEventListener('keydown', event => {
            if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
                event.preventDefault();
                if (pop === sizePop) find('[data-confirm]').click();
                else if (event.target.reportValidity()) pop.hidePopover();
            }
        });
        pop.addEventListener('beforetoggle', event => {
            if (event.newState === 'closed' && pop === sizePop) width.disabled = height.disabled = true;
            if (event.newState === 'open') {
                if (button === layoutButton) populateLayouts();
                else populateSizes();
                requestAnimationFrame(() => { if (pop.matches(':popover-open')) place(button, pop); });
            }
        });
    }
    form.refreshComposition = (settings, data, destination) => {
        config = settings;
        draft = data;
        profile = destination;
        ratio = art ? layout.value : getLayoutPresetById(layout.value, settings)?.singleAspect || getBuiltinSinglePageAspectRatio(layout.value);
        current = !art && size.value.includes('x') ? 'custom' : size.value;
        const pixels = art ? form.elements.artPixels.value : size.value;
        let label;
        try {
            if (current && !artResolutions(profile).includes(current)) throw new Error();
            label = dimensions(current, current === 'custom' ? pixels : '');
        } catch { label = 'Выбери размер'; }
        sizeButton.querySelector('strong').textContent = current && current !== 'custom' && label.includes('×') ? current + ' · ' + label : label;
        layoutButton.querySelector('strong').textContent = art
            ? (current === 'custom' && label.includes('×') ? pixelRatio(pixels) : ratio || 'Выбери пропорции')
            : layout.selectedOptions[0]?.textContent + ' · ' + draft.panelCount;
        const preset = form.syncRecipe(settings);
        const origin = preset ? ' из пресета' : ' по умолчанию';
        const baseLayout = art ? preset?.aspectRatio || illustrationDraft(profile).aspectRatio
            : preset?.layout || settings.layout;
        const baseSize = art ? preset?.artResolution || '' : preset?.comicResolution || '';
        const baseOption = Array.from(layout.options).find(o => o.value === baseLayout);
        resetLayout(baseOption && layout.value !== baseLayout, baseOption?.textContent + origin, () => selectLayout(baseLayout));
        const basePixels = art ? preset?.artPixels || '' : '';
        const sizeTarget = baseSize ? (basePixels || baseSize) + origin : 'размер подключения';
        resetSize(size.value !== baseSize || (art && pixels !== basePixels), sizeTarget, () => setSize(baseSize, basePixels));
        for (const { input, update, name } of resets) {
            if (name === 'style-tags') {
                const tags = preset?.styleTags ?? settings.styleTags ?? '';
                update(input.value !== tags, 'теги стиля' + origin, () => {
                    input.value = tags;
                    fire(input);
                });
                continue;
            }
            const property = { style: 'stylePreset', format: 'promptFormat', converter: 'converterId' }[name];
            const base = preset?.[property] || settings[property];
            const option = Array.from(input.options).find(o => o.value === base);
            update(option && input.value !== base, option?.textContent + origin, () => {
                if (name === 'format') Array.from(form.querySelectorAll('[data-format]')).find(button => button.dataset.format === base)?.click();
                else {
                    input.value = base;
                    fire(input);
                }
            });
        }
        if (tiles.closest('[popover]').matches(':popover-open')) populateLayouts();
    };
}
