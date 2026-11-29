
/* bibleVerses.js
 * Shared Bible verse manager for The Dove extension.
 * Uses GetBible V2 API and chrome.storage.local.
 */
(() => {
    "use strict";

    const STORAGE_KEY = "doveBibleVerses";
    const INITIALIZED_KEY = "doveBibleVersesInitialized";
    const TRANSLATIONS_CACHE_KEY = "doveBibleTranslationsCache";
    const BOOKS_CACHE_KEY = "doveBibleBooksCache";

    const API_TRANSLATIONS =
        "https://api.getbible.net/v2/translations.json";

    const QUERY_API =
        "https://query.getbible.net/v2";

    const CACHE_DURATION = 7 * 24 * 60 * 60 * 1000;// 7 days in milliseconds

    // Initial verses. These are only installed once on first initialization.
    // Deleting any of these will not cause them to be added again.
    const DEFAULT_VERSES = [
        ["Colossians", 3, 23, 23],
        ["Philippians", 4, 13, 13],
        ["Proverbs", 22, 29, 29],
        ["2 Thessalonians", 3, 13, 13],
        ["Proverbs", 16, 3, 3],
        ["James", 1, 2, 4],
        ["Philippians", 2, 14, 15],
        ["Proverbs", 14, 23, 23],
        ["Proverbs", 18, 9, 9],
        ["Ephesians", 6, 7, 7],
        ["Proverbs", 12, 11, 11],
        ["Philippians", 4, 6, 6],
        ["Jeremiah", 29, 11, 11],
        ["Psalms", 128, 2, 2],
        ["Psalms", 37, 5, 5]
    ];

    function storageGet(key) {
        return new Promise(resolve => {
            chrome.storage.local.get(key, result => {
                resolve(result[key]);
            });
        });
    }

    function storageSet(values) {
        return new Promise(resolve => {
            chrome.storage.local.set(values, resolve);
        });
    }

    function normalizeBookName(book) {
        return String(book)
            .trim()
            .replace(/\s+/g, " ");
    }

    function slugify(value) {
        return String(value)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "");
    }

    function createVerseId(
        translation,
        book,
        chapter,
        startVerse,
        endVerse
    ) {
        return [
            slugify(translation),
            slugify(book),
            chapter,
            startVerse,
            endVerse
        ].join("-");
    }

    function createReference(book, chapter, startVerse, endVerse) {
        const versePart = startVerse === endVerse
            ? String(startVerse)
            : `${startVerse}-${endVerse}`;

        return `${book} ${chapter}:${versePart}`;
    }

    async function getVerses() {
        return (await storageGet(STORAGE_KEY)) || [];
    }

    async function saveVerses(verses) {
        await storageSet({
            [STORAGE_KEY]: verses
        });

        return verses;
    }

    async function initializeDefaults() {
        const alreadyInitialized =
            await storageGet(INITIALIZED_KEY);

        if (alreadyInitialized) {
            return;
        }

        const existingVerses = await getVerses();

        // If verses already exist, don't overwrite them.
        if (existingVerses.length > 0) {
            await storageSet({
                [INITIALIZED_KEY]: true
            });
            return;
        }

        const defaults = await Promise.all(
            DEFAULT_VERSES.map(
                async ([book, chapter, startVerse, endVerse]) => {
                    const translationid = "kjv";
                    const reference = createReference(
                        book,
                        chapter,
                        startVerse,
                        endVerse
                    );

                    try {
                        const text = await fetchPassage(
                            translationid,
                            reference
                        );

                        return {
                            id: createVerseId(
                                translationid,
                                book,
                                chapter,
                                startVerse,
                                endVerse
                            ),
                            translation: translationid,
                            translationName: "King James Version",
                            book,
                            chapter,
                            startVerse,
                            endVerse,
                            reference: reference,
                            text: text,
                            custom: false
                        };
                    } catch (error) {
                        console.error(
                            `Could not fetch ${reference}:`,
                            error
                        );
                    }

                }
            )
        );

        await saveVerses(defaults);

        // Important: This marker prevents deleted defaults from returning.
        await storageSet({
            [INITIALIZED_KEY]: true
        });
    }

    async function getTranslations(forceRefresh = false) {
        const cached = await storageGet(
            TRANSLATIONS_CACHE_KEY
        );

        if (
            !forceRefresh &&
            cached &&
            Date.now() - cached.timestamp < CACHE_DURATION
        ) {
            return cached.translations;
        }

        const response = await fetch(API_TRANSLATIONS);

        if (!response.ok) {
            throw new Error(
                "Could not load Bible translations."
            );
        }

        const data = await response.json();

        const translations = Array.isArray(data)
            ? data
            : Object.values(data);

        const normalized = translations
            .map(item => ({
                id: String(
                    item.abbreviation ||
                    item.identifier ||
                    item.short_name ||
                    item.id ||
                    ""
                ).toLowerCase(),

                name:
                    item.name ||
                    item.translation ||
                    item.full_name ||
                    item.description ||
                    "Unknown translation",

                language:
                    item.language ||
                    item.language_code ||
                    item.lang ||
                    "",

                raw: item
            }))
            .filter(item => item.id);

        await storageSet({
            [TRANSLATIONS_CACHE_KEY]: {
                timestamp: Date.now(),
                translations: normalized
            }
        });

        return normalized;
    }

    function isEnglishTranslation(translation) {
        const lang = String(
            translation.language || ""
        ).toLowerCase();

        return (
            lang === "en" ||
            lang.includes("english") ||
            lang.includes("eng")
        );
    }

    async function getEnglishTranslations() {
        const translations = await getTranslations();

        return translations
            .filter(isEnglishTranslation)
            .sort((a, b) => {
                if (a.id === "kjv") return -1;
                if (b.id === "kjv") return 1;

                return a.name.localeCompare(b.name);
            });
    }

    async function getBooks(translationId) {
        const cache = await storageGet(BOOKS_CACHE_KEY) || {};
        const cached = cache[translationId];

        if (
            cached &&
            Date.now() - cached.timestamp < CACHE_DURATION
        ) {
            return cached.books;
        }

        const url =
            `${API_TRANSLATIONS.replace("translations.json", "")}` +
            `${translationId}/books.json`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                "Could not load books for this translation."
            );
        }

        const data = await response.json();

        const books = Array.isArray(data)
            ? data
            : Object.values(data);

        const normalized = books
            .map(book => ({
                name:
                    book.name ||
                    book.book_name ||
                    book.full_name ||
                    "",
                id: book.id || book.book_id || null
            }))
            .filter(book => book.name);

        cache[translationId] = {
            timestamp: Date.now(),
            books: normalized
        };

        await storageSet({
            [BOOKS_CACHE_KEY]: cache
        });

        return normalized;
    }

    async function fetchPassage(
        translationId,
        reference
    ) {
        const encodedReference =
            encodeURIComponent(reference);

        const url =
            `${QUERY_API}/${translationId}/${encodedReference}`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(
                "Bible passage not found. Check the book, chapter, and verse."
            );
        }

        const data = await response.json();

        // GetBible may return chapters grouped in an object.
        const chapterObjects = Array.isArray(data)
            ? data
            : Object.values(data);

        const verses = [];

        for (const chapter of chapterObjects) {
            if (chapter && Array.isArray(chapter.verses)) {
                verses.push(...chapter.verses);
            } else if (
                chapter &&
                typeof chapter === "object" &&
                chapter.verse
            ) {
                verses.push(chapter);
            }
        }

        if (!verses.length) {
            throw new Error(
                "No verse text was returned for this reference."
            );
        }

        return verses
            .map(verse => String(verse.text || "").trim())
            .filter(Boolean)
            .join(" ");
    }

    async function addVerse({
        translation,
        translationName,
        book,
        chapter,
        startVerse,
        endVerse
    }) {
        const verses = await getVerses();

        const id = createVerseId(
            translation,
            book,
            chapter,
            startVerse,
            endVerse
        );

        // Prevent duplicates in the same translation.
        if (verses.some(verse => verse.id === id)) {
            throw new Error(
                "That verse is already in your collection."
            );
        }

        const reference = createReference(
            book,
            chapter,
            startVerse,
            endVerse
        );

        // Fetch text once and save it locally.
        const text = await fetchPassage(
            translation,
            reference
        );

        const newVerse = {
            id,
            translation,
            translationName,
            book: normalizeBookName(book),
            chapter: Number(chapter),
            startVerse: Number(startVerse),
            endVerse: Number(endVerse),
            reference,
            text,
            custom: true
        };

        verses.push(newVerse);

        await saveVerses(verses);

        return newVerse;
    }

    async function deleteVerse(id) {
        const verses = await getVerses();

        const updatedVerses = verses.filter(
            verse => verse.id !== id
        );

        await saveVerses(updatedVerses);

        return updatedVerses;
    }


    async function getRandomVerse() {
        const verses = await getVerses();

        if (!verses.length) {
            return null;
        }

        const index = Math.floor(
            Math.random() * verses.length
        );

        const selectedVerse = verses[index];

        // If this verse hasn't had its text fetched yet,
        // fetch it now and store the text locally.
        if (!selectedVerse.text) {
            try {
                const text = await fetchPassage(
                    selectedVerse.translation,
                    selectedVerse.reference
                );

                selectedVerse.text = text;

                await saveVerses(verses);

            } catch (error) {
                console.error(
                    "Could not fetch selected Bible verse:",
                    error
                );

                return {
                    ...selectedVerse,
                    text: "Unable to retrieve verse text. " +
                        "Please check your connection."
                };
            }
        }

        return selectedVerse;
    }

    // Public shared API
    window.DoveBibleVerses = {
        STORAGE_KEY,
        DEFAULT_VERSES,
        getVerses,
        saveVerses,
        initializeDefaults,
        getTranslations,
        getEnglishTranslations,
        getBooks,
        fetchPassage,
        addVerse,
        deleteVerse,
        getRandomVerse,
        createVerseId,
        createReference
    };
})();
