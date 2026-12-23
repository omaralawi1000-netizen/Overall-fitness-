/**
 * How the home's line is laid out (docs/DESIGN.md 9.2 and 9.5). story.ts writes one sentence per line and marks with
 * " | " where a long sentence breaks in two. At a large text size a line can need more than two lines, so the screen
 * tries these in order and takes the first that fits in two: the line as written; the same with each sentence flowing
 * instead of breaking at its " | "; then the same without its last sentence (each template puts the point first), and
 * so on down to the first sentence alone, which is kept whatever it takes.
 */
export function lineChoices(line: string): string[] {
  const sentences: string[][] = [];
  for (const part of line.split(' | ')) {
    // a part ends a sentence when it ends in . ? or ! ("kl." is Danish for "at", not an end)
    let cur = '';
    const ends: string[] = [];
    for (const word of part.split(' ')) {
      cur = cur ? `${cur} ${word}` : word;
      if (/[.?!]$/.test(word) && word !== 'kl.') { ends.push(cur); cur = ''; }
    }
    if (cur) ends.push(cur);
    // the first piece of this part continues the sentence the last part broke off
    const last = sentences[sentences.length - 1];
    ends.forEach((s, i) => {
      if (i === 0 && last && !/[.?!]$/.test(last[last.length - 1])) last.push(s);
      else sentences.push([s]);
    });
  }
  const out: string[] = [];
  for (let n = sentences.length; n >= 1; n--) {
    const s = sentences.slice(0, n);
    out.push(s.map((x) => x.join('\n')).join('\n'));
    out.push(s.map((x) => x.join(' ')).join('\n'));
  }
  return [...new Set(out)];
}
