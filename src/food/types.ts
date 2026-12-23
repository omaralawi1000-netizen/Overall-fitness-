/**
 * A food in the library: what you can search for and log. A logged food is a separate thing (the engine's `food` record,
 * docs/engine/DATA-MODEL.md), which copies the numbers in at the moment you log it.
 * Nutrients are per 100 g (or per 100 ml when `basis` is ml). A missing nutrient is unknown, never 0.
 */
import type { Nutrients } from '../engine/model';

/** official = DTU's Danish food database; product = a packaged product (Open Food Facts); approx = old Aven's typed-in
 * typical values; own = one you added; recipe = a dish you cook (src/food/items.ts). */
export type FoodSource = 'official' | 'product' | 'approx' | 'own' | 'recipe';

export interface FoodPortion {
  id: string;
  /** English label, e.g. "1 slice ~40 g" */
  label: string;
  /** Danish label, when it differs */
  labelDa?: string;
  /** size in the food's basis (g or ml) */
  amount: number;
  /** true = from the pack or entered by you; false = a typical size */
  verified: boolean;
}

export interface Food {
  /** "dtu:1663", "off:5701234567890", "ref:skyr-plain" */
  id: string;
  /** Danish name when there is one */
  name: string;
  nameEn?: string;
  brand?: string;
  barcode?: string;
  source: FoodSource;
  /** DTU's food group (Danish), when known */
  group?: string;
  basis: 'g' | 'ml';
  per100: Nutrients;
  portions: FoodPortion[];
  /** grams per millilitre, only when known or typical for the kind of food */
  density?: number;
  state?: 'raw' | 'cooked' | 'dry';
  /** its numbers are partly a guess (a recipe with a typical-size ingredient): every log of it is an estimate */
  estimated?: boolean;
  /** everyday words people use for it, in either language ("æg", "eggs") */
  words?: string[];
}
