import { describe, expect, it } from 'vitest';
import { lineChoices } from '../../src/home/lines';

describe("the home's line at large text sizes", () => {
  it('keeps the " | " break first, then lets the sentence flow, then drops the last sentence', () => {
    expect(lineChoices('Did you eat lunch? | Pull is at 15:20.')).toEqual(['Did you eat lunch?\nPull is at 15:20.', 'Did you eat lunch?']);
    expect(lineChoices('You had reps left | on rows last week.')).toEqual(['You had reps left\non rows last week.', 'You had reps left on rows last week.']);
    expect(lineChoices('Work in 20 min. Pull at 15:20.')).toEqual(['Work in 20 min.\nPull at 15:20.', 'Work in 20 min.']);
  });
  it('never cuts a sentence in half, and "kl." does not end one', () => {
    const c = lineChoices('Seng kl. 23:30. Arbejde kl. 07:00.');
    expect(c).toEqual(['Seng kl. 23:30.\nArbejde kl. 07:00.', 'Seng kl. 23:30.']);
    expect(lineChoices('Pull is in 3 hours. | Good time for lunch.')).toEqual(['Pull is in 3 hours.\nGood time for lunch.', 'Pull is in 3 hours.']);
  });
});
