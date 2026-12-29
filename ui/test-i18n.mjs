// The interface language (i18n/index.js): every registered locale has the same
// coverage checks, placeholders stay intact, and switching the setting changes
// the interface without a reload. Run: node --test test-i18n.mjs (or
// node test-i18n.mjs --missing to list the gaps for every registered locale).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const store = new Map();
globalThis.localStorage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key) };
globalThis.window = globalThis.window || { localStorage: globalThis.localStorage, dispatchEvent() {}, addEventListener() {}, removeEventListener() {} };
globalThis.CustomEvent = globalThis.CustomEvent || class extends Event { constructor(type, init) { super(type); this.detail = init?.detail; } };

const { COMMAND_TABS, WORKSPACES } = await import('./src/commandMap.js');
const { GROUP_ORDER, GROUP_CAPTIONS } = await import('./src/ribbonLayout.js');
const { PAGES, SETTINGS, updateSetting } = await import('./src/settings.js');
const { STEPS } = await import('./src/walkthrough.js');
const { LANGUAGE_DEFINITIONS, languageTag } = await import('./src/i18n/languages.js');
const { TABLES, PREFS_TABLES, t, tPrefs, currentLanguage, LANGUAGES, loadLanguage } = await import('./src/i18n/index.js');
const translatedLanguages = LANGUAGES.filter(language => language.id !== 'en');
await Promise.all(translatedLanguages.map(language => loadLanguage(language.id)));

// The words of the ribbon: workspaces, tabs, groups, buttons, captions, sections and kinds.
export function ribbonWords() {
  const words = new Set([...WORKSPACES.map(space => space.label), ...GROUP_ORDER, ...Object.values(GROUP_CAPTIONS)]);
  for (const tab of COMMAND_TABS) {
    words.add(tab.label);
    for (const panel of tab.panels) {
      words.add(panel.label);
      for (const command of panel.commands.flatMap(command => [command, ...(command.more || [])])) for (const word of [command.label, command.caption, command.group, command.section]) if (word) words.add(word);
    }
  }
  for (const step of STEPS) { words.add(step.title); words.add(step.hint); }   // Get started on the Start page, shown through t(step.title)
  return [...words].filter(Boolean);
}
// The ribbon tips: the line under a button's name in its tooltip and in the menus.
export function ribbonTips() {
  const tips = new Set();
  for (const tab of COMMAND_TABS) for (const panel of tab.panels) for (const command of panel.commands.flatMap(command => [command, ...(command.more || [])])) if (command.tip) tips.add(command.tip);
  return [...tips];
}
// The words of the Preferences window: pages, groups, sections, labels and choices (help texts are a later step).
export function settingsWords() {
  const words = new Set(PAGES.flatMap(page => [page.label, page.group]));
  for (const row of SETTINGS) { words.add(row.label); words.add(row.section); for (const option of row.options || []) words.add(String(option.label)); }
  return [...words].filter(Boolean);
}
// Every literal the code hands to t(): t('…'), t("…") and both sides of t(test ? '…' : '…').
const quoted = `'((?:[^'\\\\\\n]|\\\\.)*)'|"((?:[^"\\\\\\n]|\\\\.)*)"`;
const unescape = text => text.replace(/\\(['"\\])/g, '$1');
export function codeWords(root = 'src') {
  const files = [], walk = dir => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) { if (name !== 'i18n') walk(path); } else if (/\.(jsx?|mjs)$/.test(name)) files.push(path); } };
  walk(root);
  const words = new Map();
  const plain = new RegExp(`\\bt\\(\\s*(?:${quoted})`, 'g');
  const ternary = new RegExp(`\\bt\\((?:[^'"()\\n]|\\([^()\\n]*\\))*?\\?\\s*(?:${quoted})\\s*:\\s*(?:${quoted})`, 'g');
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    if (!/i18n\/index\.js/.test(source)) continue;
    for (const match of source.matchAll(plain)) { const word = unescape(match[1] ?? match[2]); if (!words.has(word)) words.set(word, file); }
    for (const match of source.matchAll(ternary)) for (const word of [match[1] ?? match[2], match[3] ?? match[4]].map(unescape)) if (!words.has(word)) words.set(word, file);
  }
  return words;
}

