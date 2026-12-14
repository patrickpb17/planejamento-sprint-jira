import { describe, expect, test } from 'vitest';
import { computeTeamCapacity, type CapacityMember, type TeamCapacityConfig } from './teamCapacity.js';

function member(name: string, days: boolean[]): CapacityMember {
  return { name, days };
}

describe('computeTeamCapacity', () => {
  // Valores conferidos contra a planilha real "Cálculo de tempo nas Sprints - CONTRATOS",
  // aba "S02 2026 Extensões": 18 dias de codificação alocados, nenhum de teste.
  const config: TeamCapacityConfig = {
    hoursPerDay: 6.5,
    hoursPerPointCoding: 4.5,
    hoursPerPointTest: 1.98,
    incidentsPercent: 0,
    reworkPercent: 1,
  };
  const coding = [member('Murilo', Array(18).fill(true))];
  const testing: CapacityMember[] = [];

  test('matches the hours/points chain from the real spreadsheet for the coding role', () => {
    const result = computeTeamCapacity(config, coding, testing);
    expect(result.coding.daysAllocated).toBe(18);
    expect(result.coding.hours).toBeCloseTo(117, 6);
    expect(result.coding.planningHours).toBeCloseTo(5.85, 6);
    expect(result.coding.reviewHours).toBeCloseTo(2.925, 6);
    expect(result.coding.retroHours).toBeCloseTo(2.19375, 6);
    expect(result.coding.availableHours).toBeCloseTo(106.03125, 6);
    expect(result.coding.points).toBeCloseTo(23.5625, 6);
    expect(result.coding.adjustedPoints).toBeCloseTo(23.5625, 6);
  });

  test('a role with nobody allocated has zero hours and zero points', () => {
    const result = computeTeamCapacity(config, coding, testing);
    expect(result.testing.daysAllocated).toBe(0);
    expect(result.testing.hours).toBe(0);
    expect(result.testing.availableHours).toBe(0);
    expect(result.testing.adjustedPoints).toBe(0);
  });

  test('with no testing team configured at all, the total is just the coding points — no penalty invented', () => {
    // Um time que não separa testadores não deveria ser punido como se tivesse "falta de
    // capacidade de teste": essa comparação só faz sentido quando o time de teste existe.
    const result = computeTeamCapacity(config, coding, testing);
    expect(result.testHoursSurplus).toBe(0);
    expect(result.testPointsConverted).toBe(0);
    expect(result.totalPoints).toBeCloseTo(result.coding.adjustedPoints, 6);
  });

  test('a testing team short of coding capacity shows up in testHoursSurplus, but no longer affects totalPoints', () => {
    // O %Testes agora desconta dias finais da Codificação (ver buildRoster.test.ts), não converte
    // mais a folga/falta de teste em pontos extras — totalPoints é sempre só os pontos da
    // Codificação, qualquer que seja o desbalanço com o time de Teste.
    const shortTesting = [member('Tester', Array(5).fill(true))]; // bem menos dias que os 18 da codificação
    const result = computeTeamCapacity(config, coding, shortTesting);
    expect(result.testHoursSurplus).toBeCloseTo((result.testing.adjustedPoints - result.coding.adjustedPoints) * config.hoursPerPointTest, 6);
    expect(result.testPointsConverted).toBe(0);
    expect(result.totalPoints).toBeCloseTo(result.coding.adjustedPoints, 6);
  });

  test('testPointsConverted is always 0 now — kept only for compatibility with old saved history entries', () => {
    const balancedConfig: TeamCapacityConfig = { ...config, hoursPerPointTest: config.hoursPerPointCoding };
    const matchingTesting = [member('Tester', Array(18).fill(true))];
    const result = computeTeamCapacity(balancedConfig, coding, matchingTesting);
    expect(result.testHoursSurplus).toBeCloseTo(0, 6);
    expect(result.testPointsConverted).toBe(0);
    expect(result.totalPoints).toBeCloseTo(result.coding.adjustedPoints, 6);
  });

  test('%Retrabalho reduces the adjusted points of a role', () => {
    const withIncidents = computeTeamCapacity({ ...config, incidentsPercent: 0.1 }, coding, testing);
    const withoutIncidents = computeTeamCapacity(config, coding, testing);
    expect(withIncidents.coding.adjustedPoints).toBeCloseTo(withoutIncidents.coding.adjustedPoints * 0.9, 6);
  });

  test('only counts the days actually marked as available for each member', () => {
    const mixed = [member('A', [true, false, true]), member('B', [false, false, true])];
    const result = computeTeamCapacity(config, mixed, []);
    expect(result.coding.daysAllocated).toBe(3);
  });
});
