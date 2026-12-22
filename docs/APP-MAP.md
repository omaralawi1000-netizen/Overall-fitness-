# How Aven fits together

Every screen, what it is for, and how you move between them. Structure only: it says nothing about the look.
Made 22 Dec 2026 after Omar asked: "how is the app going to be structured, organized, and everything like that? ... Have you made a plan for that?"

- Tap-through version (grey on purpose, private to Omar): https://claude.ai/artifact/WsYLa6PDChW9XkD8eM4nK9
- Its files: shared folder `aven2/app-map-2026-12-22/page/` (`screens.js` is the data, with what each screen shows, what leaves by itself, what an empty one says, and the Coach's part).
- Status: proposed by Claude. Omar has not reviewed it yet.

## How you move

- **Four tabs**: Home, Train, Food, Health. The Coach button sits beside them. "You" is top right on every tab.
- **Pages** slide over a tab. **Sheets** are for quick things and close themselves, with Undo. **The workout** covers the whole app.
- **One pill at the bottom**, never two: the next thing to do. A running workout takes it on every screen.
- **Swiping sideways on Home** moves through the day, never between tabs.

## The workout's ways in and out

- In: Start on Home, in Train or on a routine (straight in, no stop on the way), the lock screen, the running pill, and opening Aven mid-workout, which opens the workout (the test build opens Home with a small bar; change that).
- Out: pull down and it becomes the pill everywhere. Finish (after the last set, or Finish early on the set screen) goes to the summary, and from there Home flies to the next place.
- On the lock screen, "Skip rest" only ends the rest. Only "Set done" records a set.
- Wrestling has its own running screen: a clock, rounds, End. What the watch recorded and what was typed become one practice.

## Rules that hold it together

- **Everything lives in one place.** Strength in Train, weight in Health, targets in You. Other screens link there. "Your week in review" (in You, offered on Home on Sundays) is the only page where it all meets. There is no separate Progress page: between sets you want that lift's history, not a dashboard. GPT chose the same.
- **Planning, logging and fixing never look the same.** The button says which: Save the plan, Log it, Save the change. A shared picker names its task ("Add to Pull", "Replace the row", "Add to the recipe").
- **A reminder can expire, a record can't.** Home stops asking about lunch or Friday's Push, but either can still be added a week later from Food or All sessions.
- **Not logged is unknown**, never "didn't eat" or zero. No night from the watch, no score.
- **A missed session shows in Train only**, as one row.
- **Nothing is asked on day one that can wait.** The watch is asked for in Health, notifications at the first workout.
- **It works without a watch, internet or AI.** Only the Coach's own answers and food photos wait.

## The Coach: open on purpose

Omar, 22 Dec 2026 (00:57 his time): "The coach, I want to wait for the coach because I want to have something special for the coach. The coach is the overall app. You get what I mean? It's everywhere because it's so knowledge based, and that's why I this is a like this is a like health app, but also like s so AI focused because you know what I'm trying to do with that coach itself, how it's going to be."

So the Coach is not one more screen on this map. For every screen, `screens.js` lists what it could know, say and do there. Its form, look and place wait for him. Don't design it until he says so.

## Every screen (56)

### Home: What matters right now?
- **Home** (tab). One look tells you what matters now, and one button does it. Swipe sideways to look back or ahead through the day.

### Train: What am I training, and am I getting stronger?
- **Train** (tab). Today’s session first. Your week, your routines and your strength underneath, on one page with no tabs inside the tab.
- **Your week** (page). Which day is what: lifting, wrestling, rest. Hold a day and drag it to move it.
- **Plan a day** (sheet). What, when, and does it repeat. Your own routines and sports are the choices. This only plans, it never logs.
- **Missed session** (sheet). One missed session, three honest answers.
- **Log an earlier session** (page). You trained but didn’t tick. Pick the day and routine, your last weights are filled in, change what was different.
- **One exercise in a routine** (sheet). The plan for this lift: sets, reps, starting weight, rest. Its history is one tap further.
- **A routine** (page). What’s in it. Tap a lift to change its sets, reps and weight. No separate edit screen.
- **All exercises** (page). Find any exercise by name or muscle, or make your own.
- **An exercise** (page). Everything about one lift: is it going up, what’s your best, how to do it.
- **How to do it** (sheet). The movement, three cues, the muscles.
- **All sessions** (page). Everything you’ve trained, newest first. Lifting, wrestling and runs in one list.
- **A practice or run** (page). One wrestling practice, run or match. From the watch, by hand, or both joined into one.
- **Log a practice or run** (sheet). Wrestling, a run, football, anything. Three taps.
- **A finished workout** (page). Look back, fix a wrong set, do it again.

### The workout: What do I lift next?
- **The set** (full screen). The exercise, the weight, the reps, and Done. Nothing else fights for your eyes.
- **The rest** (full screen). The countdown, and what comes next. Goes on by itself.
- **Change weight or reps** (sheet). Big number, plus and minus, or type it. Shows which plates to load.
- **All exercises** (page). The whole workout as a list: every set, add, move, jump ahead.
- **This exercise** (sheet). Everything you’d want to change about one exercise, in one place.
- **Pick an exercise** (sheet). One picker for the whole app. The button says what your tap will do: add to Pull, add to this workout, or replace the row.
- **Wrestling, running now** (full screen). Practice has no sets. So: a clock, a round button, and End.
- **Finished** (full screen). One true headline, then what you did. Then it flies you to the next place on Home.

### Food: What have I eaten, and what is left?
- **Food** (tab). What’s left today, then the day meal by meal. Swipe the date for other days.
- **Add food** (sheet). What you usually eat right now is already on top. One tap logs it. Making a recipe, the same list adds to the recipe instead.
- **How much** (sheet). Your last amount is filled in. Change it or just log.
- **Scan** (sheet). Point at the barcode. Works without internet for Danish products.
- **Photo of a plate** (sheet). A guess from a picture, always shown as a guess you can change.
- **Just numbers** (sheet). You know the calories and nothing else. Fine.
- **A meal you haven’t logged** (sheet). The truth in one tap: the usual, something else, skipped, or not sure.
- **A logged meal** (sheet). What was in it, one row per food. Change one thing without touching the rest.
- **Food this week** (page). Seven days against your goal. Days you didn’t log are gaps, not zeros.
- **Your foods and recipes** (page). Your own foods, saved meals and recipes. From Add food a tap eats it. From the Food page a tap edits it.
- **Make a food or recipe** (sheet). Name, numbers from the pack, done. A recipe is a list of foods.

### Health: How is my body doing?
- **Health** (tab). How rested you are, what that means for today, then sleep, heart, movement and weight.
- **How rested you are** (page). What the number is made of, so you can trust it or disagree.
- **Sleep** (page). Last night, your normal, and your bedtime.
- **Heart** (page). Resting heart rate and how it’s moving.
- **Steps and movement** (page). Steps, distance, calories burned.
- **Weight and body** (page). The trend, not today’s jump. Measurements and photos live here too.
- **Add weight** (sheet). Last weight filled in. Nudge and save.
- **Progress photos** (page). Two photos side by side. They never leave the phone.
- **Your watch** (sheet). Before: one sentence why, then Android asks. After: is it sending, and what to do if it isn’t.

### You: Where am I going, and how is the app set up?
- **You** (page). The long view: your goals, your weeks, and the few settings. The round button at the top right of every tab.
- **Goals and targets** (page). A number, a date, and whether you’re on pace. Daily calories and protein come from here.
- **Your week in review** (page). Training, food, sleep and weight on one page. The only place they all meet. Home offers it on Sundays.
- **Things you’ve told it** (page). What the Coach remembers, in plain sentences. Change or delete any of it.
- **Settings** (page). Few, on one page.
- **Your data and backup** (page). Is it safe, and how do I get it back.

### First day: Who are you, and what do you want?
- **Hello** (full screen). Name, and what you want. Two questions, not a form.
- **Your days** (full screen). Which days, which sport, where you train.
- **Your first week** (full screen). Here’s a week. Change it or go.

### Outside the app: Can I do it without opening Aven?
- **Lock screen, resting** (outside the app). The rest counts down on the locked phone. Tick the set without unlocking.
- **On your wrist** (outside the app). Rest, Done, and change the weight. The phone stays in charge.
- **A message from Aven** (outside the app). Rare. Tapping it lands on the thing it’s about, not on Home.
- **On your phone’s home screen** (outside the app). Today’s number and one button.

## Honest score

Claude 7.5. GPT (`gpt-6.2-astra`, high) 7.4 in all three rounds, with five new faults each time; all 15 are fixed, the last five after its final score, so they are unscored. GPT's answers: shared folder `aven2/app-map-2026-12-22/r1.txt` to `r3.txt`.
Biggest weakness: the Coach is the heart of the app and isn't designed, so parts of this can move when it is. Nobody has lived with it on a phone, and Health has never run on real watch data.
