/**
 * How the app itself works, for the Coach: read by topic when somebody asks ("how do I...", "can the app..."), so it
 * costs nothing on other messages. Whoever changes a screen's names or what it can do changes its line here.
 */

/** The pages a button in the talk can open (src/native/coach/pages.tsx goes there). */
export const PAGES = {
  home: ['Home', 'Hjem'], train: ['Train', 'Træning'], food: ['Food', 'Mad'], health: ['Health', 'Sundhed'], you: ['You', 'Dig'],
  week: ['Your week', 'Din uge'], routines: ['Your routines', 'Dine programmer'], log: ['Your log', 'Din log'], goals: ['Goals', 'Mål'],
  review: ['Weekly review', 'Ugens tilbageblik'], strength: ['Strength', 'Styrke'], settings: ['Settings', 'Indstillinger'], sleep: ['Sleep and recovery', 'Søvn og restitution'], workout: ['the workout', 'træningen'], add_food: ['Add food', 'Tilføj mad'],
} as const satisfies Record<string, readonly [string, string]>;
export type Page = keyof typeof PAGES;

const GUIDE: { page?: Page; about: string; words: RegExp; says: string }[] = [
  { page: 'train', about: 'doing a workout', words: /workout|start|set|tick|log a set|tr[æa]ning|sæt/iu, says: 'Train shows today\'s workout on top: open it and start, or start an empty one. In the workout each set has its weight and reps filled in from last time with a target; change them and tick the set, and its rest starts. The menu on an exercise swaps it, moves it, adds a set or takes it out. Finish or throw the workout away from its own menu.' },
  { page: 'train', about: 'the rest timer and the lock screen', words: /rest|timer|lock|notification|pause|lås/iu, says: 'A rest starts by itself when a set is ticked. It can be made longer, shorter or skipped, also on the lock screen, where Done logs the next set without unlocking. The usual length is Default rest in Settings; one exercise can have its own in its routine. A workout left alone says so after 2 and 5 minutes.' },
  { page: 'week', about: 'the week and breaks', words: /week|plan|day|move|skip|break|holiday|ill|uge|ferie|syg/iu, says: 'Train, Your week: move or skip a workout, add a sport or a second workout, give weekdays their workouts, train in turn without fixed days, or take a break when ill, away or injured. It also makes a starter plan from a few questions. The Coach can do all of this from words.' },
  { page: 'routines', about: 'routines', words: /routine|program|exercise|øvelse/iu, says: 'Train, Change your routines: make, copy, rename or delete a routine, and set its exercises, sets, reps, rest, warm-ups and notes. An exercise the app doesn\'t have can be made there too.' },
  { page: 'log', about: 'logging or fixing by hand, any day', words: /log|fix|wrong|yesterday|history|past|edit|delete|ret|slet|historik/iu, says: 'You, Your log: pick any day and log or fix a workout, sport, weight, water or measurements by hand. A finished workout opens from Train, History, and can be fixed or deleted there.' },
  { page: 'food', about: 'food', words: /food|eat|meal|calor|barcode|scan|recipe|mad|måltid|stregkode|opskrift/iu, says: 'Food shows the day: calories and protein against the targets, each meal, and earlier days. Add food searches the food list, scans a barcode, shows up to three whole meals they usually have there (a tap opens one with its foods and amounts ready to change; Log at the bottom logs it, and it says there why it is offered and can be stopped) and the foods used often, and holds saved meals, recipes and own foods. Tap a food to change its amount, meal or day. Telling the Coach is the fastest way: "500 g skyr and a banana".' },
  { page: 'goals', about: 'goals', words: /goal|target|mål/iu, says: 'You, Goals: a body weight, a lift or a number of sessions a week, with a date. It shows how it is going. Daily calories, protein and water targets are in Settings.' },
  { page: 'strength', about: 'strength and records', words: /strength|record|pr\b|best|stuck|styrke|rekord/iu, says: 'You, Strength: every lift, whether it goes up, stands still or down, its bests, and what it asks for next time.' },
  { page: 'review', about: 'the weekly review', words: /review|week.*went|tilbageblik/iu, says: 'You, Weekly review: the week in numbers, what stands out, and one or two things to pick for the next week.' },
  { page: 'sleep', about: 'sleep, steps and the watch', words: /sleep|steps|watch|heart|hrv|recover|health|søvn|skridt|ur\b|puls/iu, says: 'Health shows sleep, steps and resting heart rate, and Sleep and recovery goes deeper. They come from the watch by themselves through Health Connect (Android 14 or newer): open Health, Watch and tap Connect once. The watch\'s own app (Samsung Health, for one) has to share with Health Connect; workouts and a weigh-in come in too. A night can be told to the Coach.' },
  { page: 'settings', about: 'settings', words: /setting|unit|kg|lb|language|target|indstilling|sprog|enhed/iu, says: 'You, Settings: name, units, language (the screens are in English for now; the Coach answers in Danish or English), when a new day starts, first day of the week, default rest, body facts, daily targets and the reminder to train. The Coach can change them from words.' },
  { page: 'settings', about: 'the reminder to train', words: /remind|notif|forget|alarm|mind mig|påmind|glem/iu, says: 'Reminder to train, in Settings or by asking the Coach, is one time of day. On days with something planned the phone says it then, with Aven closed too: what it is and the first set. A sport with an earlier time of its own is said an hour before. Nothing comes on rest days, in a break, or once it is done.' },
  { about: 'reminders, alarms and the calendar', words: /remind|alarm|wake|calendar|event|appointment|mind mig|påmind|væk|kalender|aftale/iu, says: 'Asked for in the Coach\'s own words: "remind me to buy skyr at 5", "every Sunday evening", "after wrestling", "wake me at 7", "what have I got tomorrow", "put wrestling in my calendar on Friday". A reminder comes as a notification, with Aven closed too, and has Done and In an hour. An alarm goes into the phone\'s own clock and is turned off there. The calendar is the phone\'s own: Android asks once if Aven may use it. What Aven puts in has an Undo; something Aven didn\'t put there changes only after a tap on a button. When something is at the same time as training, the Coach suggests another time and moves nothing by itself.' },
  { page: 'you', about: 'data, backup and moving from the old app', words: /backup|data|export|import|phone|privacy|old app|kopi|gemt|telefon/iu, says: 'You, Your data: bring a backup in (also from the old Aven), save one out, and an automatic daily copy to a folder. Everything lives on this phone. The Coach sends what an answer needs to Anthropic, and a web search to Brave.' },
  { about: 'the Coach', words: /coach|you|ai|key|cost|dig|nøgle/iu, says: 'The Coach reads the log, the plan, goals and what it was told to remember, logs what it is told, changes the plan, and every change has an Undo under it. More gives a longer answer; the thumbs say if it was good. What it remembers is in the menu of the talk, and can be deleted there. It needs a key for Claude; without one it still logs plain sentences.' },
  { about: 'photos in the Coach', words: /photo|picture|camera|image|foto|billede|kamera/iu, says: 'The camera button beside the writing field takes a photo or picks one: a plate or bowl is logged as food with estimated amounts, a food label becomes an own food, a gym machine is named with how it is used, and a written program can be put into the plan. The photo goes to Anthropic with the message; the picture itself stays in the talk on this phone.' },
  { about: 'what the app can not do yet', words: /voice|speak|widget|share|friend|stemme/iu, says: 'Not there yet: talking to the Coach by voice (the keyboard\'s microphone works), home screen widgets, and sharing with friends.' },
];

/** What the app's own pages say about it: the parts that fit, or the list of them. */
export function guideFor(question: string): string {
  const hits = GUIDE.map((g) => ({ g, n: question.match(new RegExp(g.words.source, 'giu'))?.length ?? 0 })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 3).map((x) => x.g);
  return (hits.length ? hits : GUIDE).map((g) => `${g.about}${g.page ? ` (page ${g.page})` : ''}: ${g.says}`).join('\n');
}

/** The page a text means: its key, its name in either language, or a word of it. */
export function pageNamed(said: string): Page | undefined {
  const w = said.trim().toLowerCase().replace(/[\s-]+/gu, ' '), keys = Object.keys(PAGES) as Page[];
  return keys.find((k) => k.replace('_', ' ') === w || PAGES[k].some((n) => n.toLowerCase() === w)) ?? keys.find((k) => w && PAGES[k].some((n) => n.toLowerCase().split(' ').includes(w)));
}
