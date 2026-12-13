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
            try {
                showDove();
                sendResponse({ ok: true });
            } catch (error) {
                console.error("The Dove:", error);
                sendResponse({ ok: false });
            }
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
    // Speech bubble
    // ---------------------------------------------

    function ptToPx(pt, dpi = 96) {
        if (typeof pt !== "number" || Number.isNaN(pt)) {
            return null; // Return null for invalid input
        }
        return (pt * dpi) / 72;
    }

    /**
     * Builds the speech bubble with a random saved verse,
     * or a friendly message if there are no verses yet.
     */
    async function buildDoveText() {
        const container = document.createElement("div");
        container.className = "dove-text";

        const textElement = document.createElement("div");
        container.appendChild(textElement);

        try {
            const [local, sync] = await Promise.all([
                chrome.storage.local.get("doveBibleVerses"),
                chrome.storage.sync.get("fontSize")
            ]);

            const verses = local.doveBibleVerses || [];

            textElement.style.fontSize =
                `${ptToPx(sync.fontSize ?? 12) || 16}px`;

            if (verses.length) {
                const verse = verses[Math.floor(Math.random() * verses.length)];
                textElement.textContent = `${verse.text} (${verse.reference})`;
            } else {
                textElement.textContent = NO_VERSES_MESSAGE;
            }
        } catch (error) {
            console.error("The Dove:", error);
            textElement.textContent = LOAD_ERROR_MESSAGE;
        }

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

    function showDove() {
        const existingDove = document.getElementById(DOVE_AREA_ID);
        if (existingDove) { existingDove.remove(); }

        // Image URLs
        const flyingDoveGIFUrl = chrome.runtime.getURL("images/flyingDove.gif");
        const standingDoveUrl = chrome.runtime.getURL("images/standingBird.png");
        const standingBranchUrl = chrome.runtime.getURL("images/bigBranch.png");

        // Flying dove
        const positionPromise = getHorizontalPosition();
        positionPromise.then(position => {
            const flyDoveImg = document.createElement("img");
            flyDoveImg.src = flyingDoveGIFUrl;
            flyDoveImg.style.position = "fixed";
            flyDoveImg.style.left = `${position + 10}%`;
            flyDoveImg.style.width = "200px";
            flyDoveImg.style.height = "200px";
            flyDoveImg.style.zIndex = "1000";
            flyDoveImg.style.animation = "doveMoveDown 5s linear";
            flyDoveImg.title = "Double click to soar away!";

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
            risingBranchImg.title = "Double click to soar away!";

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

                #The-Dove-Extension-Area .dove-text {
                    width: 20%;
                    position: fixed;
                    left: ${position}%;
                    bottom: 300px;
                    color: white;
                    background-color: #04668c;
                    padding: 20px;
                    border-radius: 50px;
                    z-index: 1001;
                    display: none;
                }

                #The-Dove-Extension-Area img:hover {
                    cursor: grab;
                }

                #The-Dove-Extension-Area *,
                #The-Dove-Extension-Area label,
                #The-Dove-Extension-Area div {
                    font-family: Arial;
                }`;
        })
        // Dove area
        const doveWorkArea = document.createElement("div");
        doveWorkArea.id = DOVE_AREA_ID;
        doveWorkArea.appendChild(style);
        doveWorkArea.appendChild(flyDoveImg);
        doveWorkArea.appendChild(risingBranchImg);
        document.body.appendChild(doveWorkArea);

        // Start loading the verse straight away so it's ready on landing
        const doveTextPromise = buildDoveText();
        let doveText = null;
        let leaving = false;

        // When dove finishes flying down
        flyDoveImg.addEventListener("animationend", event => {
            if (event.animationName === "doveMoveDown") {
                flyDoveImg.src = standingDoveUrl;

                flyDoveImg.style.animation = "";
                flyDoveImg.style.bottom = "200px";
                flyDoveImg.style.width = "100px";
                flyDoveImg.style.height = "100px";
                flyDoveImg.style.left += 10;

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

        // Double click to make dove fly away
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

        flyDoveImg.addEventListener("dblclick", flyAway);
        risingBranchImg.addEventListener("dblclick", flyAway);
    }
})();