# Make Time v2.0: UX redesign rationale

**HMW:** How might we help master's students balance personal, academic and well-being responsibilities?

Version 2.0 redesigns the app using **Nielsen's 10 usability heuristics** and well-known **cognitive principles**. The value proposition stays the same: workouts fit around studies, work and personal life. What changed is how easy that value is to see and use.

The SEQ survey questions and task IDs are unchanged, so v1.2 and v2.0 results can be compared directly. The **Survey results** page now has a **Prototype version** filter for that.

---

## 1. Problems found in v1.2 (the audit)

| # | Problem in v1.2 | Principle it broke |
|---|---|---|
| 1 | The Workouts and Progress tabs were greyed out with no explanation. | Nielsen #1 Visibility of system status, #10 Help and documentation |
| 2 | The full "Add a commitment" form (6 fields) was always open on screen. | Cognitive load, Progressive disclosure |
| 3 | Type, workouts per week and duration were hidden inside dropdowns. | Recognition rather than recall (Nielsen #6), Hick's law |
| 4 | The week was only shown as a text list, never as a picture. | Match between system and real world (Nielsen #2), Gestalt |
| 5 | A wrong time showed a pop-up `alert()` that blocks the screen. | Nielsen #9 Help users recognise and recover from errors |
| 6 | "Remove" deleted a commitment instantly, with no way back. | Nielsen #3 User control and freedom, #5 Error prevention |
| 7 | Page titles didn't match the tabs (the Progress tab opened "Your week"). | Nielsen #4 Consistency and standards |
| 8 | All workout cards looked the same, so the next one didn't stand out. | Visual hierarchy, Von Restorff (isolation) effect |
| 9 | "Find time for me" sat at the bottom of a long form, far from the thumb. | Fitts's law |
| 10 | Marking a workout done gave little feedback, and finishing the week felt flat. | Nielsen #1 Feedback, Peak-end rule |
| 11 | Users couldn't tell where they were in the 3-step journey. | Goal-gradient effect, Nielsen #1 |

---

## 2. What changed and why

### Across the app
| Change | Principle |
|---|---|
| **"Step 1 of 3" progress dots** at the top of every screen. | **Visibility of system status** (Nielsen #1). The **goal-gradient effect**: people push harder as they see the end getting closer. |
| **Tabs are never disabled.** An empty screen explains what to do, with a "Plan my week" button. | **Help and documentation** (Nielsen #10). No dead ends. |
| **Titles match the tabs:** My week, My workouts, My progress. | **Consistency and standards** (Nielsen #4). |
| **Toast messages with Undo** after adding, removing, finishing or moving something. | **Feedback** (Nielsen #1), **user control and freedom** (Nielsen #3). Undoing is quicker than an "Are you sure?" pop-up. |
| **Errors appear next to the field** and the cursor jumps there. The pop-up alert is gone. | **Help users recover from errors** (Nielsen #9). |
| Commitment types use **shade + pattern + text** (solid = studies, striped = work, light = personal). | **Accessibility**: never rely on colour alone. **Gestalt similarity**: the same look means the same type everywhere. |
| Respects the phone's "reduce motion" setting. | **Accessibility**. |

### Step 1: My week
| Change | Principle |
|---|---|
| **Week strip:** a 7-day picture of the week, with blocks for classes, work and family time. | **Match with the real world** (Nielsen #2): it looks like a calendar. **Recognition over recall**: you see the busy days instead of reading them. **Gestalt proximity**: each day's blocks sit together. |
| **The add form is hidden** behind "+ Add a commitment" and opens only when needed. | **Progressive disclosure**, lower **cognitive load**. |
| **Quick-start chips** (Classes, Work shift, Family time, Study group) fill in the form. | **Recognition over recall** (Nielsen #6). **Flexibility and efficiency** (Nielsen #7). |
| **Type, workouts a week and minutes are buttons ("chips")**, not dropdowns. A "Mon–Fri" shortcut picks weekdays. | **Hick's law**: few options, all visible, so choosing is fast. One tap instead of two. |
| **"Find time for me" sticks to the bottom of the screen**, above the tab bar. | **Fitts's law**: a big target in the thumb's natural reach. |
| The sticky button **hides while the add form is open**. | **One primary action at a time** (Hick's law, **aesthetic and minimalist design**, Nielsen #8). |
| Shorter text, such as "Studies, work and personal time stay untouched." | **Aesthetic and minimalist design** (Nielsen #8), less reading. |

### Step 2: My workouts
| Change | Principle |
|---|---|
| **Progress bar** ("1 of 3 done this week"). | **Visibility of system status**, **goal-gradient effect**. |
| **"This week at a glance"** shows the workouts (amber) between your commitments. | **Match with the real world**, **recognition over recall**. Shows the promise "nothing else is moved". |
| **"Next up" card** gets a thick amber border. Finished workouts fade out. | **Von Restorff effect**: the one different item gets noticed. **Visual hierarchy**. |
| Times show the start and end ("16:15–17:00 · 45 min"). | **Recognition over recall**: no mental arithmetic. |
| "Get ready the night before" folds away. | **Progressive disclosure**. |
| "Move to a later day" shows where the workout went, with **Undo**. | **Feedback**, **user control and freedom**. |
| "I'll do it!" is renamed **"See my progress"**. | **Consistency** (Nielsen #4): the button says where it goes. |

### Step 3: My progress
| Change | Principle |
|---|---|
| A **progress ring** (e.g. "1/3"), plus a list with check marks. | **Visibility of system status**. **Pre-attentive processing**: a filled ring is understood at a glance. |
| **Finishing the week** turns the card green with "You did it!", and the toast says "Week complete!". | **Peak-end rule**: people remember an experience by its best moment and its end, so the end is made a positive peak. |
| Past workouts that weren't done say **"Still open"**, not "Coming up". | **Match with the real world**. Honest and non-judgmental, so it doesn't add guilt. |

### Chunking (Miller's law)
Information is grouped into small chunks, which keeps working memory free:
- 7 days
- 3 commitment types
- 3 steps
- 1 next workout

---

## 3. Testing the redesign

1. Run the same tasks with new participants on **v2.0**.
2. Open **Survey results** and switch **Prototype version** between `v1.2` and `v2.0`. Higher SEQ ease scores on v2.0 mean the redesign helped. Pay attention to *Add a commitment* and *Find time for me*.
3. Download the CSV for the report. Each row includes `prototype_version`.

---

## v2.1: colour update

| Change | Principle |
|---|---|
| A **second colour, teal**, used only for workouts and progress (Next up card, workout blocks, progress bar and ring, selected tab). In v2.3 teal also became the colour of the main buttons and logo, so the whole app uses one calm colour (brown, then coral, were tried and dropped). | **Consistency** (Nielsen #4): the same colour for every action and every bit of progress. **Aesthetic and minimalist design** (Nielsen #8): one accent colour only. |
| **Soft cards** (light shadow, thin border) on a warm off-white page, instead of heavy black outlines. | **Visual hierarchy**: less visual noise, so the important parts stand out. |
| Text on both colours passes WCAG AA contrast (teal 5.5:1, one colour, on a cool off-white background). | **Accessibility**. |
| The SEQ rating buttons stay **neutral** (no red-to-green colours). | Avoids **survey bias**: colouring the scale would nudge answers. |
