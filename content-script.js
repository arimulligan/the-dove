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
        // "light dark" follows the computer's setting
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
    // Speech bubble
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

    async function copyText(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // navigator.clipboard doesn't exist on plain http pages
            const box = document.createElement("textarea");
            box.value = text;
            document.body.appendChild(box);
            box.select();
            const copied = document.execCommand("copy");
            box.remove();
            if (!copied) throw new Error("Copy was blocked");
        }
    }

    /**
     * Builds the speech bubble with a random saved verse,
     * or a friendly message if there are no verses yet.
     * "Fly away" is always there, so the dove can always be dismissed.
     */
    async function buildDoveText(flyAway) {
        const container = document.createElement("div");
        container.className = "dove-text";

        const textElement = document.createElement("div");
        textElement.setAttribute("aria-live", "polite");
        container.appendChild(textElement);

        const buttons = document.createElement("div");
        buttons.className = "dove-buttons";
        container.appendChild(buttons);

        try {
            const [local, sync] = await Promise.all([
                chrome.storage.local.get("doveBibleVerses"),
                chrome.storage.sync.get("fontSize")
            ]);

            const verses = local.doveBibleVerses || [];

            textElement.style.fontSize =
                `${ptToPx(sync.fontSize ?? 12) || 16}px`;

            if (verses.length) {
                let index = Math.floor(Math.random() * verses.length);
                const currentText = () =>
                    `${verses[index].text} (${verses[index].reference})`;
                textElement.textContent = currentText();

                const copyButton = createButton("Copy verse", async () => {
                    try {
                        await copyText(currentText());
                        copyButton.textContent = "Copied";
                    } catch (error) {
                        console.error("The Dove:", error);
                        copyButton.textContent = "Couldn't copy";
                    }
                    setTimeout(() => { copyButton.textContent = "Copy verse"; }, 2000);
                });

                if (verses.length > 1) {
                    buttons.appendChild(createButton("Show another", () => {
                        // Jump 1 or more places on, so it's never the same one
                        const step = 1 + Math.floor(Math.random() * (verses.length - 1));
                        index = (index + step) % verses.length;
                        textElement.textContent = currentText();
                        copyButton.textContent = "Copy verse";
                    }));
                }

                buttons.appendChild(copyButton);
            } else {
                textElement.textContent = NO_VERSES_MESSAGE;
            }
        } catch (error) {
            console.error("The Dove:", error);
            textElement.textContent = LOAD_ERROR_MESSAGE;
        }

        buttons.appendChild(createButton("Fly away", flyAway));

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
        const { theme } = await chrome.storage.sync.get("theme")
            .catch(() => ({})); // fall back to the computer's setting

        // Checked after the await, so two quick calls can't stack two doves
        const existingDove = document.getElementById(DOVE_AREA_ID);
        if (existingDove) { existingDove.remove(); }

        // Image URLs
        const flyingDoveGIFUrl = chrome.runtime.getURL("images/flyingDove.gif");
        const standingDoveUrl = chrome.runtime.getURL("images/standingBird.png");
        const standingBranchUrl = chrome.runtime.getURL("images/bigBranch.png");

        // Flying dove
        const flyDoveImg = document.createElement("img");
        flyDoveImg.src = flyingDoveGIFUrl;
        flyDoveImg.style.position = "fixed";
        flyDoveImg.style.left = `${position + 10}%`;
        flyDoveImg.style.width = "200px";
        flyDoveImg.style.height = "200px";
        flyDoveImg.style.zIndex = "1000";
        flyDoveImg.style.animation = "doveMoveDown 5s linear";

        // Branch
        const risingBranchImg = document.createElement("img");
        risingBranchImg.src = standingBranchUrl;
        risingBranchImg.style.position = "fixed";
        risingBranchImg.style.left = `${position}%`;
        risingBranchImg.style.width = "400px";
        risingBranchImg.style.height = "250px";
        risingBranchImg.style.zIndex = "999";
        risingBranchImg.style.bottom = "0%";
        risingBranchImg.style.animation = "branchMoveUp 5s linear";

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

            /* "all: unset" stops the web page's button styles leaking in */
            #The-Dove-Extension-Area button {
                all: unset;
                cursor: pointer;
                padding: 6px 12px;
                border-radius: 8px;
                font: bold 13px/1.4 Arial, sans-serif;
                color: var(--on-accent);
                background-color: var(--accent);
            }

            #The-Dove-Extension-Area button:hover {
                background-color: var(--accent-hover);
            }

            #The-Dove-Extension-Area button:focus-visible {
                outline: 2px solid var(--bubble-text);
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