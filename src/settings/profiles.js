import { MAX_COMIC_HISTORY } from '../core/constants.js';
import {
    hasAnyWardrobeAssignment,
    normalizeReferences,
    normalizeWardrobeAssignments,
} from '../wardrobe/normalizers.js';
import { hasOwn, normalizeSavedDraft } from './normalizers.js';
import { buildLegacyProfileKey, buildScopedProfileFallbackKeys, buildScopedProfileKey } from './scope.js';

const LEGACY_UNSCOPED_PROFILE_KEY = 'legacy:unscoped';

const PROFILE_FIELDS = {
    savedDraftProfiles: 'черновик комикса',
    illustrationDrafts: 'черновик иллюстрации',
    referenceProfiles: 'референсы',
    wardrobeProfiles: 'гардероб',
    characterLockProfiles: 'описания персонажей',
};

export function legacyProfileChoices(settings, context) {
    const scope = buildScopedProfileKey(context);
    if (settings.linkedLegacyProfiles?.[scope]) return [];
    const chatKey = buildLegacyProfileKey(context);
    const keys = new Set([chatKey, ...buildScopedProfileFallbackKeys(context)]);
    const choices = [];
    for (const key of keys) {
        const fields = Object.keys(PROFILE_FIELDS).filter(field => hasOwn(settings[field], key)
            && !hasOwn(settings[field], scope) && settings[field][key] != null);
        const labels = fields.map(field => PROFILE_FIELDS[field]);
        const count = settings.comicHistory?.filter(record => record?.profileKey === key).length;
        if (count) labels.push(`история (${count})`);
        if (!labels.length) continue;
        const owner = key === chatKey ? 'Чат'
            : key === LEGACY_UNSCOPED_PROFILE_KEY ? 'Без привязки' : 'Общий профиль';
        const title = settings.savedDraftProfiles?.[key]?.title || settings.comicHistory?.find(record => record?.profileKey === key)?.title;
        choices.push({ key, fields, label: `${owner} · ${labels.join(', ')}`, title: String(title || '').slice(0, 80) });
    }
    return choices;
}

// Only called after confirmation. Never rewrite a source record or a current draft.
export function linkLegacyProfile(settings, context, key) {
    const choice = legacyProfileChoices(settings, context).find(item => item.key === key);
    if (!choice) return false;
    const scope = buildScopedProfileKey(context);
    for (const field of choice.fields) {
        settings[field][scope] = structuredClone(settings[field][key]);
    }
    settings.linkedLegacyProfiles ??= {};
    settings.linkedLegacyProfiles[scope] = key;
    return true;
}

