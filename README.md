# Tracked

A Windows desktop app for looking up Rainbow Six Siege players, keeping private favorites and suspects lists, and preparing cheater reports for Ubisoft.

Player data comes from the [Stats.CC](https://stats.cc) API.

## Features

- Player lookup with ranked overview, seasons history and platform info
- Match history with a full lobby view (both teams, ranks, K/D/A, party markers)
- Encounters: most-met teammates and enemies, for the last 90 days or a chosen season
- Ranked leaderboard (top 100)
- Favorites list
- Suspects list with a note, a suspected type and a ban status
- Report template for Ubisoft's official report process, filled in with the match ID and the player's stats.cc profile link

## Screenshots

![Player overview](screenshots/profile-overview.png)
*Player overview: rank, season stats, ranked sessions graph and recent seasons.*

![Match history and platforms](screenshots/match-history.png)
*Match history with averages, linked platforms and accounts, and the favorites list.*

![Seasons](screenshots/seasons.png)
*Every ranked season the player has been active in, with the rank held that season.*

![Encounters](screenshots/encounters.png)
*Most-met teammates, with the last 90 days or a chosen season.*

![Leaderboard](screenshots/leaderboard.png)
*Ranked leaderboard for the current season.*

## How data is shown

Every figure in the app is read from the Stats.CC API. The app footer credits Stats.CC with a link to stats.cc, and player pages link out to the player's stats.cc profile. The data is not resold or redistributed.

## Privacy

The favorites and suspects lists are private. They are stored on your own computer and are never published or shared. The app only talks to the Stats.CC API, to stats.cc for profile links, to the image hosts for avatars and rank icons, and to Google Fonts (fonts.googleapis.com and fonts.gstatic.com) for the app's typefaces.

## Run it

Requires Node.js 18 or newer.

```
npm install
npm start
```

Open the API key window in the app and enter a Stats.CC API key. The key is stored with Windows secure storage and is never shown again.

## Build a Windows installer

```
npm run dist
```

The installer and portable build are written to `dist/`.

## Credits

Built by [Jigsaw](https://x.com/JigsawR6). Player data by [Stats.CC](https://stats.cc).
