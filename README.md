# Make Time

A phone app that helps master's students fit workouts around their classes, work and personal life.

1. **My week:** add your fixed commitments and your workout goal.
2. **Workouts:** get workouts planned at times you'll still have energy, with a reminder to get ready the night before.
3. **Tough day?** Do a 20-minute version instead of skipping, or move it to a later day.
4. **Progress:** see how many workouts you've done this week, then plan next week.

## Design

Version 2.0 was redesigned with Nielsen's usability heuristics and cognitive principles (Hick's law, Fitts's law, recognition over recall, progressive disclosure, peak-end rule). See [UX-DESIGN.md](UX-DESIGN.md) for each change and why.

## Install on a phone

Open https://iscwholesale04.github.io/workout-scheduler/ then:

- **iPhone (Safari):** tap Share, then **Add to Home Screen**.
- **Android (Chrome):** tap the menu, then **Install app** or **Add to Home screen**.

It opens full-screen from its own icon and works offline.

## Value testing (SEQ)

After each task the app asks: *"Overall, how easy or difficult was it to complete this task?"* (1-5).
Each workout also asks: *"Overall, do you find this workout useful?"* (1-5).

Each answer is saved with only anonymous usage data: a random participant ID, task ID, score, time and prototype version.
No names, emails or other personal data are collected.

Answers go to a shared Google Sheet through `google-apps-script.gs`, set up once (instructions at the top of that file).
Put its web app URL in `config.js`. The **Survey results** link at the bottom of the app shows the average score per task and downloads a CSV.

## Behavioral analytics

Since v2.4 the app also records what people *do*, without asking them (an **events** tab in the same sheet):
tasks started, completed and cancelled with the time taken, error messages, screens visited, and features used
(Tough day, quick-start buttons, Undo). Only fixed event names are stored, never anything a person types.
The **Survey results** page shows how far people got (funnel), completion rate and median time per task next to
its SEQ score, and feature use, with a separate CSV download.

Plain HTML, CSS and JavaScript with no build step, hosted on GitHub Pages.
