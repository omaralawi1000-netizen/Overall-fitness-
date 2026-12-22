import type { Training } from './read';
export interface Planned { planned: number; done: number; toDo: number; notLogged: string[]; paused: boolean }
export function planned(_t: Training, _from: string): Planned | null { return null; }
