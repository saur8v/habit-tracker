# Habits

A daily habit checklist for your phone, with weekly and monthly graphs. It is a plain web app: no account, no server, no tracking. Your habits are stored only on your own device.

**Open it:** https://saur8v.github.io/habit-tracker/

## Put it on an iPhone

1. Open the link in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open **Habits** from its icon and set up your habits there. Safari and the Home Screen app keep separate data.

It works offline after the first open.

## What it does

- **Today:** tick habits off, and swipe or tap a day to fix one you forgot
- **Habits:** add, rename, reorder, choose which days count, and remove without losing history
- **Insights:** week bars, month calendar, streaks, and completion for each habit
- **Goals:** weekly, monthly and yearly goals that follow a habit, count to a number, or just get finished, with a look back when each one ends
- **Backup:** export everything to a file and import it on another phone

## Working on it

There is no build step. The app is `index.html`, `style.css` and `app.js`.

```sh
python3 -m http.server 8000
```

When you change any file, raise `VERSION` in `sw.js`. Installed copies load the new version after that.
