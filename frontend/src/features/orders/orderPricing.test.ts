import { describe, expect, it } from 'vitest';
import { calculateOrderPricing } from './orderPricing';

const totals = { worksTotal: 2500, partsTotal: 800, preliminaryTotal: 2500, actualTotal: 3300 };

describe('server order pricing', () => {
  it('passes through all server totals even when no work is displayed', () => {
    expect(calculateOrderPricing({ ...totals, works: [] })).toEqual({
      ...totals,
      baseServicePrice: 0,
    });
  });
});