const holes = text => [...String(text).matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort().join(',');
const tableFor = id => TABLES[id] || {};
const prefsFor = id => PREFS_TABLES[id] || {};
const missingFor = id => {
  const table = tableFor(id), prefs = prefsFor(id);
  return [...new Set([
    ...ribbonWords().filter(word => !(word in table)),
    ...ribbonTips().filter(tip => !(tip in table)),
    ...settingsWords().filter(word => !(word in prefs) && !(word in table)),
    ...[...codeWords().keys()].filter(word => !(word in table) && !(word in prefs)),
  ])];
};

if (process.argv.includes('--missing')) {
  for (const language of translatedLanguages) {
    console.log(`## ${language.id}`);
    for (const word of missingFor(language.id)) console.log(JSON.stringify(word));
  }
  process.exit(0);
}

test('the registry and Preferences expose the same interface languages', () => {
  assert.deepEqual(LANGUAGES.map(language => language.id), LANGUAGE_DEFINITIONS.map(language => language.id));
  assert.deepEqual(LANGUAGES.map(language => language.label), LANGUAGE_DEFINITIONS.map(language => language.label));
  const row = SETTINGS.find(item => item.id === 'general.language');
  assert.ok(row, 'Preferences > General has a Language setting');
  assert.deepEqual(row.options.map(option => [option.value, option.label]), LANGUAGES.map(language => [language.id, language.label]));
  assert.equal(row.default, 'en');
});

test('every registered translated language has a loaded table', () => {
  for (const language of translatedLanguages) {
    assert.ok(TABLES[language.id], `${language.id} has a translation table`);
    assert.ok(PREFS_TABLES[language.id], `${language.id} has a Preferences table`);
  }
});

for (const language of translatedLanguages) {
  const { id, label } = language;
  test(`${label} covers every ribbon word`, () => {
    const missing = ribbonWords().filter(word => !(word in tableFor(id)));
    assert.deepEqual(missing, [], `${missing.length} ${label} ribbon words have no translation`);
  });

  test(`${label} covers every ribbon tip`, () => {
    const tips = ribbonTips();
    assert.ok(tips.length > 1000, `found ${tips.length} tips`);
    const missing = tips.filter(tip => !(tip in tableFor(id)));
    assert.deepEqual(missing, [], `${missing.length} ${label} ribbon tips have no translation`);
  });

  test(`${label} covers every Preferences word`, () => {
    const missing = settingsWords().filter(word => !(word in prefsFor(id)) && !(word in tableFor(id)));
    assert.deepEqual(missing, [], `${missing.length} ${label} Preferences words have no translation`);
  });

  test(`${label} covers every word the code passes to t()`, () => {
    const words = codeWords();
    assert.ok(words.size > 150, `found ${words.size} t() words: the scan still sees the code`);
    const missing = [...words].filter(([word]) => !(word in tableFor(id)) && !(word in prefsFor(id))).map(([word, file]) => `${file}: ${word}`);
    assert.deepEqual(missing, [], `${missing.length} ${label} strings have no translation`);
  });

  test(`${label} keeps placeholders and non-empty translations`, () => {
    const bad = Object.entries({ ...prefsFor(id), ...tableFor(id) })
      .filter(([english, translated]) => typeof translated !== 'string' || !translated.trim() || holes(english) !== holes(translated))
      .map(([english]) => english);
    assert.deepEqual(bad, []);
  });
}

test('the names the Optimise pages look up from their model are translated in every locale', async () => {
  const { ALGORITHMS, ALGORITHM_NOTES, CLASS_LABEL, DOE_METHODS } = await import('./src/optimize/optimizeModel.js');
  const words = [...ALGORITHMS.map(row => row[1]), ...DOE_METHODS.map(row => row[1]), ...Object.values(ALGORITHM_NOTES), ...Object.values(CLASS_LABEL)];
  for (const language of translatedLanguages) assert.deepEqual(words.filter(word => !(word in tableFor(language.id))), [], language.label);
});

test('every registered language maps to its HTML language tag', () => {
  for (const language of LANGUAGE_DEFINITIONS) assert.equal(languageTag(language.id), language.htmlLang || language.id, language.id);
  assert.equal(languageTag('unknown'), 'en');
});

test('switching the setting changes the ribbon words and missing words fall back to English', () => {
  assert.equal(currentLanguage(), 'en');
  assert.equal(t('Sketch'), 'Sketch');
  assert.equal(t('Search commands'), 'Search commands');
  for (const language of translatedLanguages) {
    updateSetting('general.language', language.id);
    assert.equal(currentLanguage(), language.id);
    assert.equal(t('Sketch'), tableFor(language.id).Sketch);
    assert.equal(tPrefs('Language'), prefsFor(language.id).Language || tableFor(language.id).Language);
    assert.equal(t('A word nobody has translated'), 'A word nobody has translated');
  }
  updateSetting('general.language', 'en');
  assert.equal(currentLanguage(), 'en');
  assert.equal(t('Sketch'), 'Sketch');
  assert.ok(JSON.parse(store.get('mt-studio.settings.v1') || '{}').values !== undefined, 'the choice is saved with the other settings');
});

test('the command map stays English because translations affect presentation only', () => {
  const language = translatedLanguages[0];
  updateSetting('general.language', language.id);
  const sourceLabels = COMMAND_TABS.find(tab => tab.id === 'sketch').panels[0].commands.map(command => command.label);
  assert.deepEqual(sourceLabels.slice(0, 2).map(label => t(label)), sourceLabels.slice(0, 2).map(label => tableFor(language.id)[label]));
  assert.equal(COMMAND_TABS.find(tab => tab.id === 'sketch').label, 'Sketch', 'the command map itself stays English');
  updateSetting('general.language', 'en');
});
