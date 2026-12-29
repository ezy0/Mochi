/**
 * home.js — Home page: practice + history in one view.
 *
 * TTS strategy: try the server endpoint first (gTTS audio), and fall back
 * to the browser's built-in speech synthesis when the server audio is
 * unavailable (offline, quota, etc.).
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
    const questionHiragana = document.getElementById("question-hiragana");
    const answerInput      = document.getElementById("answer-input");
    const answerHiragana   = document.getElementById("answer-hiragana");
    const checkBtn         = document.getElementById("check-btn");
    const nextBtn          = document.getElementById("next-btn");
    const feedbackInline   = document.getElementById("feedback-inline");
    const fbIcon           = document.getElementById("fb-icon");
    const fbText           = document.getElementById("fb-text");
    const fbDue            = document.getElementById("fb-due");
    const practiceLeft     = document.getElementById("practice-left");
    const answerSection    = document.getElementById("answer-section");
    const ttsBtn           = document.getElementById("tts-btn");
    const toast            = document.getElementById("toast");
    const exportBtn        = document.getElementById("export-csv-btn");
    const importBtn        = document.getElementById("import-csv-btn");
    const importFile       = document.getElementById("import-csv-file");
    const settingsToggle   = document.getElementById("settings-toggle");
    const settingsDropdown = document.getElementById("settings-dropdown");

    const mobileExportBtn  = document.getElementById("mobile-export-csv-btn");
    const mobileImportBtn  = document.getElementById("mobile-import-csv-btn");

    if (mobileExportBtn && exportBtn) {
        mobileExportBtn.addEventListener("click", () => exportBtn.click());
    }
    if (mobileImportBtn && importBtn) {
        mobileImportBtn.addEventListener("click", () => importBtn.click());
    }

    const correctCountEl   = document.getElementById("correct-count");
    const incorrectCountEl = document.getElementById("incorrect-count");
    const streakCountEl    = document.getElementById("streak-count");

    const historyList      = document.getElementById("history-list");
    const historyEmpty     = document.getElementById("history-empty");

    // Category filter elements
    const categoryFilterToggle   = document.getElementById("category-filter-toggle");
    const categoryFilterDropdown = document.getElementById("category-filter-dropdown");
    const categoryFilterList     = document.getElementById("category-filter-list");
    const mobileCategoryFilterList = document.getElementById("mobile-category-filter-list");
    const filterLists = [categoryFilterList, mobileCategoryFilterList].filter(Boolean);

    const categoryClearBtn       = document.getElementById("category-clear-btn");
    const mobileCategoryClearBtn = document.getElementById("mobile-category-clear-btn");
    const clearBtns = [categoryClearBtn, mobileCategoryClearBtn].filter(Boolean);

    const categorySearchInput    = document.getElementById("category-search");
    const mobileCategorySearchInput = document.getElementById("mobile-category-search");
    const searchInputs = [categorySearchInput, mobileCategorySearchInput].filter(Boolean);

    // Mode handling
    const modeToggle = document.getElementById("mode-toggle");
    const practiceAlphabet = window.MOCHI_PRACTICE_ALPHABET === "katakana" ? "katakana" : "hiragana";
    const practiceSymbol = practiceAlphabet === "katakana" ? "ア" : "あ";

    // Guard — elements may not exist if word_count == 0
    if (!questionHiragana) return;

    let currentWord = null;
    let savingAnswer = Promise.resolve(); // the next word depends on the last answer
    let stats = { correct: 0, incorrect: 0, streak: 0 };
    let allCategories = [];
    let isBrowserTtsPlaying = false;

    // --- Kana helpers -------------------------------------------------
    // Normalize whatever script is stored (hiragana or katakana) to the
    // practice page's script, so a word always behaves the same on both pages.
    function toPracticeKana(storedKana) {
        return toKanaScript(storedKana, practiceAlphabet);
    }

    function romajiToPracticeKana(text) {
        return practiceAlphabet === "katakana" ? romajiToKatakana(text) : romajiToHiragana(text);
    }

    function getMode() {
        return localStorage.getItem("mochi-practice-mode") || "jp-es";
    }

    // Progress is kept apart for reading each script and for recalling the word
    // from its meaning, which is the same exercise on both pages.
    function getExercise() {
        return getMode() === "es-jp" ? "meaning" : practiceAlphabet;
    }

    function getSelectedCategories() {
        try {
            return JSON.parse(localStorage.getItem("mochi-selected-categories") || "[]");
        } catch {
            return [];
        }
    }

    function setSelectedCategories(cats) {
        localStorage.setItem("mochi-selected-categories", JSON.stringify(cats));
    }

    function updateModeButton() {
        if (!modeToggle) return;
        const mode = getMode();
        const modeText = mode === "jp-es" ? `${practiceSymbol} → ES` : `ES → ${practiceSymbol}`;
        modeToggle.querySelector(".mode-text").textContent = modeText;
        modeToggle.setAttribute("aria-pressed", mode === "es-jp" ? "true" : "false");
        const mobileModeText = document.querySelector(".mobile-mode-text");
        const mobileModeIcon = document.querySelector(".mobile-mode-icon");
        if (mobileModeText) mobileModeText.textContent = modeText;
        if (mobileModeIcon) mobileModeIcon.textContent = practiceSymbol;
        if (ttsBtn) {
            ttsBtn.hidden = mode !== "jp-es";
        }
        updateHistoryTtsButtons(mode);
    }

    function showToast(message, type = "success") {
        if (!toast) return;
        clearTimeout(window.toastTimer);
        toast.textContent = message;
        toast.className = `toast toast-${type} show`;
        window.toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 3000);
    }

    // --- TTS (server first, browser fallback) --------------------------
    const audioCache = new Map(); // url -> HTMLAudioElement (successful loads)
    const browserTtsSupported = typeof speechSynthesis !== "undefined";

    function stopBrowserTts() {
        if (browserTtsSupported) {
            window.speechSynthesis.cancel();
        }
        isBrowserTtsPlaying = false;
    }

    function playBrowserTts(text, utteranceOnEnd) {
        if (!browserTtsSupported) {
            utteranceOnEnd && utteranceOnEnd();
            return false;
        }
        // If a previous browser utterance is queued/playing, stop it first
        if (window.speechSynthesis.speaking) window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = "ja-JP";
        utterance.rate = 0.9;
        utterance.onstart = () => { isBrowserTtsPlaying = true; };
        utterance.onend = () => {
            isBrowserTtsPlaying = false;
            utteranceOnEnd && utteranceOnEnd();
        };
        utterance.onerror = () => {
            isBrowserTtsPlaying = false;
            utteranceOnEnd && utteranceOnEnd();
        };
        window.speechSynthesis.speak(utterance);
        return true;
    }

    async function playTts(url, text) {
        stopBrowserTts();

        // 1) Previously downloaded audio
        if (url && audioCache.has(url)) {
            const audio = audioCache.get(url);
            try {
                audio.currentTime = 0;
                await audio.play();
                return;
            } catch {
                // fall through
            }
        }

        // 2) Fetch from server (gTTS); run outside audio() so we can detect failures
        if (url) {
            try {
                const res = await fetch(url);
                if (res.ok && (res.headers.get("content-type") || "").includes("audio")) {
                    const blob = await res.blob();
                    const audio = new Audio(URL.createObjectURL(blob));
                    audioCache.set(url, audio);
                    if (audioCache.size > 32) {
                        // Evict the oldest entry to bound memory
                        const oldest = audioCache.keys().next().value;
                        audioCache.delete(oldest);
                    }
                    await audio.play();
                    return;
                }
            } catch {
                // offline / network error → browser fallback below
            }
        }

        // 3) Browser fallback
        if (playBrowserTts(text, null)) return;
        showToast("Audio no disponible", "error");
    }

    if (ttsBtn) {
        ttsBtn.addEventListener("click", () => {
            ttsBtn.blur();
            if (!currentWord) return;
            const url = `/api/words/${currentWord.id}/tts`;
            const text = katakanaToHiragana(currentWord.hiragana); // TTS reads hiragana best
            playTts(url, text);
        });
    }

    // --- Dropdowns (settings + category filter) ------------------------
    function wireDropdown(toggle, dropdown) {
        if (!toggle || !dropdown) return;
        toggle.addEventListener("click", (e) => {
            e.stopPropagation();
            const isOpen = dropdown.classList.contains("is-open");
            // Close all other open dropdowns first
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

        // Escape closes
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
    wireDropdown(categoryFilterToggle, categoryFilterDropdown);

    // --- CSV export / import -------------------------------------------
    if (exportBtn) {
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
    }

    if (importBtn && importFile) {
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
                const res = await fetch("/api/words/import", {
                    method: "POST",
                    body: formData,
                });

                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.detail || "Error al importar");
                }

                const data = await res.json();
                showToast(importSummary(data), data.invalid ? "error" : "success");
                // Refresh categories after import
                await loadCategories();
            } catch (err) {
                showToast(err.message || "Error al importar", "error");
            }
        });
    }

    // --- Category filter logic ------------------------------------------
    async function loadCategories() {
        if (!filterLists.length) return;
        try {
            const res = await fetch("/api/categories/");
            if (!res.ok) throw new Error();
            allCategories = await res.json();
            renderCategoryFilter();
        } catch {
            // silently fail
        }
    }

    function renderCategoryFilter(searchQuery = "") {
        if (!filterLists.length) return;
        filterLists.forEach(list => list.innerHTML = "");

        const selected = getSelectedCategories();
        const query = searchQuery.trim().toLowerCase();

        const filtered = query
            ? allCategories.filter((cat) => cat.name.toLowerCase().includes(query))
            : allCategories;

        filtered.forEach((cat) => {
            filterLists.forEach(list => {
                const label = document.createElement("label");
                label.className = "category-filter-item";
                const checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                checkbox.value = cat.name;
                checkbox.checked = selected.includes(cat.name);
                checkbox.addEventListener("change", () => {
                    let current = getSelectedCategories();
                    if (checkbox.checked) {
                        if (!current.includes(cat.name)) current.push(cat.name);
                    } else {
                        current = current.filter((c) => c !== cat.name);
                    }
                    setSelectedCategories(current);

                    // Sync the checkboxes in all lists
                    const allCheckboxes = document.querySelectorAll(`.category-filter-item input[value="${CSS.escape(cat.name)}"]`);
                    allCheckboxes.forEach(cb => cb.checked = checkbox.checked);

                    loadWord();
                });
                label.appendChild(checkbox);
                label.appendChild(document.createTextNode(" " + cat.name));
                list.appendChild(label);
            });
        });

        if (filtered.length === 0) {
            filterLists.forEach(list => {
                const emptyMsg = document.createElement("p");
                emptyMsg.className = "category-loading";
                emptyMsg.textContent = "Sin coincidencias";
                list.appendChild(emptyMsg);
            });
        }
    }

    searchInputs.forEach(input => {
        input.addEventListener("input", (e) => {
            // Sync all inputs
            searchInputs.forEach(si => { if (si !== e.target) si.value = e.target.value; });
            renderCategoryFilter(e.target.value);
        });
    });

    clearBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            setSelectedCategories([]);
            searchInputs.forEach(si => si.value = "");
            renderCategoryFilter();
            loadWord();
        });
    });

    // --- Mode toggle ------------------------------------------------------
    if (modeToggle) {
        modeToggle.addEventListener("click", () => {
            const currentMode = getMode();
            const newMode = currentMode === "jp-es" ? "es-jp" : "jp-es";
            localStorage.setItem("mochi-practice-mode", newMode);
            updateModeButton();
            // Another word: this one would give away the answer
            if (currentWord && feedbackInline.hidden) loadWord();
        });
    }
    updateModeButton();

    // --- Load the next word --------------------------------------------------
    let loadSeq = 0; // guards against out-of-order responses
    async function loadWord() {
        const seq = ++loadSeq;
        try {
            await savingAnswer;
            const params = new URLSearchParams({ exercise: getExercise() });
            getSelectedCategories().forEach((c) => params.append("category", c));
            const res = await fetch(`/api/practice/next?${params}`);
            if (!res.ok) {
                if (res.status === 404) {
                    questionHiragana.textContent = "—";
                    showToast("No hay palabras con esos filtros", "error");
                }
                throw new Error();
            }
            if (seq !== loadSeq) return; // a newer request superseded this one
            const next = await res.json();
            currentWord = next.word;
            practiceLeft.textContent = `Repasos para hoy: ${next.due} · Nuevas: ${next.new}`;

            const mode = getMode();
            questionHiragana.textContent = mode === "jp-es"
                ? toPracticeKana(currentWord.hiragana)
                : currentWord.translation;

            // Animate in
            questionHiragana.style.opacity = "0";
            questionHiragana.style.transform = "scale(0.85)";
            requestAnimationFrame(() => {
                questionHiragana.style.transition = "all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1)";
                questionHiragana.style.opacity = "1";
                questionHiragana.style.transform = "scale(1)";
            });

            // Reset UI
            answerInput.value = "";
            answerHiragana.textContent = "";
            answerInput.disabled = false;
            answerInput.focus();
            answerSection.hidden = false;
            feedbackInline.hidden = true;
            checkBtn.disabled = false;
            updateModeButton();
        } catch {
            if (seq === loadSeq) {
                questionHiragana.textContent = "—";
            }
        }
    }

    // --- Real-time kana preview while typing --------------------------------
    answerInput.addEventListener("input", () => {
        const val = answerInput.value.trim();
        answerHiragana.textContent = val ? romajiToPracticeKana(val) : "";
    });

    // --- Check answer ----------------------------------------------------------
    function checkAnswer() {
        if (!currentWord || checkBtn.disabled) return;

        const val = answerInput.value.trim();
        if (!val) {
            answerInput.focus();
            return;
        }

        const userKana = romajiToPracticeKana(val);
        const expectedKana = toPracticeKana(currentWord.hiragana);
        const isCorrect = isCorrectReading(val, currentWord, practiceAlphabet);

        // Update stats
        if (isCorrect) {
            stats.correct++;
            stats.streak++;
        } else {
            stats.incorrect++;
            stats.streak = 0;
        }
        correctCountEl.textContent = stats.correct;
        incorrectCountEl.textContent = stats.incorrect;
        streakCountEl.textContent = stats.streak;

        // Show inline feedback
        answerInput.disabled = true;
        checkBtn.disabled = true;
        feedbackInline.hidden = false;
        feedbackInline.className = `feedback-inline ${isCorrect ? "is-correct" : "is-incorrect"}`;
        fbIcon.textContent = isCorrect ? "✓" : "✗";

        if (isCorrect) {
            fbText.textContent = `¡Correcto! — ${currentWord.translation}`;
        } else {
            fbText.textContent = `${currentWord.romaji} (${expectedKana}) — ${currentWord.translation}`;
        }
        nextBtn.focus();
        savingAnswer = saveAnswer(currentWord.id, isCorrect);

        // Add to history
        addHistoryEntry(currentWord, val, userKana, isCorrect);
    }

    async function saveAnswer(wordId, isCorrect) {
        fbDue.textContent = "";
        try {
            const res = await fetch("/api/practice/answers", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ word_id: wordId, exercise: getExercise(), correct: isCorrect }),
            });
            if (!res.ok) throw new Error();
            const { days } = await res.json();
            fbDue.textContent = days === 0 ? "Volverá dentro de unas palabras"
                : days === 1 ? "Volverá mañana"
                : `Volverá en ${days} días`;
        } catch {
            showToast("No se ha podido guardar la respuesta", "error");
        }
    }

    checkBtn.addEventListener("click", checkAnswer);

    // Enter checks the answer or moves on, unless the focus is on another
    // control (link, button, search field…), which keeps its own behaviour.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        const control = e.target.closest("a, button, input, select, textarea");
        if (control && control !== answerInput) return;
        e.preventDefault();
        if (!feedbackInline.hidden) {
            loadWord();
        } else if (!answerInput.disabled) {
            checkAnswer();
        }
    }, true);

    nextBtn.addEventListener("click", loadWord);

    // --- History ------------------------------------------------------------------
    function addHistoryEntry(word, userRomaji, userKana, isCorrect) {
        if (historyEmpty) historyEmpty.remove();

        const row = document.createElement("div");
        row.className = `history-row ${isCorrect ? "history-correct" : "history-incorrect"}`;
        row.innerHTML = `
            <span class="history-status" aria-hidden="true">${isCorrect ? "✓" : "✗"}</span>
            <span class="history-hiragana">${escapeHtml(toPracticeKana(word.hiragana))}</span>
            <span class="history-answer">${escapeHtml(userRomaji)} → ${escapeHtml(userKana)}</span>
            <span class="history-translation">
                ${escapeHtml(word.translation)}
                ${word.note ? `<br><small class="history-note">${escapeHtml(word.note)}</small>` : ''}
            </span>
            <button class="history-tts" type="button" aria-label="Escuchar pronunciación" data-word-id="${word.id}">
                <svg class="history-tts-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M5 10v4h4l5 4V6l-5 4H5z"></path>
                    <path d="M15.5 9.5a3 3 0 0 1 0 5"></path>
                    <path d="M18 7a6 6 0 0 1 0 10"></path>
                </svg>
            </button>
        `;

        const ttsButton = row.querySelector(".history-tts");
        if (ttsButton) {
            ttsButton.hidden = getMode() !== "jp-es";
            ttsButton.addEventListener("click", () => {
                ttsButton.blur();
                const url = `/api/words/${word.id}/tts`;
                const text = katakanaToHiragana(word.hiragana);
                playTts(url, text);
            });
        }

        historyList.prepend(row);
    }

    function updateHistoryTtsButtons(mode = getMode()) {
        const buttons = historyList.querySelectorAll(".history-tts");
        buttons.forEach((button) => {
            button.hidden = mode !== "jp-es";
        });
    }

    function escapeHtml(str) {
        const div = document.createElement("div");
        div.textContent = str;
        return div.innerHTML;
    }

    loadCategories();
    loadWord();
});
