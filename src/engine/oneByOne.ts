/**
 * Saves that wait for each other. A second one while the first is busy goes after it, unless it is the same one again (`what`):
 * then it was a second tap, and does nothing. (One flag for all of them threw away a night put in while a weight was still
 * being saved, 29 Dec.)
 */
export function oneByOne() {
  const busy = new Set<string>();
  let last: Promise<unknown> = Promise.resolve();
  return (what: string, job: () => Promise<void>) => {
    if (busy.has(what)) return;
    busy.add(what);
    last = last.then(job).catch(() => {}).then(() => { busy.delete(what); });
  };
}
