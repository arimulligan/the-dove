// "View Bible verses" window: shows the saved collection
// and stays in sync with changes made in the popup.
document.addEventListener("DOMContentLoaded", async () => {
    const container = document.getElementById("verseCollection");

    await renderVerseCollection(container);
    watchVerseCollection(container);
});