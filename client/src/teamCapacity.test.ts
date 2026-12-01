import { describe, expect, test } from 'vitest';
import { computeTeamCapacityTotals } from './teamCapacity.js';
import type { CapacityConfig } from './types.js';

describe('computeTeamCapacityTotals', () => {
  const config: CapacityConfig = {
    hoursPerDay: 6.5,
    hoursPerPointCoding: 4.5,
    hoursPerPointTest: 1.98,
    incidentsPercent: 0,
    reworkPercent: 1,
    codingMembers: ['Murilo'],
    testingMembers: [],
  };

  test('matches the real-spreadsheet chain for a coding-only allocation', () => {
    const coding = [{ name: 'Murilo', days: Array(18).fill(true) }];
    const result = computeTeamCapacityTotals(config, coding, []);
    expect(result.coding.hours).toBeCloseTo(117, 6);
    expect(result.coding.availableHours).toBeCloseTo(106.03125, 6);
    expect(result.coding.adjustedPoints).toBeCloseTo(23.5625, 6);
  });

  test('with no testing team configured, the total is just the coding points', () => {
    const coding = [{ name: 'Murilo', days: Array(18).fill(true) }];
    const result = computeTeamCapacityTotals(config, coding, []);
    expect(result.testPointsConverted).toBe(0);
    expect(result.totalPoints).toBeCloseTo(result.coding.adjustedPoints, 6);
  });

  test('recalculates live when a day is toggled off', () => {
    const fullWeek = [{ name: 'Murilo', days: Array(18).fill(true) }];
    const oneDayOff = [{ name: 'Murilo', days: [false, ...Array(17).fill(true)] }];
    const full = computeTeamCapacityTotals(config, fullWeek, []);
    const reduced = computeTeamCapacityTotals(config, oneDayOff, []);
    expect(reduced.coding.daysAllocated).toBe(full.coding.daysAllocated - 1);
    expect(reduced.totalPoints).toBeLessThan(full.totalPoints);
  });
});
