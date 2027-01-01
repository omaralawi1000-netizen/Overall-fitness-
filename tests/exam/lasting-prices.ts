/**
 * For tests that only need some price: the table's numbers with a made-up end date that never comes. The real dates
 * still stop a paid exam run; they just cannot fail the tests, which the deploy runs first.
 */
import { PRICES } from '../../exam/providers';

for (const model of Object.keys(PRICES)) PRICES[model] = { ...PRICES[model], until: '9999-12-31' };
