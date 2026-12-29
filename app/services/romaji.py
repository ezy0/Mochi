"""Romaji → kana conversion.

Uses a greedy longest-match algorithm over a mapping table, applied word by
word so that particles (wa → は, o → を, e → へ) can be told apart.

`app/static/js/romaji.js` mirrors this module: change both together. The shared
cases in `tests/romaji_cases.json` check that they agree.
"""
import re
import unicodedata

# Ordered from longest to shortest so the greedy matcher works.
_ROMAJI_MAP: list[tuple[str, str]] = [
    # Four-character combinations
    ("xtsu", "っ"),
    # Three-character combinations (digraphs with y-row)
    ("sha", "しゃ"), ("shi", "し"), ("shu", "しゅ"), ("sho", "しょ"),
    ("sya", "しゃ"), ("syu", "しゅ"), ("syo", "しょ"), ("zya", "じゃ"), ("zyu", "じゅ"), ("zyo", "じょ"),
    ("chi", "ち"), ("tsu", "つ"),
    ("cha", "ちゃ"), ("chu", "ちゅ"), ("cho", "ちょ"),
    ("tya", "ちゃ"), ("tyi", "ちぃ"), ("tyu", "ちゅ"), ("tye", "ちぇ"), ("tyo", "ちょ"),
    ("nya", "にゃ"), ("nyi", "にぃ"), ("nyu", "にゅ"), ("nye", "にぇ"), ("nyo", "にょ"),
    ("hya", "ひゃ"), ("hyi", "ひぃ"), ("hyu", "ひゅ"), ("hye", "ひぇ"), ("hyo", "ひょ"),
    ("mya", "みゃ"), ("myi", "みぃ"), ("myu", "みゅ"), ("mye", "みぇ"), ("myo", "みょ"),
    ("rya", "りゃ"), ("ryi", "りぃ"), ("ryu", "りゅ"), ("rye", "りぇ"), ("ryo", "りょ"),
    ("kya", "きゃ"), ("kyi", "きぃ"), ("kyu", "きゅ"), ("kye", "きぇ"), ("kyo", "きょ"),
    ("gya", "ぎゃ"), ("gyi", "ぎぃ"), ("gyu", "ぎゅ"), ("gye", "ぎぇ"), ("gyo", "ぎょ"),
    ("bya", "びゃ"), ("byi", "びぃ"), ("byu", "びゅ"), ("bye", "びぇ"), ("byo", "びょ"),
    ("pya", "ぴゃ"), ("pyi", "ぴぃ"), ("pyu", "ぴゅ"), ("pye", "ぴぇ"), ("pyo", "ぴょ"),
    ("jya", "じゃ"), ("jyi", "じぃ"), ("jyu", "じゅ"), ("jye", "じぇ"), ("jyo", "じょ"),
    ("dya", "ぢゃ"), ("dyi", "ぢぃ"), ("dyu", "ぢゅ"), ("dye", "ぢぇ"), ("dyo", "ぢょ"),
    # Sounds used in loanwords
    ("she", "しぇ"), ("che", "ちぇ"),
    ("tsa", "つぁ"), ("tsi", "つぃ"), ("tse", "つぇ"), ("tso", "つぉ"),
    ("thi", "てぃ"), ("thu", "てゅ"), ("dhi", "でぃ"), ("dhu", "でゅ"),
    ("twu", "とぅ"), ("dwu", "どぅ"),
    ("fya", "ふゃ"), ("fyu", "ふゅ"), ("fyo", "ふょ"), ("vyu", "ゔゅ"),
    ("kwa", "くぁ"), ("kwi", "くぃ"), ("kwe", "くぇ"), ("kwo", "くぉ"), ("gwa", "ぐぁ"),
    # Obsolete kana (same spelling as Japanese input methods)
    ("wyi", "ゐ"), ("wye", "ゑ"),
    # Two-character combinations
    ("va", "ゔぁ"), ("vi", "ゔぃ"), ("vu", "ゔ"), ("ve", "ゔぇ"), ("vo", "ゔぉ"),
    ("ka", "か"), ("ki", "き"), ("ku", "く"), ("ke", "け"), ("ko", "こ"),
    ("sa", "さ"), ("si", "し"), ("su", "す"), ("se", "せ"), ("so", "そ"),
    ("ta", "た"), ("ti", "ち"), ("tu", "つ"), ("te", "て"), ("to", "と"),
    ("na", "な"), ("ni", "に"), ("nu", "ぬ"), ("ne", "ね"), ("no", "の"),
    ("ha", "は"), ("hi", "ひ"), ("hu", "ふ"), ("he", "へ"), ("ho", "ほ"),
    ("ma", "ま"), ("mi", "み"), ("mu", "む"), ("me", "め"), ("mo", "も"),
    ("ra", "ら"), ("ri", "り"), ("ru", "る"), ("re", "れ"), ("ro", "ろ"),
    ("ya", "や"), ("yi", "い"), ("yu", "ゆ"), ("ye", "いぇ"), ("yo", "よ"),
    ("wa", "わ"), ("wi", "うぃ"), ("we", "うぇ"), ("wo", "を"),
    ("ga", "が"), ("gi", "ぎ"), ("gu", "ぐ"), ("ge", "げ"), ("go", "ご"),
    ("za", "ざ"), ("zi", "じ"), ("zu", "ず"), ("ze", "ぜ"), ("zo", "ぞ"),
    ("da", "だ"), ("di", "ぢ"), ("du", "づ"), ("de", "で"), ("do", "ど"),
    ("ba", "ば"), ("bi", "び"), ("bu", "ぶ"), ("be", "べ"), ("bo", "ぼ"),
    ("pa", "ぱ"), ("pi", "ぴ"), ("pu", "ぷ"), ("pe", "ぺ"), ("po", "ぽ"),
    ("fa", "ふぁ"), ("fi", "ふぃ"), ("fu", "ふ"), ("fe", "ふぇ"), ("fo", "ふぉ"),
    ("ja", "じゃ"), ("ji", "じ"), ("ju", "じゅ"), ("je", "じぇ"), ("jo", "じょ"),
    # Single vowels
    ("a", "あ"), ("i", "い"), ("u", "う"), ("e", "え"), ("o", "お"),
    # N before consonant or end of string
    ("n", "ん"),
    # Small tsu (っ) — geminate consonants handled below
]

