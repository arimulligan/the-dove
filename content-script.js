// =============================================
// THE DOVE: content script
// =============================================
// The background script injects this file into the page only when it's
// needed. Everything lives inside this function so that injecting it twice
// can never cause "already declared" errors.
(() => {
    const DOVE_AREA_ID = "The-Dove-Extension-Area";

    const NO_VERSES_MESSAGE =
        "There are no bible verses to show you! " +
        "Go into the extension and add some for yourself.";

    const LOAD_ERROR_MESSAGE =
        "The dove couldn't load your verses right now.";

    // Verse puzzle ("cloze") settings.
    // Keep CLOZE_SETTING_KEY and CLOZE_DEFAULT in sync with popupJS.js
    const CLOZE_SETTING_KEY = "verseClozeEnabled"; // the on/off switch in the popup
    const CLOZE_LAST_KEY = "doveLastWasCloze";     // so visits can take turns
    const CLOZE_DEFAULT = true;

    // Little words that make dull puzzles, so they're only blanked
    // out when a verse has nothing better.
    const COMMON_WORDS = new Set([
        "the", "and", "for", "not", "but", "are", "was", "you", "his", "her",
        "him", "she", "all", "our", "who", "its", "had", "has", "may", "nor",
        "yet", "thy", "thee", "thou", "ye", "that", "this", "with", "from",
        "they", "them", "their", "there", "then", "than", "thine", "unto",
        "shall", "will", "have", "hath", "been", "were", "which", "when",
        "what", "your", "into", "also", "upon", "every"
    ]);

    // Seasons: which pictures to use. Autumn is the original artwork.
    // To add or swap a picture, drop the file in the images folder and
    // change its name here. Keep DEFAULT_SEASON in sync with popupJS.js
    const SEASON_IMAGES = {
        autumn: { dove: "images/flyingDove.gif",       branch: "images/bigBranch.png" },
        winter: { dove: "images/flyingDoveWinter.gif", branch: "images/bigBranchWinter.png" },
        spring: { dove: "images/flyingDoveSpring.gif", branch: "images/bigBranchSpring.png" },
        summer: { dove: "images/flyingDoveSummer.gif", branch: "images/bigBranchSummer.png" }
    };
    const DEFAULT_SEASON = "autumn";

    // ---------------------------------------------
    // Messages from the background script
    // ---------------------------------------------

    function handleMessage(message, sender, sendResponse) {
        if (message.action === "ping") {
            // Lets the background script check we're already loaded.
            sendResponse({ ok: true });
            return;
        }

        if (message.action === "doveReminding") {
            showDove()
                .then(() => sendResponse({ ok: true }))
                .catch(error => {
                    console.error("The Dove:", error);
                    sendResponse({ ok: false });
                });

            return true; // we reply asynchronously
        }
    }

    // If this file is ever injected into the same page twice, replace
    // the old listener instead of adding a second one.
    if (window.__theDoveListener) {
        chrome.runtime.onMessage.removeListener(window.__theDoveListener);
    }
    window.__theDoveListener = handleMessage;
    chrome.runtime.onMessage.addListener(handleMessage);

    // ---------------------------------------------
    // Theme
    // ---------------------------------------------

    function applyTheme(area, theme) {
        if (theme === "old") {
            // The colours from before light and dark themes existed.
            // The bubble's colours for this are in the CSS below.
            area.dataset.theme = "old";
            area.style.colorScheme = "light";
            return;
        }

        delete area.dataset.theme;

        // No saved choice means "light dark", which follows the computer's setting
        area.style.colorScheme =
            theme === "light" || theme === "dark" ? theme : "light dark";
    }

    function handleStorageChange(changes, areaName) {
        const area = document.getElementById(DOVE_AREA_ID);
        if (area && areaName === "sync" && changes.theme) {
            applyTheme(area, changes.theme.newValue);
        }
    }

    if (window.__theDoveThemeListener) {
        chrome.storage.onChanged.removeListener(window.__theDoveThemeListener);
    }
    window.__theDoveThemeListener = handleStorageChange;
    chrome.storage.onChanged.addListener(handleStorageChange);

    // ---------------------------------------------
    // Small helpers
    // ---------------------------------------------

    function ptToPx(pt, dpi = 96) {
        if (typeof pt !== "number" || Number.isNaN(pt)) {
            return null; // Return null for invalid input
        }
        return (pt * dpi) / 72;
    }

    function createButton(label, onClick) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", onClick);
        return button;
    }

    function createDiv(className, text) {
        const element = document.createElement("div");
        element.className = className;
        if (text) element.textContent = text;
        return element;
    }

    /**
     * A text box for the speech bubble. Typing in it must never trigger
     * the web page's own keyboard shortcuts (think Gmail or YouTube),
     * so keystrokes are stopped from travelling up into the page.
     */
    function createTextInput(placeholder, ariaLabel) {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "dove-input";
        input.placeholder = placeholder;
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-label", ariaLabel);

        for (const type of ["keydown", "keyup", "keypress"]) {
            input.addEventListener(type, event => event.stopPropagation());
        }

        return input;
    }

    /** Runs the action when Enter is pressed (but not while composing text). */
    function onEnter(input, action) {
        input.addEventListener("keydown", event => {
            if (event.key === "Enter" && !event.isComposing) {
                event.preventDefault();
                action();
            }
        });
    }

    // ---------------------------------------------
    // "Have a quick chat to God"
    // ---------------------------------------------

    /**
     * Adds the chat button to the bubble. Pressing it opens a text box and
     * turns "Fly away" into "Send and fly away".
     *
     * Nothing typed here is stored or sent anywhere: it only exists in the
     * text box, and is wiped the moment the dove leaves.
     *
     * Returns a function that wipes the text box.
     */
    function setUpPrayerChat({ extras, buttons, flyAwayButton, flyAway }) {
        let input = null;

        function wipe() {
            if (input) input.value = "";
        }

        function sendAndFlyAway() {
            wipe();
            flyAway();
        }

        function openChat() {
            chatButton.remove();

            const chat = createDiv("dove-chat");

            input = createTextInput(
                "Say something to God…",
                "Your prayer, just between you and God"
            );
            // Enter only sends something. An empty box does nothing,
            // so a stray Enter can't send the dove away by accident.
            onEnter(input, () => {
                if (input.value.trim()) sendAndFlyAway();
            });

            const note = createDiv(
                "dove-note",
                "This is just between you and God. Nothing you write is " +
                "saved, and it's gone as soon as the dove flies away."
            );

            chat.append(input, note);
            extras.appendChild(chat);

            flyAwayButton.textContent = "Send and fly away";
            input.focus();
        }

        const chatButton = createButton("Have a quick chat to God", openChat);
        buttons.appendChild(chatButton);

        return wipe;
    }

    // ---------------------------------------------
    // Verse puzzle (guess the missing word)
    // ---------------------------------------------

    /** Lower case, no accents, no apostrophes or spaces: "LORD's" -> "lords" */
    function normalise(text) {
        return text
            .normalize("NFD")
            .replace(/\p{M}/gu, "")
            .replace(/[^\p{L}]/gu, "")
            .toLowerCase();
    }

    /** Picks a word to hide, preferring longer, more meaningful ones. */
    function findClozeWord(text) {
        const words = [
            ...text.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)
        ].map(match => ({
            word: match[0],
            start: match.index,
            end: match.index + match[0].length
        }));

        const letterCount = item => normalise(item.word).length;
        const meaningful = item => !COMMON_WORDS.has(item.word.toLowerCase());

        const pool = [
            words.filter(w => letterCount(w) >= 4 && meaningful(w)),
            words.filter(w => letterCount(w) >= 4),
            words.filter(w => letterCount(w) >= 3 && meaningful(w))
        ].find(group => group.length);

        return pool ? pool[Math.floor(Math.random() * pool.length)] : null;
    }

    /** Finds a verse that has a usable word, starting from a random one. */
    function pickPuzzle(verses) {
        const start = Math.floor(Math.random() * verses.length);

        for (let i = 0; i < verses.length; i++) {
            const verse = verses[(start + i) % verses.length];
            const target = findClozeWord(String(verse.text || ""));
            if (target) return { verse, target };
        }

        return null;
    }

    /**
     * Fills the bubble with the puzzle. The only button outside the puzzle
     * is "Fly away" (added by the caller).
     */
    function setUpClozeGame({ container, textElement, extras, verse, target }) {
        const text = String(verse.text);
        const answer = normalise(target.word);
        const letterTotal = answer.length;

        let revealedLetters = 0;
        let tries = 0;
        let finished = false;

        // The verse is not the live message here, the feedback line is
        textElement.removeAttribute("aria-live");

        container.insertBefore(
            createDiv("dove-intro", "Verse puzzle: can you guess the missing word?"),
            textElement
        );

        const feedback = createDiv("dove-feedback");
        feedback.setAttribute("aria-live", "polite");

        // Guess box + Check
        const guessRow = createDiv("dove-row");
        const input = createTextInput("Type your guess…", "Your guess for the missing word");
        const checkButton = createButton("Check", checkGuess);
        guessRow.append(input, checkButton);
        onEnter(input, checkGuess);

        // Hint + Show answer
        const helpRow = createDiv("dove-row dove-row-centered");
        const hintButton = createButton("Hint", giveHint);
        const revealButton = createButton("Show answer", () => finish(false));
        helpRow.append(hintButton, revealButton);

        extras.append(feedback, guessRow, helpRow);

        /** "t _ _ _ _" style blank. Apostrophes are shown as they are. */
        function blankPattern() {
            let letterIndex = 0;

            return [...target.word].map(character => {
                if (character === "'" || character === "'") return character;
                return letterIndex++ < revealedLetters ? character : "_";
            }).join(" ");
        }

        function renderVerse() {
            const blank = document.createElement("span");
            blank.className = "dove-blank";

            if (finished) {
                blank.classList.add("dove-blank-revealed");
                blank.textContent = target.word;
            } else {
                blank.textContent = blankPattern();
                blank.setAttribute("aria-label", `missing word, ${letterTotal} letters`);
            }

            textElement.textContent = "";
            textElement.append(
                text.slice(0, target.start),
                blank,
                `${text.slice(target.end)} (${verse.reference})`
            );
        }

        function giveHint() {
            // Always leave at least one letter to work out
            if (revealedLetters < letterTotal - 1) revealedLetters++;
            if (revealedLetters >= letterTotal - 1) hintButton.disabled = true;

            renderVerse();
            input.focus();
        }

        function checkGuess() {
            const guess = normalise(input.value);

            if (!guess) {
                input.focus();
                return;
            }

            tries++;

            if (guess === answer) {
                finish(true);
            } else {
                feedback.textContent = tries >= 2
                    ? "Not quite. Stuck? Tap Hint for a letter."
                    : "Not quite. Have another go!";
                input.select();
            }
        }

        function finish(guessedIt) {
            finished = true;
            renderVerse();

            feedback.textContent = !guessedIt
                ? "That was the missing word. Better luck next time!"
                : tries === 1
                    ? "First try! Well done!"
                    : `You got it in ${tries} tries!`;

            // Puzzle over: only "Fly away" is left
            guessRow.remove();
            helpRow.remove();
        }

        renderVerse();
    }

    // ---------------------------------------------
    // Speech bubble
    // ---------------------------------------------

    /**
     * Builds the speech bubble. Visits take turns: a plain verse, then a
     * verse puzzle (if puzzles are on), then a plain verse again, and so on.
     * "Fly away" is always there, so the dove can always be dismissed.
     */
    async function buildDoveText(flyAway) {
        const container = document.createElement("div");
        container.className = "dove-text";

        const textElement = document.createElement("div");
        textElement.setAttribute("aria-live", "polite");
        container.appendChild(textElement);

        // Extra things (the chat box, the puzzle controls) go here
        const extras = createDiv("dove-extras");
        container.appendChild(extras);

        const buttons = createDiv("dove-buttons");
        container.appendChild(buttons);

        let wipePrayer = () => {};
        const flyAwayButton = createButton("Fly away", () => {
            wipePrayer();
            flyAway();
        });

        let puzzleMode = false;

        try {
            const [local, sync] = await Promise.all([
                chrome.storage.local.get(
                    ["doveBibleVerses", CLOZE_SETTING_KEY, CLOZE_LAST_KEY]
                ),
                chrome.storage.sync.get("fontSize")
            ]);

            const verses = local.doveBibleVerses || [];

            textElement.style.fontSize =
                `${ptToPx(sync.fontSize ?? 12) || 16}px`;

            if (verses.length) {
                const puzzlesOn = local[CLOZE_SETTING_KEY] ?? CLOZE_DEFAULT;

                // Puzzle only if it's on and the last visit wasn't one
                const puzzle = puzzlesOn && !local[CLOZE_LAST_KEY]
                    ? pickPuzzle(verses)
                    : null;

                if (puzzlesOn) {
                    chrome.storage.local
                        .set({ [CLOZE_LAST_KEY]: Boolean(puzzle) })
                        .catch(() => { /* not worth interrupting the dove */ });
                }

                if (puzzle) {
                    puzzleMode = true;
                    setUpClozeGame({
                        container,
                        textElement,
                        extras,
                        verse: puzzle.verse,
                        target: puzzle.target
                    });
                } else {
                    let index = Math.floor(Math.random() * verses.length);
                    const showVerse = () => {
                        textElement.textContent =
                            `${verses[index].text} (${verses[index].reference})`;
                    };
                    showVerse();

                    if (verses.length > 1) {
                        buttons.appendChild(createButton("Show another", () => {
                            // Jump 1 or more places on, so it's never the same one
                            const step = 1 + Math.floor(Math.random() * (verses.length - 1));
                            index = (index + step) % verses.length;
                            showVerse();
                        }));
                    }
                }
            } else {
                textElement.textContent = NO_VERSES_MESSAGE;
            }
        } catch (error) {
            console.error("The Dove:", error);
            textElement.textContent = LOAD_ERROR_MESSAGE;
        }

        // The puzzle keeps the bubble to the puzzle (and "Fly away").
        // Every other bubble gets the chance to chat.
        if (!puzzleMode) {
            wipePrayer = setUpPrayerChat({ extras, buttons, flyAwayButton, flyAway });
        }

        buttons.appendChild(flyAwayButton);

        return container;
    }

    async function getHorizontalPosition() {
        try {
            const positionData = await chrome.storage.sync.get("position");
            const position = positionData.position ?? 60;
            return position;
        } catch (error) {
            console.error("The Dove: failed to get position.", error);
            return 60; // Default position if there's an error
        }
    }

    // ---------------------------------------------
    // The dove
    // ---------------------------------------------

    async function showDove() {
        const position = await getHorizontalPosition();
        const { theme, season } = await chrome.storage.sync.get(["theme", "season"])
            .catch(() => ({})); // fall back to the computer's setting and autumn
        const images = SEASON_IMAGES[season] ?? SEASON_IMAGES[DEFAULT_SEASON];

        // Checked after the await, so two quick calls can't stack two doves
        const existingDove = document.getElementById(DOVE_AREA_ID);
        if (existingDove) { existingDove.remove(); }

        // Image URLs
        const flyingDoveGIFUrl = chrome.runtime.getURL(images.dove);
        const standingDoveUrl = chrome.runtime.getURL("images/standingBird.png");
        const standingBranchUrl = chrome.runtime.getURL(images.branch);

        // Flying dove
        const flyDoveImg = document.createElement("img");
        flyDoveImg.src = flyingDoveGIFUrl;
        flyDoveImg.style.position = "fixed";
        flyDoveImg.style.left = `${position + 10}%`;
        flyDoveImg.style.width = "200px";
        flyDoveImg.style.height = "200px";
        flyDoveImg.style.zIndex = "1000";
        flyDoveImg.style.animation = "doveMoveDown 5s linear";
        flyDoveImg.style.cursor = "default";

        // Branch
        const risingBranchImg = document.createElement("img");
        risingBranchImg.src = standingBranchUrl;
        risingBranchImg.style.position = "fixed";
        risingBranchImg.style.left = `${position}%`;
        risingBranchImg.style.width = "400px";
        risingBranchImg.style.height = "250px";
        risingBranchImg.style.zIndex = "1000";
        risingBranchImg.style.bottom = "0%";
        risingBranchImg.style.animation = "branchMoveUp 5s linear";
        risingBranchImg.style.cursor = "default";


        // Animation and styles. This lives inside the dove area, so it is
        // removed together with the dove instead of piling up in <head>.
        const style = document.createElement("style");

        style.textContent = `
            @keyframes doveMoveDown {
                0% { bottom: 120%; }
                100% { bottom: 200px; }
            }

            @keyframes doveMoveUp {
                0% { bottom: 200px; }
                100% { bottom: 120%; }
            }

            @keyframes branchMoveUp {
                0% { bottom: -20%; }
                100% { bottom: 0%; }
            }

            @keyframes branchMoveDown {
                0% { bottom: 0%; }
                100% { bottom: -20%; }
            }

            /* Same colours as popupWindow/popupCSS.css */
            #The-Dove-Extension-Area {
                --bubble-bg: light-dark( #e6f3f8, #0b1a33);
                --bubble-border: light-dark( #ffb884, #2b4774);
                --bubble-text: light-dark( #d9691f, #f4efe6);
                --accent: light-dark( #ffcba4, #d9691f);
                --accent-hover: light-dark( #ffb884, #ee8136);
                --on-accent: light-dark( #d9691f, #0b1a33);
                --field-bg: light-dark( #ffffff, #152a4e);
                --field-text: light-dark( #14384a, #f4efe6);
            }

            /* The "Old colours" theme: the colours from before light and dark */
            #The-Dove-Extension-Area[data-theme="old"] {
                --bubble-bg: #04668c;
                --bubble-border: #04668c;
                --bubble-text: #F28705;
                --accent: #F2A007;
                --accent-hover: #F28705;
                --on-accent: #04668C;
                --field-bg: #0388A6;
                --field-text: #ffffff;
            }

            #The-Dove-Extension-Area .dove-text {
                box-sizing: border-box;
                width: 20%;
                min-width: 300px;
                max-height: calc(100vh - 320px);
                overflow-y: auto;
                position: fixed;
                left: ${position}%;
                bottom: 300px;
                color: var(--bubble-text);
                background-color: var(--bubble-bg);
                border: 2px solid var(--bubble-border);
                box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
                padding: 20px;
                border-radius: 28px;
                z-index: 1001;
                display: none;
            }

            #The-Dove-Extension-Area .dove-text div {
                color: inherit;
            }

            #The-Dove-Extension-Area .dove-buttons {
                display: flex;
                flex-wrap: wrap;
                justify-content: center;
                gap: 6px;
                margin-top: 12px;
            }

            /* Chat box and puzzle controls. Hidden until something is in them */
            #The-Dove-Extension-Area .dove-extras {
                display: flex;
                flex-direction: column;
                gap: 10px;
                margin-top: 12px;
            }

            #The-Dove-Extension-Area .dove-extras:empty {
                display: none;
            }

            #The-Dove-Extension-Area .dove-intro {
                font: bold 14px/1.4 Arial, sans-serif;
                margin-bottom: 10px;
            }

            #The-Dove-Extension-Area .dove-feedback {
                font: bold 14px/1.4 Arial, sans-serif;
                text-align: center;
            }

            #The-Dove-Extension-Area .dove-feedback:empty {
                display: none;
            }

            #The-Dove-Extension-Area .dove-note {
                font: 12px/1.4 Arial, sans-serif;
                margin-top: 6px;
                opacity: 0.85;
            }

            #The-Dove-Extension-Area .dove-row {
                display: flex;
                align-items: center;
                gap: 6px;
            }

            #The-Dove-Extension-Area .dove-row-centered {
                flex-wrap: wrap;
                justify-content: center;
            }

            /* The missing word */
            #The-Dove-Extension-Area .dove-blank {
                font-weight: bold;
                letter-spacing: 1px;
                white-space: nowrap;
            }

            #The-Dove-Extension-Area .dove-blank-revealed {
                letter-spacing: normal;
                border-bottom: none;
                padding: 0 6px;
                border-radius: 6px;
                color: var(--on-accent);
                background-color: var(--accent);
            }

            /* "all: unset" stops the web page's input styles leaking in */
            #The-Dove-Extension-Area input.dove-input {
                all: unset;
                box-sizing: border-box;
                display: block;
                flex: 1;
                width: 100%;
                min-width: 0;
                padding: 8px 10px;
                border: 2px solid var(--bubble-border);
                border-radius: 8px;
                font: 14px/1.4 Arial, sans-serif;
                color: var(--field-text);
                background-color: var(--field-bg);
                cursor: text;
            }

            #The-Dove-Extension-Area input.dove-input::placeholder {
                color: var(--field-text);
                opacity: 0.6;
            }

            #The-Dove-Extension-Area input.dove-input:focus {
                outline: 2px solid var(--bubble-border);
                outline-offset: 1px;
            }

            /* "all: unset" stops the web page's button styles leaking in */
            #The-Dove-Extension-Area button {
                all: unset;
                cursor: pointer;
                padding: 6px 12px;
                border-radius: 8px;
                font: bold 13px/1.4 Arial, sans-serif;
                text-align: center;
                color: var(--on-accent);
                background-color: var(--accent);
            }

            #The-Dove-Extension-Area button:hover {
                background-color: var(--accent-hover);
            }

            #The-Dove-Extension-Area button:disabled {
                opacity: 0.5;
                cursor: default;
            }

            #The-Dove-Extension-Area button:focus-visible {
                outline: 2px solid var(--bubble-border);
                outline-offset: 2px;
            }

            #The-Dove-Extension-Area *,
            #The-Dove-Extension-Area label,
            #The-Dove-Extension-Area div {
                font-family: Arial;
            }`;

        // Dove area
        const doveWorkArea = document.createElement("div");
        doveWorkArea.id = DOVE_AREA_ID;
        applyTheme(doveWorkArea, theme);
        doveWorkArea.appendChild(style);
        doveWorkArea.appendChild(flyDoveImg);
        doveWorkArea.appendChild(risingBranchImg);
        document.body.appendChild(doveWorkArea);

        let doveText = null;
        let leaving = false;

        // The "Fly away" button
        const flyAway = () => {
            if (leaving) return;
            leaving = true;

            if (doveText) doveText.style.display = "none";

            risingBranchImg.style.animation = "branchMoveDown 5s linear";

            flyDoveImg.src = flyingDoveGIFUrl;
            flyDoveImg.style.animation = "doveMoveUp 5s linear";
            flyDoveImg.style.bottom = "200px";
            flyDoveImg.style.width = "200px";
            flyDoveImg.style.height = "200px";
        };

        // Start loading the verse straight away so it's ready on landing
        const doveTextPromise = buildDoveText(flyAway);

        // When dove finishes flying down
        flyDoveImg.addEventListener("animationend", event => {
            if (event.animationName === "doveMoveDown") {
                flyDoveImg.src = standingDoveUrl;

                flyDoveImg.style.animation = "";
                flyDoveImg.style.bottom = "200px";
                flyDoveImg.style.width = "100px";
                flyDoveImg.style.height = "100px";
                flyDoveImg.style.left = `${position + 15}%`;

                doveTextPromise.then(element => {
                    doveText = element;

                    // The dove may already have been dismissed
                    if (leaving || !doveWorkArea.isConnected) return;

                    doveWorkArea.appendChild(element);
                    element.style.display = "block";
                });

            } else {
                // Finished flying away, so clean everything up
                doveWorkArea.remove();
            }
        });
    }
})();