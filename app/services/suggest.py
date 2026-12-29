"""Heuristic category suggestions for words.

Pure rules (no network, no models). Used by:
- the add-word form (suggestion chips),
- CSV import (fills the category column when it is empty),
- the "categorize uncategorized" bulk action.

Matching strategy:
- exact romaji match against a per-category word list,
- romaji ending in "-masu" → verbos (polite verb form),
- Spanish keyword match (accent-insensitive, word boundaries) against
  translation + note.
"""
from __future__ import annotations

import re
import unicodedata

# Canonical order for returned suggestions
CATEGORY_ORDER: list[str] = [
    "saludos", "cortesía", "verbos", "comida", "familia", "personas",
    "animales", "naturaleza", "lugares", "tiempo", "trabajo", "educación",
    "transporte", "viajes", "deportes", "objetos", "vestimenta", "cuerpo",
    "emociones", "colores", "adjetivos", "adverbios", "gramática", "números",
    "dinero", "países",
]

# Exact romaji matches (normalized: lowercase, spaces/hyphens → single space)
_ROMAJI_EXACT: dict[str, list[str]] = {
    "saludos": [
        "konnichiwa", "konbanwa", "ohayou", "ohayou gozaimasu",
        "konnichiwa gozaimasu", "konbanwa gozaimasu", "sayounara",
        "mata ne", "oyasumi", "oyasumi nasai", "youkoso", "hai", "iie",
    ],
    "cortesía": [
        "arigatou", "arigatou gozaimasu", "sumimasen",
        "onegaishimasu", "onegai shimasu", "yoroshiku onegaishimasu",
        "kudasai", "shitsurei shimasu", "gomen nasai", "gomennasai",
        "kashikomarimashita",
    ],
    "familia": [
        "otousan", "okaasan", "chichi", "haha", "musuko", "musume",
        "tsuma", "kanai", "kyoudai", "kazoku", "obaasan", "obaachan",
        "ojiisan", "shufu",
    ],
    "personas": [
        "sensei", "tomodachi", "boku", "watashi", "anata", "kare",
        "kanojo", "nihonjin", "jin", "hito", "dare", "watashitachi",
        "anatatachi", "karera", "ore", "atashi", "senpai",
    ],
    "animales": [
        "neko", "inu", "usagi", "kani", "tori", "mushi", "hebi",
        "kuma", "saru", "sakana",
    ],
    "naturaleza": [
        "sakura", "kusa", "hana", "yama", "kawa", "umi", "sora", "aki",
        "haru", "natsu", "fuyu", "ame", "yuki", "kaze", "sekai", "hoshi",
        "tsuki", "taiyou", "yoake", "yuuhi",
    ],
    "lugares": [
        "ie", "uchi", "eki", "jimusho", "daigaku", "gakkou", "suupaa",
        "ginkoo", "ginkou", "shiten", "tera", "jinja", "michi",
    ],
    "tiempo": [
        "asa", "kesa", "gogo", "yoru", "kyou", "ashita", "kinou",
        "konshuu", "raishuu", "kotoshi", "kyonen", "nichi", "shuu",
        "nen", "ji", "goro", "mainichi", "maishuu", "maitsuki", "mainen",
    ],
    "verbos": [
        "taberu", "nomu", "kiku", "miru", "yomu", "kaku", "au", "hanasu",
        "aruku", "kau", "suru", "shiru", "kimeru", "okiru", "neru",
        "hairu", "deru", "sumu", "noboru", "korobu", "toru", "ageru",
        "ireru", "tsukau",
    ],
    "comida": [
        "ocha", "koohii", "gohan", "miso", "sushi", "osushi", "tamago",
        "ringo", "mikan", "niku", "sakana", "mizu", "sake", "biiru",
        "shokuji", "asagohan", "hirugohan", "bangohan", "pan", "keeki",
        "mochi",
    ],
    "transporte": [
        "kuruma", "densha", "shinkansen", "baiku", "takushii",
        "hikouki", "basu",
    ],
    "viajes": [
        "ryokou", "ryokou shimasu", "kankoku", "chuugoku",
        "amerika", "yooroppa", "kanada",
    ],
    "deportes": [
        "sakkaa", "gorufu", "tenisu", "yakyuu", "supootsu",
        "sumou", "sumo",
    ],
    "objetos": [
        "hon", "kaban", "kutsu", "tokei", "denwa", "keitai", "e",
        "furoshiki", "kaado", "kami", "ohashi", "ningyou", "hagaki",
        "kitte", "sensu", "denchi", "meishi", "shinbun", "pen", "enpitsu",
    ],
    "vestimenta": [
        "fuku", "yukata", "kimono", "seetaa", "tebukuro", "sukaato",
        "shatsu", "zubon", "kutsu", "kaban",
    ],
    "cuerpo": [
        "kao", "me", "mimi", "koe", "te", "ashi", "karada", "kokoro",
        "atama", "kubi", "kizu",
    ],
    "emociones": ["ai", "suki", "kirai"],
    "colores": [
        "aoi", "akai", "kiiroi", "midori", "shiroi", "kuroi", "chairo",
        "murasaki", "pinku",
    ],
    "adjetivos": [
        "ookii", "chiisai", "oishii", "umai", "yoi", "warui", "atarashii",
        "furui", "atsui", "samui", "takai", "yasui", "hayai", "osoi",
        "tanoshii", "kanashii", "utsukushii", "kirei", "suzushii",
    ],
    "adverbios": [
        "hayaku", "osoku", "itsumo", "tadaima", "chotto", "zenzen",
        "issho ni", "sorekara", "taitei", "yoku", "tokidoki",
    ],
    "gramática": [
        "wa", "ga", "no", "ni", "de", "to", "ka", "ne", "mo", "kara",
        "made", "nani", "dono", "dore", "desu", "arimasu", "imasu",
        "arimasen", "imasen", "ja", "zenbu",
    ],
    "números": [
        "ichi", "ni", "san", "shi", "go", "roku", "shichi", "hachi",
        "kyuu", "juu", "hyaku", "sen", "man", "hitotsu", "futatsu",
        "mittsu", "yottsu", "itsutsu", "muttsu", "nanatsu", "yattsu",
        "too",
    ],
    "dinero": ["yen", "ginkoo", "ikura", "okane", "sen", "zenbu de"],
    "trabajo": ["shigoto", "hataraku", "hatarakimasu", "shufu", "shain"],
    "educación": [
        "benkyou", "gakkou", "daigaku", "gakusei", "shiken", "sensei",
        "benkyou shimasu",
    ],
    "países": [
        "nihon", "kankoku", "chuugoku", "amerika", "yooroppa", "kanada",
        "furansu", "igirisu", "doitsu",
    ],
}

