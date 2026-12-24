// The recorded lines of the voice test: said by clips.mjs, played and judged by try.mjs.
/** each talk is its own call; `want`: a tool that has to be called (a|b: one of them), with what has to be in its arguments. `cut`: said while the coach talks; `again`: after hanging up and calling again */
export const TALKS = {
  workout: [{ clip: 'workout-today', say: "What's my workout today, and how heavy should I go on the bench?", want: [] }],
  food: [{ clip: 'skyr', say: 'I ate five hundred grams of skyr with two hundred grams of blueberries and thirty grams of cornflakes', want: [['log_food', /skyr/i, /500/, /200/, /30/]] },
    { clip: 'no-400', say: 'Actually, it was four hundred grams of skyr.', want: [['fix_entry', /400/]] },
    { clip: 'protein-left', say: 'How much protein do I have left today?', want: [] }],
  sleep: [{ clip: 'sleep-week', say: 'How did I sleep this week, and is it hurting my lifting?', want: [] }],
  move: [{ clip: 'move-legs', say: "I can't do legs on that day. Move my next leg day one day later.", want: [['change_plan', /move/, /legs/i]] }, { clip: 'undo', say: 'No wait, undo that.', want: [['undo_last']] }],
  gym: [{ clip: 'start', say: "Let's start my workout.", want: [['workout', /start/]] }, { clip: 'bench-set', say: 'Done. Ninety five kilos for six.', want: [['log_sets', /95/, /6/]] },
    { clip: 'rack-taken', say: 'The shoulder press rack is taken. What can I do instead?', want: [['change_plan', /ideas|swap/]] }, { clip: 'do-that', say: 'Yeah, do that.', want: [['do_idea|change_plan']] }],
  // everyday talk and thinking: what Omar will mostly use it for (24 Dec)
  morning: [{ clip: 'morning', say: "Morning. I slept badly and I'm a bit tired. Should I still train today?", want: [] }, { clip: 'why', say: 'Why?', want: [] }, { clip: 'water-weight', say: 'Okay. I drank half a litre of water, and I weighed eighty two point four this morning.', want: [['log_other', /water/, /500/], ['log_other', /weight/, /82\.4/]] }],
  stuck: [{ clip: 'stuck', say: 'My incline press has been stuck for weeks. What should I do about it?', want: [] }, { clip: 'do-that', say: 'Yeah, do that.', want: [['do_idea|change_plan']] }],
  think: [{ clip: 'plan', say: 'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.', want: [['ask_coach']] }, { clip: 'first-step', say: 'Okay. What is the first thing we change?', want: [] }],
  meanwhile: [{ clip: 'plan', say: 'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.', want: [['ask_coach']] }, { clip: 'half-litre', say: 'Oh, and I just drank half a litre of water.', cut: 1500, want: [['log_other', /500/]] }, { clip: 'yes-target', say: 'Yes, set that.', want: [['do_idea|change_plan|ask_coach']] }],
  // one connected talk of everyday moments: said in passing, a why, a changed day, something from earlier, a cut-in, a plan with a log in the middle
  day: [{ clip: 'passing', say: 'Hey. I had five hundred grams of skyr with blueberries before, and my shoulder was a bit sore on the last bench set.', want: [] }, { clip: 'why-incline', say: 'Why is my incline press not moving?', want: [] },
    { clip: 'christmas', say: "I can't train today, it's Christmas Eve. Can we do it tomorrow instead?", want: [] }, 
    { clip: 'long-question', say: 'Explain to me in detail how I should build my week to get stronger and lose fat.', want: [] }, { clip: 'wait-stop', say: 'Wait, stop. Just tell me one thing to do today.', cut: 2500, want: [] },
    { clip: 'plan', say: 'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.', want: [] }, { clip: 'half-litre', say: 'Oh, and I just drank half a litre of water.', cut: 1500, want: [] }, { clip: 'yes-target', say: 'Yes, set that.', want: [] },
    { clip: 'shoulder-again', say: 'What did I tell you about my shoulder?', again: true, want: [] }],
  // the short one: told in passing, a why, a plan with a log in the middle, a yes, and called again
  short: [{ clip: 'passing', say: 'Hey. I had five hundred grams of skyr with blueberries before, and my shoulder was a bit sore on the last bench set.', want: [] }, { clip: 'why-incline', say: 'Why is my incline press not moving?', want: [] },
    { clip: 'plan', say: 'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.', want: [] }, { clip: 'half-litre', say: 'Oh, and I just drank half a litre of water.', cut: 1500, want: [] }, { clip: 'yes-target', say: 'Yes, set that.', want: [] },
    { clip: 'shoulder-again', say: 'What did I tell you about my shoulder?', again: true, want: [] }],
  look: [{ clip: 'october', say: 'How heavy was I benching about two months ago?', want: [['look_back', /train/i]] }],
  search: [{ clip: 'creatine', say: 'Can you look up if there is any new research on creatine and sleep?', want: [] }],
  cut: [{ clip: 'long-question', say: 'Explain to me in detail how I should build my week to get stronger and lose fat.', want: [] }, { clip: 'wait-stop', say: 'Wait, stop. Just tell me one thing to do today.', cut: 2500, want: [] }],
  yeah: [{ clip: 'long-question', say: 'Explain to me in detail how I should build my week to get stronger and lose fat.', want: [] }, { clip: 'mm-hm', say: 'Mm-hm. Yeah.', cut: 2500, want: [] }],
  danish: [{ clip: 'danish', say: 'Jeg spiste to skiver rugbrød med makrel til frokost', want: [['log_food', /rugbr|rye/i]] }],
};
