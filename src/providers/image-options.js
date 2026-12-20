// Explicit profile modes keep vendor-specific parameters away from compatible proxies.
import { clampInt } from '../core/numbers.js';
import { MAX_PREVIOUS_CONTEXT_IMAGES, NAI_SIZES, OPENAI_IMAGE_QUALITIES, VALID_ASPECT_RATIOS } from '../core/constants.js';

export function previousImageLimit(settings) {
    return settings.apiType === 'openai-images' ? 0 : clampInt(settings.previousImageCount, 0, MAX_PREVIOUS_CONTEXT_IMAGES, 0);
}

export const IMAGE_PARAMETER_MODES = ['compatible', 'gpt-image', 'gpt-image-2', 'gpt-image-2.5', 'grok'];
export const GROK_ASPECT_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '2:1', '1:2', '19.5:9', '9:19.5', '20:9', '9:20', '21:9', '5:2'];
export const IMAGE_ASPECT_RATIOS = [...new Set([...VALID_ASPECT_RATIOS, ...GROK_ASPECT_RATIOS])];

// Compatible endpoints can accept explicit dimensions. Keep the original three sizes unchanged.
export const CLASSIC_SIZES = { '1:1': '1024x1024', '2:3': '1024x1536', '3:2': '1536x1024' };
export const COMPATIBLE_SIZES = {
    ...CLASSIC_SIZES, ...NAI_SIZES, '3:4': '768x1024', '4:3': '1024x768', '4:5': '832x1040',
    '5:4': '1040x832', '9:16': '720x1280', '16:9': '1280x720', '21:9': '1568x672',
};

export function getImageParameterMode(settings) {
    return IMAGE_PARAMETER_MODES.includes(settings.openaiImageMode) ? settings.openaiImageMode : 'compatible';
}

export function fixedComicRatio(settings) {
    if (settings.apiType !== 'openai-images' || getImageParameterMode(settings) !== 'compatible' || ['auto', 'omit'].includes(settings.sizePolicy)) return;
    return Object.keys(NAI_SIZES).find(ratio => NAI_SIZES[ratio] === settings.openaiSize);
}

export function illustrationPixels(settings, aspectRatio) {
    if (settings.apiType !== 'openai-images' || getImageParameterMode(settings) === 'grok') return '';
    const { size } = buildImageRequestOptions(settings, { illustration: true, aspectRatio });
    return size && size !== 'auto' ? size.replace('x', '×') : '';
}

export function getImageQualityOptions(settings) {
    const mode = getImageParameterMode(settings);
    if (mode === 'compatible') return OPENAI_IMAGE_QUALITIES.filter(value => !['xhigh', 'max'].includes(value));
    if (mode === 'grok') return ['auto', 'low', 'medium'];
    return mode === 'gpt-image-2.5' ? ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] : ['auto', 'low', 'medium', 'high'];
}

export function normalizeImageParameterSettings(settings) {
    settings.openaiImageMode = getImageParameterMode(settings);
    if (!['auto', 'omit'].includes(settings.sizePolicy)) settings.sizePolicy = 'forge';
    if (!IMAGE_ASPECT_RATIOS.includes(settings.imageAspectRatio) && settings.imageAspectRatio !== 'auto') settings.imageAspectRatio = 'auto';
    if (settings.openaiImageMode === 'grok' && !GROK_ASPECT_RATIOS.includes(settings.imageAspectRatio)) settings.imageAspectRatio = 'auto';
    settings.openaiCustomSize = String(settings.openaiCustomSize || '').trim().slice(0, 32);
    if (!getImageQualityOptions(settings).includes(settings.openaiQuality)) settings.openaiQuality = settings.openaiImageMode === 'compatible' ? 'standard' : 'auto';
    if (settings.apiType === 'openai-images' && settings.openaiImageMode === 'grok' && settings.imageSize === '4K') settings.imageSize = '2K';
    if (settings.openaiImageMode === 'gpt-image' && !['1024x1024', '1536x1024', '1024x1536', 'auto'].includes(settings.openaiSize)) settings.openaiSize = '1024x1024';
    return settings;
}