# Spanish keyword matches (accent-insensitive) against translation + note
_KEYWORDS: dict[str, list[str]] = {
    "saludos": [
        "hola", "buenos dias", "buenas tardes", "buenas noches", "adios",
        "hasta luego", "hasta pronto", "bienvenido", "buenos", "buenas",
    ],
    "cortesía": [
        "gracias", "por favor", "disculpe", "disculpa", "perdon",
        "lo siento", "encantado", "saludar", "cortesia", "cliente",
        "servicio",
    ],
    "verbos": [
        "comer", "beber", "ver", "leer", "escribir", "hablar", "oir",
        "comprar", "trabajar", "hacer", "dormir", "levantarse", "levantar",
        "acostar", "estudiar", "viajar", "jugar", "limpiar", "poner",
        "quitar", "dar", "llevar", "ir", "venir", "correr", "saltar",
        "cantar", "bañarse", "aprender", "conocer", "tirar", "soltar",
        "esconder", "abrir", "cerrar",
    ],
    "familia": [
        "padre", "madre", "hijo", "hija", "hermano", "hermana", "familia",
        "abuelo", "abuela", "tio", "tia", "esposo", "esposa", "sobrino",
        "primo", "prima",
    ],
    "personas": [
        "profesor", "maestro", "amigo", "amiga", "persona", "hombre",
        "mujer", "nino", "nina", "nosotros", "vosotros", "ellos", "ellas",
        "joven", "señor", "señora", "senpai", "compañero",
    ],
    "animales": [
        "gato", "perro", "animal", "pez", "pajaro", "conejo", "insecto",
        "ballena",
    ],
    "naturaleza": [
        "flor", "arbol", "montana", "rio", "mar", "cielo", "otono",
        "primavera", "verano", "invierno", "lluvia", "nieve", "viento",
        "mundo", "sol", "luna", "estrella", "naturaleza", "hierba",
        "amanecer",
    ],
    "lugares": [
        "casa", "hogar", "oficina", "universidad", "escuela", "banco",
        "estacion", "templo", "calle", "ciudad", "pueblo", "plaza",
    ],
    "tiempo": [
        "manana", "hoy", "ayer", "semana", "mes", "ano", "dia", "noche",
        "tarde", "hora", "temporada",
    ],
    "trabajo": [
        "trabajo", "trabajar", "empleo", "jefe", "empleado", "sueldo",
        "salario", "jornada",
    ],
    "educación": [
        "estudiar", "estudio", "universidad", "escuela", "profesor",
        "alumno", "examen", "clase", "aprender",
    ],
    "transporte": [
        "coche", "tren", "avion", "autobus", "bicicleta", "taxi", "metro",
        "vehiculo",
    ],
    "viajes": ["viaje", "viajar", "vacaciones", "turista", "visitar"],
    "deportes": [
        "futbol", "golf", "deporte", "partido", "equipo", "nadar",
        "tenis", "balon", "atletismo",
    ],
    "objetos": [
        "libro", "bolso", "zapato", "reloj", "telefono", "movil", "papel",
        "tarjeta", "palillo", "postal", "sello", "abanico", "dibujo",
        "pila", "boligrafo", "lapiz", "bolita", "cuchara", "vaso", "plato",
    ],
    "vestimenta": [
        "ropa", "kimono", "sombrero", "guante", "vestido", "camisa",
        "pantalon", "abrigo", "falda", "calcetin", "corbata",
    ],
    "cuerpo": [
        "cara", "ojo", "oreja", "voz", "mano", "pie", "cuerpo", "cabeza",
        "corazon", "nariz", "cuello", "herida", "dolor", "diente",
    ],
    "emociones": [
        "amor", "gustar", "odio", "feliz", "triste", "miedo", "asustado",
        "contento", "enojado", "orgullo",
    ],
    "colores": [
        "azul", "rojo", "amarillo", "marron", "blanco", "negro", "color",
        "verde", "rosa",
    ],
    "adjetivos": [
        "grande", "pequeno", "bonito", "feo", "rico", "malo", "bueno",
        "nuevo", "viejo", "caliente", "frio", "caro", "barato", "rapido",
        "lento", "alto", "bajo", "limpio", "sabroso",
    ],
    "adverbios": [
        "pronto", "siempre", "a veces", "normalmente", "generalmente",
        "mucho", "poco", "despacio", "juntos", "despues", "entonces",
        "un poco", "aqui", "alla", "ahora",
    ],
    "gramática": [
        "ser", "estar", "soy", "eres", "particula", "posesion",
    ],
    "números": [
        "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho",
        "nueve", "diez", "cien", "mil", "numero", "primer", "segundo",
        "mitad", "veinte", "treinta", "cincuenta", "centena",
    ],
    "dinero": [
        "yen", "yenes", "dinero", "precio", "total", "cuesta", "pago",
        "billete", "moneda",
    ],
    "países": [
        "japon", "corea", "china", "america", "europa", "pais", "nacion",
    ],
}

