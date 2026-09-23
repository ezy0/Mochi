# Mochi 

**Mochi** es una aplicación web minimalista y elegante diseñada para ayudarte a memorizar vocabulario japonés de forma efectiva. Utiliza un sistema de flashcards interactivas donde puedes practicar tanto la lectura como la traducción, todo con un diseño cálido (Warm Linen) y una experiencia de usuario fluida.

---

## Características principales

- **Práctica dual**: Cambia entre el modo **Japonés → Español** (leer kana y escribir romaji) y **Español → Japonés** (recordar la palabra).
- **Doble alfabeto**: Pantallas separadas de **Hiragana** y **Katakana** con el mismo flujo de flashcards. Las palabras se guardan en el alfabeto que elijas al añadirlas.
- **Escritura inteligente**: Escribe en romaji y el sistema te muestra kana en tiempo real.
- **Categorías**: Etiqueta tus palabras con una o varias categorías (comida, verbos, saludos…) y filtra la práctica y la lista por categorías.
- **Gestión de vocabulario**: Añade, edita y elimina palabras fácilmente. Incluye buscador, validación de duplicados y confirmación de borrado.
- **Importar y exportar CSV**: Descarga tu colección o súbela con un archivo CSV.
- **Audio japonés**: Botón de altavoz para escuchar la pronunciación en la tarjeta, en el historial y en la tabla de kana. Usa gTTS en el servidor (con caché) y cae automáticamente a la síntesis de voz del navegador si no hay conexión.
- **Tabla de referencia**: Modal con las tablas completas de hiragana/katakana, con audio por sílaba.
- **Temas**: Modo claro y oscuro con estética cálida, sin parpadeo al cargar.
- **Historial**: Seguimiento de aciertos, errores y rachas durante la práctica.
- **Accesible**: Navegación por teclado, `skip link`, ARIA, foco gestionado en modales y textos para lectores de pantalla.

---

## Estructura del proyecto

### Backend (Python/FastAPI)
- **`app/main.py`**: Punto de entrada de la aplicación. Configura la API, GZip, los estáticos (con caché) y monta los routers.
- **`app/database.py`**: Configuración de SQLAlchemy y la conexión a la base de datos SQLite (`mochi.db`). Crea las tablas al arrancar y siembra datos iniciales si la tabla de palabras está vacía.
- **`app/config.py`**: Variables de configuración globales (URL de BD, título, versión).
- **`app/models/`**
    - **`word.py`**: Modelo de datos de SQLAlchemy para la tabla de palabras.
    - **`category.py`**: Modelo de categorías y tabla de asociación many-to-many.
- **`app/schemas/`**
    - **`word.py`**: Modelos de Pydantic (`WordCreate`, `WordUpdate`, `WordOut`) para la validación de datos en la API.
    - **`category.py`**: Modelo de salida de categorías.
- **`app/routers/`**
    - **`words.py`**: Endpoints de la API para el CRUD de palabras, palabra aleatoria (práctica), TTS, exportación e importación CSV.
    - **`categories.py`**: Listado de categorías.
    - **`pages.py`**: Rutas que sirven las páginas HTML utilizando Jinja2.
- **`app/services/`**
    - **`word_service.py`**: Lógica de negocio (CRUD, conteo, filtros por categoría, palabra aleatoria).
    - **`category_service.py`**: Lógica de categorías (listar, obtener o crear).
    - **`romaji.py`**: Conversores Romaji ↔ Hiragana ↔ Katakana en el servidor (geminados, vocales largas, etc.).
    - **`tts.py`**: Síntesis de voz japonesa (gTTS) con caché en memoria.

### Frontend (HTML/CSS/JS)
- **`app/templates/`**: Plantillas HTML con Jinja2.
    - **`base.html`**: Estructura principal, navegación, tema, menú móvil y modal de tabla kana.
    - **`index.html`**: Pantalla principal de práctica e historial (Hiragana).
    - **`katakana.html`**: Pantalla de práctica Katakana (hereda de `index.html`).
    - **`add_word.html`**: Panel de gestión y creación de vocabulario.
- **`app/static/css/style.css`**: Sistema de diseño completo (variables, modo oscuro, componentes y animaciones).
- **`app/static/js/`**
    - **`home.js`**: Lógica de la sesión de práctica, estadísticas, historial en tiempo real, filtros por categoría, import/export CSV y TTS con fallback a la voz del navegador.
    - **`add_word.js`**: Lógica para añadir, editar, eliminar, buscar y filtrar palabras.
    - **`romaji.js`**: El corazón de la conversión a kana en el navegador (espejo de `romaji.py`).

### Otros
- **`run.py`**: Script de conveniencia para arrancar el servidor `uvicorn`.
- **`requirements.txt`**: Lista de dependencias del proyecto.
- **`seed.py`**: Palabras de ejemplo que se insertan al crear la base de datos por primera vez.
- **`assign_categories.py`**: Script opcional para categorizar automáticamente palabras existentes con reglas heurísticas.
- **`mochi.db`**: Base de datos SQLite persistente (se crea automáticamente).

---

## Cómo empezar

1. **Instalar dependencias**:

```bash
pip install -r requirements.txt
```

2. **Arrancar la app**:

```bash
python run.py
```

3. **Acceder**: Abre `http://127.0.0.1:8000` en tu navegador.

> La base de datos se crea sola y se siembra con algunas palabras de ejemplo.
> Puedes usar otra base de datos definiendo `MOCHI_DATABASE_URL`.

---

## Importación y exportación CSV

Puedes exportar o importar palabras desde el menú de ajustes (⚙) en las páginas de práctica o de Añadir.

El formato del CSV es:

```csv
romaji,translation,note,categories
sakura,cerezo,Flor de cerezo,naturaleza
neko,gato,,animales
```

- Las columnas `note` y `categories` son opcionales (categorías separadas por comas).
- El sistema genera el kana automáticamente y omite duplicados.

---

## API (resumen)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/words/` | Lista de palabras (`skip`, `limit`, `category` repetible) |
| POST | `/api/words/` | Crea una palabra |
| PUT | `/api/words/{id}` | Actualiza una palabra |
| DELETE | `/api/words/{id}` | Elimina una palabra |
| GET | `/api/words/random` | Palabra aleatoria (práctica), con `category` repetible |
| GET | `/api/words/export` | Exporta la colección a CSV |
| POST | `/api/words/import` | Importa palabras desde CSV |
| GET | `/api/words/{id}/tts` | Audio MP3 de una palabra |
| GET | `/api/words/hiragana/tts?kana=` | Audio MP3 de una sílaba/palabra en kana |
| GET | `/api/categories/` | Lista de categorías |
