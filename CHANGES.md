# Changes

## Unreleased

### Fixed
- **Suspect statuses are no longer overwritten.** Opening the Suspects tab used to change any saved status other than "Banned" (for example "Suspected" or "Reported") to "Not banned", and the next save made that permanent. Saved statuses now stay as they are until you change them.
- **Stats.CC requests no longer go out at the same moment.** Requests made at the same time (for example, match history loading while you press Copy ID) could skip the 1.25 s spacing and get rate-limited. All requests now wait in one queue.
- **Slow replies time out.** The 20-second timeout now also covers reading the reply, not only waiting for the server to answer.
- **A second copy of the app quits cleanly.** It no longer starts opening a window before it exits.
- **Escape closes the API key window**, the same way it already closed the match window.

### Security
- The app window can no longer be navigated to other local files, such as an HTML file dropped onto it. Before, such a page would have had access to the app's bridge. Web links still open in your browser.

### Docs
- The README's Privacy section now mentions that the app loads its fonts from Google Fonts.

### Cleanup
- Removed unused code in the page (an old favorites tag toggle, an unused suspects counter and a few unused lists) and an out-of-date comment in `main.js`.
