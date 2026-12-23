import { describe, expect, it } from 'bun:test';
import { balancedBlockPlan } from './balanced-diagnostic';

describe('R04 balanced diagnostic block plan', () => {
  it('counterbalances one ABBA round and one BAAB round', () => {
    expect(balancedBlockPlan(1)).toEqual([
      'before',
      'after',
      'after',
      'before',
    ]);
    expect(balancedBlockPlan(2)).toEqual([
      'before',
      'after',
      'after',
      'before',
      'after',
      'before',
      'before',
      'after',
    ]);
  });

  it('rejects non-positive or out-of-range round counts', () => {
    expect(() => balancedBlockPlan(0)).toThrow();
    expect(() => balancedBlockPlan(9)).toThrow();
    expect(() => balancedBlockPlan(1.5)).toThrow();
  });
});
