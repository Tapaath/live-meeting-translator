// Language catalogue. `code` is the internal code used everywhere in the app.
// Each engine maps it to its own code.
export const LANGS = [
  { code: 'en', name: 'English',          native: 'English',          flag: 'EN', speech: 'en-US', google: 'en',    azure: 'en',      tts: 'en' },
  { code: 'th', name: 'Thai',             native: 'ไทย',              flag: 'TH', speech: 'th-TH', google: 'th',    azure: 'th',      tts: 'th' },
  { code: 'vi', name: 'Vietnamese',       native: 'Tiếng Việt',       flag: 'VI', speech: null,    google: 'vi',    azure: 'vi',      tts: 'vi' },
  { code: 'zh', name: 'Chinese (Simpl.)', native: '中文 (简体)',       flag: 'ZH', speech: null,    google: 'zh-CN', azure: 'zh-Hans', tts: 'zh' },
  { code: 'km', name: 'Khmer',            native: 'ភាសាខ្មែរ',          flag: 'KM', speech: null,    google: 'km',    azure: 'km',      tts: 'km' },
  { code: 'id', name: 'Indonesian',       native: 'Bahasa Indonesia', flag: 'ID', speech: null,    google: 'id',    azure: 'id',      tts: 'id' },
  { code: 'my', name: 'Burmese',          native: 'မြန်မာ',            flag: 'MY', speech: null,    google: 'my',    azure: 'my',      tts: 'my' },
];

// Languages people speak in the meeting (source).
export const SOURCE_LANGS = LANGS.filter(l => l.speech);

export const byCode = Object.fromEntries(LANGS.map(l => [l.code, l]));

// Reverse lookup from an Azure / BCP-47 code (e.g. "th-TH", "zh-Hans") to internal code.
export function toInternal(code) {
  if (!code) return null;
  const c = code.toLowerCase();
  for (const l of LANGS) {
    if (c === l.azure.toLowerCase() || c === l.google.toLowerCase() || c === l.code || (l.speech && c === l.speech.toLowerCase())) return l.code;
  }
  return c.split('-')[0];
}