export function hydrateScopedSettings(settings, profileKey) {
    let dirty = false;
    if (!settings.linkedLegacyProfiles || typeof settings.linkedLegacyProfiles !== 'object' || Array.isArray(settings.linkedLegacyProfiles)) {
        settings.linkedLegacyProfiles = {};
        dirty = true;
    }
    if (!settings.characterLockProfiles || typeof settings.characterLockProfiles !== 'object' || Array.isArray(settings.characterLockProfiles)) {
        settings.characterLockProfiles = {};
        dirty = true;
    }
    // Only unowned, pre-profile values qualify. Never back up a live chat's working copy.
    if (!settings.activeCharacterLockProfileKey && !Object.keys(settings.characterLockProfiles).length
        && typeof settings.characterLock === 'string' && settings.characterLock.trim()) {
        settings.characterLockProfiles[LEGACY_UNSCOPED_PROFILE_KEY] = settings.characterLock;
        dirty = true;
    }
    if (settings.activeCharacterLockProfileKey !== profileKey) {
        settings.activeCharacterLockProfileKey = profileKey;
        dirty = true;
    }
    settings.characterLock = String(settings.characterLockProfiles[profileKey] || '');
    if (!settings.wardrobeProfiles || typeof settings.wardrobeProfiles !== 'object' || Array.isArray(settings.wardrobeProfiles)) {
        settings.wardrobeProfiles = {};
        dirty = true;
    }
    const legacyWardrobeAssignments = normalizeWardrobeAssignments(settings.wardrobeAssignments);
    const hasLegacyWardrobeAssignments = hasAnyWardrobeAssignment(legacyWardrobeAssignments);
    if (!settings.wardrobeMigratedToProfiles && hasLegacyWardrobeAssignments && !settings.wardrobeProfiles[LEGACY_UNSCOPED_PROFILE_KEY]) {
        settings.wardrobeProfiles[LEGACY_UNSCOPED_PROFILE_KEY] = structuredClone(legacyWardrobeAssignments);
        dirty = true;
    }
    if (!settings.wardrobeMigratedToProfiles) {
        settings.wardrobeMigratedToProfiles = true;
        dirty = true;
    }
    if (settings.activeWardrobeProfileKey !== profileKey) {
        settings.activeWardrobeProfileKey = profileKey;
        dirty = true;
    }
    settings.wardrobeAssignments = normalizeWardrobeAssignments(settings.wardrobeProfiles[profileKey] || {});
    if (settings.savedDraft && typeof settings.savedDraft !== 'object') {
        settings.savedDraft = null;
        dirty = true;
    }
    if (!settings.savedDraftProfiles || typeof settings.savedDraftProfiles !== 'object' || Array.isArray(settings.savedDraftProfiles)) {
        settings.savedDraftProfiles = {};
        dirty = true;
    }
    if (!settings.activeSavedDraftProfileKey && !Object.keys(settings.savedDraftProfiles).length
        && settings.savedDraft && !Array.isArray(settings.savedDraft) && Object.keys(settings.savedDraft).length) {
        settings.savedDraftProfiles[LEGACY_UNSCOPED_PROFILE_KEY] = structuredClone(settings.savedDraft);
        dirty = true;
    }
    if (settings.activeSavedDraftProfileKey !== profileKey) {
        settings.activeSavedDraftProfileKey = profileKey;
        dirty = true;
    }
    settings.savedDraft = normalizeSavedDraft(settings.savedDraftProfiles[profileKey]);
    if (!Array.isArray(settings.comicHistory)) {
        settings.comicHistory = [];
        dirty = true;
    } else if (settings.comicHistory.length > MAX_COMIC_HISTORY) {
        settings.comicHistory = settings.comicHistory.slice(0, MAX_COMIC_HISTORY);
        dirty = true;
    }
    if (!settings.referenceProfiles || typeof settings.referenceProfiles !== 'object' || Array.isArray(settings.referenceProfiles)) {
        settings.referenceProfiles = {};
        dirty = true;
    }
    const existingReferences = normalizeReferences(settings.references);
    const hasLegacyReferences = existingReferences.some(ref => ref.path || ref.name || ref.description);
    if (!settings.referencesMigratedToProfiles && hasLegacyReferences && !settings.referenceProfiles[LEGACY_UNSCOPED_PROFILE_KEY]) {
        settings.referenceProfiles[LEGACY_UNSCOPED_PROFILE_KEY] = structuredClone(existingReferences);
        dirty = true;
    }
    if (!settings.referencesMigratedToProfiles) {
        settings.referencesMigratedToProfiles = true;
        dirty = true;
    }
    if (settings.activeReferenceProfileKey !== profileKey) {
        settings.activeReferenceProfileKey = profileKey;
        dirty = true;
    }
    settings.references = normalizeReferences(settings.referenceProfiles[profileKey] || []);
    return dirty;
}

export function persistWardrobeProfile(settings, profileKey) {
    if (!settings) return;
    if (!settings.wardrobeProfiles || typeof settings.wardrobeProfiles !== 'object' || Array.isArray(settings.wardrobeProfiles)) {
        settings.wardrobeProfiles = {};
    }
    settings.wardrobeAssignments = normalizeWardrobeAssignments(settings.wardrobeAssignments);
    settings.wardrobeProfiles[profileKey] = structuredClone(settings.wardrobeAssignments);
    settings.activeWardrobeProfileKey = profileKey;
}

export function persistCharacterLockProfileValue(settings, profileKey) {
    if (!settings) return;
    if (!settings.characterLockProfiles || typeof settings.characterLockProfiles !== 'object' || Array.isArray(settings.characterLockProfiles)) {
        settings.characterLockProfiles = {};
    }
    const value = String(settings.characterLock || '');
    if (value) settings.characterLockProfiles[profileKey] = value;
    else delete settings.characterLockProfiles[profileKey];
    settings.activeCharacterLockProfileKey = profileKey;
}
