export async function requestJson(url, options = {}, timeoutMs = 0) {
    const timeoutController = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
    }, timeoutMs);
    const { signal, cleanup } = combineAbortSignals(options.signal, timeoutController.signal);
    const { signal: _signal, ...fetchOptions } = options;
    try {
        let response, text;
        try {
            response = await fetch(url, { ...fetchOptions, signal });
            text = await response.text();
        } catch (error) {
            if (isAbortError(error) || signal.aborted) throw createCancellationError();
            throw new Error('Не удалось связаться с API. Проверь адрес и подключение.');
        }
        if (!response.ok) {
            const error = new Error(formatApiError(response.status));
            error.apiStatus = response.status;
            error.hints = classifyApiError(text.slice(0, 8192));
            throw error;
        }
        try {
            return JSON.parse(text);
        } catch (error) {
            throw new Error('API вернул некорректный JSON.');
        }
    } catch (error) {
        if (isAbortError(error)) {
            if (timedOut && !options.signal?.aborted) throw new Error('API request timed out.');
            throw createCancellationError();
        }
        throw error;
    } finally {
        clearTimeout(timeout);
        cleanup();
    }
}

export function combineAbortSignals(...signals) {
    const active = signals.filter(Boolean);
    if (!active.length) return { signal: undefined, cleanup: () => {} };
    if (active.length === 1) return { signal: active[0], cleanup: () => {} };
    const controller = new AbortController();
    const listeners = [];
    const abortFrom = source => {
        if (controller.signal.aborted) return;
        try {
            controller.abort(source.reason);
        } catch (error) {
            controller.abort();
        }
    };
    for (const source of active) {
        if (source.aborted) {
            abortFrom(source);
            break;
        }
        const listener = () => abortFrom(source);
        source.addEventListener('abort', listener, { once: true });
        listeners.push([source, listener]);
    }
    return {
        signal: controller.signal,
        cleanup: () => listeners.forEach(([source, listener]) => source.removeEventListener('abort', listener)),
    };
}

export function createCancellationError(message = 'Генерация отменена.') {
    const error = new Error(message);
    error.name = 'AbortError';
    error.bbcfCancelled = true;
    return error;
}

export function isAbortError(error) {
    return Boolean(error?.bbcfCancelled || error?.name === 'AbortError');
}

export function throwIfAborted(signal) {
    if (signal?.aborted) throw createCancellationError();
}

function formatApiError(status) {
    if (status === 429) return 'API 429. Превышен лимит запросов. Подожди или снизь параллельность до 1.';
    if (status === 401 || status === 403) return `API ${status}. Проверь ключ и права доступа.`;
    if (status >= 500) return `API ${status}. Ошибка сервера. Повтори запрос позже.`;
    return `API ${status}. Проверь настройки подключения и параметры запроса.`;
}

// Keep only the compatibility decisions. A provider can echo a whole prompt in an error.
function classifyApiError(text) {
    return {
        responseFormat: /response_format|json_object/i.test(text),
        modelListUnsupported: /method not allowed|not found|cannot get|unsupported/i.test(text),
        imageUrlRequired: /images(?:\[\]|\[\d+\])\.image_url\b[^\r\n]*?(?:required|missing)/i.test(text),
        editUnsupported: [
            /(?:unsupported|not supported|unknown|not found|unavailable|no route|cannot post).*?(?:images\/edits|image edit(?:ing)?|image input|endpoint|route)/i,
            /(?:images\/edits|image edit(?:ing)?|image input|endpoint|route).*?(?:unsupported|not supported|unknown|not found|unavailable|no route)/i,
            /model.*?(?:does not|doesn't|is not).*?support(?:ed)?.*?(?:edit|image input)/i,
        ].some(pattern => pattern.test(text)),
    };
}

export function apiErrorHints(error) {
    return error?.hints ?? classifyApiError(`${error?.apiBody || ''} ${error?.message || ''}`);
}
