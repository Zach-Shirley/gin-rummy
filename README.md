# Gin Rummy

Standard two-player Gin Rummy to 100 points, against three levels of bot or with two people sharing one device.

Play: https://zach-shirley.github.io/gin-rummy/

- Knock, gin, undercut, lay-offs and dead hands. Melds and lay-offs are found for you.
- Your game saves itself and survives a reload.
- Pass-and-play hides both hands between turns.
- No accounts, no server, no audio files (sounds are synthesised).

## Rules used

Aces are low. Knock on 10 or less. Gin is 25 plus the other hand's deadwood; an undercut (ties included) is 25 plus the difference. The hand is dead if two cards are left in the deck and nobody has knocked. The loser of a hand deals the next. First to 100 wins, then 100 for the game (200 for a shutout) and 25 per hand won are added to the final tally.

## Bots

Bots are given only what a player could know: their own hand, the face-up pile, and cards the opponent openly took. Simulated matches: Normal beat Easy in 82 of 100; Hard beat Normal in 92 of 120.

## Develop

`npm install`, then `npm run dev`, `npm test`, `npm run build`. `npm run sim -- hard normal 100` pits bots against each other; `node scripts/play.mjs <url> phone` plays a whole game in a muted headless browser. Pushing to `main` deploys to GitHub Pages.

All rights reserved; source is public to read.
