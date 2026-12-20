import { getWardrobeActiveEntries } from '../wardrobe/selectors.js';
import { extractJsonObject } from './parser.js';

export const MACROS = ['scene', 'character_lock', 'wardrobe', 'references', 'panel_notes', 'framing', 'style_tags'];
const rules = `Convert visible details into English Danbooru tags separated by commas. Keep each character separate. No dialogue, captions, headings or prose in tags. Keep style tags in style only.
The scene determines what is currently worn, including damage, dirt and wetness. Use wardrobe details only for items still worn. Omit removed or replaced items. Use references for identity or rendering style only.
Scene: {{scene}}
Cast: {{character_lock}}
Wardrobe: {{wardrobe}}
References: {{references}}
Panel directions: {{panel_notes}}
Framing: {{framing}}
Style: {{style_tags}}`;

const builtins = [
    { id: 'plain', label: 'Danbooru · без весов', prompt: rules + '\nUse spaces and no weights.' },
    { id: 'braces', label: 'NAI · фигурные скобки', prompt: rules + '\nEmphasize key traits with braces, e.g. {silver hair}.' },
    { id: 'numeric', label: 'Веса · числовые', prompt: rules + '\nUse numeric weights for key traits, e.g. (silver hair:1.3).' },
];

export function converters(settings) {
    return builtins.concat((Array.isArray(settings.converters) ? settings.converters : []).filter(item =>
        typeof item?.id === 'string' && typeof item.label === 'string' && typeof item.prompt === 'string'));
}

export function converterFor(settings, id = settings.converterId) {
    return converters(settings).find(item => item.id === id) || builtins[0];
}

export function conversionPrompt(draft, settings) {
    const count = draft.panelCount || 1;
    const template = converterFor(settings, draft.converterId).prompt;
    const values = {
        scene: draft.scene,
        character_lock: draft.characterLock,
        panel_notes: draft.panelNotes,
        framing: [draft.framing, draft.aspectRatio, draft.layout].filter(Boolean).join(', '),
        style_tags: draft.styleTags,
        wardrobe: settings.wardrobeEnabled && settings.wardrobeSendDescription && settings.wardrobeItems
            ? getWardrobeActiveEntries(settings).filter(({ item }) => item.description)
                .map(({ owner, item }) => owner.label + ', ' + item.name + ': ' + item.description).join('\n') : '',
        references: [...(settings.references || []), ...(settings.styleReferences || [])]
            .filter(ref => ref.enabled && ref.description)
            .map(ref => (ref.name || ref.label || '') + ': ' + ref.description).join('\n'),
    };
    const body = template.replace(/{{([a-z_]+)}}/g, (token, key) => Object.hasOwn(values, key) ? values[key] || '' : token);
    return body + `\n\nReturn ONLY JSON with exactly ${count} frames in reading order. All fields required, empty strings or [] if absent. Each tag field is one comma-separated string. No markdown.
{"frames":[{"style":"","characters":[{"name":"","appearance":"","outfit":"","action":""}],"environment":"","composition":""}]}`;
}

// Store a change marker, never a second copy of the input descriptions.
export function tagSource(draft, settings) {
    const text = conversionPrompt(draft, settings);
    let hash = 0;
    for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
    return text.length + ':' + hash;
}

export function flattenFrame(frame) {
    return [frame.style, ...frame.characters.flatMap(c => [c.appearance, c.outfit, c.action]),
        frame.environment, frame.composition].filter(Boolean).join(', ');
}

export function parseGroups(raw, count) {
    const invalid = () => { throw new Error('Преобразователь вернул неполные группы тегов. Прежние теги сохранены.'); };
    const field = value => typeof value === 'string' ? value.replace(/[\r\n]+/g, ', ').trim() : invalid();
    const frames = extractJsonObject(raw)?.frames;
    if (!Array.isArray(frames) || frames.length !== count) invalid();
    return frames.map(f => {
        if (!Array.isArray(f?.characters)) invalid();
        const frame = {
            style: field(f.style), environment: field(f.environment), composition: field(f.composition),
            characters: f.characters.map(c => ({
                name: field(c?.name), appearance: field(c.appearance), outfit: field(c.outfit), action: field(c.action),
            })),
        };
        if (!flattenFrame(frame)) invalid();
        return frame;
    });
}

export function groupFields(bundle, art) {
    const tags = bundle.frames.map(flattenFrame).join('\n');
    return { tagBundle: bundle, [art ? 'sceneTags' : 'panelTags']: tags };
}

export function tagState(draft, settings) {
    const tags = draft.panelTags ?? draft.sceneTags;
    if (!tags?.trim() && !draft.tagBundle?.frames) return 'empty';
    if (draft.tagBundle?.source && draft.tagBundle.source !== tagSource(draft, settings)) return 'stale';
    return 'ready';
}
