# Patch notes

## Update of 12 December 2026 (reports for everyone)

### Added
- **Report on reputation.gg.** The Suspects tab is now the **Reports** tab for everyone. Press **Report** on a player in a match lobby or in your list to build a report for reputation.gg:
  - The match ID is filled in for you and checked (36 characters in five groups). It warns you if the match is more than 90 days old, because reputation.gg cannot ban from older matches.
  - Tick what you saw, write your own description (at least 20 characters, English only) and the app builds the text. Your description is kept on your PC.
  - **Copy description**, **Copy match ID** and **Open the reputation.gg report form** buttons. You paste them in, attach your clips and scoreboard screenshot, and submit it yourself. Tracked never sends anything for you and never contacts reputation.gg.
  - The Reported column and Reported tag now work for everyone.
- Pro users keep the Pro report form, now on a **Manual** button to the right of **Report**.
- **The clip tool is now in the reputation.gg report for everyone.** Trim a video and use Fit mode to get it under **100 MB** (the site's per-file limit). The Manual form keeps its own clip tool with the 20 MB Fit mode.

### Changed
- **Pro trial.** There is no activation code any more. Press **Pro** in the footer and it offers a **3-day trial** (for testing), once per install. The footer shows the days left.
- **API key window.** Redesigned with more room: a wider box, the key field and Save key button on one row, Check calls left and Remove saved key as two equal buttons, and Save debug file as a quiet link underneath.
- The **Update** button is no longer shown. It only installed a page from a folder on the PC. To get a new version, download the latest installer from the Releases page.

## Update of 12 December 2026 (version 0.3.0)

### Added
- **Clip tool: Fit under 20 MB.** A new mode re-encodes the clip so it fits under 20 MB (it tells you if the clip is too long to fit).
- **Clip tool: keyboard shortcuts.** I sets the start, O sets the end, the arrow keys step 1 s (Shift 5 s), comma and full stop step one frame, Space plays and pauses.
- **Clip tool: drag and drop.** Drag a video onto the report to load it.
- **Clip tool: Remove audio.** A tick box strips the sound from the clip in any mode (and gives the video the extra bits in Fit mode).
- **Clip tool: Name box.** Type the clip's file name before cutting. It pre-fills the save window. It starts as the player's name plus "report evidence" and a number (for example "Ben report evidence 1"), and the number goes up with each clip you cut for that player.
- **Several evidence links.** Press Enter on the Evidence / clip link box to add the link as a removable chip and clear the box for the next one. All of them go into the report.
- **Legend Division.** Legend Division is now shown next to Solo / Duo and Flex:
  - The **Ranked** card on the Overview tab has a new **Legends** button. It shows the player's Legend rank points, season peak, position on their region leaderboard, best position and region, with the season's kills, deaths and win rate.
  - The **Seasons** tab now has the same three buttons, **Solo / Duo**, **Flex** and **Legends**. Each one lists the seasons the player has a record in for that queue. Legends rows show rank points, position and best position.
  - Match lists show Legend Division matches with the player's rank points at the end of the match.
- **Solo / Duo season history.** Before, the Seasons tab only listed Flex seasons.

### Added
- **Pro activation.** Pro is built for actual professional players. Its report builder follows the Pro report form. The footer has an **Activate Pro** button. Pro unlocks the report builder (the "Make a report" button in match lobbies and the "Report" button in the Suspects tab), which stays hidden until Pro is activated. For now, the activation code starts a 7-day trial, once per install, and the footer shows the days left. Favorites, suspects, the Suspicious type and the match flags are available to everyone.

- **Clip tool (Pro).** Inside a report (match lobby or Suspects), "Trim a clip" lets you choose a video, play it, set the start and end with "Set start here" / "Set end here" (or type the times), and save the cut as a new file. "Fast cut" keeps the quality and may start a moment early; "Exact cut" re-encodes and is slower. Once a clip is saved, buttons appear to show it in its folder and to open the YouTube or Streamable upload page in your browser. Nothing from it is written into the report: upload the saved clip and paste the link yourself. Videos stay on your PC. The app now includes FFmpeg (via the `@ffmpeg-installer/ffmpeg` package) to do the cutting, so the installer is larger, and building it needs `npm install` once.

- **Win streak.** Each day's line (next to the K/D, HS and KPM averages) shows an orange flame with your best ranked win streak that day, once it reaches three or more. The streak keeps counting across days, so if you haven't lost since yesterday, yesterday's wins are included (hover the flame to see). Games in other playlists don't count and don't break the streak. For the oldest matches loaded, the streak only counts the matches loaded so far.

- **Cheat type tick boxes in reports (Pro).** Both report screens have tick boxes (Wallhack, Aimbot, Rage hacking, Triggerbot, No recoil, Closet cheating). Ticked items get their own line in the report, for example "Suspected: Wallhack, aimbot and triggerbot.", above Additional info, which stays for what you type yourself. The line only appears when something is ticked. Your ticks are remembered per report.

- **Reports tab and Reported tracking (Pro).** With Pro on, the Suspects tab is called **Reports**. A new **Reported** column lets you mark a player Reported or Not reported (Copy report marks it for you, with today's date), and shows the report date in the dropdown itself (hover it to see how many days after your report a ban was set). Opening a report for a player you already reported shows a warning, and the "now banned" message mentions the report date. Type and Status can still be changed by hand, for when Ubisoft tells you the outcome before trackers do. Without Pro the tab stays Suspects with its normal columns.

### Changed
- **Reports are no longer pre-filled.** Evidence / clip link and Additional info start empty and contain only what you type. The Suspects report no longer copies the suspect's saved note (such as the map and match) into Additional info; the Match ID box still fills in when the match is known.
- **Yellow "Flagged" matches and a Suspicious type.** The Suspects tab **Type** list has a new **Suspicious** choice (Status stays Not banned / Banned). A match shows a yellow "Flagged" tag when a player in its lobby is on your suspects list, or has a third-party cheating record. If any player in the lobby is banned (by Ubisoft, or set to Banned in your list), the red "Banned" tag wins. The match history filter has separate Banned and Flagged buttons. A suspect that was set to a Suspicious status is moved to Not banned with the Suspicious type.
- **Flags are remembered.** The app remembers which players were in the last 150 lobbies you opened, so the flags stay after a restart and update when you change a suspect's status. Coming back to the Tracker tab refreshes the profile so the flags are current.
- **Flagged matches.** A match shows a red "Banned" flag and a red outline when the game voided it because it banned a player, or when a player in a lobby you have opened is banned. Matches whose lobby you haven't opened can't be checked for other players.
- **Match history filter.** The full match history has a filter bar: All, Banned, Flagged, Ranked - Flex, Ranked - Solo / Duo, Legends, Casual / Standard, Arcade and Event, each with a count. Only the types that appear in the loaded matches are shown.
- **One Flex / Solo / Duo / Legends choice for the whole profile.** The buttons are now in the order Flex, Solo / Duo, Legends, and Flex is selected when a profile opens. The Ranked card, the Seasons card on the Overview tab and the Seasons tab all follow the same choice.
- **Match history names the queue.** "Ranked" is now **Ranked - Flex**, **Ranked - Solo / Duo** or **Legends**, in the match list and in the lobby view.
- **Match history averages only count ranked games.** Flex, Solo / Duo and Legend matches are averaged. Arcade, Quick Match, Unranked and other playlists still appear in the list but are left out of the averages.
- **RP change per day.** Each date line also shows the day's ranked RP change (green for a gain, red for a loss).
- **Match history averages are per day.** The K/D, HS and KPM averages used to sit on the first date line and cover every match shown, so loading more matches kept changing them. Each date line now shows the average for that day's matches only, so loading older matches no longer changes the days already shown.

### Fixed
- **Fit under 20 MB failed with "Incomplete MB-tree stats file".** The encoder's look-ahead statistics file went wrong between the two passes, which left a broken clip. It no longer uses that feature, and if the two-pass encode fails for any reason it now falls back to a single pass that still stays under the size.
- **Unfinished clips are now caught.** After cutting, Tracked checks the file was written completely. If not, it removes the broken file and says so, instead of leaving a clip that won't play. Re-encoding (Fit and Exact) now says to keep Tracked open until it shows Clip saved.
- **Clips re-encoded with Fit under 20 MB (and Exact cut) could not be played.** Videos in an unusual colour format (for example 10-bit or 4:4:4 game captures) were kept in that format, which many players report as corrupt. Re-encoded clips are now always standard 8-bit H.264 with stereo sound, and only the first video and audio track are kept.
- **Wins and the ranked sessions chart are always green.** The Wins number, the win rate bar and the Ranked sessions graph no longer change with your accent colour (green is good, red is bad). The biggest drop on the graph stays red.
- **Legend Division RP change.** If the game doesn't give an RP change for a match, it is worked out from the RP after that match and after the previous match in the same queue, so Legends days show their RP change too. Refresh a profile after updating to load it.
- **The Suspect tag uses your accent colour.** It was always purple; it now follows the primary colour you pick.
- **Clear message at the end of match history.** When Load older matches finds nothing more, the button goes away and the list ends with "No more matches to load. That's every match on record.", with a short pop-up message too.
- **Match history filter no longer doubles up.** Matches from older seasons that came back with other playlist names ("Ranked Solo/Duo", "Legend Division") are now grouped under the same Ranked - Solo / Duo and Legends filters, and count as ranked games in the daily averages.
- **Arcade matches no longer show "0–null".** Playlists with no two-sided score (such as Arcade free-for-all) show a dash.
- **The profile picture no longer flashes** when you switch between Flex, Solo / Duo and Legends, or change tabs. The picture is kept instead of being loaded again.
- **The profile layout no longer jumps when a queue has no data.** The Ranked card shows "Unranked" with dashes, and the Seasons card shows "No past seasons for this queue", instead of the cards changing shape or disappearing.
- **Suspect statuses are no longer overwritten.** Opening the Suspects tab used to change any saved status other than "Banned" (for example "Suspected" or "Reported") to "Not banned", and the next save made that permanent. Saved statuses now stay as they are until you change them.
- **Stats.CC requests no longer go out at the same moment.** Requests made at the same time (for example, match history loading while you press Copy ID) could skip the 1.25 s spacing and get rate-limited. All requests now wait in one queue.
- **Slow replies time out.** The 20-second timeout now also covers reading the reply, not only waiting for the server to answer.
- **A second copy of the app quits cleanly.** It no longer starts opening a window before it exits.
- **Escape closes the API key window**, the same way it already closed the match window.

### Security
- The app window can no longer be navigated to other local files, such as an HTML file dropped onto it. Before, such a page would have had access to the app's bridge. Web links still open in your browser.

### Docs
- The README's Privacy section now mentions that the app loads its fonts from Google Fonts.
- The README feature list now mentions Legend Division and the match labels.

### Cleanup
- Removed unused code in the page (an old favorites tag toggle, an unused suspects counter and a few unused lists) and an out-of-date comment in `main.js`.
