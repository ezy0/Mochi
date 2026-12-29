/**
 * romaji.js — Client-side romaji → kana conversion (real-time).
 *
 * Mirrors app/services/romaji.py for instant feedback without network
 * round-trips: change both together. The shared cases in
 * tests/romaji_cases.json check that they agree.
 */

const ROMAJI_MAP = [
    // Four-char
    ["xtsu", "っ"],
    // Three-char digraphs
    ["sha", "しゃ"], ["shi", "し"], ["shu", "しゅ"], ["sho", "しょ"],
    ["sya", "しゃ"], ["syu", "しゅ"], ["syo", "しょ"], ["zya", "じゃ"], ["zyu", "じゅ"], ["zyo", "じょ"],
    ["chi", "ち"], ["tsu", "つ"],
    ["cha", "ちゃ"], ["chu", "ちゅ"], ["cho", "ちょ"],
    ["tya", "ちゃ"], ["tyi", "ちぃ"], ["tyu", "ちゅ"], ["tye", "ちぇ"], ["tyo", "ちょ"],
    ["nya", "にゃ"], ["nyi", "にぃ"], ["nyu", "にゅ"], ["nye", "にぇ"], ["nyo", "にょ"],
    ["hya", "ひゃ"], ["hyi", "ひぃ"], ["hyu", "ひゅ"], ["hye", "ひぇ"], ["hyo", "ひょ"],
    ["mya", "みゃ"], ["myi", "みぃ"], ["myu", "みゅ"], ["mye", "みぇ"], ["myo", "みょ"],
    ["rya", "りゃ"], ["ryi", "りぃ"], ["ryu", "りゅ"], ["rye", "りぇ"], ["ryo", "りょ"],
    ["kya", "きゃ"], ["kyi", "きぃ"], ["kyu", "きゅ"], ["kye", "きぇ"], ["kyo", "きょ"],
    ["gya", "ぎゃ"], ["gyi", "ぎぃ"], ["gyu", "ぎゅ"], ["gye", "ぎぇ"], ["gyo", "ぎょ"],
    ["bya", "びゃ"], ["byi", "びぃ"], ["byu", "びゅ"], ["bye", "びぇ"], ["byo", "びょ"],
    ["pya", "ぴゃ"], ["pyi", "ぴぃ"], ["pyu", "ぴゅ"], ["pye", "ぴぇ"], ["pyo", "ぴょ"],
    ["jya", "じゃ"], ["jyi", "じぃ"], ["jyu", "じゅ"], ["jye", "じぇ"], ["jyo", "じょ"],
    ["dya", "ぢゃ"], ["dyi", "ぢぃ"], ["dyu", "ぢゅ"], ["dye", "ぢぇ"], ["dyo", "ぢょ"],
    // Sounds used in loanwords
    ["she", "しぇ"], ["che", "ちぇ"],
    ["tsa", "つぁ"], ["tsi", "つぃ"], ["tse", "つぇ"], ["tso", "つぉ"],
    ["thi", "てぃ"], ["thu", "てゅ"], ["dhi", "でぃ"], ["dhu", "でゅ"],
    ["twu", "とぅ"], ["dwu", "どぅ"],
    ["fya", "ふゃ"], ["fyu", "ふゅ"], ["fyo", "ふょ"], ["vyu", "ゔゅ"],
    ["kwa", "くぁ"], ["kwi", "くぃ"], ["kwe", "くぇ"], ["kwo", "くぉ"], ["gwa", "ぐぁ"],
    // Obsolete kana (same spelling as Japanese input methods)
    ["wyi", "ゐ"], ["wye", "ゑ"],
    // Two-char
    ["va", "ゔぁ"], ["vi", "ゔぃ"], ["vu", "ゔ"], ["ve", "ゔぇ"], ["vo", "ゔぉ"],
    ["ka", "か"], ["ki", "き"], ["ku", "く"], ["ke", "け"], ["ko", "こ"],
    ["sa", "さ"], ["si", "し"], ["su", "す"], ["se", "せ"], ["so", "そ"],
    ["ta", "た"], ["ti", "ち"], ["tu", "つ"], ["te", "て"], ["to", "と"],
    ["na", "な"], ["ni", "に"], ["nu", "ぬ"], ["ne", "ね"], ["no", "の"],
    ["ha", "は"], ["hi", "ひ"], ["hu", "ふ"], ["he", "へ"], ["ho", "ほ"],
    ["ma", "ま"], ["mi", "み"], ["mu", "む"], ["me", "め"], ["mo", "も"],
    ["ra", "ら"], ["ri", "り"], ["ru", "る"], ["re", "れ"], ["ro", "ろ"],
    ["ya", "や"], ["yi", "い"], ["yu", "ゆ"], ["ye", "いぇ"], ["yo", "よ"],
    ["wa", "わ"], ["wi", "うぃ"], ["we", "うぇ"], ["wo", "を"],
    ["ga", "が"], ["gi", "ぎ"], ["gu", "ぐ"], ["ge", "げ"], ["go", "ご"],
    ["za", "ざ"], ["zi", "じ"], ["zu", "ず"], ["ze", "ぜ"], ["zo", "ぞ"],
    ["da", "だ"], ["di", "ぢ"], ["du", "づ"], ["de", "で"], ["do", "ど"],
    ["ba", "ば"], ["bi", "び"], ["bu", "ぶ"], ["be", "べ"], ["bo", "ぼ"],
    ["pa", "ぱ"], ["pi", "ぴ"], ["pu", "ぷ"], ["pe", "ぺ"], ["po", "ぽ"],
    ["fa", "ふぁ"], ["fi", "ふぃ"], ["fu", "ふ"], ["fe", "ふぇ"], ["fo", "ふぉ"],
    ["ja", "じゃ"], ["ji", "じ"], ["ju", "じゅ"], ["je", "じぇ"], ["jo", "じょ"],
    // Single vowels
    ["a", "あ"], ["i", "い"], ["u", "う"], ["e", "え"], ["o", "お"],
    // N
    ["n", "ん"],
];

