// =============================================
// THE DOVE: background service worker
// =============================================
// Two things can make the dove fly down:
//   1. The timer (an alarm) - failures are shown as a system notification.
//   2. The "Show dove!" button in the popup - failures are sent back to
//      the popup, which shows them inline.
// Both go through showDoveOnTab(), so they behave the same way.

const ALARM_NAME = 'dove-reminder';
const NOTIFICATION_ID = 'dove-error';

// Old versions registered the content script permanently. It is now only
// injected when needed, so we clean up that old registration.
const LEGACY_SCRIPT_ID = 'show-dove-reminders';

const DEFAULT_INTERVAL = 90; // minutes. Keep in sync with popupJS.js
const MIN_INTERVAL = 10;
const MAX_INTERVAL = 300;
const DEBUG = false;         // true = dove every 30 seconds for testing

const FAILURE_MESSAGES = {
    'no-tab': "There's no open browser tab for the dove to land on.",
    'restricted': "The dove can't fly down on this page (new tabs, Chrome settings "
        + "and the Chrome Web Store don't allow extensions). Try a regular website.",
    'file-access': "To use the dove on local files, turn on 'Allow access to file URLs' "
        + "for this extension in chrome://extensions.",
    'failed': "Something went wrong showing the dove. Refresh the page and try again."
};

// =============================================
// REMINDER TIMER
// =============================================

/** Keeps the interval a whole number between MIN and MAX minutes. */
function sanitizeInterval(value) {
    const number = Math.round(Number(value));

    if (!Number.isFinite(number) || number <= 0) {
        return DEFAULT_INTERVAL;
    }

    return Math.min(MAX_INTERVAL, Math.max(MIN_INTERVAL, number));
}

async function createReminder(rawInterval) {
    const interval = DEBUG ? 0.5 : sanitizeInterval(rawInterval);

    const existingAlarm = await chrome.alarms.get(ALARM_NAME);
    if (existingAlarm && existingAlarm.periodInMinutes === interval) {
        return; // Already running with the right interval
    }

    await chrome.alarms.clear(ALARM_NAME);
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: interval });
}

/** Makes sure a saved interval exists and the alarm is running. */
async function ensureReminder() {
    const { reminderInterval } = await chrome.storage.sync.get('reminderInterval');
    const interval = sanitizeInterval(reminderInterval ?? DEFAULT_INTERVAL);

    if (reminderInterval !== interval) {
        await chrome.storage.sync.set({ reminderInterval: interval });
    }

    await createReminder(interval);
}

// =============================================
// SHOWING THE DOVE
// =============================================

/** Extensions can only run on normal web pages (and local files). */
function isInjectableUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return false; // missing or unparseable URL
    }

    if (!['http:', 'https:', 'file:'].includes(parsed.protocol)) {
        return false;
    }

    // The Chrome Web Store blocks extensions
    if (parsed.hostname === 'chromewebstore.google.com') return false;
    if (parsed.hostname === 'chrome.google.com'
        && parsed.pathname.startsWith('/webstore')) return false;

    return true;
}

function failure(reason) {
    return { ok: false, reason, message: FAILURE_MESSAGES[reason] };
}

/**
 * Loads the content script into the tab, but only if it isn't there yet.
 * (Injecting it every time stacked up duplicate listeners.)
 */
async function ensureContentScript(tabId) {
    try {
        await chrome.tabs.sendMessage(tabId, { action: 'ping' });
        return; // Already loaded
    } catch {
        // No answer means it isn't loaded yet, so inject it below.
    }

    await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-script.js']
    });
}

/** Returns { ok: true } or { ok: false, reason, message }. */
async function showDoveOnTab(tab) {
    if (!tab || tab.id === undefined) {
        return failure('no-tab');
    }

    if (!isInjectableUrl(tab.url)) {
        return failure('restricted');
    }

    try {
        await ensureContentScript(tab.id);
    } catch (error) {
        console.warn('The Dove: could not inject into this page.', error);
        return failure(tab.url.startsWith('file:') ? 'file-access' : 'restricted');
    }

    try {
        const response = await chrome.tabs.sendMessage(tab.id, { action: 'doveReminding' });
        return response?.ok ? { ok: true } : failure('failed');
    } catch (error) {
        console.warn('The Dove: the page did not respond.', error);
        return failure('failed');
    }
}

// ---------------------------------------------
// From the popup button
// ---------------------------------------------

async function showDoveFromButton(tabId) {
    let tab;

    try {
        tab = tabId !== undefined
            ? await chrome.tabs.get(tabId)
            : (await chrome.tabs.query({ active: true, lastFocusedWindow: true, windowType: 'normal' }))[0];
    } catch {
        return failure('no-tab');
    }

    return showDoveOnTab(tab);
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.cmd !== 'SHOW_DOVE') return; // not for us

    showDoveFromButton(request.tabId).then(sendResponse);

    return true; // we reply asynchronously
});

// ---------------------------------------------
// From the timer
// ---------------------------------------------

/**
 * Picks the tab the timer should use: the active tab of the window the
 * person last used. If that's a page the dove can't land on (e.g. a new
 * tab), another browser window's active tab is used instead.
 * The verses window is a "popup" window, so it is never picked.
 */
async function findTimerTab() {
    const [focused] = await chrome.tabs.query({
        active: true, lastFocusedWindow: true, windowType: 'normal'
    });

    if (focused && isInjectableUrl(focused.url)) return focused;

    const others = await chrome.tabs.query({ active: true, windowType: 'normal' });

    return others.find(tab => isInjectableUrl(tab.url)) ?? focused ?? others[0];
}

async function runReminderLogic() {
    const result = await showDoveOnTab(await findTimerTab());

    if (!result.ok) {
        // Nobody pressed a button, so tell the person with a notification.
        // Using a fixed id means repeats replace each other instead of stacking.
        await chrome.notifications.create(NOTIFICATION_ID, {
            type: 'basic',
            iconUrl: 'icons/doveLogo128.png',
            title: "The Dove couldn't fly down",
            message: result.message,
            priority: 2
        });
    }
}

// =============================================
// LISTENERS
// =============================================

chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === ALARM_NAME) {
        runReminderLogic().catch(error => console.error('The Dove:', error));
    }
});

// Restart the timer when the person changes the frequency
chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.reminderInterval) {
        createReminder(changes.reminderInterval.newValue)
            .catch(error => console.error('The Dove:', error));
    }
});

// Alarms don't survive a browser restart, so recreate on startup
chrome.runtime.onStartup.addListener(() => {
    ensureReminder().catch(error => console.error('The Dove:', error));
});

chrome.runtime.onInstalled.addListener(() => {
    // The on/off button was removed. Clear its old setting so nobody
    // who had switched the dove off is left without it.
    chrome.storage.local.remove('showDoveIndefinitely');

    chrome.scripting.unregisterContentScripts({ ids: [LEGACY_SCRIPT_ID] })
        .catch(() => { /* nothing was registered, which is fine */ });

    ensureReminder().catch(error => console.error('The Dove:', error));
});