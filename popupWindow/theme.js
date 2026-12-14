// Applies the chosen theme to the popup and the verses window.
// "system" (the default) leaves the CSS to follow the computer's setting.
(() => {
    const THEMES = ["system", "light", "dark"];

    function applyTheme(value) {
        const theme = THEMES.includes(value) ? value : "system";

        if (theme === "system") {
            delete document.documentElement.dataset.theme;
        } else {
            document.documentElement.dataset.theme = theme;
        }

        // A local copy, so the next window opens in the right colours
        // without waiting for chrome.storage
        localStorage.setItem("theme", theme);

        const radio = document.querySelector(`input[name="theme"][value="${theme}"]`);
        if (radio) radio.checked = true;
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

    // Keeps an already open verses window in step with the popup
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "sync" && changes.theme) applyTheme(changes.theme.newValue);
    });
})();
