# What the Galaxy Watch Ultra can send to Aven (22 Dec 2026)

For the health section and the phone app. Three kinds of evidence, never mixed:
- **Proven**: seen in Omar's own data or on his own watch.
- **Documented**: Samsung or Google says so. Not seen here.
- **Unknown**: nobody has checked.

No health values in this file (the repo is public).

## The short answer
- Steps, distance, sleep with stages, blood oxygen, VO2 max, weight and workouts with heart rate reach the phone and can reach Aven.
- **Resting heart rate, heart rate variability (HRV), breathing rate, skin temperature and floors have never arrived**, and Google lists all five as not shared by Samsung Health.
- Nothing on this road is live. Live heart rate needs an Aven app on the watch, inside a workout that Aven started.

## The road
Watch → Samsung Health on the phone → Health Connect on the phone → Aven. Health Connect can only be read on the phone, not on the watch (Samsung's FAQ).

## The table
"Proven" comes from three backups of old Aven (Oct to Dec 2026), which read Health Connect on Omar's phone. The backups don't record which app wrote a number, so phone and watch can't be told apart.

| Data | Status | How fresh | Watch out for |
|---|---|---|---|
| Steps, distance per day | Proven | Same day | Phone and watch both count. Ask Health Connect for the daily total; adding up records counts twice |
| Sleep: start, end, deep, REM, light, awake | Proven | **Unknown whether last night is there in the morning** | Nights can be missing |
| Blood oxygen, night average | Proven | Comes with sleep | Only on nights with sleep |
| VO2 max | Proven | Not measured | Not every day |
| Workouts: type, start, length, average and highest heart rate | Proven | One was there about 8 hours after it ended; the real delay is probably shorter | Distance on most, calories on under half |
| Active calories per day | Proven, only since July 2026 | Same day | Not on Samsung's list, so the source is unknown |
| Total calories per day | Proven | Same day | Also there on days with no other data, so it looks like a filled-in resting estimate (our guess). Never show it as measured burn |
| Weight, body fat | Proven, rare | After a measurement | Only when somebody measures |
| Heart rate through the day | Documented; old Aven read it but never backed it up | Delayed: Samsung saves battery by sending it in batches | Never show as "now" |
| Strength workouts | Unknown | | Old Aven threw them away on import, so the backups can't tell |
| Wrestling | No such type in Health Connect | | Would arrive as martial arts or "other". Not tried |
| Blood pressure, blood sugar, food | Documented | After an entry | Needs a cuff, a meter or typing |
| **Resting heart rate, HRV, breathing rate, skin temperature, floors** | **Never arrived; documented as not shared** | | See the check below |
| Workout routes, lap splits, health alerts (ECG, irregular rhythm) | Documented as not shared | | |
| Sleep score, energy score | Not in Health Connect | | Only through Samsung's own kit |

**One doubt on "never arrived".** Old Aven asked for all five, but skipped a switched-off permission without saying so. Omar can settle HRV and resting heart rate in 20 seconds: phone Settings → Health Connect → Data and access. If neither is listed there, nothing has ever written them.

## When data moves
- The watch sends to Samsung Health when it reconnects, when Samsung Health is opened, or when its home screen is pulled down (Samsung blog). Samsung Health then passes changes to Health Connect right away (Samsung FAQ).
- Needed on the phone: Samsung Health → Settings → Health Connect with each type on, sync with the Samsung account on, and "Consent to the processing of health and wellness data" on (Google help).
- Aven reads 30 days back unless it has the history permission, and needs one more permission to read in the background (Google docs).

## What this means for the design
- A missing night is a normal day and needs its own good-looking state.
- Readiness can't rest on HRV or resting heart rate. A resting heart rate worked out from day heart rate must be called Aven's estimate.
- Every number shows how old it is. Only heart rate inside an Aven watch workout may look live.
- No floors, skin temperature or breathing rate on the first version.

## Two other roads
**An Aven app on the watch.** Proven on 9 Dec with a test app: live heart rate with the wrist down in the 5-second mode, usually about 2 seconds behind, 7 at worst. In the default mode nothing came with the wrist down, then a batch on wake. Aven must own the workout, not Samsung Health. Battery cost isn't measured. Documented on top: Samsung's Sensor SDK gives the time between heartbeats, so HRV could be worked out on the watch, plus skin temperature. Testing works in developer mode; a release needs Samsung's approval.

**Samsung Health Data SDK on the phone.** Documented: adds floors, skin temperature, sleep score, energy score and workout routes. Its list has no HRV, breathing rate or stress. Works on Omar's own phone in Samsung Health's developer mode, which Samsung says isn't for app users; a release needs Samsung's approval. This is the shortest road to the missing types that it covers.

## Reaching the watch from the PC
Looked several times in the night of 22 Dec: the watch didn't announce itself on the network, so nothing was read from it. No device was connected to, changed or installed on.

What was read on 9 Dec: Galaxy Watch Ultra 47 mm LTE (SM-L705F), Wear OS 6, One UI 8 Watch, Samsung Health 7.1.4, Health Services 0.99.6.

What Omar switches on, on the watch:
1. Wear it or put it on the charger, awake, on the same Wi-Fi as the PC (Settings → Connection → Wi-Fi).
2. Settings → Developer options. If it's missing: Settings → About watch → Software → tap "Software version" 5 times.
3. Turn on "ADB debugging", then "Wireless debugging", and choose "Always allow on this network".
4. Still in Developer options: turn on "Turn off automatic Wi-Fi", so the watch keeps its Wi-Fi. Switch it back afterwards, it costs battery.

The PC was paired on 9 Dec, so no code should be needed. If it is: Wireless debugging → "Pair new device" shows it.

## For whoever builds the watch sync: what a night has to save
Built since (24 Dec): the rules and what is saved are in `docs/health.md`, "What comes in from the watch".
- One record per sleep session, never a day's total. Old Aven kept a total with only the longest session's times, so a night in two pieces can't be told from a night and a nap.
- Two optional fields on each sleep record: `stageList` (the stages in order, each with `stage`, `at` in ms and `min`) and `avgHr`.
- `nightFromStages` (sleep.ts in the health folder) works out the minutes and stage totals from the stages. `asleepAverage` (heart.ts, same folder) works out the average heart rate.
- If the watch gives only a start and an end, leave the minutes out. Then the app knows it is time in bed, not measured sleep.

## Still to test
1. Is last night's sleep in Health Connect in the morning, without opening Samsung Health?
2. One strength and one wrestling session on the watch: what arrives, under which type, and when.
3. A log of when each type arrives, for a week, with the app that wrote it. This settles freshness for the whole table.
4. Battery cost of an hour of live heart rate.

## Sources (read 22 Dec 2026)
- Samsung, what Samsung Health shares: https://developer.samsung.com/health/blog/en/accessing-samsung-health-data-through-health-connect (Feb 2025) and https://developer.samsung.com/health/health-connect-faq.html
- Google Health help, the Galaxy Watch list of shared and not shared: https://support.google.com/googlehealth/answer/14236613?hl=en . Written for Google's own app, so it is strong evidence for Aven but not proof. Other language versions may differ.
- Android Authority, the same gaps in practice (15 Dec 2026): https://www.androidauthority.com/using-google-health-with-samsung-galaxy-watch-3742195/
- Samsung community, owners missing HRV, breathing rate and resting heart rate: https://us.community.samsung.com/t5/Galaxy-Watch/HRV-breathing-rate-and-resting-HR-won-t-write-to-the-health/td-p/3351258
- Samsung Health Data SDK: https://developer.samsung.com/health/data/overview.html , developer mode https://developer.samsung.com/health/data/guide/developer-mode.html , release approval https://developer.samsung.com/health/data/process.html
- Samsung Health Sensor SDK: https://developer.samsung.com/health/sensor/guide/data-specifications.html , connecting the watch https://developer.samsung.com/health/sensor/guide/connect-watch.html
- Health Connect: https://developer.android.com/health-and-fitness/health-connect/read-data and https://developer.android.com/health-and-fitness/health-connect/aggregate-data
- Health Services background data on the watch (arrives in batches): https://developer.android.com/health-and-fitness/health-services/monitor-background
