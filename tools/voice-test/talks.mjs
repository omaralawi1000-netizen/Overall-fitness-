// The recorded lines of the voice test: said by clips.mjs, played and judged by try.mjs.
/** each talk is its own call; `want`: a tool that has to be called, with what has to be in its arguments. `cut`: said while the coach talks */
export const TALKS = {
  workout: [{ clip: 'workout-today', say: "What's my workout today, and how heavy should I go on the bench?", want: [] }],
  food: [{ clip: 'skyr', say: 'I ate five hundred grams of skyr with two hundred grams of blueberries and thirty grams of cornflakes', want: [['log_food', /skyr/i, /500/, /200/, /30/]] },
    { clip: 'no-400', say: 'Actually, it was four hundred grams of skyr.', want: [['fix_entry', /400/]] },
    { clip: 'protein-left', say: 'How much protein do I have left today?', want: [] }],
  sleep: [{ clip: 'sleep-week', say: 'How did I sleep this week, and is it hurting my lifting?', want: [] }],
  move: [{ clip: 'move-legs', say: "I can't do legs on that day. Move my next leg day one day later.", want: [['change_plan', /move/, /legs/i]] }, { clip: 'undo', say: 'No wait, undo that.', want: [['undo_last']] }],
  gym: [{ clip: 'start', say: "Let's start my workout.", want: [['workout', /start/]] }, { clip: 'bench-set', say: 'Done. Ninety five kilos for six.', want: [['log_sets', /95/, /6/]] },
    { clip: 'rack-taken', say: 'The shoulder press rack is taken. What can I do instead?', want: [['change_plan', /ideas|swap/]] }, { clip: 'do-that', say: 'Yeah, do that.', want: [['change_plan', /swap/, /yes/]] }],
  look: [{ clip: 'october', say: 'How heavy was I benching about two months ago?', want: [['look_back', /train/i]] }],
  search: [{ clip: 'creatine', say: 'Can you look up if there is any new research on creatine and sleep?', want: [] }],
  cut: [{ clip: 'long-question', say: 'Explain to me in detail how I should build my week to get stronger and lose fat.', want: [] }, { clip: 'wait-stop', say: 'Wait, stop. Just tell me one thing to do today.', cut: 2500, want: [] }],
  yeah: [{ clip: 'long-question', say: 'Explain to me in detail how I should build my week to get stronger and lose fat.', want: [] }, { clip: 'mm-hm', say: 'Mm-hm. Yeah.', cut: 2500, want: [] }],
  danish: [{ clip: 'danish', say: 'Jeg spiste to skiver rugbrød med makrel til frokost', want: [['log_food', /rugbr|rye/i]] }],
};
