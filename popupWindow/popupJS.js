document.addEventListener("DOMContentLoaded", async () => {
    loadSettings();
    setupCollapsibleSections();

    await initializeBibleManager();
});

// =============================================
// EXISTING DOVE SETTINGS
// =============================================

function loadSettings() {
    const input = document.getElementById("remIntervals");
    const fontSizeInput = document.getElementById("fontSize");

    chrome.storage.sync.get(["reminderInterval", "fontSize"], data => {
        input.value = data.reminderInterval ?? 60; // Default to 60 minutes if not set
        fontSizeInput.value = data.fontSize ?? 12; // Default to 12pt if not set
    });

    input.addEventListener("change", event => {
        const reminderInterval = Number(event.target.value);
        chrome.storage.sync.set({ reminderInterval: reminderInterval });
    });

    fontSizeInput.addEventListener("change", event => {
        const fontSize = Number(event.target.value);
        chrome.storage.sync.set({ fontSize: fontSize });
    });

    function onOrOffButton(storageVar, elementId) {
        const button = document.getElementById(elementId);

        chrome.storage.local.get(storageVar, result => {
            applyOnOffState(button, result[storageVar] ?? true);
        });

        button.addEventListener("click", () => {
            chrome.storage.local.get(storageVar, result => {
                const current = result[storageVar] ?? true;
                const next = !current;

                chrome.storage.local.set(
                    { [storageVar]: next },
                    () => applyOnOffState(button, next)
                );
            });
        });
    }

    onOrOffButton(
        "showDoveIndefinitely",
        "onOrOff"
    );

    const showDoveNow =
        document.getElementById("showDoveNow");

    showDoveNow.addEventListener("click", () => {
        chrome.runtime.sendMessage(
            { cmd: "SHOW_DOVE" },
            () => {
                checkIfBackgroundScriptWorks(
                    "Can't show the dove on this page, try another URL."
                );
            }
        );
    });
}

/**
 * Updates the on/off button text and hides every other
 * setting while the dove's verses are turned off.
 */
function applyOnOffState(button, enabled) {
    button.textContent = enabled ? "Turn Off" : "Turn On";

    document.querySelectorAll(".dove-dependent").forEach(element => {
        element.hidden = !enabled;
    });
}

// =============================================
// COLLAPSIBLE SECTIONS
// =============================================

const SECTION_STATE_KEY = "doveCollapsedSections";

function setupCollapsibleSections() {
    const toggles = document.querySelectorAll(".section-toggle");

    chrome.storage.local.get(SECTION_STATE_KEY, result => {
        const collapsed = result[SECTION_STATE_KEY] ?? {};

        toggles.forEach(toggle => {
            setSectionOpen(toggle, !collapsed[toggle.dataset.section]);
        });
    });

    toggles.forEach(toggle => {
        toggle.addEventListener("click", () => {
            const open = toggle.getAttribute("aria-expanded") !== "true";
            setSectionOpen(toggle, open);

            // Remember which sections are collapsed between popup openings.
            chrome.storage.local.get(SECTION_STATE_KEY, result => {
                const collapsed = result[SECTION_STATE_KEY] ?? {};
                collapsed[toggle.dataset.section] = !open;
                chrome.storage.local.set({ [SECTION_STATE_KEY]: collapsed });
            });
        });
    });
}

function setSectionOpen(toggle, open) {
    toggle.setAttribute("aria-expanded", String(open));

    const body = document.getElementById(
        toggle.getAttribute("aria-controls")
    );
    body.hidden = !open;
}

// =============================================
// TEMPORARY STATUS MESSAGES
// =============================================

const STATUS_DURATION_MS = 3000;
const ERROR_DURATION_MS = 6000;
const statusTimers = new WeakMap();

/**
 * Shows a message in a status element.
 * Success and info messages fade out after a few seconds,
 * errors stay a little longer, and "in progress" messages
 * (persist: true) stay until they're replaced.
 */
function showStatus(element, message, type = "", { persist = false } = {}) {
    clearTimeout(statusTimers.get(element));

    element.textContent = message;
    element.className = "bible-status " + type;
    element.classList.remove("fading");

    if (persist) return;

    const duration = type === "error" ? ERROR_DURATION_MS : STATUS_DURATION_MS;

    statusTimers.set(element, setTimeout(() => {
        element.classList.add("fading");

        statusTimers.set(element, setTimeout(() => {
            element.textContent = "";
            element.className = "bible-status";
        }, 400)); // matches the CSS fade
    }, duration));
}

function checkIfBackgroundScriptWorks(message) {
    if (chrome.runtime.lastError) {
        // Create a notification to inform the user
        chrome.notifications.create({
            type: "basic",
            iconUrl: "/icons/doveLogo128.png",
            title: "Dove Reminder Issue",
            message,
            priority: 2
        });
    }
}

// =============================================
// BIBLE VERSE COLLECTION MANAGER
// =============================================

const translationSelect =
    document.getElementById("translationSelect");

const bookSelect =
    document.getElementById("bookSelect");

const chapterInput =
    document.getElementById("chapterInput");

