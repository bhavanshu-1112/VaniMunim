import { DomainError } from '../../domain/index.js';
import { assertWithinSpendBudget } from '../spendGuard.js';

describe('Spend guard unit checks', () => {
  it('allows sessions strictly below spend and daily minute caps', () => {
    expect(() =>
      assertWithinSpendBudget({
        spendCapUsd: 15,
        dailyMinutesCap: 60,
        totalSpendUsd: 2.5,
        dailyLiveMinutes: 12,
      }),
    ).not.toThrow();
  });

  it('rejects live session with SPEND_CAP_REACHED when USD cap hit', () => {
    try {
      assertWithinSpendBudget({
        spendCapUsd: 15,
        dailyMinutesCap: 60,
        totalSpendUsd: 15.0,
        dailyLiveMinutes: 5,
      });
      throw new Error('Expected SPEND_CAP_REACHED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('SPEND_CAP_REACHED');
    }
  });

  it('rejects live session with SPEND_CAP_REACHED when daily minutes cap hit', () => {
    try {
      assertWithinSpendBudget({
        spendCapUsd: 15,
        dailyMinutesCap: 60,
        totalSpendUsd: 1.0,
        dailyLiveMinutes: 60,
      });
      throw new Error('Expected SPEND_CAP_REACHED');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('SPEND_CAP_REACHED');
    }
  });
});