# Build a dict for quick lookup and find max key length.
_MAP_DICT: dict[str, str] = {k: v for k, v in _ROMAJI_MAP}
_MAX_LEN = max(len(k) for k in _MAP_DICT)

# In katakana these spellings mean the loanword sound (paatii → パーティー),
# while in hiragana they are the Kunrei/IME spelling of ち, ぢ, つ, づ…
_KATAKANA_OVERRIDES: dict[str, str] = {
    "ti": "てぃ", "di": "でぃ", "tu": "とぅ", "du": "どぅ", "dyu": "でゅ", "wo": "うぉ",
}

# Particles written differently from how they sound, when they are a separate word.
_PARTICLES: dict[str, str] = {"wa": "は", "o": "を", "wo": "を", "e": "へ"}

# Fixed expressions that contain the particle は.
_FIXED_SPELLINGS: dict[str, str] = {
    "こんにちわ": "こんにちは", "こんばんわ": "こんばんは", "でわ": "では",
}

# Long vowels with a macron. ō is almost always おう in Japanese words, but a
# plain long o (ー) in loanwords.
_MACRONS: dict[str, str] = {"ā": "aa", "ī": "ii", "ū": "uu", "ē": "ee", "ō": "ou"}
_CIRCUMFLEX = str.maketrans("âîûêô’", "āīūēō'")

_PUNCTUATION = "?!.,"
_TOKEN_RE = re.compile(r"[?!.,]+|[^\s?!.,]+")
_ALLOWED_RE = re.compile(r"[a-zāīūēō\s'\-?!.,]+")

# Consonants that trigger gemination (っ) when doubled ("mm" is んm, not っm).
_GEMINATE_CONSONANTS = set("bcdfghjklpqrstvwxyz")


