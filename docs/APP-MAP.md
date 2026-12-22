# How Aven fits together

Every screen, what it is for, and how you move between them. Structure only: it says nothing about the look.
Made 22 Dec 2026 after Omar asked: "how is the app going to be structured, organized, and everything like that? ... Have you made a plan for that?"

- Tap-through version (grey on purpose, private to Omar): https://claude.ai/artifact/WsYLa6PDChW9XkD8eM4nK9
- Its files: shared folder `aven2/app-map-2026-12-22/page/` (`screens.js` is the data, with what each screen shows, what leaves by itself, what an empty one says, and the Coach's part).
- Status: second version, proposed by Claude. Omar saw the first (56 screens, 7.5) and set the bar (22 Dec, 01:28 his time): "I want it to be at least a 9 out of 10. I don't get why you also have to use logic and make sense of it. You get what I mean? So it's good user experience. And it of course has to look very, very beautiful. no clutter, But still very good. You know what I mean? But it's still a very good app." He has not reviewed the second yet. The first is kept in `page-v1/`.

## How you move

- **Four tabs**: Home, Train, Food, Health. The Coach button sits beside them. "You" is top right on every tab.
- **Pages** slide over a tab. **Sheets** are for quick things and close themselves, with Undo. **The workout** covers the whole app.
- **One pill at the bottom**, never two. Its button does the next thing. Tapping its **name** opens something else to pick, everywhere except inside the workout. A running workout takes it on every screen ("Resume").
- **Swiping sideways on Home** moves through the day, never between tabs.

## The workout's ways in and out

- In: Start on Home, in Train or on a routine (straight in, no stop on the way), the lock screen, the running pill, and opening Aven mid-workout, which opens the workout (the test build opens Home with a small bar; change that).
- Out: pull down and it becomes the pill everywhere. Finish sits in the workout's header and goes to the summary, and from there Home flies to the next place. "Not finished yet" goes back in.
- **The set and the rest are one screen** that changes by itself. Only the lift, the number and Done (or Skip) are on it; the rest also has plus, minus and Undo. Tapping the number opens the pad. Tapping the lift's **name** opens one sheet: this lift first (its done sets to fix, the likeliest swap one tap away, its page with how to do it, note and history), then the others to jump to. Agreed with the workout design thread, 22 Dec.
- **Inside the workout the whole pill is Done or Skip**, so a tired thumb can't miss. Pulling down is a gesture (and Android's back), not a button.
- The lock screen and the watch show exactly the phone's state: the rest, or the set with Done. Skipping the rest never records a set.
- Wrestling has its own running screen: a clock, rounds, End. What the watch recorded and what was typed become one practice.

## Rules that hold it together

- **Everything lives in one place.** Strength in Train, weight in Health, targets in You. Other screens link there. "Your week in review" (in You, offered on Home on Sundays) is the only page where it all meets. There is no separate Progress page: between sets you want that lift's history, not a dashboard. GPT chose the same.
- **Every change says how far it goes**: this set, just today, only this Monday or every Monday. A short day never changes the routine. Doing Legs today says "Pull moves to Wednesday" before the tap.
- **Planning, logging and fixing never look the same.** A shared picker names its task ("Add to Pull", "Replace the row", "Add to the recipe").
- **A reminder can expire, a record can't.** Home stops asking about lunch or Friday's Push, but either can still be added a week later from Food or All sessions.
- **Not logged is unknown**, never "didn't eat" or zero. A day with a missing or unsure meal shows what is known and stays out of averages, until he says "that was everything". Logging an old workout shows last time's numbers but never saves them as done unless he says it was the same.
- **Each session is done on its own.** A morning run doesn't finish Pull.
- **Everything can be fixed or deleted later**: sets, sessions, meals, weigh-ins, sleep, recipes, watch matches.
- **No night from the watch, no score.**
- **A missed session shows in Train only**, as one row.
- **Nothing is asked on day one that can wait.** The watch is asked for in Health, notifications at the first workout. Day one is one question screen and a week.
- **It works without a watch, internet or AI.** Only the Coach's own answers and food photos wait.

## The Coach: open on purpose

Omar, 22 Dec 2026 (00:57 his time): "The coach, I want to wait for the coach because I want to have something special for the coach. The coach is the overall app. You get what I mean? It's everywhere because it's so knowledge based, and that's why I this is a like this is a like health app, but also like s so AI focused because you know what I'm trying to do with that coach itself, how it's going to be."

So the Coach is not one more screen on this map. For every screen, `screens.js` lists what it could know, say and do there. Its form, look and place wait for him. Don't design it until he says so.

## Every screen (36)

### Home: What matters right now?
- **Home** (tab). One sentence, one number, one button. Tap the button to do it, or its name to do something else.

### Train: What am I training, and am I getting stronger?
- **Train** (tab). Your week on top: tap any day, swipe for last week or next. Then your strength, your routines and what you’ve done.
- **A day** (sheet). Tap any day. Today: do something else, and see what it does to your week before you tap. Every list here holds the routines you made yourself. Ahead of you: what’s planned, and change it, once or every week. Behind you: what you did, and log it.
- **A routine** (page). What’s in it. Opened from today, changes are for today only. Opened from your routines, they’re for every time. The title says which.
- **An exercise** (page). One lift: how to do it, is it going up, what’s next. Also a tap away in the middle of a set.
- **Pick an exercise** (sheet). One list for the whole app. The top line says what a tap does: open it, add it, or swap to it.
- **A session** (page). One lifting session, practice or run, on any day. Tap anything to fix it. Logging an old one is the same page: from a planned day it knows the lifts, otherwise it first asks what you did. It never fills in numbers you didn’t say.
- **All sessions** (page). Everything you’ve trained, newest first. Lifting, wrestling and runs in one list.

