// The interface language registry. Keep this as the one place that knows which
// interface languages exist, how they are named in Preferences, which table to
// load, and which language tag belongs on the document root.
//
// English is the source language and has no lazy table. Every other registered
// language must provide a loader that resolves to the locale module's default
// table and optional `prefs` table.
const DEFINITIONS = [
  { id: 'en', label: 'English', htmlLang: 'en' },
  { id: 'sv', label: 'Svenska', htmlLang: 'sv', load: () => import('./sv.js') },
].map(definition => Object.freeze(definition));

export const LANGUAGE_DEFINITIONS = Object.freeze(DEFINITIONS);
export const LANGUAGES = Object.freeze(DEFINITIONS.map(({ id, label }) => Object.freeze({ id, label })));
export const LANGUAGE_OPTIONS = Object.freeze(LANGUAGES.map(({ id, label }) => Object.freeze([id, label])));

const BY_ID = new Map(DEFINITIONS.map(definition => [definition.id, definition]));
export const languageDefinition = id => BY_ID.get(id) || BY_ID.get('en');
export const languageTag = id => languageDefinition(id).htmlLang;