_HIRAGANA_VOWEL_MAP = {
    # Vowels
    "あ": "a", "い": "i", "う": "u", "え": "e", "お": "o",
    # K-row
    "か": "a", "き": "i", "く": "u", "け": "e", "こ": "o",
    # G-row
    "が": "a", "ぎ": "i", "ぐ": "u", "げ": "e", "ご": "o",
    # S-row
    "さ": "a", "し": "i", "す": "u", "せ": "e", "そ": "o",
    # Z-row
    "ざ": "a", "じ": "i", "ず": "u", "ぜ": "e", "ぞ": "o",
    # T-row
    "た": "a", "ち": "i", "つ": "u", "て": "e", "と": "o",
    # D-row
    "だ": "a", "ぢ": "i", "づ": "u", "で": "e", "ど": "o",
    # N-row
    "な": "a", "に": "i", "ぬ": "u", "ね": "e", "の": "o",
    # H-row
    "は": "a", "ひ": "i", "ふ": "u", "へ": "e", "ほ": "o",
    # B-row
    "ば": "a", "び": "i", "ぶ": "u", "べ": "e", "ぼ": "o",
    # P-row
    "ぱ": "a", "ぴ": "i", "ぷ": "u", "ぺ": "e", "ぽ": "o",
    # M-row
    "ま": "a", "み": "i", "む": "u", "め": "e", "も": "o",
    # Y-row
    "や": "a", "ゆ": "u", "よ": "o",
    # R-row
    "ら": "a", "り": "i", "る": "u", "れ": "e", "ろ": "o",
    # W-row
    "わ": "a", "ゐ": "i", "ゑ": "e", "を": "o",
    # N
    "ん": None,
    "ゔ": "u",
    # Small kana (used in digraphs — vowel of the small char determines the combo's vowel)
    "ゃ": "a", "ゅ": "u", "ょ": "o",
    "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o",
}

# Hiragana standalone vowels → their vowel category
_HIRAGANA_VOWEL_CHARS = {"あ": "a", "い": "i", "う": "u", "え": "e", "お": "o"}

_VOWEL_TO_HIRAGANA = {"a": "あ", "i": "い", "u": "う", "e": "え", "o": "お"}


def _normalize_romaji(text: str) -> str:
    return unicodedata.normalize("NFC", text).lower().translate(_CIRCUMFLEX).strip()


def _convert_word(text: str, katakana: bool) -> str:
    """Convert a single romaji word (no spaces) to hiragana characters."""
    result: list[str] = []
    ignore_chars = {"'", "-"}
    i = 0
    length = len(text)

    while i < length:
        if text[i] in ignore_chars:
            i += 1
            continue

        # --- Geminate consonant (っ): repeated consonant, or "tch" (matcha) ---
        if (
            i + 1 < length
            and text[i] == text[i + 1]
            and text[i] in _GEMINATE_CONSONANTS
        ) or text.startswith("tch", i):
            result.append("っ")
            i += 1  # skip one of the pair, next iteration will consume the syllable
            continue

        # --- 'n' before a consonant (not 'y') → ん; also 'm' in "shimbun" ---
        if i + 1 < length:
            next_ch = text[i + 1]
            if (text[i] == "n" and next_ch not in "aiueoyn") or (
                text[i] == "m" and next_ch in "bpm"
            ):
                result.append("ん")
                i += 1
                continue

        # --- Greedy longest match ---
        for size in range(min(_MAX_LEN, length - i), 0, -1):
            chunk = text[i : i + size]
            kana = (_KATAKANA_OVERRIDES.get(chunk) if katakana else None) or _MAP_DICT.get(chunk)
            if kana:
                result.append(kana)
                i += size
                break
        else:
            # Keep unrecognised characters as-is
            result.append(text[i])
            i += 1

    return "".join(result)


def _convert_words(text: str, katakana: bool) -> list[str]:
    """Convert romaji to a list of words written with hiragana characters."""
    text = _normalize_romaji(text)
    for macron, vowels in _MACRONS.items():
        text = text.replace(macron, "oo" if katakana and macron == "ō" else vowels)

    words: list[str] = []
    after_word = False  # a particle always follows another word
    for token in _TOKEN_RE.findall(text):
        if token[0] in _PUNCTUATION:
            words.append(token)
            after_word = False
            continue
        if token in _PARTICLES and (after_word or token == "wo"):
            words.append(_PARTICLES[token])
        else:
            kana = _convert_word(token, katakana)
            words.append(_FIXED_SPELLINGS.get(kana, kana))
        after_word = True
    return words


