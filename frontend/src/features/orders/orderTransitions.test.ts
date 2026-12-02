import { describe, expect, it } from 'vitest';
import { canChangeOrderStatus } from './orderTransitions';

describe('допустимые переходы статуса заказа (FR-20)', () => {
  it('разрешает переходы по процессу', () => {
    expect(canChangeOrderStatus('created', 'in_progress')).toBe(true);
    expect(canChangeOrderStatus('created', 'cancelled')).toBe(true);
    expect(canChangeOrderStatus('in_progress', 'completed')).toBe(true);
    expect(canChangeOrderStatus('in_progress', 'cancelled')).toBe(true);
  });

  it('не позволяет менять закрытые заказы и перескакивать статусы', () => {
    expect(canChangeOrderStatus('created', 'completed')).toBe(false);
    expect(canChangeOrderStatus('completed', 'in_progress')).toBe(false);
    expect(canChangeOrderStatus('cancelled', 'created')).toBe(false);
  });
});
