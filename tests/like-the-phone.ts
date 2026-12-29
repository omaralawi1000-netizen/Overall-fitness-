// What the phone's JavaScript (Hermes) does differently from the computer's, so a test here fails where Aven would there.
// Its `matchAll` gives matches without `groups`: "remind me at 22.00" closed the app on GitHub's phone (29 Dec), all green here.
const every = String.prototype.matchAll;
String.prototype.matchAll = function (this: string, re: RegExp) {
  return (function* (all) { for (const m of all) { m.groups = undefined; yield m; } return undefined; })(every.call(this, re)) as ReturnType<typeof every>;
};
