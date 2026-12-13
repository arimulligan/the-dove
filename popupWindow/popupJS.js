document.addEventListener("DOMContentLoaded", async () => {
    loadSettings();
    setupCollapsibleSections();

    await initializeBibleManager();
});

// =============================================
// EXISTING DOVE SETTINGS
// =============================================

// Keep in sync with DEFAULT_INTERVAL in background.js
const DEFAULT_REMINDER_INTERVAL = 90;

const NUMBER_SETTINGS = [
    {
        inputId: "remIntervals",
        key: "reminderInterval",
        label: "Verse frequency",
        unit: "minutes",
        min: 10,
        max: 300,
        fallback: DEFAULT_REMINDER_INTERVAL,
        savedText: value => `The dove will now fly down every ${value} minutes.`
    },
    {
        inputId: "fontSize",
        key: "fontSize",
        label: "Verse font size",
        unit: "pt",
        min: 8,
        max: 72,
        fallback: 12,
        savedText: value => `The dove will now display verses in a font size of ${value} pt.`
    },
    {
        inputId: "position",
        key: "position",
        label: "Horizontal position (%)",
        unit: "%",
        min: 0,
        max: 100,
        fallback: 60,
        savedText: value => `The dove will now be positioned ${value}% to the right.`
    }
];

function loadSettings() {
    chrome.storage.sync.get(NUMBER_SETTINGS.map(s => s.key), data => {
        NUMBER_SETTINGS.forEach(setting => {
            setupNumberSetting(setting, data[setting.key]);
        });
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

    showDoveNow.addEventListener("click", async () => {
        try {
            const [tab] = await chrome.tabs.query({
                active: true,
                currentWindow: true
            });

            const response = await chrome.runtime.sendMessage({
                cmd: "SHOW_DOVE",
                tabId: tab?.id
            });

            if (!response?.ok) {
                showToast(
                    response?.message ??
                        "The extension didn't respond. Try again in a moment.",
                    "error",
                    { id: "show-dove" }
                );
            }
        } catch (error) {
            console.error(error);

            showToast(
                "The extension didn't respond. Try again in a moment.",
                "error",
                { id: "show-dove" }
            );
        }
    });
}

/**
 * Wires up a number box (frequency, font size).
 * Valid values are saved as soon as they're typed. When the person
 * leaves the box, anything invalid is corrected and explained.
 */
function setupNumberSetting(setting, savedValue) {
    const { inputId, key, label, unit, min, max, fallback, savedText } = setting;
    const toastId = `setting-${key}`;
    const input = document.getElementById(inputId);

    let lastValid = Number.isInteger(savedValue) ? savedValue : fallback;
    input.value = lastValid;

    const isValid = value =>
        Number.isInteger(value) && value >= min && value <= max;

    const save = value => {
        lastValid = value;
        chrome.storage.sync.set({ [key]: value });
        showToast(savedText(value), "success", { id: toastId });
    };

    input.addEventListener("input", () => {
        // Don't touch what's being typed ("1" on the way to "15" is fine).
        if (isValid(input.valueAsNumber)) {
            save(input.valueAsNumber);
        }
    });

    input.addEventListener("change", () => {
        const value = input.valueAsNumber;

        if (isValid(value)) {
            // Already saved while typing, so only save if it's new.
            if (value !== lastValid) save(value);
            return;
        }

        // Empty or not a number: go back to the last good value.
        // Too big, too small or a decimal: nearest allowed value.
        const corrected = Number.isFinite(value)
            ? Math.min(max, Math.max(min, Math.round(value)))
            : lastValid;

        input.value = corrected;
        lastValid = corrected;
        chrome.storage.sync.set({ [key]: corrected });

        showToast(
            `${label} must be a whole number from ${min} to ${max} ` +
            `${unit}. It has been set to ${corrected}.`,
            "error",
            { id: toastId }
        );
    });
}

/**
 * Updates the on/off button text and hides every other
 * setting while the dove's verses are turned off.
 */
function applyOnOffState(button, enabled) {
    if (enabled) {
        button.classList.add("show-dove-button-off");
        button.textContent = "Turn off the dove indefinitely";
    } else {
        button.classList.remove("show-dove-button-off");
        button.textContent = "Turn on the dove";
    }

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


const viewVersesButton =
    document.getElementById("viewVersesButton");

let availableTranslations = [];
let availableBooks = [];

// Toasts with the same id replace each other
const BIBLE_TOAST = "bible-status";
const ADD_VERSE_TOAST = "add-verse";

async function initializeBibleManager() {
    //showToast("Loading Bible translations...", "info", { id: BIBLE_TOAST, persist: true });

    try {
        await DoveBibleVerses.initializeDefaults();

        availableTranslations =
            await DoveBibleVerses.getEnglishTranslations();

        populateTranslations();

        await loadBooksForTranslation(
            translationSelect.value
        );

        //showToast("Bible translations loaded.", "success", { id: BIBLE_TOAST });

    } catch (error) {
        console.error(error);

        showToast(
            "Could not load Bible translations. " +
            "Check your internet connection.",
            "error",
            { id: BIBLE_TOAST }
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

        //showToast("Choose a translation and passage to add.", "info", { id: BIBLE_TOAST });

    } catch (error) {
        console.error(error);

        bookSelect.innerHTML =
            '<option value="">Books unavailable</option>';

        showToast(
            "Could not load books for this translation.",
            "error",
            { id: BIBLE_TOAST }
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

    showToast(
        "Retrieving Bible text...",
        "info",
        { id: ADD_VERSE_TOAST, persist: true }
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
    showToast(message, type, { id: ADD_VERSE_TOAST });
}