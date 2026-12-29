/**
 * add_word.js — "Add Word" page: form with live preview, chip categories,
 * searchable/sortable list, bulk selection and delete.
 */

/**
 * Summarize the result of a CSV import for the user.
 * @param {{imported: number, skipped: number, invalid: number, errors: {line: number, detail: string}[]}} data
 * @returns {string}
 */
function importSummary(data) {
    let text = `Importadas: ${data.imported}. Duplicadas: ${data.skipped}.`;
    if (data.invalid) {
        const { line, detail } = data.errors[0];
        text += ` No válidas: ${data.invalid} (línea ${line}: ${detail}).`;
    }
    return text;
}

document.addEventListener("DOMContentLoaded", () => {
    const form        = document.getElementById("add-word-form");
    const romajiInput = document.getElementById("romaji");
    const romajiHint  = document.getElementById("romaji-hint");
    const duplicateHint = document.getElementById("duplicate-hint");
    const previewText   = document.getElementById("preview-text");
    const previewRomaji = document.getElementById("preview-romaji");
    const submitBtn   = document.getElementById("submit-btn");
    const toast       = document.getElementById("toast");
    const wordList    = document.getElementById("word-list");
    const searchInput = document.getElementById("word-search");
    const exportBtn   = document.getElementById("export-csv-btn");
    const importBtn   = document.getElementById("import-csv-btn");
    const importFile  = document.getElementById("import-csv-file");
    const settingsToggle = document.getElementById("settings-toggle");
    const settingsDropdown = document.getElementById("settings-dropdown");
    const toggleViewBtn = document.getElementById("toggle-view-btn");
    const listScriptToggleBtn = document.getElementById("list-script-toggle-btn");
    const listCategoryFilterToggle = document.getElementById("list-category-filter-toggle");
    const listCategoryFilterDropdown = document.getElementById("list-category-filter-dropdown");
    const listCategorySearchInput = document.getElementById("list-category-search");
    const listCategoryFilterList = document.getElementById("list-category-filter-list");
    const listCategoryClearBtn = document.getElementById("list-category-clear-btn");
    const scriptHiraganaBtn = document.getElementById("script-hiragana-btn");
    const scriptKatakanaBtn = document.getElementById("script-katakana-btn");
    const kanaScriptNote = document.getElementById("kana-script-note");

    const pageWordCount = document.getElementById("page-word-count");
    const collectionCount = document.getElementById("collection-count");
    const collectionTitle = document.getElementById("collection-title");
    const sortSelect = document.getElementById("sort-select");

    const selectModeBtn  = document.getElementById("select-mode-btn");
    const bulkBar        = document.getElementById("bulk-bar");
    const bulkCount      = document.getElementById("bulk-count");
    const bulkSelectAll  = document.getElementById("bulk-select-all-btn");
    const bulkClearBtn   = document.getElementById("bulk-clear-btn");
    const bulkDeleteBtn  = document.getElementById("bulk-delete-btn");

    const mobileExportBtn  = document.getElementById("mobile-export-csv-btn");
    const mobileImportBtn  = document.getElementById("mobile-import-csv-btn");
    if (mobileExportBtn && exportBtn) {
        mobileExportBtn.addEventListener("click", () => exportBtn.click());
    }
    if (mobileImportBtn && importBtn) {
        mobileImportBtn.addEventListener("click", () => importBtn.click());
    }

    let allWords = [];
    let allCategories = [];
    let selectedFilterCategories = new Set();
    let showAllWords = false;
    let selectionMode = false;
    const selectedIds = new Set();
    let lastVisibleIds = [];
    let lastAddedId = null;

    // ---------- Kana script helpers ----------
    function getListKanaScript() {
        const script = localStorage.getItem("mochi-list-kana-script");
        return script === "katakana" ? "katakana" : "hiragana";
    }

    function renderListKanaToggle() {
        if (!listScriptToggleBtn) return;
        const script = getListKanaScript();
        listScriptToggleBtn.textContent = script === "katakana" ? "Katakana" : "Hiragana";
        listScriptToggleBtn.setAttribute("aria-pressed", script === "katakana" ? "true" : "false");
    }

    function toggleListKanaScript() {
        const current = getListKanaScript();
        const next = current === "hiragana" ? "katakana" : "hiragana";
        localStorage.setItem("mochi-list-kana-script", next);
        renderListKanaToggle();
        refreshWordList();
    }

    function getKanaScript() {
        const script = localStorage.getItem("mochi-add-kana-script");
        return script === "katakana" ? "katakana" : "hiragana";
    }

    function toSelectedKana(text) {
        return toKanaScript(text || "", getListKanaScript());
    }

    function renderKanaScriptSelector() {
        const script = getKanaScript();
        if (scriptHiraganaBtn) {
            scriptHiraganaBtn.classList.toggle("active", script === "hiragana");
            scriptHiraganaBtn.setAttribute("aria-pressed", script === "hiragana" ? "true" : "false");
        }
        if (scriptKatakanaBtn) {
            scriptKatakanaBtn.classList.toggle("active", script === "katakana");
            scriptKatakanaBtn.setAttribute("aria-pressed", script === "katakana" ? "true" : "false");
        }
        if (kanaScriptNote) {
            kanaScriptNote.textContent = script === "katakana"
                ? "Se guardará en katakana"
                : "Se guardará en hiragana";
        }
    }

    function setKanaScript(script) {
        const value = script === "katakana" ? "katakana" : "hiragana";
        localStorage.setItem("mochi-add-kana-script", value);
        renderKanaScriptSelector();
        updateFormPreview();
        updateRomajiHints();
        refreshWordList();
    }

    // ---------- Form: live preview + hints ----------
    function updateFormPreview() {
        const value = romajiInput.value.trim();
        const script = getKanaScript();
        previewText.textContent = value
            ? (script === "katakana" ? romajiToKatakana(value) : romajiToHiragana(value))
            : "—";
        previewRomaji.textContent = value;
    }

    const NON_ROMAJI = /[^a-zāīūēōâîûêô\s'’\-?!.,]/i;

    function updateRomajiHints() {
        const value = romajiInput.value.trim();
        const nonLatin = value && NON_ROMAJI.test(value);
        if (romajiHint) {
            romajiHint.textContent = nonLatin
                ? "Usa solo letras latinas (romaji): a–z, espacios, guiones y apóstrofos."
                : "";
            romajiHint.hidden = !nonLatin;
        }
        updateDuplicateHint();
    }

    function updateDuplicateHint() {
        const value = romajiInput.value.trim();
        if (!duplicateHint) return;
        if (!value || NON_ROMAJI.test(value)) {
            duplicateHint.hidden = true;
            return;
        }
        const script = getKanaScript();
        const kanaCheck = script === "katakana" ? romajiToKatakana(value) : romajiToHiragana(value);
        const dup = allWords.find((w) =>
            w.romaji === value.toLowerCase() || toKanaScript(w.hiragana, script) === kanaCheck);
        if (dup) {
            duplicateHint.textContent = `「${kanaCheck}」 ya existe (${dup.translation}). Pulsa Guardar para añadir otra copia.`;
            duplicateHint.hidden = false;
        } else {
            duplicateHint.hidden = true;
        }
    }

    romajiInput.addEventListener("input", () => {
        updateFormPreview();
        updateRomajiHints();
    });

    if (scriptHiraganaBtn) {
        scriptHiraganaBtn.addEventListener("click", () => setKanaScript("hiragana"));
    }
    if (scriptKatakanaBtn) {
        scriptKatakanaBtn.addEventListener("click", () => setKanaScript("katakana"));
    }

    // ---------- Chip input factory (form + edit modal) ----------
    function createChipInput(opts) {
        const chipContainer = opts.chipContainer;
        const field = opts.field;
        const suggest = opts.suggest;
        const chips = new Set();
        let activeIndex = -1;
        let items = [];

        function renderChips() {
            chipContainer.innerHTML = "";
            chips.forEach((name) => {
                const chip = document.createElement("span");
                chip.className = "chip";
                chip.innerHTML = `${escapeHtml(name)} <button type="button" aria-label="Quitar ${escapeHtml(name)}" data-name="${escapeHtml(name)}">&times;</button>`;
                chip.querySelector("button").addEventListener("click", (e) => {
                    e.stopPropagation();
                    removeChip(name);
                    field.focus();
                });
                chipContainer.appendChild(chip);
            });
            opts.onChange && opts.onChange([...chips]);
        }

        function addChip(name) {
            const normalized = name.trim().toLowerCase();
            if (!normalized) return;
            if (chips.has(normalized)) {
                closeSuggest();
                return;
            }
            chips.add(normalized);
            field.value = "";
            renderChips();
            closeSuggest();
        }

        function removeChip(name) {
            chips.delete(name);
            renderChips();
        }

        function computeSuggest() {
            const query = field.value.trim().toLowerCase();
            const cats = typeof opts.getCategories === "function" ? (opts.getCategories() || []) : (opts.getCategories || []);
            const existing = cats
                .filter((c) => !chips.has(c.name))
                .filter((c) => !query || c.name.includes(query))
                .slice(0, 8);
            items = existing.map((c) => ({ type: "existing", name: c.name }));
            if (query && !chips.has(query) && !existing.some((c) => c.name === query)) {
                items.push({ type: "new", name: query });
            }
            return items;
        }

        function openSuggest() {
            items = computeSuggest();
            if (items.length === 0) {
                closeSuggest();
                return;
            }
            activeIndex = -1;
            suggest.innerHTML = "";
            items.forEach((item, i) => {
                const el = document.createElement("div");
                el.className = "chip-suggest-item" + (item.type === "new" ? " chip-suggest-new" : "");
                el.setAttribute("role", "option");
                el.textContent = item.type === "new" ? `Nueva: ${item.name}` : item.name;
                el.addEventListener("mousedown", (e) => {
                    e.preventDefault();
                    addChip(item.name);
                });
                suggest.appendChild(el);
            });
            suggest.hidden = false;
            field.setAttribute("aria-expanded", "true");
        }

        function closeSuggest() {
            suggest.hidden = true;
            suggest.innerHTML = "";
            items = [];
            activeIndex = -1;
            field.setAttribute("aria-expanded", "false");
        }

        function setActive(i) {
            const els = suggest.querySelectorAll(".chip-suggest-item");
            if (!els.length) return;
            activeIndex = (i + els.length) % els.length;
            els.forEach((el, idx) => el.classList.toggle("active", idx === activeIndex));
            els[activeIndex].scrollIntoView({ block: "nearest" });
        }

        field.addEventListener("input", openSuggest);
        field.addEventListener("focus", openSuggest);
        field.addEventListener("blur", closeSuggest); // options keep the focus on mousedown

        field.addEventListener("keydown", (e) => {
            const open = !suggest.hidden;
            if (e.key === "Enter") {
                const query = field.value.trim().toLowerCase();
                if (open && items.length && (query || activeIndex >= 0)) {
                    e.preventDefault();
                    e.stopPropagation(); // avoid submitting the surrounding form
                    // Pick the highlighted item, the exact match or the first suggestion
                    const item = items[activeIndex] || items.find((it) => it.name === query) || items[0];
                    addChip(item.name);
                } else if (query) {
                    e.preventDefault();
                    e.stopPropagation();
                    addChip(query);
                }
                // Empty field: let Enter submit the form as usual
            } else if (e.key === "ArrowDown") {
                if (!open) openSuggest();
                if (items.length) { e.preventDefault(); setActive(activeIndex + 1); }
            } else if (e.key === "ArrowUp") {
                if (open && items.length) { e.preventDefault(); setActive(activeIndex - 1); }
            } else if (e.key === "Escape") {
                closeSuggest();
            } else if (e.key === "Backspace" && !field.value && chips.size) {
                removeChip([...chips].pop());
            }
        });

        // Click on the container focuses the field
        chipContainer.closest(".chip-input").addEventListener("click", (e) => {
            if (e.target === chipContainer.closest(".chip-input")) field.focus();
        });

        document.addEventListener("click", (e) => {
            if (!chipContainer.closest(".chip-input").contains(e.target)) closeSuggest();
        });

        return {
            add: addChip,
            remove: removeChip,
            clear: () => { chips.clear(); renderChips(); },
            getSelected: () => [...chips],
            render: renderChips,
        };
    }

    const formChips = createChipInput({
        chipContainer: document.getElementById("category-chips"),
        field: document.getElementById("category-input"),
        suggest: document.getElementById("category-suggest"),
        getCategories: () => allCategories,
    });

    // ---------- Edit modal chips ----------
    const editChips = createChipInput({
        chipContainer: document.getElementById("edit-category-chips"),
        field: document.getElementById("edit-category-input"),
        suggest: document.getElementById("edit-category-suggest"),
        getCategories: () => allCategories,
    });

    // ---------- Dropdowns ----------
    function wireDropdown(toggle, dropdown) {
        if (!toggle || !dropdown) return;
        toggle.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = dropdown.classList.contains("is-open");
            document.querySelectorAll(".settings-dropdown.is-open").forEach((d) => {
                if (d !== dropdown) {
                    d.classList.remove("is-open");
                    d.setAttribute("aria-hidden", "true");
                }
            });
            dropdown.classList.toggle("is-open", !isOpen);
            dropdown.setAttribute("aria-hidden", isOpen ? "true" : "false");
            toggle.setAttribute("aria-expanded", isOpen ? "false" : "true");
        });
        document.addEventListener("click", (e) => {
            if (!dropdown.classList.contains("is-open")) return;
            if (dropdown.contains(e.target) || toggle.contains(e.target)) return;
            dropdown.classList.remove("is-open");
            dropdown.setAttribute("aria-hidden", "true");
            toggle.setAttribute("aria-expanded", "false");
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && dropdown.classList.contains("is-open")) {
                dropdown.classList.remove("is-open");
                dropdown.setAttribute("aria-hidden", "true");
                toggle.setAttribute("aria-expanded", "false");
                toggle.focus();
            }
        });
    }
    wireDropdown(settingsToggle, settingsDropdown);
    wireDropdown(listCategoryFilterToggle, listCategoryFilterDropdown);

    // ---------- Toast ----------
    function showToast(message, type = "success") {
        clearTimeout(window.toastTimer);
        toast.textContent = message;
        toast.className = `toast toast-${type} show`;
        window.toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
    }

    // Safe both as text and inside a quoted attribute
    function escapeHtml(str) {
        const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
        return str.replace(/[&<>"']/g, (c) => entities[c]);
    }

    // The API sends a text, or a list of problems when a field is not valid
    function errorMessage(err, fallback) {
        const detail = Array.isArray(err.detail) ? err.detail[0]?.msg : err.detail;
        return detail ? detail.replace(/^Value error, /, "") : fallback;
    }

    // ---------- Confirmation modal ----------
    const confirmModal = document.getElementById("confirm-modal");
    const confirmTitle = document.getElementById("confirm-title");
    const confirmMsg   = document.getElementById("confirm-msg");
    const confirmOk    = document.getElementById("confirm-ok");
    const confirmCancel = document.getElementById("confirm-cancel");
    let lastFocusedElement = null;

    function showConfirm(title, msg, okLabel, onOk) {
        lastFocusedElement = document.activeElement;
        if (confirmTitle) confirmTitle.textContent = title;
        confirmMsg.textContent = msg;
        if (okLabel) confirmOk.textContent = okLabel;
        confirmModal.classList.add("show");
        confirmOk.focus();

        const handleCancel = () => hideConfirm();
        confirmCancel.onclick = handleCancel;
        confirmOk.onclick = () => { onOk(); handleCancel(); };
        confirmModal.onclick = (e) => { if (e.target === confirmModal) handleCancel(); };
        confirmModal.onkeydown = (e) => {
            if (e.key === "Escape") { e.stopPropagation(); handleCancel(); }
        };
    }

    function hideConfirm() {
        confirmModal.classList.remove("show");
        confirmOk.onclick = null;
        confirmCancel.onclick = null;
        confirmModal.onclick = null;
        confirmModal.onkeydown = null;
        if (lastFocusedElement && typeof lastFocusedElement.focus === "function") lastFocusedElement.focus();
    }

    // ---------- Categories (list filter) ----------
    async function loadCategories() {
        try {
            const res = await fetch("/api/categories/");
            if (!res.ok) throw new Error();
            allCategories = await res.json();
            renderListCategoryFilter(listCategorySearchInput?.value);
        } catch {
            if (listCategoryFilterList) {
                listCategoryFilterList.innerHTML = "<p class='category-loading'>Error cargando categorías</p>";
            }
        }
    }

    function renderListCategoryFilter(searchQuery = "") {
        if (!listCategoryFilterList) return;
        listCategoryFilterList.innerHTML = "";

        const query = searchQuery.trim().toLowerCase();
        const filtered = query
            ? allCategories.filter((cat) => cat.name.toLowerCase().includes(query))
            : allCategories;

        if (filtered.length === 0) {
            const empty = document.createElement("p");
            empty.className = "category-loading";
            empty.textContent = allCategories.length === 0 ? "Sin categorías" : "Sin coincidencias";
            listCategoryFilterList.appendChild(empty);
            return;
        }

        filtered.forEach((cat) => {
            const label = document.createElement("label");
            label.className = "category-filter-item";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.value = cat.name;
            checkbox.checked = selectedFilterCategories.has(cat.name);
            checkbox.addEventListener("change", () => {
                if (checkbox.checked) selectedFilterCategories.add(cat.name);
                else selectedFilterCategories.delete(cat.name);
                refreshWordList();
            });
            label.appendChild(checkbox);
            label.appendChild(document.createTextNode(" " + cat.name));
            listCategoryFilterList.appendChild(label);
        });
    }

    if (listCategoryClearBtn) {
        listCategoryClearBtn.addEventListener("click", () => {
            selectedFilterCategories = new Set();
            if (listCategorySearchInput) listCategorySearchInput.value = "";
            renderListCategoryFilter("");
            refreshWordList();
        });
    }

    if (listCategorySearchInput) {
        listCategorySearchInput.addEventListener("input", (e) => renderListCategoryFilter(e.target.value));
    }

    // ---------- Counters ----------
    function updateCounters(visibleCount) {
        const total = allWords.length;
        if (pageWordCount) {
            pageWordCount.textContent = `${total} ${total === 1 ? "palabra" : "palabras"}`;
        }
        if (collectionCount) {
            if (visibleCount < total) {
                collectionCount.textContent = `mostrando ${visibleCount} de ${total}`;
            } else {
                collectionCount.textContent = `${total} ${total === 1 ? "palabra" : "palabras"}`;
            }
        }
        if (collectionTitle) {
            collectionTitle.textContent = (showAllWords || searchInput.value.trim() || selectedFilterCategories.size > 0)
                ? "Tus palabras"
                : "Palabras añadidas recientemente";
        }
    }

    // ---------- Sort ----------
    function getSortMode() {
        return localStorage.getItem("mochi-list-sort") || "recent";
    }

    function sortWords(list) {
        const mode = getSortMode();
        const sorted = [...list];
        if (mode === "asc") {
            sorted.sort((a, b) => a.romaji.localeCompare(b.romaji, "es") || a.id - b.id);
        } else if (mode === "desc") {
            sorted.sort((a, b) => b.romaji.localeCompare(a.romaji, "es") || b.id - a.id);
        } else {
            sorted.sort((a, b) => b.id - a.id);
        }
        return sorted;
    }

    if (sortSelect) {
        sortSelect.value = getSortMode();
        sortSelect.addEventListener("change", () => {
            localStorage.setItem("mochi-list-sort", sortSelect.value);
            refreshWordList();
        });
    }

    // ---------- Word list ----------
    function visibleList() {
        const query = searchInput.value.trim().toLowerCase();
        let list = sortWords(allWords);

        if (query) {
            list = list.filter((word) => {
                const hira = toKanaScript(word.hiragana, "hiragana");
                const kata = toKanaScript(word.hiragana, "katakana");
                const haystack = `${hira} ${kata} ${word.romaji} ${word.translation} ${word.note || ""} ${word.categories?.join(" ") || ""}`.toLowerCase();
                return haystack.includes(query);
            });
        }

        if (selectedFilterCategories.size > 0) {
            list = list.filter((word) =>
                word.categories && word.categories.some((c) => selectedFilterCategories.has(c)));
        }

        if (!query && selectedFilterCategories.size === 0 && !showAllWords) {
            list = list.slice(0, 5);
        }
        return list;
    }

    function refreshWordList() {
        wordList.innerHTML = "";
        const list = visibleList();
        lastVisibleIds = list.map((w) => w.id);

        if (list.length === 0) {
            const empty = document.createElement("p");
            empty.className = "category-loading";
            empty.style.textAlign = "center";
            empty.style.padding = "var(--space-6) 0";
            empty.textContent = (searchInput.value.trim() || selectedFilterCategories.size > 0)
                ? "Ninguna palabra coincide con el filtro"
                : "Todavía no hay palabras. Añade la primera arriba.";
            wordList.appendChild(empty);
            updateCounters(0);
            updateBulkBar();
            return;
        }

        list.forEach((word) => wordList.appendChild(createWordItem(word)));
        updateCounters(list.length);
        updateBulkBar();
    }

    function createWordItem(word) {
        const item = document.createElement("div");
        item.className = "word-item" + (selectedIds.has(word.id) ? " is-selected" : "");
        if (word.id === lastAddedId) item.classList.add("flash");
        item.dataset.id = word.id;

        const categoriesHtml = word.categories && word.categories.length
            ? `<div class="word-categories">${word.categories.map((c) => `<span class="word-category">${escapeHtml(c)}</span>`).join("")}</div>`
            : "";

        item.innerHTML = `
            <input type="checkbox" class="word-select" aria-label="Seleccionar ${escapeHtml(word.romaji)}" ${selectedIds.has(word.id) ? "checked" : ""}>
            <span class="word-hiragana">${escapeHtml(toSelectedKana(word.hiragana))}</span>
            <div class="word-details">
                <div class="word-romaji">${escapeHtml(word.romaji)}</div>
                <div class="word-translation">
                    ${escapeHtml(word.translation)}
                    ${word.note ? `<div class="word-note">${escapeHtml(word.note)}</div>` : ""}
                    ${categoriesHtml}
                </div>
            </div>
            <div class="word-actions">
                <button type="button" class="word-edit" title="Editar" aria-label="Editar ${escapeHtml(word.romaji)}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>
                </button>
                <button type="button" class="word-delete" title="Eliminar" aria-label="Eliminar ${escapeHtml(word.romaji)}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                </button>
            </div>
        `;

        const selectBox = item.querySelector(".word-select");
        selectBox.addEventListener("change", () => {
            if (selectBox.checked) selectedIds.add(word.id);
            else selectedIds.delete(word.id);
            item.classList.toggle("is-selected", selectBox.checked);
            updateBulkBar();
        });

        item.querySelector(".word-details").addEventListener("click", () => {
            if (selectionMode) return;
            openEditModal(word);
        });
        item.querySelector(".word-hiragana").addEventListener("click", () => {
            if (selectionMode) return;
            openEditModal(word);
        });
        item.querySelector(".word-edit").addEventListener("click", (e) => {
            e.stopPropagation();
            openEditModal(word);
        });
        item.querySelector(".word-delete").addEventListener("click", (e) => {
            e.stopPropagation();
            confirmDeleteWords([word.id], word);
        });

        return item;
    }

    // ---------- Bulk selection ----------
    function updateBulkBar() {
        const count = lastVisibleIds.filter((id) => selectedIds.has(id)).length;
        if (bulkCount) bulkCount.textContent = `${count} seleccionada${count === 1 ? "" : "s"}`;
        if (bulkBar) bulkBar.hidden = !selectionMode;
    }

    function setSelectionMode(on) {
        selectionMode = on;
        wordList.classList.toggle("selecting", on);
        if (selectModeBtn) {
            selectModeBtn.textContent = on ? "Listar" : "Seleccionar";
            selectModeBtn.setAttribute("aria-pressed", on ? "true" : "false");
        }
        if (!on) {
            selectedIds.clear();
            wordList.querySelectorAll(".word-select").forEach((cb) => cb.checked = false);
            wordList.querySelectorAll(".word-item").forEach((el) => el.classList.remove("is-selected"));
        }
        updateBulkBar();
    }

    if (selectModeBtn) {
        selectModeBtn.addEventListener("click", () => setSelectionMode(!selectionMode));
    }

    if (bulkSelectAll) {
        bulkSelectAll.addEventListener("click", () => {
            lastVisibleIds.forEach((id) => selectedIds.add(id));
            wordList.querySelectorAll(".word-select").forEach((cb) => cb.checked = true);
            wordList.querySelectorAll(".word-item").forEach((el) => el.classList.add("is-selected"));
            updateBulkBar();
        });
    }

    if (bulkClearBtn) {
        bulkClearBtn.addEventListener("click", () => {
            selectedIds.clear();
            wordList.querySelectorAll(".word-select").forEach((cb) => cb.checked = false);
            wordList.querySelectorAll(".word-item").forEach((el) => el.classList.remove("is-selected"));
            updateBulkBar();
        });
    }

    function confirmDeleteWords(ids, singleWord) {
        const n = ids.length;
        const msg = singleWord
            ? `¿Eliminar 「${toSelectedKana(singleWord.hiragana)}」 (${singleWord.romaji})?`
            : `¿Eliminar ${n} palabras seleccionadas? Esta acción no se puede deshacer.`;
        showConfirm(
            "Eliminar palabra" + (n > 1 ? "s" : ""),
            msg,
            "Eliminar",
            async () => {
                const deleted = new Set();
                for (const id of ids) {
                    try {
                        const res = await fetch(`/api/words/${id}`, { method: "DELETE" });
                        // 404: it was already gone, so drop it from the list too
                        if (!res.ok && res.status !== 404) throw new Error();
                        deleted.add(id);
                    } catch {
                        break;
                    }
                }
                allWords = allWords.filter((w) => !deleted.has(w.id));
                deleted.forEach((id) => selectedIds.delete(id));
                refreshWordList();
                if (deleted.size < n) {
                    showToast(n > 1 ? `Error al eliminar: ${deleted.size} de ${n} eliminadas` : "Error al eliminar", "error");
                } else {
                    showToast(n > 1 ? `${n} palabras eliminadas` : "Palabra eliminada", "success");
                }
            }
        );
    }

    if (bulkDeleteBtn) {
        bulkDeleteBtn.addEventListener("click", () => {
            const ids = lastVisibleIds.filter((id) => selectedIds.has(id));
            if (ids.length === 0) {
                showToast("No hay palabras seleccionadas", "error");
                return;
            }
            confirmDeleteWords(ids);
        });
    }

    // ---------- Edit modal ----------
    const editModal    = document.getElementById("edit-modal");
    const editForm     = document.getElementById("edit-word-form");
    const closeModalBtn = document.getElementById("modal-close");
    const cancelModalBtn = document.getElementById("modal-cancel");

    const editId       = document.getElementById("edit-id");
    const editRomaji   = document.getElementById("edit-romaji");
    const editTrans    = document.getElementById("edit-translation");
    const editNote     = document.getElementById("edit-note");
    const editPreviewText   = document.getElementById("edit-preview-text");
    const editPreviewRomaji = document.getElementById("edit-preview-romaji");

    let editScript = "hiragana"; // the script the word is stored in, kept on save

    function updateEditPreview() {
        const value = editRomaji.value.trim();
        const convert = editScript === "katakana" ? romajiToKatakana : romajiToHiragana;
        editPreviewText.textContent = value ? convert(value) : "—";
        editPreviewRomaji.textContent = value;
    }

    editRomaji.addEventListener("input", updateEditPreview);

    function openEditModal(word) {
        lastFocusedElement = document.activeElement;
        editId.value = word.id;
        editRomaji.value = word.romaji;
        editScript = detectKanaScript(word.hiragana);
        editTrans.value = word.translation;
        editNote.value = word.note || "";
        editChips.clear();
        (word.categories || []).forEach((c) => editChips.add(c));
        editChips.render();
        updateEditPreview();
        editModal.classList.add("show");
        editRomaji.focus();
    }

    function closeEditModal() {
        editModal.classList.remove("show");
        if (lastFocusedElement && typeof lastFocusedElement.focus === "function") lastFocusedElement.focus();
    }

    closeModalBtn.addEventListener("click", closeEditModal);
    cancelModalBtn.addEventListener("click", closeEditModal);
    editModal.addEventListener("click", (e) => {
        if (e.target === editModal) closeEditModal();
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && editModal.classList.contains("show")) {
            e.stopPropagation();
            closeEditModal();
        }
    });

    editForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const id = parseInt(editId.value);
        const romaji = editRomaji.value.trim();
        const translation = editTrans.value.trim();
        if (!romaji || !translation) {
            showToast("Romaji y traducción son obligatorios", "error");
            return;
        }

        const data = {
            romaji,
            translation,
            note: editNote.value.trim() || null,
            categories: editChips.getSelected(),
        };

        try {
            const res = await fetch(`/api/words/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });

            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(errorMessage(err, "Error al actualizar"));
            }

            const updatedWord = await res.json();
            const idx = allWords.findIndex((w) => w.id === id);
            if (idx !== -1) allWords[idx] = updatedWord;

            lastAddedId = id;
            refreshWordList();
            lastAddedId = null;
            showToast("Palabra actualizada", "success");
            closeEditModal();
            loadCategories(); // it may have new ones
        } catch (err) {
            showToast(err.message, "error");
        }
    });

    // ---------- Search & view toggle ----------
    searchInput.addEventListener("input", () => refreshWordList());

    if (listScriptToggleBtn) {
        listScriptToggleBtn.addEventListener("click", toggleListKanaScript);
    }

    toggleViewBtn.addEventListener("click", () => {
        showAllWords = !showAllWords;
        toggleViewBtn.textContent = showAllWords ? "Ver recientes" : "Ver todas";
        toggleViewBtn.setAttribute("aria-pressed", showAllWords ? "true" : "false");
        refreshWordList();
    });

    // ---------- Export / Import CSV ----------
    exportBtn.addEventListener("click", async () => {
        try {
            const res = await fetch("/api/words/export");
            if (!res.ok) throw new Error("Error al exportar");
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "mochi_words.csv";
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (err) {
            showToast(err.message || "Error al exportar", "error");
        }
    });

    importBtn.addEventListener("click", () => {
        importFile.value = "";
        importFile.click();
    });

    importFile.addEventListener("change", async () => {
        const file = importFile.files?.[0];
        if (!file) return;
        const formData = new FormData();
        formData.append("file", file);
        try {
            const res = await fetch("/api/words/import", { method: "POST", body: formData });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || "Error al importar");
            }
            const data = await res.json();
            showToast(importSummary(data), data.invalid ? "error" : "success");
            await loadWords();
            await loadCategories();
        } catch (err) {
            showToast(err.message || "Error al importar", "error");
        }
    });

    // ---------- Form submit (create) ----------
    form.addEventListener("submit", async (e) => {
        e.preventDefault();

        const romaji      = romajiInput.value.trim();
        const translation = document.getElementById("translation").value.trim();
        const note        = document.getElementById("note").value.trim() || null;
        const categories  = formChips.getSelected();

        if (!romaji || !translation) return;

        submitBtn.disabled = true;
        submitBtn.textContent = "Guardando...";

        try {
            const response = await fetch("/api/words/", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ romaji, translation, note, categories, script: getKanaScript() }),
            });

            if (!response.ok) {
                const err = await response.json().catch(() => ({}));
                throw new Error(errorMessage(err, "Error al guardar"));
            }

            const word = await response.json();
            allWords.push(word);
            lastAddedId = word.id;
            refreshWordList();
            lastAddedId = null;

            showToast(`「${word.hiragana}」 guardada`, "success");
            // Fast flow: clean the form and focus romaji again
            form.reset();
            formChips.clear();
            clearSuggestions();
            updateFormPreview();
            updateRomajiHints();
            romajiInput.focus();
            loadCategories(); // it may have new ones
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Guardar Palabra";
        }
    });

    // ---------- Category suggestions (heuristics) ----------
    const suggestRow = document.getElementById("suggest-row");
    const suggestChips = document.getElementById("suggest-chips");
    const suggestApply = document.getElementById("suggest-apply");
    const suggestDismiss = document.getElementById("suggest-dismiss");
    let suggestionTimer = null;
    let suggestionSeq = 0; // guards against responses for text that has changed

    function clearSuggestions() {
        suggestionSeq++;
        if (suggestionTimer) {
            clearTimeout(suggestionTimer);
            suggestionTimer = null;
        }
        if (suggestRow) suggestRow.hidden = true;
        if (suggestChips) suggestChips.innerHTML = "";
    }

    function renderSuggestions(names) {
        if (!suggestRow || !suggestChips) return;
        const selected = formChips.getSelected();
        const candidates = names.filter((n) => !selected.includes(n));
        if (candidates.length === 0 || selected.length > 0) {
            suggestRow.hidden = true;
            suggestChips.innerHTML = "";
            return;
        }
        suggestChips.innerHTML = "";
        candidates.forEach((name) => {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "suggest-chip";
            chip.textContent = name;
            chip.addEventListener("click", () => {
                formChips.add(name);
                renderSuggestions(names);
            });
            suggestChips.appendChild(chip);
        });
        suggestRow.hidden = false;
    }

    function scheduleSuggestion() {
        const romaji = romajiInput.value.trim();
        const translation = document.getElementById("translation").value.trim();
        const note = document.getElementById("note").value.trim();
        if (suggestionTimer) clearTimeout(suggestionTimer);
        const seq = ++suggestionSeq;
        if (!romaji && !translation) {
            clearSuggestions();
            return;
        }
        suggestionTimer = setTimeout(async () => {
            try {
                const res = await fetch("/api/words/suggest", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ romaji, translation, note }),
                });
                if (!res.ok) return;
                const data = await res.json();
                if (seq !== suggestionSeq) return;
                renderSuggestions(data.categories || []);
            } catch {
                // offline/err: no suggestions
            }
        }, 350);
    }

    if (suggestApply) {
        suggestApply.addEventListener("click", () => {
            if (!suggestRow.hidden) {
                [...suggestChips.children].forEach((chip) => formChips.add(chip.textContent));
            }
            clearSuggestions();
        });
    }
    if (suggestDismiss) {
        suggestDismiss.addEventListener("click", clearSuggestions);
    }

    [romajiInput, document.getElementById("translation"), document.getElementById("note")].forEach((el) => {
        el.addEventListener("input", scheduleSuggestion);
    });
    // When the user manually adds/removes a chip, hide suggestions
    // (the suggest UI is only for the "empty categories" case)
    new MutationObserver(scheduleSuggestion).observe(
        document.getElementById("category-chips"),
        { childList: true }
    );

    // ---------- Bulk categorize uncategorized words ----------
    async function runCategorize() {
        const btn = document.getElementById("categorize-btn");
        if (btn) {
            btn.disabled = true;
            btn.textContent = "Categorizando...";
        }
        try {
            const res = await fetch("/api/words/categorize", { method: "POST" });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || "Error al categorizar");
            }
            const data = await res.json();
            if (data.updated > 0) {
                showToast(`Categorizadas: ${data.updated} (sin datos: ${data.skipped})`, "success");
            } else {
                showToast(data.scanned === 0
                    ? "No hay palabras sin categoría"
                    : "Ninguna palabra tenía datos suficientes para categorizar",
                    "success");
            }
            await Promise.all([loadWords(), loadCategories()]);
        } catch (err) {
            showToast(err.message, "error");
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = "Categorizar sin categoría";
            }
        }
    }

    const categorizeBtn = document.getElementById("categorize-btn");
    if (categorizeBtn) categorizeBtn.addEventListener("click", runCategorize);
    const mobileCategorizeBtn = document.getElementById("mobile-categorize-btn");
    if (mobileCategorizeBtn) mobileCategorizeBtn.addEventListener("click", runCategorize);

    // ---------- Init ----------
    async function loadWords() {
        try {
            const response = await fetch("/api/words/?limit=10000");
            allWords = await response.json();
            refreshWordList();
        } catch {
            // Silently fail
        }
    }

    loadCategories();
    renderKanaScriptSelector();
    renderListKanaToggle();
    toggleViewBtn.textContent = "Ver todas";
    loadWords();
});
