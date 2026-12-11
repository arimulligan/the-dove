/* verseCollection.js
 * Renders the saved verse collection into any container.
 * Used by the "View Bible verses" window.
 */

const BIBLE_BOOK_ORDER = [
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

async function renderVerseCollection(container) {
    const verses = await DoveBibleVerses.getVerses();

    container.innerHTML = "";

    if (!verses.length) {
        const empty = document.createElement("p");

        empty.className = "empty-collection";
        empty.textContent =
            "Your collection is empty. Add a verse in the Bible Verses settings.";

        container.appendChild(empty);
        return;
    }

    verses.sort((a, b) => {
        const bookA = BIBLE_BOOK_ORDER.indexOf(a.book);
        const bookB = BIBLE_BOOK_ORDER.indexOf(b.book);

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
            // Re-rendering happens through the storage listener.
        });

        details.appendChild(reference);
        details.appendChild(translation);
        details.appendChild(text);

        card.appendChild(details);
        card.appendChild(deleteButton);

        container.appendChild(card);
    });
}

/**
 * Keeps a container in sync whenever the collection changes,
 * including verses added from the popup while this window is open.
 */
function watchVerseCollection(container) {
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[DoveBibleVerses.STORAGE_KEY]) {
            renderVerseCollection(container);
        }
    });
}