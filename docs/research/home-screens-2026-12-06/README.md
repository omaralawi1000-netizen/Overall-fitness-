# The home on 6 Dec 2026, about 17:00 (for the design reviews)

Screenshots of the React Native home from branch `claude/project-thread-9ui1hs` (commit after 1b2ba85, with the whiter
glass), taken on an Android emulator (1080 × 2400, Pixel 7 size) with Omar's Places wallpaper live, because his phone was
in use. Not his phone: blur, smoothness and touch feel still need his phone. The numbers are the example ones (no backup
loaded on the emulator), so the brief says "Example · 15:30" while the wallpaper shows another hour. Day and night were
set through the Places page's own test hook (`window.__set`, place and hour); the field shots are the real time.

| File | What it shows |
|---|---|
| `01-day-first-view.jpg` | Alpine lake at 13:00. The first view: the brief on the sky, the next thing to do, the tab bar. |
| `02-day-four-widgets.jpg` | Scrolled: the four widgets (food, training, water, body) and Health. White frost. |
| `03-day-clean-card.jpg` | Scrolled, the clean version: one card for today (the switch behind a held finger on the brief). |
| `04-night-first-view.jpg` | Alpine lake at 22:30. |
| `05-night-four-widgets.jpg` | Scrolled at night: smoked glass, white text. |
| `06-night-clean-card.jpg` | The clean card at night. |
| `07-field-afternoon-first-view.jpg` | Barley field at 16:54, real time, with the new glass. |
| `08-field-afternoon-four-widgets.jpg` | The same, scrolled. |
| `09-field-afternoon-old-glass.jpg` | Before: the field at 16:38 with the previous glass (white 56 %), the next card gone beige (184, 172, 166 against the tab bar's 220, 219, 224). Now 199, 198, 201. |
| `10-under-the-clock.jpg` | A defect still open in these shots: widgets scrolled up under the clock aren't faded enough. Fixed in the next build (a taller, stronger fade). |

Also visible and not the home's to fix: the app's tab bar stays light at night while the home's glass is smoked
(the tab bar belongs to the app's shell).
