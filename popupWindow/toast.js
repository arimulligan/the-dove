/* toast.js
 * Toast alerts: small messages that slide up at the bottom of the popup,
 * with a line along their bottom edge that shrinks to show how long is left.
 * Hovering over the × button pauses the timer. Everywhere else a toast lets
 * clicks pass through, so it never blocks the controls underneath it.
 *
 *   showToast("Saved!", "success");
 *   showToast("Working...", "info", { id: "save", persist: true });
 *   showToast("Done!", "success", { id: "save" });  // replaces the toast above
 */

const TOAST_DURATION_MS = 3000;
const TOAST_ERROR_DURATION_MS = 6000;
const TOAST_EXIT_MS = 250;      // matches the CSS exit animation
const MAX_TOASTS = 3;

const TOAST_ICONS = { success: "✓", error: "!", info: "i" };

function getToastContainer() {
    let container = document.getElementById("toastContainer");

    if (!container) {
        container = document.createElement("div");
        container.id = "toastContainer";
        container.setAttribute("role", "region");
        container.setAttribute("aria-label", "Notifications");
        document.body.appendChild(container);
    }

    return container;
}

/**
 * @param {string} message
 * @param {"success"|"error"|"info"} type
 * @param {object}  options
 * @param {string}  options.id       A toast with the same id is replaced,
 *                                   so a result can replace "Working...".
 * @param {boolean} options.persist  Stay until replaced or dismissed,
 *                                   with a moving line instead of a countdown.
 */
function showToast(message, type = "info", { id = null, persist = false } = {}) {
    if (!TOAST_ICONS[type]) type = "info";

    const container = getToastContainer();

    if (id) {
        container.querySelectorAll(".toast").forEach(existing => {
            if (existing.dataset.toastId === id) {
                removeToast(existing, { immediate: true });
            }
        });
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    if (id) toast.dataset.toastId = id;

    const icon = document.createElement("span");
    icon.className = "toast-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = TOAST_ICONS[type];

    const text = document.createElement("span");
    text.className = "toast-message";
    text.textContent = message;

    const closeButton = document.createElement("button");
    closeButton.className = "toast-close";
    closeButton.setAttribute("aria-label", "Dismiss");
    closeButton.textContent = "x";
    closeButton.addEventListener("click", () => removeToast(toast));

    // The line along the bottom edge
    const timer = document.createElement("div");
    timer.className = "toast-timer";

    if (persist) {
        timer.classList.add("indeterminate");
    } else {
        const duration = type === "error"
            ? TOAST_ERROR_DURATION_MS
            : TOAST_DURATION_MS;

        timer.style.animationDuration = `${duration}ms`;

        // The CSS animation is the clock, so pausing it on hover
        // pauses the toast too.
        timer.addEventListener("animationend", () => removeToast(toast));
    }

    toast.append(icon, text, closeButton, timer);
    container.appendChild(toast);

    // Keep the stack short: drop the oldest toasts first
    const visible = [...container.querySelectorAll(".toast:not(.leaving)")];
    visible.slice(0, Math.max(0, visible.length - MAX_TOASTS))
        .forEach(old => removeToast(old, { immediate: true }));

    return toast;
}

function removeToast(toast, { immediate = false } = {}) {
    if (!toast.isConnected || toast.classList.contains("leaving")) return;

    if (immediate) {
        toast.remove();
        return;
    }

    toast.classList.add("leaving");
    setTimeout(() => toast.remove(), TOAST_EXIT_MS);
}