export interface IcsEvent {
  /** Nome da pessoa (normalmente com um prefixo tipo "[Férias]"). */
  summary: string;
  /** Data de início (YYYY-MM-DD). */
  start: string;
  /** Data de fim (YYYY-MM-DD) — exclusiva, como nos eventos de dia inteiro do Google Calendar (o
   * evento não cobre esse dia, só vai até a véspera). */
  end: string;
}
