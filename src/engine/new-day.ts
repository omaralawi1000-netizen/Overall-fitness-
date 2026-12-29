/**
 * Tells when the day changes while the app stays open. Nothing is saved at midnight, so nothing else would tell a page that
 * what it calls today is yesterday now. `day` names the day as the pages see it (their time zone and start of the day with
 * it). Gives back a look at any moment: for when the app comes to the front, since a phone stops its timers behind it.
 */
export function onNewDay(day: () => string, changed: () => void): () => void {
  let was = day();
  const look = () => { const is = day(); if (is !== was) { was = is; changed(); } };
  setInterval(look, 30_000);
  return look;
}
