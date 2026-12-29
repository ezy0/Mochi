# Changelog Mochi

## [Unreleased]

### Rendimiento
- El audio de cada palabra se descarga al mostrarla, para que suene al instante al pulsar el altavoz.
- La espera a Google para generar el audio tiene un límite de 5 segundos; después se usa la voz del navegador.
- Las fuentes se sirven desde la app (antes Google Fonts), con la japonesa reducida a los kana y las letras latinas.

## [0.7.0]

### Repetición espaciada
- La práctica de palabras guarda las respuestas y decide qué toca: primero las falladas, luego los repasos del día, luego las nuevas.
- Una palabra no se repite hasta haber respondido otras 15 distintas (o tantas como permita la colección).
- Al cambiar de modo sale otra palabra, porque la que estaba en pantalla daba la respuesta.
- Nuevas tablas `reviews` y `answers`, que se crean solas al arrancar.

### Kana sueltos
- Nueva página `/kana`: práctica de los 107 kana de la tabla de ayuda en hiragana, katakana o ambos, con selección de filas y repaso de los fallados.

### Conversor de romaji
- Partículas は, を y へ, y saludos `konnichiwa` / `konbanwa` con su grafía correcta.
- Sonidos de préstamos en katakana: ティ, ディ, トゥ, チェ, シェ, ウェ, ウォ, ヴ…
- `matcha`, `shimbun` y vocales con macrón (`tōkyō`).
- `resync_kana.py` actualiza las palabras ya guardadas.

### CSV
- Nueva columna `script`: al reimportar, las palabras en katakana ya no se duplican en hiragana.
- Se aceptan archivos con BOM y separados por `;`.
- La importación se guarda de una vez e informa de las filas no válidas.

### Validación
- El romaji debe poder convertirse a kana. Se rechazan campos en blanco y categorías de más de 50 caracteres.
- Una categoría en blanco ya no rompe `/api/categories/`.

### Interfaz
- Enter vuelve a funcionar en los enlaces y botones de la página de práctica.
- Añadir: las sugerencias y el aviso de duplicado se ocultan al guardar, las categorías nuevas aparecen sin recargar, la edición respeta el katakana y Enter en el campo de categorías vacío guarda la palabra.
- Se escapan las comillas al mostrar palabras (evita inyectar HTML).

## [0.5.0]

### Bugs corregidos
- **Siembra de datos**: antes solo se ejecutaba si el *fichero* `mochi.db` no existía; ahora se siembra cuando la tabla de palabras está vacía (funciona con cualquier motor de BD y si se borran tablas).
- **Filtro de lista por categorías**: `GET /api/words/?category=a&category=b` solo usaba la primera categoría; ahora aplica lógica OR coherente con `/random`.
- **TTS sin conexión**: cuando gTTS falla (sin red, cuota) el endpoint devuelve 503 y el frontend cae a la síntesis de voz del navegador (`speechSynthesis`, `ja-JP`). Antes el audio simplemente no sonaba.
- **TTS en katakana**: el audio de las palabras guardadas en katakana se convierte a hiragana antes de sintetizar (los TTS leen el hiragana mejor).
- **TTS sílabas**: la ruta `/api/words/hiragana/tts` valida que la entrada sea kana (400 si no).
- **TTS asíncrono**: la síntesis (llamada de red) se ejecuta fuera del hilo principal (`run_in_threadpool`), sin bloquear el servidor.
- **Títulos de página**: la página de katakana heredaba el título "Inicio"; cada página tiene ahora su propio `<title>`.
- **Versión desincronizada**: el footer decía "v0.4" mientras `config.py` decía 0.1.0; ahora se inyecta `APP_VERSION` (0.5.0) desde el contexto.
- **Eliminar sin confirmación**: borrar una palabra ya pide confirmación (antes se eliminaba con un solo clic).
- **Edición con campos vacíos**: el modal de edición validaba romaji/traducción en cliente antes de enviar.
- **Race de palabra aleatoria**: respuestas out-of-order de `loadWord()` ya no pueden mostrar una palabra vieja (guard de secuencia).
- **Filtro sin resultados**: el selector de categorías de práctica ya no muestra "Sin coincidencias" cuando no hay categorías creadas.
- **Escape CSS en selectores** de checkboxes (nombres de categoría con caracteres especiales).
- **Enter global** en práctica: funciona desde cualquier elemento enfocado (botones, TTS) sin interferir con los campos de búsqueda.
- **Caché de audio en memoria** (LRU, 32 entradas) para reproducir instantáneamente sin refetch.

