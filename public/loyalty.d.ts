export function personKey(tag: unknown): string;
export function detectColumns(headers: string[]): { tag: string; referrer: string };
export function toAttendees(rows: Record<string, unknown>[], cols: { tag: string; referrer: string }): { tag: string; referrer: string }[];
export type LoyaltyConfig = { attend: number; back: number; vote: number; invite: number };
export const DEFAULTS: LoyaltyConfig;
export function loyalty(
  events: { id: number; name?: string; date: string }[],
  rows: { event_id: number; person: string; tag: string; referrer: string; attended: number }[],
  aliases: { alias: string; person: string }[],
  cfg?: LoyaltyConfig,
  period?: { from?: string; to?: string },
): {
  total: number;
  people: { person: string; tag: string; n: number; streak: number; last: string; points: number }[];
  community: { person: string; tag: string; votes: number; invited: number; returns: number; points: number }[];
};
