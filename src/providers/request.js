export function resolveDraftApiKey(settings) {
    const explicit = String(settings.draftApiKey || '').trim();
    if (explicit) return explicit;
    if (!settings.draftEndpoint) return settings.apiKey || '';
    try {
        const image = new URL(settings.endpoint);
        const draft = new URL(settings.draftEndpoint);
        if (['https:', 'http:'].includes(image.protocol) && image.origin === draft.origin) {
            return settings.apiKey || '';
        }
    } catch {
        // An unknown origin must never inherit a credential.
    }
    return '';
}

export function imageApiHeaders(settings) {
    return {
        'Authorization': `Bearer ${settings.apiKey || ''}`,
        'Content-Type': 'application/json',
    };
}

export function draftApiHeaders(apiKey) {
    return {
        'Authorization': `Bearer ${apiKey || ''}`,
        'Content-Type': 'application/json',
    };
}

export function geminiApiHeaders(settings) {
    const endpoint = String(settings.endpoint || '');
    if (endpoint.includes('generativelanguage.googleapis.com')) {
        return {
            'x-goog-api-key': settings.apiKey || '',
            'Content-Type': 'application/json',
        };
    }
    return imageApiHeaders(settings);
}

export function draftGeminiApiHeaders(endpoint, apiKey) {
    if (String(endpoint || '').includes('generativelanguage.googleapis.com')) {
        return {
            'x-goog-api-key': apiKey || '',
            'Content-Type': 'application/json',
        };
    }
    return draftApiHeaders(apiKey);
}

export function normalizeOpenAiBase(rawEndpoint) {
    let base = String(rawEndpoint || '').trim().replace(/\/+$/, '');
    base = base.replace(/\/(chat\/completions|images\/(?:generations|edits)|models)$/i, '');
    if (!/\/v\d+(?:\.\d+)?$/i.test(base)) base += '/v1';
    return base;
}

export function normalizeGeminiGenerateUrl(rawEndpoint, model) {
    let base = String(rawEndpoint || '').trim().replace(/\/+$/, '');
    if (/:(generateContent|streamGenerateContent)$/i.test(base)) return base;
    base = base.replace(/\/v1beta\/models\/[^/]+$/i, '');
    if (/\/v1beta$/i.test(base)) return `${base}/models/${encodeURIComponent(model)}:generateContent`;
    return `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

export function normalizeGeminiModelsUrl(rawEndpoint) {
    let base = String(rawEndpoint || 'https://generativelanguage.googleapis.com').trim().replace(/\/+$/, '');
    base = base.replace(/\/v1beta\/models\/[^/]+(?::generateContent|:streamGenerateContent)?$/i, '');
    base = base.replace(/\/v1beta\/models$/i, '');
    if (/\/v1beta$/i.test(base)) return `${base}/models`;
    return `${base}/v1beta/models`;
}

export function normalizeNaisteraEndpoint(rawEndpoint) {
    const base = String(rawEndpoint || 'https://naistera.org').trim().replace(/\/+$/, '');
    return /\/api\/generate$/i.test(base) ? base : `${base}/api/generate`;
}