### Accesibilidad y UI
- `skip link` (saltar al contenido), `:focus-visible` visible, `sr-only` para encabezados contextuales.
- ARIA en dropdowns (`aria-expanded`, `aria-hidden`), botones de tema/modo (`aria-pressed`), tarjetas (`aria-label`), historial (`aria-live`/`role=status`).
- Modales con `role=dialog`/`alertdialog`, cierre con `Escape`, foco al abrir y restaurado al cerrar.
- Botón explícito de **Editar** en cada palabra (antes solo clic implícito).
- Mensaje de estado vacío en la lista de palabras cuando el filtro no coincide.
- Badge de versión movido a la esquina inferior izquierda (no se solapa con los toasts).
- README actualizado (categorías, katakana, TTS, tabla de API).

### [Unreleased — Sistema de Categorías] (incluido en 0.5.0)

### Añadido

#### Backend
- **Modelo `Category`** (`app/models/category.py`): nueva tabla `categories` con `id`, `name` (único) y relación many-to-many con `Word`.
- **Tabla intermedia `word_categories`**: tabla de asociación entre palabras y categorías.
- **Schema `CategoryOut`** (`app/schemas/category.py`): serialización de categorías para la API.
- **Schema actualizado** (`app/schemas/word.py`): campos `categories` (lista de strings) añadidos a `WordCreate`, `WordUpdate` y `WordOut`.
- **`CategoryService`** (`app/services/category_service.py`): lógica de negocio para listar y obtener/crear categorías (`get_all`, `get_or_create`).
- **`WordService` actualizado** (`app/services/word_service.py`):
  - `create()` y `update()` manejan lista de nombres de categorías.
  - `get_random()` acepta filtro opcional por lista de categorías.
  - `get_all()` acepta filtro opcional por categoría.
- **Router de categorías** (`app/routers/categories.py`): endpoint `GET /api/categories` para listar todas las categorías disponibles.
- **Router `words` actualizado** (`app/routers/words.py`):
  - `GET /api/words/random` acepta query param `category` repetible para filtrar.
  - `GET /api/words/` acepta query param `category`.
  - `POST` y `PUT` manejan campo `categories`.
  - Export CSV incluye columna `categories`.
  - Import CSV parsea columna `categories` opcional.
- **`assign_categories.py`**: script de categorización automática que asigna categorías a todas las palabras existentes usando reglas heurísticas.
- **`seed.py` actualizado**: palabras de ejemplo incluyen categorías iniciales.

#### Frontend
- **Dropdown de filtro por categorías** en la página de práctica (`index.html` + `home.js`):
  - Carga dinámica de categorías desde `/api/categories`.
  - Permite seleccionar múltiples categorías (checkboxes).
  - Aplica filtros al pedir palabras aleatorias.
  - Botón "Todas" para restaurar el filtro por defecto.
- **Selector de categorías** en el formulario de añadir/editar palabra (`add_word.html` + `add_word.js`):
  - Lista de checkboxes con todas las categorías disponibles.
  - Se pre-cargan las categorías al editar una palabra.
- **CSS**: estilos para el filtro de categorías en la navbar y en el formulario.

### Modificado
- **`app/models/word.py`**: añadida relación `categories` con `Category` vía tabla intermedia.
- **`app/main.py`**: incluido el router de categorías.
- **Formato CSV**: columna `categories` añadida (opcional, valores separados por comas).

### Base de datos
- Nuevas tablas: `categories`, `word_categories`.
- Las tablas se crean automáticamente al reiniciar la aplicación (`init_db`).
- **Categorías generadas automáticamente** (25 en total):
  `adjetivos`, `adverbios`, `animales`, `colores`, `comida`, `cortesía`, `cuerpo`, `deportes`, `dinero`, `educación`, `emociones`, `familia`, `gramática`, `lugares`, `naturaleza`, `números`, `objetos`, `países`, `personas`, `saludos`, `tiempo`, `trabajo`, `transporte`, `verbos`, `viajes`.
- **Categorización aplicada**: 223 de 236 palabras recibieron al menos una categoría.
- Palabras del CSV importadas a la base de datos existente (230 nuevas, 4 duplicadas omitidas).

### Fix
- **`WordOut` schema**: añadido `field_validator` para convertir objetos `Category` a strings en la respuesta JSON.

### Mejoras adicionales (feedback del usuario)
- **Buscador de categorías** en el dropdown de filtros de práctica (`home.js`).
- **Filtro por categoría** en la lista de palabras de la página "Añadir" (`add_word.html` + `add_word.js`): chips de checkboxes para seleccionar múltiples categorías y filtrar la lista (lógica OR: palabras que pertenezcan a al menos una categoría seleccionada).
- **Nueva categoría `vestimenta`** añadida a las reglas de categorización automática.
- **Checkboxes estilizadas**: fondo beige (`--color-bg-subtle`) cuando no están marcadas, con transición suave y check blanco al marcar. Aplica tanto al filtro de práctica como al selector de formularios.
