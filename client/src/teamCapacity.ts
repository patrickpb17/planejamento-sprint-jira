import type { CapacityConfig, CapacityMember, RoleCapacity } from './types.js';

// Mesmas frações usadas no servidor (server/src/compute/teamCapacity.ts) — duplicado aqui de
// propósito pra recalcular ao vivo no cliente (ex.: ao marcar/desmarcar um dia) sem esperar uma
// ida ao servidor, igual o totals.ts já faz pro backlog.
const PLANNING_FRACTION = 0.05;
const REVIEW_FRACTION = 0.025;
const RETRO_FRACTION = 0.01875;

export interface TeamCapacityTotals {
  coding: Omit<RoleCapacity, 'members'>;
  testing: Omit<RoleCapacity, 'members'>;
  testHoursSurplus: number;
  testPointsConverted: number;
  totalPoints: number;
}

function computeRole(members: CapacityMember[], hoursPerDay: number, hoursPerPoint: number, incidentsPercent: number): Omit<RoleCapacity, 'members'> {
  const daysAllocated = members.reduce((sum, member) => sum + member.days.filter(Boolean).length, 0);
  const hours = daysAllocated * hoursPerDay;
  const planningHours = hours * PLANNING_FRACTION;
  const reviewHours = hours * REVIEW_FRACTION;
  const retroHours = hours * RETRO_FRACTION;
  const availableHours = hours - planningHours - reviewHours - retroHours;
  const points = hoursPerPoint > 0 ? availableHours / hoursPerPoint : 0;
  const adjustedPoints = points * (1 - incidentsPercent);
  return { daysAllocated, hours, planningHours, reviewHours, retroHours, availableHours, points, adjustedPoints };
}

export function computeTeamCapacityTotals(config: CapacityConfig, coding: CapacityMember[], testing: CapacityMember[]): TeamCapacityTotals {
  const codingRole = computeRole(coding, config.hoursPerDay, config.hoursPerPointCoding, config.incidentsPercent);
  const testingRole = computeRole(testing, config.hoursPerDay, config.hoursPerPointTest, config.incidentsPercent);

  // Sem ninguém cadastrado no time de teste, não é uma falta de capacidade de teste — o time só
  // não separa essa função. Só entra a conversão A+B quando o time de teste existe de verdade.
  const hasTestingTeam = testing.length > 0;
  const testHoursSurplus = hasTestingTeam ? (testingRole.adjustedPoints - codingRole.adjustedPoints) * config.hoursPerPointTest : 0;
  const testPointsConverted =
    hasTestingTeam && config.hoursPerPointCoding > 0 ? (testHoursSurplus * config.reworkPercent) / config.hoursPerPointCoding : 0;
  const totalPoints = codingRole.adjustedPoints + testPointsConverted;

  return { coding: codingRole, testing: testingRole, testHoursSurplus, testPointsConverted, totalPoints };
}