const MAP_DICT = Object.fromEntries(ROMAJI_MAP);
const MAX_LEN = Math.max(...ROMAJI_MAP.map(([k]) => k.length));
// "mm" is んm, not っm
const GEMINATE = new Set("bcdfghjklpqrstvwxyz");

// In katakana these spellings mean the loanword sound (paatii → パーティー),
// while in hiragana they are the Kunrei/IME spelling of ち, ぢ, つ, づ…
const KATAKANA_OVERRIDES = {
    "ti": "てぃ", "di": "でぃ", "tu": "とぅ", "du": "どぅ", "dyu": "でゅ", "wo": "うぉ",
};

// Particles written differently from how they sound, when they are a separate word.
const PARTICLES = { "wa": "は", "o": "を", "wo": "を", "e": "へ" };

// Fixed expressions that contain the particle は.
const FIXED_SPELLINGS = {
    "こんにちわ": "こんにちは", "こんばんわ": "こんばんは", "でわ": "では",
};

// ō is almost always おう in Japanese words, but a plain long o (ー) in loanwords.
const MACRONS = { "ā": "aa", "ī": "ii", "ū": "uu", "ē": "ee", "ō": "ou" };
const CIRCUMFLEX = { "â": "ā", "î": "ī", "û": "ū", "ê": "ē", "ô": "ō", "’": "'" };

/** Convert a single romaji word (no spaces) to hiragana characters. */
function convertWord(text, katakana) {
    const result = [];
    let i = 0;

    while (i < text.length) {
        if (text[i] === "'" || text[i] === "-") {
            i++;
            continue;
        }

        const next = text[i + 1];

        // Geminate consonant → っ: repeated consonant, or "tch" (matcha)
        if ((text[i] === next && GEMINATE.has(next)) || text.startsWith("tch", i)) {
            result.push("っ");
            i++;
            continue;
        }

        // n before consonant (not y) → ん; also m in "shimbun"
        if (next && ((text[i] === "n" && !"aiueoyn".includes(next)) ||
                     (text[i] === "m" && "bpm".includes(next)))) {
            result.push("ん");
            i++;
            continue;
        }

        // Greedy longest match
        let matched = false;
        for (let size = Math.min(MAX_LEN, text.length - i); size > 0; size--) {
            const chunk = text.substring(i, i + size);
            const kana = (katakana && KATAKANA_OVERRIDES[chunk]) || MAP_DICT[chunk];
            if (kana) {
                result.push(kana);
                i += size;
                matched = true;
                break;
            }
        }

        if (!matched) {
            result.push(text[i]);
            i++;
        }
    }

    return result.join("");
}

