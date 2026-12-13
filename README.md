<h1 align="center">Tracked</h1>

<p align="center">
A Windows desktop app for looking up Rainbow Six Siege players, reading their match history, and keeping private favorites and suspects lists.
</p>

<p align="center">
Player data by <a href="https://stats.cc">Stats.CC</a> &middot; Not affiliated with or endorsed by Ubisoft or Stats.CC
</p>

<p align="center">
  <img src="screenshots/profile-overview.png" alt="Player overview" width="900">
</p>
<p align="center"><em>Player overview: rank, season stats, ranked sessions graph, recent seasons and match history.</em></p>

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/match-history.png" alt="Match history"><br>
      <sub><b>Match history</b>: daily K/D, HS, KPM, best win streak and RP change.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/seasons.png" alt="Seasons"><br>
      <sub><b>Seasons</b>: every ranked season, switchable between Flex, Solo / Duo and Legends.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/encounters.png" alt="Encounters"><br>
      <sub><b>Encounters</b>: most-met teammates and enemies, last 90 days or a chosen season.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/leaderboard.png" alt="Leaderboard"><br>
      <sub><b>Leaderboard</b>: ranked top 100 for the current season.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="screenshots/report-clip-tool.png" alt="Report builder"><br>
      <sub><b>Report builder</b>: the match ID is filled in and checked, you tick what you saw and write your own description, and the clip tool trims a video to reputation.gg's 100 MB limit.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="screenshots/report-list.png" alt="Reports list"><br>
      <sub><b>Reports</b>: your own suspect list with a type, a Reported date and a ban status for each player.</sub>
    </td>
  </tr>
</table>

## Features

- **Player lookup:** ranked overview for Flex, Solo / Duo and Legends, each with its own seasons history, a ranked sessions graph, and platform info
- **Match history:** full lobby view with both teams, ranks, K/D/A and party markers, filters by queue, and a daily stats line with your best win streak
- **Banned and Flagged tags** on matches that involve a banned player or someone on your suspects list
- **Encounters** and a **ranked leaderboard** (top 100)
- **Favorites** and a **Reports** list of suspects, with a note, a suspected type and a ban status
- **Report builder for reputation.gg:** pick a player from a match lobby or your list and it fills in the match ID, checks it, and builds the description for you to paste into reputation.gg's report form. A built-in clip tool trims your video and can fit it under reputation.gg's 100 MB limit. You attach your clips and submit it yourself
- **Pro tools**, built for actual pros and with a 3-day trial from the Pro button in the footer (for testing): a report builder (the **Manual** button) that follows the Pro report form, with several evidence links

## Getting started

1. Get a Stats.CC API key from [stats.cc](https://stats.cc).
2. Open the API key window in the app and enter it. The key is kept in Windows secure storage and is never shown again.
3. Pick a platform, type a player name and search.

## How data is shown

Every figure in the app is read from the Stats.CC API. The app footer credits Stats.CC with a link to stats.cc, and player pages link to the player's stats.cc profile. The data is not resold or redistributed.

## Privacy

Favorites, suspects and report notes are private. They are stored on your own computer and are never published or shared. The app only talks to the Stats.CC API, to stats.cc for profile links, to image hosts for avatars and rank icons, and to Google Fonts (fonts.googleapis.com and fonts.gstatic.com) for its typefaces.

## Run from source

Requires Node.js 18 or newer.

```
npm install
npm start
```

## Build a Windows installer

```
npm run dist
```

The installer and portable build are written to `dist/`.

## Changes

See [CHANGES.md](CHANGES.md).

## Credits

Built by [Jigsaw](https://x.com/JigsawR6). Player data by [Stats.CC](https://stats.cc).
