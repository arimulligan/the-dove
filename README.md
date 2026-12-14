# The Dove: Bible Verses on Current Tab
The Dove is a Chrome extension that brings Bible verses to your current tab. A dove flies down, lands on a branch and shares a verse from your collection in a speech bubble.

## Features
- **Flying dove:** The dove visits your active tab on a timer, or whenever you press **Show the dove on my tab now!**
- **Speech bubble buttons:**
  - **Show another** swaps in a different verse (shown when you have more than one).
  - **Copy verse** copies the verse and its reference.
  - **Fly away** sends the dove off.
- **Your own verse collection:** Add single verses or ranges by translation, book and chapter, then view or delete them in a separate window.
- **Light and dark themes:** Choose System, Light or Dark. System follows your computer's setting.
- **Settings:** Change how often the dove appears, where it lands and the verse font size, or turn it off.

## How It Works
1. Click the Dove icon in your Chrome toolbar.
2. Under **Bible Verses**, add the verses you want to see. A starter set is already there.
3. Under **Flying Dove**, adjust the settings:

   | Setting | Range | Default |
   |---|---|---|
   | Verse frequency (minutes) | 10 to 300 | 90 |
   | Horizontal position (% from the left) | 0 to 77 | 60 |
   | Font size (pt) | 8 to 72 | 12 |

4. Under **Design**, pick a theme.
5. Wait for the dove, or press **Show the dove on my tab now!** The buttons appear once it has landed.

The dove can't land on new tabs, Chrome settings pages or the Chrome Web Store. To use it on local files, turn on **Allow access to file URLs** for the extension in `chrome://extensions`.

## Installation
You need Chrome 123 or newer.

1. Clone or download this repository:
   ```bash
   git clone https://github.com/arimulligan/the-dove.git
   ```
2. Go to `chrome://extensions/` and turn on **Developer mode** in the top right.
3. Click **Load unpacked** and select the project folder.
4. The Dove's icon should appear in your toolbar.

## Development
The extension uses Manifest V3, including `chrome.alarms`, `chrome.scripting`, `chrome.tabs`, `chrome.notifications`, `chrome.runtime` and `chrome.storage`. Bible text and translations come from the [GetBible API](https://getbible.net), so adding new verses needs an internet connection.

After making changes, click **Reload** for the extension on the Extensions page, then refresh any open tab you're testing on.

### Key files
| File | What it does |
|---|---|
| `manifest.json` | Extension settings and permissions |
| `background.js` | Runs the timer and sends the dove to a tab |
| `content-script.js` | Draws the dove, branch and speech bubble on the page |
| `bibleVerses.js` | Fetches and stores your verses |
| `popupWindow/popupHTML.html`, `popupJS.js` | The settings popup |
| `popupWindow/versesHTML.html`, `versesJS.js`, `verseCollection.js` | The verse collection view |
| `popupWindow/popupCSS.css` | Popup styles and theme colours |
| `popupWindow/theme.js` | Applies the chosen theme |
| `popupWindow/toast.js` | Short status messages in the popup |

Theme colours are set with `light-dark()` at the top of `popupCSS.css`. The speech bubble has its own copy in `content-script.js`, so update both when changing colours.

## Contribute
You're welcome to edit, contribute to or make your own version of this extension. If you have an idea for something new, create an issue on GitHub and I can see what I can do. You're also very welcome to build the feature yourself.

## Author Notes
Thanks to all the user testers, your feedback has helped me greatly!

Feel free to add a review on the Chrome Web Store if you have enjoyed this extension. Or if you want to help contribute to this project, everyone is welcome :)
By Arianna Mulligan