/** Convert romaji to a list of words written with hiragana characters. */
function convertWords(text, katakana) {
    text = text.normalize("NFC").toLowerCase()
        .replace(/[âîûêô’]/g, (c) => CIRCUMFLEX[c])
        .replace(/[āīūēō]/g, (c) => (katakana && c === "ō" ? "oo" : MACRONS[c]));

    const words = [];
    let afterWord = false; // a particle always follows another word
    for (const token of text.match(/[?!.,]+|[^\s?!.,]+/g) || []) {
        if ("?!.,".includes(token[0])) {
            words.push(token);
            afterWord = false;
            continue;
        }
        if (Object.hasOwn(PARTICLES, token) && (afterWord || token === "wo")) {
            words.push(PARTICLES[token]);
        } else {
            const kana = convertWord(token, katakana);
            words.push(FIXED_SPELLINGS[kana] || kana);
        }
        afterWord = true;
    }
    return words;
}

/**
 * Convert a romaji string to hiragana.
 * @param {string} text
 * @returns {string}
 */
function romajiToHiragana(text) {
    return convertWords(text, false).join("");
}

/**
 * Map hiragana characters to their inherent vowel (a/i/u/e/o).
 */
const HIRAGANA_VOWEL_MAP = {
    "あ":"a","い":"i","う":"u","え":"e","お":"o",
    "か":"a","き":"i","く":"u","け":"e","こ":"o",
    "が":"a","ぎ":"i","ぐ":"u","げ":"e","ご":"o",
    "さ":"a","し":"i","す":"u","せ":"e","そ":"o",
    "ざ":"a","じ":"i","ず":"u","ぜ":"e","ぞ":"o",
    "た":"a","ち":"i","つ":"u","て":"e","と":"o",
    "だ":"a","ぢ":"i","づ":"u","で":"e","ど":"o",
    "な":"a","に":"i","ぬ":"u","ね":"e","の":"o",
    "は":"a","ひ":"i","ふ":"u","へ":"e","ほ":"o",
    "ば":"a","び":"i","ぶ":"u","べ":"e","ぼ":"o",
    "ぱ":"a","ぴ":"i","ぷ":"u","ぺ":"e","ぽ":"o",
    "ま":"a","み":"i","む":"u","め":"e","も":"o",
    "や":"a","ゆ":"u","よ":"o",
    "ら":"a","り":"i","る":"u","れ":"e","ろ":"o",
    "わ":"a","ゐ":"i","ゑ":"e","を":"o",
    "ゔ":"u",
    "ゃ":"a","ゅ":"u","ょ":"o",
    "ぁ":"a","ぃ":"i","ぅ":"u","ぇ":"e","ぉ":"o",
};

const HIRAGANA_VOWELS = {"あ":"a","い":"i","う":"u","え":"e","お":"o"};

/**
 * Convert hiragana text to katakana.
 * Long vowels are replaced with ー (chōon mark) as is standard in katakana.
 * @param {string} text
 * @returns {string}
 */
function hiraganaToKatakana(text) {
    const result = [];
    let prevVowel = null;

    for (const ch of text) {
        const code = ch.charCodeAt(0);

        if (HIRAGANA_VOWELS[ch] !== undefined) {
            const vowel = HIRAGANA_VOWELS[ch];
            if (prevVowel === vowel) {
                // This vowel extends the previous syllable → use chōon
                result.push("ー");
                // prevVowel stays the same
            } else {
                // Standalone vowel starting a new syllable
                result.push(String.fromCharCode(code + 0x60));
                prevVowel = vowel;
            }
        } else if (code >= 0x3041 && code <= 0x3096) {
            // Regular hiragana → convert to katakana
            result.push(String.fromCharCode(code + 0x60));
            prevVowel = HIRAGANA_VOWEL_MAP[ch] || null;
        } else {
            // Non-hiragana character
            result.push(ch);
            prevVowel = null;
        }
    }

    return result.join("");
}

