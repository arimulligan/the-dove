
document.addEventListener("DOMContentLoaded", async () => {
    loadSettings();

    await initializeBibleManager();
});

// =============================================
// EXISTING DOVE SETTINGS
// =============================================

function loadSettings() {
    const value = document.getElementById("remIntervalsValue");
    const input = document.getElementById("remIntervals");

    chrome.storage.sync.get("reminderInterval", data => {
        const interval = data.reminderInterval;

        if (interval) {
            const hours = Math.floor(interval / 60);
            const minutes = interval % 60;

            input.value = hours + (minutes / 60);
            value.textContent =
                hours + " hour(s), and " + minutes + " mins.";
        } else {
            value.textContent = "0 hour(s), and 1 min.";
        }
    });

    input.addEventListener("input", event => {
        const time = getMinutesHours(event);

        value.textContent =
            time[0] + " hour(s), and " + time[1] + " mins.";
    });

    input.addEventListener("mouseup", event => {
        const reminderInterval = event.target.value;

        const minutes = parseInt(
            ((reminderInterval - 0.017) / (5.0 - 0.017))
            * (300 - 1) + 1
        );

        chrome.storage.sync.set(
            { reminderInterval: minutes },
            () => {
                alert(
                    "I will now fly down and remind you\n" +
                    "through quotes, verses, and sassy questions every:\n\n" +
                    minutes + " minutes."
                );
            }
        );
    });

    function onOrOffButton(storageVar, elementId) {
        const button = document.getElementById(elementId);

        if (button.innerHTML === "") {
            chrome.storage.local.get(storageVar, result => {
                const enabled = result[storageVar] ?? true;

                button.innerHTML = enabled
                    ? "Turn Off"
                    : "Turn On";
            });
        }

        button.addEventListener("click", () => {
            chrome.storage.local.get(storageVar, result => {
                const current = result[storageVar] ?? true;
                const next = !current;

                chrome.storage.local.set(
                    { [storageVar]: next },
                    () => {
                        button.innerHTML = next
                            ? "Turn Off"
                            : "Turn On";
                    }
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

function getMinutesHours(event) {
    const decimalHours = event.target.value;
    const n = new Date(0, 0);

    n.setMinutes(+Math.round(decimalHours * 60));

    return [
        n.getHours(),
        n.getMinutes()
    ];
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

const verseCollection =
    document.getElementById("verseCollection");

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

        await renderVerseCollection();

        bibleStatus.textContent =
            "Bible translations loaded.";
        bibleStatus.className = "bible-status success";

    } catch (error) {
        console.error(error);

        bibleStatus.textContent =
            "Could not load Bible translations. " +
            "Check your internet connection.";

        bibleStatus.className = "bible-status error";

        // Still show the saved collection if possible.
        await renderVerseCollection();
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

        bibleStatus.textContent =
            "Choose a translation and passage to add.";

        bibleStatus.className = "bible-status";

    } catch (error) {
        console.error(error);

        bookSelect.innerHTML =
            '<option value="">Books unavailable</option>';

        bibleStatus.textContent =
            "Could not load books for this translation.";

        bibleStatus.className = "bible-status error";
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

    showAddMessage(
        "Retrieving Bible text...",
        ""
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

        // Clear number fields after adding.
        chapterInput.value = "";
        startVerseInput.value = "";
        endVerseInput.value = "";

        await renderVerseCollection();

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
    addVerseMessage.textContent = message;
    addVerseMessage.className =
        "bible-status " + type;
}

// ---------------------------------------------
// Collection display
// ---------------------------------------------

async function renderVerseCollection() {
    const verses = await DoveBibleVerses.getVerses();

    verseCollection.innerHTML = "";

    if (!verses.length) {
        const empty = document.createElement("p");

        empty.className = "empty-collection";
        empty.textContent =
            "Your collection is empty. Add a verse above.";

        verseCollection.appendChild(empty);
        return;
    }


    const bibleBookOrder = [
        "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy",
        "Joshua", "Judges", "Ruth",
        "1 Samuel", "2 Samuel", "1 Kings", "2 Kings",
        "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther",
        "Job", "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon",
        "Isaiah", "Jeremiah", "Lamentations", "Ezekiel", "Daniel",
        "Hosea", "Joel", "Amos", "Obadiah", "Jonah", "Micah",
        "Nahum", "Habakkuk", "Zephaniah", "Haggai", "Zechariah", "Malachi",
        "Matthew", "Mark", "Luke", "John", "Acts", "Romans",
        "1 Corinthians", "2 Corinthians", "Galatians", "Ephesians",
        "Philippians", "Colossians",
        "1 Thessalonians", "2 Thessalonians",
        "1 Timothy", "2 Timothy", "Titus", "Philemon",
        "Hebrews", "James", "1 Peter", "2 Peter",
        "1 John", "2 John", "3 John", "Jude", "Revelation"
    ];

    verses.sort((a, b) => {
        const bookA = bibleBookOrder.indexOf(a.book);
        const bookB = bibleBookOrder.indexOf(b.book);

        if (bookA !== bookB) {
            return bookA - bookB;
        }

        if (a.chapter !== b.chapter) {
            return a.chapter - b.chapter;
        }

        return a.startVerse - b.startVerse;
    });

    verses.forEach(verse => {
        const card = document.createElement("div");
        card.className = "verse-card";

        const details = document.createElement("div");
        details.className = "verse-card-details";

        const reference = document.createElement("strong");
        reference.textContent = verse.reference;

        const translation = document.createElement("span");
        translation.className = "verse-translation";
        translation.textContent =
            verse.translationName || verse.translation;

        const text = document.createElement("p");
        text.textContent = verse.text || "(No text available)";

        const deleteButton =
            document.createElement("button");

        deleteButton.className = "delete-verse-button";
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", async () => {
            const confirmed = confirm(
                `Delete ${verse.reference} ` +
                `(${verse.translationName}) from your collection?`
            );

            if (!confirmed) return;

            await DoveBibleVerses.deleteVerse(verse.id);

            await renderVerseCollection();
        });

        details.appendChild(reference);
        details.appendChild(translation);
        details.appendChild(text);

        card.appendChild(details);
        card.appendChild(deleteButton);

        verseCollection.appendChild(card);
    });
}