// Applies the chosen theme to the popup and the verses window.
//
// Themes: "old" (the colours from before light and dark existed),
// "light" and "dark".
//
// Until the person picks one, no theme is saved and the CSS follows the
// computer's light or dark setting. The Light or Dark button that matches
// is ticked, so the screen always shows what is being used.
// (An old saved value of "system" counts as "nothing picked yet".)
(() => {
    const THEMES = ["old", "light", "dark"];
    const systemIsDark = window.matchMedia("(prefers-color-scheme: dark)");

    let chosen = null; // null = follow the computer

    function tickMatchingRadio() {
        const shown = chosen ?? (systemIsDark.matches ? "dark" : "light");
        const radio = document.querySelector(`input[name="theme"][value="${shown}"]`);
        if (radio) radio.checked = true;
    }

    function applyTheme(value) {
        chosen = THEMES.includes(value) ? value : null;

        if (chosen) {
            document.documentElement.dataset.theme = chosen;
            // A local copy, so the next window opens in the right colours
            // without waiting for chrome.storage
            localStorage.setItem("theme", chosen);
        } else {
            delete document.documentElement.dataset.theme;
            localStorage.removeItem("theme");
        }

        tickMatchingRadio();
    }

    applyTheme(localStorage.getItem("theme"));

    document.addEventListener("DOMContentLoaded", async () => {
        document.querySelectorAll('input[name="theme"]').forEach(radio => {
            radio.addEventListener("change", () => {
                applyTheme(radio.value);
                chrome.storage.sync.set({ theme: radio.value });
            });
        });

        const { theme } = await chrome.storage.sync.get("theme");
        applyTheme(theme);
    });

    // If nothing has been picked, keep the ticked button matching the computer
    systemIsDark.addEventListener("change", () => {
        if (!chosen) tickMatchingRadio();
    });

    // Keeps an already open verses window in step with the popup
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync" && changes.theme) applyTheme(changes.theme.newValue);
    });
})();