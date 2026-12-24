# Helping people remember to log

**On hold (24 Dec 2026, 22:12 Danish time). Nothing is built.** Omar wants to talk it through first: "we also have to use logic for this one. Like, we'll
figure that out later. We'll talk through, I think." Until then this is only what was found and what to ask.

## Why logging stopped in old Aven (Omar, 24 Dec)
- "I kind of forgot the app." Wants "some things to help me, get log my workouts, log my meals, so I don't forget. You know, try to encourage me in a very good way."
- Then the other half: "when I didn't work on it and didn't want to improve it any further, I didn't bother, going in and logging."

So a reminder alone won't fix it. Claude's reading, not his words: each one must save work (one tap logs it) or say something useful from the log.

## What exists already (the test app's branch, `claude/project-thread-jh9bwa`)
| Piece | Where | What it lacks for this |
|---|---|---|
| Reminder to train, at a time they name, with Aven closed | `src/engine/reminder.ts`, `Remind.kt` | comes before training; nothing asks afterwards |
| Usual meals (same food and time on 4 of 14 days), logged in one tap on Home | `src/home/usual.ts`, `press.ts` | only inside Aven |
| Saving a tap with Aven closed, brought into history later | the workout core (`Core.kt`, `Store.kt`) | only does workouts; the same way would carry a meal and its Undo |
| The watch's workouts | `Watch.kt`, `src/health/watch.ts` | read only while Aven is open. Strength training is thrown away on purpose, so today Aven can't know that he lifted without logging |
| Logging a workout afterwards with only a name and a length | `src/engine/logWorkout.ts` | nothing |

## How soon the watch's workout arrives
Not known, and it can't be promised.
- Watch to phone: Samsung says the timing "follows its own policy", to save battery. Phone to Health Connect: "as soon as data is created or changed"
  ([Samsung's FAQ](https://developer.samsung.com/health/health-connect-faq.html)). The one workout we have seen was there about 8 hours after it ended; the real delay
  is probably shorter (`docs/research/watch-data-2026-12-22.md`).
- Whether strength training comes through at all, and under which name, has never been seen on his phone.
- Aven closed: reading then needs Android 15 or newer and its own permission. The less an app is opened, the less Android lets it work: one hardly used gets about 10 minutes of
  background jobs in 24 hours and one alarm an hour ([Android](https://developer.android.com/topic/performance/power/power-details)). That is exactly the forgotten app. So don't
  lean on the hourly job; a few set times a day are safer (not tried).
- He doesn't wear the watch at wrestling.

So the watch can be a bonus. The plan ("Push was on for today") and the usual times have to carry it, or the question comes the next morning.
Cheap test: one strength workout recorded on the watch, then look in Health Connect every half hour.

## To talk through, the biggest first
1. **What makes opening Aven worth it when nobody is improving it?** Reminders only help if this has an answer.
2. **What does one tap save for a workout?** Claude leans to name, time and length, with the sets left unknown. Copying last time's sets would put numbers in the log nobody lifted.
3. **Ask after training without the watch's proof?** On planned days "Was it Push?" can be wrong when he skipped it, and can feel like being checked on.
4. **Wrestling:** a "Log 90 min" after practice on Mondays and Wednesdays may be the most useful one of all. Now or later?
5. **Which meals?** One tap only works for food he eats again and again, and only after about a week of logging. The first week needs something else.
6. **How much is too much?** Told to him, no answer yet: at most two a day, no guilt, no streaks. Does the reminder to train count as one?
7. **After quiet days:** how many, and when does it give up for good?
8. **When is one "ignored"?** On 23 Dec he said that not tapping doesn't mean it wasn't useful. Proposal: logged afterwards in any way counts as worked.
9. **On from the start for friends, or asked first?**