const VOWEL_TO_HIRAGANA = {"a":"あ","i":"い","u":"う","e":"え","o":"お"};

/**
 * Convert katakana text to hiragana.
 * The chōon mark ー is expanded back to the appropriate vowel.
 * @param {string} text
 * @returns {string}
 */
function katakanaToHiragana(text) {
    const result = [];
    for (const ch of text) {
        const code = ch.charCodeAt(0);
        if (ch === "ー") {
            // Expand chōon to the vowel of the previous hiragana character
            if (result.length > 0) {
                const last = result[result.length - 1];
                const v = HIRAGANA_VOWEL_MAP[last];
                result.push(v ? VOWEL_TO_HIRAGANA[v] : "ー");
            } else {
                result.push("ー");
            }
        } else if (code >= 0x30A1 && code <= 0x30F6) {
            result.push(String.fromCharCode(code - 0x60));
        } else {
            result.push(ch);
        }
    }
    return result.join("");
}

/**
 * Convert romaji directly to katakana.
 * @param {string} text
 * @returns {string}
 */
function romajiToKatakana(text) {
    // Word by word, so a vowel is never merged with the previous word into ー
    return convertWords(text, true).map(hiraganaToKatakana).join("");
}

/**
 * Normalize kana to the requested script.
 * @param {string} text
 * @param {"hiragana"|"katakana"} script
 * @returns {string}
 */
function toKanaScript(text, script = "hiragana") {
    const hira = katakanaToHiragana(text || "");
    return script === "katakana" ? hiraganaToKatakana(hira) : hira;
}

/**
 * Detect the script of a stored word (hiragana unless it has any katakana).
 * @param {string} text
 * @returns {"hiragana"|"katakana"}
 */
function detectKanaScript(text) {
    return /[\u30A1-\u30FF]/.test(text || "") ? "katakana" : "hiragana";
}

/**
 * Check a romaji answer against a word, whatever script it is practised in.
 *
 * Besides the exact kana, it accepts the word's own romaji typed without
 * spaces ("sakkaaoshimasu") and spellings that only differ between scripts
 * ("tizu" for チズ).
 * @param {string} answer
 * @param {{romaji: string, hiragana: string}} word
 * @param {"hiragana"|"katakana"} script
 * @returns {boolean}
 */
function isCorrectReading(answer, word, script) {
    const clean = (text) => text.replace(/[\s?!.,]+/g, "");
    const convert = script === "katakana" ? romajiToKatakana : romajiToHiragana;
    return clean(convert(answer)) === clean(toKanaScript(word.hiragana, script))
        || clean(romajiToHiragana(answer)) === clean(toKanaScript(word.hiragana, "hiragana"))
        || romajiToHiragana(clean(answer)) === romajiToHiragana(clean(word.romaji));
}

// Kana that sound like a more common one, so its romaji is right for both
const KANA_SAME_SOUND = {
    "を": "お", "ぢ": "じ", "づ": "ず", "ぢゃ": "じゃ", "ぢゅ": "じゅ", "ぢょ": "じょ",
};

/**
 * Check the reading given for a single kana.
 * @param {string} answer - romaji, in any common spelling (shi/si, fu/hu…)
 * @param {string} hiragana
 * @returns {boolean}
 */
function isCorrectKana(answer, hiragana) {
    const typed = romajiToHiragana(answer).replace("んん", "ん"); // "nn" is how ん is typed
    return typed === hiragana || typed === KANA_SAME_SOUND[hiragana];
}

// Export for use in other scripts
window.romajiToHiragana = romajiToHiragana;
window.hiraganaToKatakana = hiraganaToKatakana;
window.romajiToKatakana = romajiToKatakana;
window.katakanaToHiragana = katakanaToHiragana;
window.toKanaScript = toKanaScript;
window.detectKanaScript = detectKanaScript;
window.isCorrectReading = isCorrectReading;
window.isCorrectKana = isCorrectKana;
window.KANA_SAME_SOUND = KANA_SAME_SOUND;
