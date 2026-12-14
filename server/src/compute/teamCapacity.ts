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
  /** Fração (0 a 1) dos últimos dias úteis da sprint descontados da disponibilidade do Time de
   * Codificação — ex.: reservar o fim da sprint pra fase de testes. Aplicado em `buildRoster`
   * (como um default, igual ausência de calendário — um ajuste manual na grade ainda vence), não
   * aqui: quando chega em `computeTeamCapacity` já está refletido nos `days` de cada pessoa. */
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
  /** Pontos já descontados de %Retrabalho — "(A)" na planilha. */
  adjustedPoints: number;
}

export interface TeamCapacityResult {
  coding: RoleCapacity;
  testing: RoleCapacity;
  /** Horas de folga (ou falta) de teste em relação à codificação — negativo quando falta
   * capacidade de teste frente à de codificação. Só informativo, não entra em `totalPoints`. */
  testHoursSurplus: number;
  /** @deprecated Sempre 0 — mantido só pra compatibilidade com retratos já salvos no histórico
   * (que guardavam aqui a antiga conversão de folga de teste em pontos de codificação). */
  testPointsConverted: number;
  /** Capacidade final do time na sprint, em pontos — os pontos da Codificação (já com %Retrabalho
   * e, via `buildRoster`, com os dias finais do %Testes descontados). */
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
  // uma falta de capacidade de teste que deva penalizar a codificação. Só informativo mesmo com
  // o time de teste existindo: não desconta/soma nada do total (ver comentário de `totalPoints`).
  const hasTestingTeam = testing.length > 0;
  const testHoursSurplus = hasTestingTeam ? (testingRole.adjustedPoints - codingRole.adjustedPoints) * config.hoursPerPointTest : 0;
  const totalPoints = codingRole.adjustedPoints;

  return { coding: codingRole, testing: testingRole, testHoursSurplus, testPointsConverted: 0, totalPoints };
}
