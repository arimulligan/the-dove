/**
 * Selects a Bible verse from the user's saved collection.
 * Uses the same callback style as the original function.
 */
function getBibleVerse(callback) {
    DoveBibleVerses.getRandomVerse()
        .then(verse => {
            if (!verse) {
                callback({
                    text: "Your Bible verse collection is empty."
                });
                return;
            }

            callback({
                text: `${verse.text} (${verse.reference})`
            });
        })
        .catch(error => {
            console.error("Dove Bible verse error:", error);

            callback({
                text: "Unable to load a Bible verse right now."
            });
        });
}

function getDoveTextContainer(
    flyDoveImg,
    risingBranchImg,
    flyingDoveGIFUrl
) {
    const doveTextContainer =
        document.createElement("div");

    doveTextContainer.className = "dove-text";

    getBibleVerse(({ text }) => {
        const verseElement =
            document.createElement("div");

        verseElement.textContent = text;

        doveTextContainer.appendChild(verseElement);
    });

    return doveTextContainer;
}

// =============================================
// DOVE REMINDER INTERACTION
// =============================================

chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {

        if (message.action === "doveReminding") {

            const existingDove = document.getElementById(
                "The-Dove-Extension-Area"
            );

            if (existingDove) {
                existingDove.remove();
            }

            // Image URLs
            const flyingDoveGIFUrl =
                chrome.runtime.getURL("images/flyingDove.gif");

            const standingDoveUrl =
                chrome.runtime.getURL("images/standingBird.png");

            const standingBranchUrl =
                chrome.runtime.getURL("images/bigBranch.png");

            // Flying dove
            const flyDoveImg =
                document.createElement("img");

            flyDoveImg.src = flyingDoveGIFUrl;
            flyDoveImg.style.position = "fixed";
            flyDoveImg.style.left = "75%";
            flyDoveImg.style.width = "200px";
            flyDoveImg.style.height = "200px";
            flyDoveImg.style.zIndex = "1000";
            flyDoveImg.style.animation =
                "doveMoveDown 5s linear";

            flyDoveImg.title =
                "Double click to soar away!";

            // Branch
            const risingBranchImg =
                document.createElement("img");

            risingBranchImg.src = standingBranchUrl;
            risingBranchImg.style.position = "fixed";
            risingBranchImg.style.left = "65%";
            risingBranchImg.style.width = "400px";
            risingBranchImg.style.height = "250px";
            risingBranchImg.style.zIndex = "999";
            risingBranchImg.style.bottom = "0%";
            risingBranchImg.style.animation =
                "branchMoveUp 5s linear";

            risingBranchImg.title =
                "Double click to soar away!";

            // Dove area
            const doveWorkArea =
                document.createElement("div");

            doveWorkArea.id =
                "The-Dove-Extension-Area";

            doveWorkArea.appendChild(flyDoveImg);
            doveWorkArea.appendChild(risingBranchImg);

            document.body.appendChild(doveWorkArea);

            // Animation and styles
            const style =
                document.createElement("style");

            style.innerHTML = `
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
                    left: 60%;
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
                }
            `;

            document.head.appendChild(style);

            const doveText = getDoveTextContainer(
                flyDoveImg,
                risingBranchImg,
                flyingDoveGIFUrl
            );

            // When dove finishes flying down
            flyDoveImg.addEventListener(
                "animationend",
                event => {

                    if (
                        event.animationName === "doveMoveDown"
                    ) {
                        flyDoveImg.src = standingDoveUrl;

                        flyDoveImg.style.animation = "";
                        flyDoveImg.style.bottom = "200px";
                        flyDoveImg.style.width = "100px";
                        flyDoveImg.style.height = "100px";
                        flyDoveImg.style.left = "80%";

                        doveWorkArea.appendChild(doveText);

                        doveText.style.display = "block";

                    } else {
                        flyDoveImg.style.display = "none";
                        risingBranchImg.style.display = "none";
                    }
                }
            );

            // Double click to make dove fly away
            flyDoveImg.addEventListener(
                "dblclick",
                () => {
                    flyAway(
                        doveText,
                        flyDoveImg,
                        risingBranchImg,
                        flyingDoveGIFUrl
                    );
                }
            );

            risingBranchImg.addEventListener(
                "dblclick",
                () => {
                    flyAway(
                        doveText,
                        flyDoveImg,
                        risingBranchImg,
                        flyingDoveGIFUrl
                    );
                }
            );

        } else {
            const existingDoveArea = document.getElementById(
                "The-Dove-Extension-Area"
            );

            if (existingDoveArea) {
                existingDoveArea.remove();
            }
        }

        return true;
    }
);

// =============================================
// FLY AWAY
// =============================================

function flyAway(
    doveText,
    flyDoveImg,
    risingBranchImg,
    flyingDoveGIFUrl
) {
    risingBranchImg.style.animation =
        "branchMoveDown 5s linear";

    doveText.style.display = "none";

    flyDoveImg.src = flyingDoveGIFUrl;

    flyDoveImg.style.animation =
        "doveMoveUp 5s linear";

    flyDoveImg.style.bottom = "200px";
    flyDoveImg.style.width = "200px";
    flyDoveImg.style.height = "200px";
}