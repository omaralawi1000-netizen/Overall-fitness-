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
| `10-under-the-clock.jpg` | Widgets scrolled up under the clock, after the fix (a taller, stronger fade; before, the next card's text showed behind the clock). Later build: the four widgets at 13:00 with example numbers for 20:15. |
| `11-field-evening-first-view.jpg` | Later build (clean card the default, the assembler's tab bar merged in): the barley field at 17:31, real time. Smoked glass, and the tab bar now follows it. |
| `12-field-evening-clean-card.jpg` | The same, scrolled: the clean card, which is now what the home opens with. |

In shots 01 to 09 the app's tab bar stays light at night while the home's glass is smoked; the shell fixed that
(`setHomeGlass`, merged in for 11 and 12).
