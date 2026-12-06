/**
 * The app's one language. Every page is in English for now (the app has no language switch yet), so the workout and the
 * Coach are too, and one build never mixes the two. Every word has its Danish beside it (BRIEF: both languages for every
 * string); when the app gets its switch, this is the one place that reads it.
 */
export type Lang = 'en' | 'da';
export const APP_LANG: Lang = 'en';
