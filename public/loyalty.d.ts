export function personKey(tag: unknown): string;
export function detectColumns(headers: string[]): { tag: string; referrer: string };
export function toAttendees(rows: Record<string, unknown>[], cols: { tag: string; referrer: string }): { tag: string; referrer: string }[];
