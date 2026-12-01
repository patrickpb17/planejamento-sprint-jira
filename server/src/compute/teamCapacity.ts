// Frações de horas de cerimônia (Planning/Review/Retrospective) sobre o total de horas de cada
// papel — mesmos valores usados na planilha "Cálculo de tempo nas Sprints": 8h/4h/3h de
// cerimônia por mês, considerando um mês de 160h (20 dias úteis * 8h).
export const PLANNING_FRACTION = 0.05;
export const REVIEW_FRACTION = 0.025;
export const RETRO_FRACTION = 0.01875;

export interface CapacityMember {
  name: string;
  /** Um valor por dia da sprint — true quando a pessoa está disponível naquele dia. */
  days: boolean[];
}

export interface TeamCapacityConfig {
  hoursPerDay: number;
  hoursPerPointCoding: number;
  hoursPerPointTest: number;
  /** Fração (0 a 1) de pontos descontada por trabalho com incidentes. */
  incidentsPercent: number;
  /** Fração (0 a 1) aplicada ao converter a folga/falta de teste em pontos de codificação. */
  reworkPercent: number;
}

export interface RoleCapacity {
  daysAllocated: number;
  hours: number;
  planningHours: number;
  reviewHours: number;
  retroHours: number;
  availableHours: number;
  points: number;
  /** Pontos já descontados de %Incidentes — "(A)" na planilha. */
  adjustedPoints: number;
}

export interface TeamCapacityResult {
  coding: RoleCapacity;
  testing: RoleCapacity;
  /** Horas de folga (ou falta) de teste em relação à codificação — negativo quando falta
   * capacidade de teste frente à de codificação. */
  testHoursSurplus: number;
  /** A folga/falta de teste convertida em pontos de codificação — "(B)" na planilha. */
  testPointsConverted: number;
  /** Capacidade final do time na sprint, em pontos — "(A + B)" na planilha. */
  totalPoints: number;
}

function computeRole(members: CapacityMember[], hoursPerDay: number, hoursPerPoint: number, incidentsPercent: number): RoleCapacity {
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

export function computeTeamCapacity(
  config: TeamCapacityConfig,
  coding: CapacityMember[],
  testing: CapacityMember[],
): TeamCapacityResult {
  const codingRole = computeRole(coding, config.hoursPerDay, config.hoursPerPointCoding, config.incidentsPercent);
  const testingRole = computeRole(testing, config.hoursPerDay, config.hoursPerPointTest, config.incidentsPercent);

  // Sem ninguém cadastrado no time de teste, o time simplesmente não separa essa função — não é
  // uma falta de capacidade de teste que deva penalizar a codificação. Só compara as duas
  // capacidades (e aplica a conversão A+B) quando o time de teste existe de verdade.
  const hasTestingTeam = testing.length > 0;
  const testHoursSurplus = hasTestingTeam ? (testingRole.adjustedPoints - codingRole.adjustedPoints) * config.hoursPerPointTest : 0;
  const testPointsConverted =
    hasTestingTeam && config.hoursPerPointCoding > 0 ? (testHoursSurplus * config.reworkPercent) / config.hoursPerPointCoding : 0;
  const totalPoints = codingRole.adjustedPoints + testPointsConverted;

  return { coding: codingRole, testing: testingRole, testHoursSurplus, testPointsConverted, totalPoints };
}
