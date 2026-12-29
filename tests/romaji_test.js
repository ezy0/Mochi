// Runs the shared cases against app/static/js/romaji.js (called by test_romaji.py).
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const cases = JSON.parse(fs.readFileSync(path.join(__dirname, "romaji_cases.json"), "utf8"));
const source = fs.readFileSync(path.join(__dirname, "../app/static/js/romaji.js"), "utf8");
const window = {};
vm.runInNewContext(source, { window });

for (const [romaji, kana] of Object.entries(cases.hiragana)) {
    assert.strictEqual(window.romajiToHiragana(romaji), kana, romaji);
}
for (const [romaji, kana] of Object.entries(cases.katakana)) {
    assert.strictEqual(window.romajiToKatakana(romaji), kana, romaji);
}
for (const { answer, romaji, kana, script, ok } of cases.answers) {
    assert.strictEqual(
        window.isCorrectReading(answer, { romaji, hiragana: kana }, script), ok,
        `${answer} for ${kana} in ${script}`
    );
}
for (const { answer, kana, ok } of cases.single_kana) {
    assert.strictEqual(window.isCorrectKana(answer, kana), ok, `${answer} for ${kana}`);
}