const startVerseInput =
    document.getElementById("startVerseInput");

const endVerseInput =
    document.getElementById("endVerseInput");

const addVerseButton =
    document.getElementById("addVerseButton");

const addVerseMessage =
    document.getElementById("addVerseMessage");

const bibleStatus =
    document.getElementById("bibleStatus");

const viewVersesButton =
    document.getElementById("viewVersesButton");

let availableTranslations = [];
let availableBooks = [];

async function initializeBibleManager() {
    try {
        await DoveBibleVerses.initializeDefaults();

        availableTranslations =
            await DoveBibleVerses.getEnglishTranslations();

        populateTranslations();

        await loadBooksForTranslation(
            translationSelect.value
        );

        showStatus(bibleStatus, "Bible translations loaded.", "success");

    } catch (error) {
        console.error(error);

        showStatus(
            bibleStatus,
            "Could not load Bible translations. " +
            "Check your internet connection.",
            "error"
        );
    }

    translationSelect.addEventListener(
        "change",
        async () => {
            await loadBooksForTranslation(
                translationSelect.value
            );
        }
    );

    addVerseButton.addEventListener(
        "click",
        addSelectedVerse
    );

    viewVersesButton.addEventListener(
        "click",
        openVersesWindow
    );
}

// ---------------------------------------------
// "View Bible verses" window
// ---------------------------------------------

const VERSES_WINDOW_PATH = "popupWindow/versesHTML.html";

async function openVersesWindow() {
    const url = chrome.runtime.getURL(VERSES_WINDOW_PATH);

    // Bring an already-open verses window to the front
    // instead of opening a second one.
    const tabs = await chrome.tabs.query({});
    const existingTab = tabs.find(tab => tab.url === url);

    if (existingTab) {
        await chrome.windows.update(existingTab.windowId, { focused: true });
        return;
    }

    await chrome.windows.create({
        url,
        type: "popup",
        width: 460,
        height: 640
    });
}

// ---------------------------------------------
// Translation dropdown
// ---------------------------------------------

function populateTranslations() {
    translationSelect.innerHTML = "";

    availableTranslations.forEach(translation => {
        const option = document.createElement("option");

        option.value = translation.id;
        option.textContent = translation.name;

        translationSelect.appendChild(option);
    });

    // Prefer KJV as the initial/default selection.
    const kjvExists = availableTranslations.some(
        translation => translation.id === "kjv"
    );

    if (kjvExists) {
        translationSelect.value = "kjv";
    }
}

// ---------------------------------------------
// Books dropdown
// ---------------------------------------------

async function loadBooksForTranslation(translationId) {
    bookSelect.innerHTML =
        '<option value="">Loading books...</option>';

    try {
        availableBooks =
            await DoveBibleVerses.getBooks(translationId);

        bookSelect.innerHTML =
            '<option value="">Select a book</option>';

        availableBooks.forEach(book => {
            const option = document.createElement("option");

            option.value = book.name;
            option.textContent = book.name;

            bookSelect.appendChild(option);
        });

        showStatus(bibleStatus, "Choose a translation and passage to add.");

    } catch (error) {
        console.error(error);

        bookSelect.innerHTML =
            '<option value="">Books unavailable</option>';

        showStatus(
            bibleStatus,
            "Could not load books for this translation.",
            "error"
        );
    }
}

// ---------------------------------------------
// Add selected verse or passage
// ---------------------------------------------

async function addSelectedVerse() {
    const translation = translationSelect.value;

    const selectedTranslation =
        availableTranslations.find(
            item => item.id === translation
        );

    const book = bookSelect.value;
    const chapter = Number(chapterInput.value);
    const startVerse = Number(startVerseInput.value);
    const endVerse = Number(endVerseInput.value);

    // Basic validation
    if (!translation || !book) {
        showAddMessage(
            "Please choose a translation and book.",
            "error"
        );
        return;
    }

    if (
        !Number.isInteger(chapter) ||
        !Number.isInteger(startVerse) ||
        !Number.isInteger(endVerse) ||
        chapter < 1 ||
        startVerse < 1 ||
        endVerse < startVerse
    ) {
        showAddMessage(
            "Please enter valid chapter and verse numbers.",
            "error"
        );
        return;
    }

    addVerseButton.disabled = true;
    addVerseButton.textContent = "Fetching passage...";

    showStatus(
        addVerseMessage,
        "Retrieving Bible text...",
        "",
        { persist: true }
    );

    try {
        await DoveBibleVerses.addVerse({
            translation,
            translationName: selectedTranslation.name,
            book,
            chapter,
            startVerse,
            endVerse
        });

        showAddMessage(
            "Verse added successfully!",
            "success"
        );

        // Set number fields back to default after adding.
        chapterInput.value = "1";
        startVerseInput.value = "1";
        endVerseInput.value = "1";

    } catch (error) {
        showAddMessage(
            error.message || "Unable to add this verse.",
            "error"
        );

    } finally {
        addVerseButton.disabled = false;
        addVerseButton.textContent =
            "Add verse to collection";
    }
}

function showAddMessage(message, type) {
    showStatus(addVerseMessage, message, type);
}