_VERB_SUFFIXES = ("masu",)

# Romaji with unrelated meanings (ni: "dos" or the particle; sen: "mil" or the
# coin). The translation decides between them when it can.
_HOMOGRAPHS = {"ni", "sen"}


def _strip_accents(text: str) -> str:
    return "".join(
        c for c in unicodedata.normalize("NFD", text)
        if unicodedata.category(c) != "Mn"
    )


def _normalize_romaji(text: str | None) -> str:
    return re.sub(r"[\s'\-]+", " ", (text or "").lower()).strip()


def suggest_categories(
    romaji: str | None,
    translation: str | None,
    note: str | None,
) -> list[str]:
    """Return suggested category names (in canonical order) for a word."""
    romaji = _normalize_romaji(romaji)
    text = _strip_accents(f"{translation or ''} {note or ''}").lower()

    found: set[str] = set()

    if text:
        for cat, keywords in _KEYWORDS.items():
            for kw in keywords:
                pattern = r"\b" + re.escape(_strip_accents(kw).lower()) + r"\b"
                if re.search(pattern, text):
                    found.add(cat)
                    break

    if romaji:
        exact = {cat for cat, words in _ROMAJI_EXACT.items() if romaji in words}
        if romaji in _HOMOGRAPHS and exact & found:
            exact &= found
        found |= exact
        if romaji.endswith(_VERB_SUFFIXES):
            found.add("verbos")

    return [cat for cat in CATEGORY_ORDER if cat in found]