### The workout: What do I lift next?
- **The workout** (full screen). One screen: the lift, the number, Done. It turns into your rest by itself. Everything else is behind the lift’s name.
- **Change the numbers** (sheet). The one place to change a lift’s numbers: this set, the plan, or an old session.
- **This lift and the rest** (sheet). Tap the lift’s name. This lift first: swap it, fix a set, see how to do it. The others are below, one tap to jump.
- **Finished** (full screen). One true headline. Then it flies you to the next place on Home.
- **Practice or run** (full screen). Wrestling has no sets. So: a clock, a round button, and End. A run shows time and distance instead.

### Food: What have I eaten, and what is left?
- **Food** (tab). What’s left, then the day meal by meal. Tap a meal to log it, or to fix it.
- **Add food** (sheet). What you usually eat at this hour is on top, one tap. Or type and pick from the matches, or point the camera. Typing works without AI.
- **Camera** (sheet). Point it at a barcode or a plate. It works out which. Barcodes work without internet.
- **How much** (sheet). Your last amount is filled in. Change it, or just log.
- **A logged meal** (sheet). What was in it. Tap one food to fix it.
- **New food or recipe** (sheet). Type what the pack says, or photograph the label. A barcode you just scanned is remembered with it.
- **Last 7 days** (page). Seven days against your goal. A day counts when its three meals are logged or skipped, or you said “that’s everything”. A meal you weren’t sure about leaves the day out. The rest are gaps, not zeros, and it says which.

### Health: How is my body doing?
- **Health** (tab). How rested you are and why, on one page. The button adds your weight, and goes once you’ve done it today.
- **Sleep** (page). Last night, and your normal. From the weekly review it opens on that week.
- **Heart or steps** (page). One number from your watch, your normal, and how it’s moving.
- **Weight and body** (page). The trend, not today’s jump. Waist and photos live here too, once you use them.
- **Add weight** (sheet). Last weight filled in. Nudge and save.
- **Your watch** (sheet). Off: one sentence why, then Android asks. On: what it last sent of each thing. Late and never are two different things: the second opens the watch app’s sharing setting.

### You: Where am I going, and how is the app set up?
- **You** (page). The long view: where you’re going, your week, and the few settings. Top right on every tab.
- **Goal or daily numbers** (sheet). A number and a date. Your daily protein and calories stand on their own: with a goal they’re worked out, without one you type them.
- **Your week in review** (page). Training, food, sleep and weight on one page. The only place they all meet. Home offers it on Sundays.
- **What it knows about you** (page). What you’ve told it, in plain sentences. Change or delete any of it.
- **Settings and backup** (page). Few, on one page. Is my data safe, and how do I get it back.

### First day: What do you want, and when can you train?
- **Hello** (full screen). What you want, and which days. One screen, a few taps, no typing.
- **Your first week** (full screen). Here’s a week. Change it or go.

### Outside the app: Can I do it without opening Aven?
- **Lock screen** (outside the app). Shows exactly what the workout shows. First the rest, then the set with Done, without unlocking.
- **On your wrist** (outside the app). Shows exactly what the phone shows: the rest, or the set with Done.
- **A message** (outside the app). Rare. It says one thing and can do it right there.

## Everyday things, in taps

- Log your usual lunch: 1
- Start today’s workout: 1
- Tick a set: 1
- Eat something else: 2 (was 3)
- Swap a taken machine: 2 (was 3)
- Do Legs today instead: 2 (was 5)
- Leave early: 2
- Add your weight: 3 (was 4)
- Log Friday’s session: 4
- Scan a yoghurt: 4

## Days walked (18)

A normal training day; You want Legs, not Pull; The machine is taken; Mid-workout, phone locked; A shake in the middle of a workout; Only 25 minutes; You ticked the wrong number; You have to leave early; A wrestling day; You ate something else; You forgot dinner yesterday; You trained but didn’t log it; Practice moves to Wednesdays; A run before Pull; A week with nothing logged; The watch is late; A friend’s first day; No internet, no AI. What each one broke is on the page.

## Honest score

Claude 8.5. Not the 9 he asked for.

GPT (`gpt-6.2-astra`, high), two ways:
- **Blind, old map against new, both orders, two rounds:** new 8.7, 8.7, 8.6, 8.6; old 8.0, 7.8, 7.9, 7.5. It picked the new one every time, for a tired lifter and for less clutter. A few small points from the last round were fixed after it, unscored. So was moving Swap off the set screen and behind the lift's name, which GPT had liked on the screen; it is still two taps for the likeliest swap.
- **Hunting only for the five worst faults:** 7.3 to 7.7 over eleven reads. It finds five more each time, and most were real, so nearly all were fixed (about 40). This number barely moves because the question asks for faults.

What holds it back from 9, in GPT's words and mine: whether a tired person finds the pill's name, and lands back on the right set, "cannot be settled on paper". The Coach isn't designed, and Health has never run on real watch data. Answers: shared folder `aven2/app-map-2026-12-22/` (`r4.txt` to `r11.txt`, `ab1.txt`, `ab2.txt`).