def romaji_to_hiragana(text: str) -> str:
    """Convert a romaji string to hiragana.

    Examples
    --------
    >>> romaji_to_hiragana("sakura")
    'さくら'
    >>> romaji_to_hiragana("konnichiwa")
    'こんにちは'
    >>> romaji_to_hiragana("gakkou")
    'がっこう'
    >>> romaji_to_hiragana("sakkaa o shimasu")
    'さっかあをします'
    """
    return "".join(_convert_words(text, katakana=False))


def romaji_error(text: str) -> str | None:
    """Explain why a romaji string cannot become kana, or None if it can."""
    if not _ALLOWED_RE.fullmatch(_normalize_romaji(text)):
        return "El romaji solo admite letras latinas, espacios, guiones y apóstrofos."
    kana = romaji_to_hiragana(text)
    leftover = "".join(re.findall(r"[a-z]", kana))
    if leftover:
        return f"El romaji no es válido: no se puede convertir «{leftover}» a kana."
    if not re.search(r"[\u3041-\u3096]", kana):
        return "El romaji no puede estar vacío."
    return None


def _hiragana_vowel(ch: str) -> str | None:
    """Return the inherent vowel (a/i/u/e/o) of a hiragana character, or None."""
    return _HIRAGANA_VOWEL_MAP.get(ch)


def hiragana_to_katakana(text: str) -> str:
    """Convert hiragana text to katakana.

    Long vowels are replaced with ー (chōon mark) as is standard in katakana.
    Characters outside hiragana range are preserved as-is.
    """
    result: list[str] = []
    prev_vowel: str | None = None  # Tracks the vowel of the previous syllable

    for ch in text:
        code = ord(ch)

        if ch in _HIRAGANA_VOWEL_CHARS:
            vowel = _HIRAGANA_VOWEL_CHARS[ch]
            if prev_vowel == vowel:
                # This vowel extends the previous syllable → use chōon
                result.append("ー")
                # prev_vowel stays the same (ー extends it)
            else:
                # Standalone vowel starting a new syllable
                result.append(chr(code + 0x60))
                prev_vowel = vowel
        elif 0x3041 <= code <= 0x3096:
            # Regular hiragana → convert to katakana
            result.append(chr(code + 0x60))
            prev_vowel = _hiragana_vowel(ch)
        else:
            # Non-hiragana (punctuation, kanji, etc.)
            result.append(ch)
            prev_vowel = None

    return "".join(result)


def _katakana_vowel_hiragana(ch: str) -> str | None:
    """Return the hiragana vowel corresponding to a katakana character's vowel column."""
    # Convert katakana to hiragana first, then look up its vowel
    code = ord(ch)
    if 0x30A1 <= code <= 0x30F6:
        hira = chr(code - 0x60)
        vowel = _hiragana_vowel(hira)
        return _VOWEL_TO_HIRAGANA.get(vowel) if vowel else None
    return None


def katakana_to_hiragana(text: str) -> str:
    """Convert katakana text to hiragana.

    The chōon mark ー is converted back to the appropriate hiragana vowel
    based on the preceding character. Other characters outside katakana range
    are preserved as-is.
    """
    result: list[str] = []
    for ch in text:
        code = ord(ch)
        if ch == "ー":
            # Expand chōon to the vowel of the previous character
            if result:
                prev_vowel = _katakana_vowel_hiragana(text[0])  # fallback
                # Look at the last hiragana char we emitted
                last = result[-1]
                v = _hiragana_vowel(last)
                result.append(_VOWEL_TO_HIRAGANA.get(v, "ー"))
            else:
                result.append("ー")
        elif 0x30A1 <= code <= 0x30F6:
            result.append(chr(code - 0x60))
        else:
            result.append(ch)
    return "".join(result)


def romaji_to_katakana(text: str) -> str:
    """Convert a romaji string to katakana."""
    # Word by word, so a vowel is never merged with the previous word into ー
    return "".join(hiragana_to_katakana(word) for word in _convert_words(text, katakana=True))


def detect_kana_script(text: str) -> str:
    """Detect whether a kana string is hiragana or katakana.

    Defaults to hiragana when no katakana characters are found.
    """
    for ch in text:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30FF:
            return "katakana"
    return "hiragana"
