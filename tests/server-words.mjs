// Phase 7: every message the server can give has its Arabic, or stands in the list of technical ones below. Read from the code itself, so that
// a new message cannot be forgotten.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SERVER_WORDS, serverWords } from '../web/js/server-words.js';
import { registerDictionaries, setLocale } from '../web/js/i18n.js';

// asked for wrongly by a program, or only on the owner's own computer: a person never meets them in the web version
const TECHNICAL = [/^Invalid (local )?host$/, /^Cross-/, /^Bad /, /^Authentication required$/, /^Not found$/, /is required|are required|must be|is not valid|is not a valid|expected PNG|^Missing /, /^Valid /, /^Malformed|^Invalid /, /^No saved projects|^No history|^Snapshot for|^Failed to|^Which (link|model)\?|concept package/i,
  /^CAD file|requested CAD|^DWG conversion failed|^Local render failed|ExpoDesignAI|^Server environment variable|^Message cannot|^Image too large|^Nothing to give back|^Not everything could|^Unknown role/, /^(not allowed|svg|Non-finite JSON number|Number is too large|Expected a JSON object|no full years returned|incomplete weather data)$|^Unsupported AI provider/, /^The answer is empty|^This link has ended$|^Choose an option and give|^No more answers/];     // the last ones: the page of the client, in the language of the report
const src = ['server.py', 'teamwork.py'].map((f) => fs.readFileSync(f, 'utf8')).join('\n'), said = new Set();
for (const re of [/_err\(\s*\d+,\s*f?"((?:[^"\\]|\\.)*)"/g, /"detail":\s*f?"((?:[^"\\]|\\.)*)"/g, /raise (?:ValueError|LookupError|PermissionError)\(f?"((?:[^"\\]|\\.)*)"/g, /return \(?\d{3},\s*f?"((?:[^"\\]|\\.)*)"/g, /^TWIN_DOWN = "((?:[^"\\]|\\.)*)"/gm, /return f"(Your cloud(?:[^"\\]|\\.)*)"/g]) for (const m of src.matchAll(re)) said.add(m[1].replace(/\{[^{}]+\}/g, 'X1'));
const python = said.size;
assert.ok(python > 90, `only ${python} messages were found`);
const same = [...said].filter((s) => serverWords(s, 'General.') !== s); assert.deepEqual(same, [], 'English pages show the words of the server as they are');
registerDictionaries(...['en', 'ar'].map((l) => JSON.parse(fs.readFileSync(`web/locales/${l}.json`, 'utf8')))); await setLocale('ar', { persist: false });
const missing = [...said].filter((s) => !/[؀-ۿ]/.test(serverWords(s)) && !TECHNICAL.some((r) => r.test(s)));
assert.deepEqual(missing, [], 'these messages of the server have no Arabic (web/js/server-words.js)');
const unused = SERVER_WORDS.filter(([, e]) => !src.includes(e.split('{')[0]) && !/account service gave|request was cancelled|confidential project\. Choose|already in the project/.test(e)).map(([k]) => k); assert.deepEqual(unused, [], 'words for messages the server no longer gives');
assert.match(serverWords('Weather data is not reachable (URLError). Check the internet connection.'), /\(⁨?URLError⁩?\)|\(URLError\)/); assert.match(serverWords('You have 25 live links. Stop one first.'), /25/);
assert.match(serverWords('lat and lon are required', 'تعذر ذلك.'), /^تعذر ذلك\. \(\u2066lat and lon are required\u2069\)$/); assert.equal(serverWords(null, 'x'), 'x'); assert.equal(serverWords(undefined), '');
console.log(`server words: ${python} messages, all with Arabic or technical`);
