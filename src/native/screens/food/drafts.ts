// A recipe or a food of their own that isn't finished: kept as it is typed, so Back, a closed sheet or a stopped app doesn't throw
// it away (OnePlus, 29 Dec: three ingredients gone). On this phone only, beside the records: it isn't something they logged.
import { File, Paths } from 'expo-file-system';
import { noteProblem } from '../../data/problems';
import type { OwnDraft, RecipeDraft } from './Forms';

interface Drafts { recipe?: RecipeDraft; own?: OwnDraft }
const file = () => new File(Paths.document, 'food-drafts.json');
let kept: Drafts | undefined, later: ReturnType<typeof setTimeout> | undefined;

export function drafts(): Drafts {
  if (!kept) try { const f = file(); kept = f.exists ? (JSON.parse(f.textSync()) as Drafts) : {}; } catch { kept = {}; }
  return kept;
}
export function keep(d: Drafts) {
  kept = { ...drafts(), ...d };
  clearTimeout(later);
  later = setTimeout(() => { try { file().writeSync(JSON.stringify(kept)); } catch (why) { noteProblem('saving', why); } }, 300);
}
