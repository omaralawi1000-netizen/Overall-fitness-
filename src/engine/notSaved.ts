// What Aven says when a change couldn't be saved. The reason is only named when it is known: until 24 Dec every failure
// was called a full phone, also a fault of Aven's own on a phone with 200 GB free (OnePlus).
import type { EngineError } from './plan';

export function notSaved(lang: 'en' | 'da', error: Pick<EngineError, 'code'> | undefined, label?: string): string {
  const da = lang === 'da';
  const what = label ? `${da ? 'Kunne ikke gemme' : "Couldn't save"}: ${label}.` : da ? 'Det kunne ikke gemmes.' : "That couldn't be saved.";
  const why = error?.code === 'full' ? (da ? ' Din telefon er fyldt op.' : ' Your phone is out of space.')
    : error?.code === 'readOnly' ? (da ? ' Opdater Aven først.' : ' Update Aven first.') : '';
  return what + why;
}

/** Only a phone that couldn't write can do better the second time; a change that was refused is refused again. */
export const canTryAgain = (error: Pick<EngineError, 'code'> | undefined): boolean => error?.code === 'full' || error?.code === 'storage';