export function buildImageRequestOptions(settings, panel = {}) {
    const mode = getImageParameterMode(settings);
    const quality = settings.openaiQuality || (mode === 'compatible' ? 'standard' : 'auto');
    if (!getImageQualityOptions(settings).includes(quality)) throw new Error(`Качество ${quality} не поддерживается режимом ${mode}. Проверьте настройки подключения.`);
    if (mode === 'compatible' || mode === 'gpt-image') {
        if (mode === 'compatible' && settings.sizePolicy === 'omit') return { quality, response_format: 'b64_json' };
        if (mode === 'compatible' && settings.sizePolicy === 'auto') return { size: 'auto', quality, response_format: 'b64_json' };
        const sizes = mode === 'compatible' ? COMPATIBLE_SIZES : CLASSIC_SIZES;
        if (panel.illustration && !Object.hasOwn(sizes, panel.aspectRatio)) throw new Error('Профиль не поддерживает выбранные пропорции иллюстрации.');
        const size = (panel.illustration && sizes[panel.aspectRatio]) || settings.openaiSize || '1024x1024';
        return mode === 'compatible' ? { size, quality, response_format: 'b64_json' } : { size, quality };
    }
    const aspectRatio = !panel.illustration && settings.imageAspectRatio && settings.imageAspectRatio !== 'auto' ? settings.imageAspectRatio : (panel.aspectRatio || '1:1');
    const resolution = settings.imageSize || '1K';
    if (mode === 'grok') {
        if (!['1K', '2K'].includes(resolution)) throw new Error('Grok поддерживает только разрешения 1K и 2K.');
        if (!GROK_ASPECT_RATIOS.includes(aspectRatio) && aspectRatio !== 'auto') throw new Error(`Grok не поддерживает пропорции ${aspectRatio}. Выберите пропорции в настройках подключения.`);
        return { resolution: resolution.toLowerCase(), aspect_ratio: aspectRatio, quality, response_format: 'b64_json' };
    }
    let size = panel.illustration ? '' : String(settings.openaiCustomSize || '').trim();
    if (!size) {
        const edge = { '1K': 1024, '2K': 2048, '4K': 3840 }[resolution];
        const [widthRatio, heightRatio] = String(aspectRatio === 'auto' ? '1:1' : aspectRatio).split(':').map(Number);
        if (!edge || !(widthRatio > 0 && heightRatio > 0)) throw new Error('Некорректное разрешение или пропорции GPT Image.');
        let scale = Math.max(edge / Math.max(widthRatio, heightRatio), Math.sqrt(655360 / (widthRatio * heightRatio)));
        scale = Math.min(scale, Math.sqrt(8294400 / (widthRatio * heightRatio)));
        let width = Math.round(widthRatio * scale / 16) * 16;
        let height = Math.round(heightRatio * scale / 16) * 16;
        if (width * height < 655360) {
            scale += 16 / Math.max(widthRatio, heightRatio);
            width = Math.round(widthRatio * scale / 16) * 16;
            height = Math.round(heightRatio * scale / 16) * 16;
        }
        // Rounding to the nearest 16 can exceed the pixel cap even after scaling.
        if (width * height > 8294400) {
            width = Math.floor(widthRatio * scale / 16) * 16;
            height = Math.floor(heightRatio * scale / 16) * 16;
        }
        size = `${width}x${height}`;
    }
    const match = /^(\d+)x(\d+)$/.exec(size);
    const width = Number(match?.[1]);
    const height = Number(match?.[2]);
    const pixels = width * height;
    if (!match || !width || !height || width % 16 || height % 16 || Math.max(width, height) > 3840 || Math.max(width, height) / Math.min(width, height) > 3 || pixels < 655360 || pixels > 8294400) {
        throw new Error(`Размер ${size} не поддерживается GPT Image: стороны кратны 16, до 3840 px, пропорции до 3:1, от 655360 до 8294400 пикселей. Выберите другое разрешение или точный размер.`);
    }
    return { size, quality };
}
