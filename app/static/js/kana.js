/**
 * kana.js — Practice single kana, without vocabulary.
 *
 * The kana come from the help table in base.html, so both always match.
 * What to practise and the kana to review are kept in localStorage.
 */

document.addEventListener("DOMContentLoaded", () => {
    const question    = document.getElementById("kana-question");
    const answerInput = document.getElementById("kana-answer");
    const checkBtn    = document.getElementById("kana-check-btn");
    const nextBtn     = document.getElementById("kana-next-btn");
    const feedback    = document.getElementById("kana-feedback");
    const review      = document.getElementById("kana-review");
    const groupsEl    = document.getElementById("kana-groups");
    const scriptBtns  = document.querySelectorAll("#kana-scripts button");

    // A failed kana is due for review until it is answered right this many times,
    // and this share of the questions is taken from the ones due.
    const REVIEWS_AFTER_MISS = 2;
    const REVIEW_SHARE = 1 / 3;

    // --- Kana, by rows of the help table -------------------------------
    const rows = [...document.querySelectorAll(".hiragana-table tr")].map((tr) =>
        [...tr.querySelectorAll("td")]
            .filter((td) => td.querySelector(".hiragana"))
            .map((td) => ({
                hiragana: td.querySelector(".hiragana").textContent.trim(),
                romaji: td.querySelector(".romaji").textContent.trim(),
            })));
    const romajiOf = Object.fromEntries(rows.flat().map((k) => [k.hiragana, k.romaji]));

    const rowId = (row) => row[0].hiragana;
    const isCombo = (row) => rowId(row).length > 1;
    const hasMark = (row) => rowId(row).normalize("NFD").length > 1; // ゛ or ゜
    const groups = [
        { title: "Básicos", rows: rows.filter((r) => !isCombo(r) && !hasMark(r)) },
        { title: "Con marca (が, ぱ…)", rows: rows.filter((r) => !isCombo(r) && hasMark(r)) },
        { title: "Combinaciones", rows: rows.filter(isCombo) },
    ];

    // --- Saved state ----------------------------------------------------
    function load(key, fallback) {
        try {
            return JSON.parse(localStorage.getItem(key)) ?? fallback;
        } catch {
            return fallback;
        }
    }
    const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));

    let script = load("mochi-kana-script", "both");
    const excluded = new Set(load("mochi-kana-excluded-rows", [])); // everything by default
    const pending = load("mochi-kana-review", {}); // kana -> right answers left

    let pool = [];
    let current = null;
    const stats = { correct: 0, incorrect: 0, streak: 0 };

    function buildPool() {
        const scripts = script === "both" ? ["hiragana", "katakana"] : [script];
        pool = rows
            .filter((row) => !excluded.has(rowId(row)))
            .flat()
            .flatMap((kana) => scripts.map((s) => ({ ...kana, text: toKanaScript(kana.hiragana, s) })));
    }

    // --- Picker ---------------------------------------------------------
    function renderPicker() {
        scriptBtns.forEach((btn) => {
            const active = btn.dataset.script === script;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-pressed", String(active));
        });
        groupsEl.querySelectorAll(".kana-row-btn").forEach((btn) => {
            const active = !excluded.has(btn.dataset.row);
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-pressed", String(active));
            btn.textContent = toKanaScript(btn.dataset.kana, script === "katakana" ? "katakana" : "hiragana");
        });
        groupsEl.querySelectorAll(".kana-group-toggle").forEach((btn, i) => {
            btn.textContent = groups[i].rows.some((r) => excluded.has(rowId(r))) ? "Todos" : "Ninguno";
        });
        document.getElementById("kana-count").textContent = `${pool.length} kana`;
    }

    function selectionChanged() {
        save("mochi-kana-script", script);
        save("mochi-kana-excluded-rows", [...excluded]);
        buildPool();
        renderPicker();
        renderReview();
        nextKana();
    }

    groups.forEach((group) => {
        const el = document.createElement("div");
        el.className = "kana-group";
        el.setAttribute("role", "group");
        el.setAttribute("aria-label", group.title);

        const header = document.createElement("div");
        header.className = "kana-group-header";
        const title = document.createElement("span");
        title.textContent = group.title;
        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = "btn btn-secondary btn-xs kana-group-toggle";
        toggle.addEventListener("click", () => {
            const ids = group.rows.map(rowId);
            const selectAll = ids.some((id) => excluded.has(id));
            ids.forEach((id) => (selectAll ? excluded.delete(id) : excluded.add(id)));
            selectionChanged();
        });
        header.append(title, toggle);

        const list = document.createElement("div");
        list.className = "kana-row-list";
        group.rows.forEach((row) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "kana-row-btn";
            btn.lang = "ja";
            btn.dataset.row = rowId(row);
            btn.dataset.kana = row.map((k) => k.hiragana).join(" ");
            btn.addEventListener("click", () => {
                if (!excluded.delete(rowId(row))) excluded.add(rowId(row));
                selectionChanged();
            });
            list.appendChild(btn);
        });

        el.append(header, list);
        groupsEl.appendChild(el);
    });

    scriptBtns.forEach((btn) => btn.addEventListener("click", () => {
        script = btn.dataset.script;
        selectionChanged();
    }));

    // --- Questions --------------------------------------------------------
    const pick = (list) => list[Math.floor(Math.random() * list.length)];

    function nextKana() {
        // Never the same one twice in a row, unless there is no other
        const others = pool.filter((k) => k.text !== current?.text);
        const due = others.filter((k) => pending[k.text]);
        const candidates = due.length && Math.random() < REVIEW_SHARE ? due : others;
        current = pick(candidates.length ? candidates : pool) || null;

        question.textContent = current ? current.text : "—";
        answerInput.value = "";
        answerInput.disabled = checkBtn.disabled = !current;
        answerInput.placeholder = current ? "Escribe en romaji..." : "Elige al menos una fila";
        feedback.hidden = true;
    }

    function renderReview() {
        const due = pool.filter((k) => pending[k.text]).map((k) => k.text);
        review.hidden = due.length === 0;
        document.getElementById("kana-review-list").textContent = due.join(" ");
    }

    function updatePending(answer, isCorrect) {
        if (!isCorrect) {
            pending[current.text] = REVIEWS_AFTER_MISS;
            // Mixed up with another kana (シ for ツ): review that one as well
            const typed = romajiToHiragana(answer);
            const isKatakana = detectKanaScript(current.text) === "katakana";
            if (romajiOf[typed]) {
                pending[toKanaScript(typed, isKatakana ? "katakana" : "hiragana")] = REVIEWS_AFTER_MISS;
            }
        } else if (pending[current.text] && --pending[current.text] === 0) {
            delete pending[current.text];
        }
        save("mochi-kana-review", pending);
    }

    function checkAnswer() {
        const answer = answerInput.value.trim();
        if (!current || checkBtn.disabled) return;
        if (!answer) {
            answerInput.focus();
            return;
        }

        const isCorrect = isCorrectKana(answer, current.hiragana);
        stats[isCorrect ? "correct" : "incorrect"]++;
        stats.streak = isCorrect ? stats.streak + 1 : 0;
        for (const key of Object.keys(stats)) {
            document.getElementById(`kana-${key}`).textContent = stats[key];
        }

        updatePending(answer, isCorrect);
        renderReview();

        const sameSound = romajiOf[KANA_SAME_SOUND[current.hiragana]];
        const reading = `«${current.romaji}»${sameSound ? ` (suena «${sameSound}»)` : ""}`;
        feedback.className = `feedback-inline ${isCorrect ? "is-correct" : "is-incorrect"}`;
        document.getElementById("kana-feedback-icon").textContent = isCorrect ? "✓" : "✗";
        document.getElementById("kana-feedback-text").textContent =
            isCorrect ? `¡Correcto! ${current.text} es ${reading}` : `${current.text} es ${reading}`;
        answerInput.disabled = checkBtn.disabled = true;
        feedback.hidden = false;
        nextBtn.focus();
    }

    function advance() {
        nextKana();
        answerInput.focus();
    }

    checkBtn.addEventListener("click", checkAnswer);
    nextBtn.addEventListener("click", advance);

    // Same as in the word practice: Enter checks or moves on, unless the focus
    // is on another control, which keeps its own behaviour.
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        const control = e.target.closest("a, button, input, select, textarea");
        if (control && control !== answerInput) return;
        e.preventDefault();
        if (!feedback.hidden) advance();
        else checkAnswer();
    });

    document.getElementById("kana-tts-btn").addEventListener("click", () => {
        if (current) playHiraganaTts(current.hiragana); // defined in base.html
    });

    buildPool();
    renderPicker();
    renderReview();
    advance();
});
