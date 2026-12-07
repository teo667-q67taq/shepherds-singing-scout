// Shared, browser-safe rules and words for the shepherd assistant.

export type Lang = "kk" | "ru";

export const DIRECTIONS = [
  "left",
  "right",
  "forward",
  "backward",
  "up",
  "down",
  "arrived",
  "unknown",
] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const ITEM_KINDS = ["animal", "plant", "object", "person", "danger"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export interface ScanItem {
  name: string;
  kind: ItemKind;
  important: boolean;
}

export interface ScanResult {
  items: ScanItem[];
  /** Short sentence to say aloud when something important is in view; empty otherwise. */
  alert: string;
  direction: Direction;
}

export type AiFailure = "credits" | "busy" | "unavailable";

/** The words spoken and shown for each direction. */
export const DIRECTION_WORDS: Record<Lang, Record<Direction, string>> = {
  kk: {
    left: "Солға",
    right: "Оңға",
    forward: "Алға",
    backward: "Артқа",
    up: "Жоғары",
    down: "Төмен",
    arrived: "Жеттіңіз",
    unknown: "Көрінбейді",
  },
  ru: {
    left: "Налево",
    right: "Направо",
    forward: "Вперёд",
    backward: "Назад",
    up: "Вверх",
    down: "Вниз",
    arrived: "Вы на месте",
    unknown: "Не вижу",
  },
};

export const ANNOUNCE_COOLDOWN_MS = 45_000;
export const DIRECTION_REPEAT_MS = 6_000;

const key = (name: string) => name.trim().toLocaleLowerCase();

/**
 * Important findings that have not been announced recently. The same thing staying in view
 * must not beep on every look, so each name is quiet for the cooldown after it is announced.
 */
export function pickNewFindings(
  items: ScanItem[],
  announcedAt: Map<string, number>,
  now: number,
  cooldownMs: number = ANNOUNCE_COOLDOWN_MS,
): ScanItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.important && item.kind !== "danger") return false;
    const k = key(item.name);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    const last = announcedAt.get(k);
    return last === undefined || now - last >= cooldownMs;
  });
}

export function markAnnounced(items: ScanItem[], announcedAt: Map<string, number>, now: number) {
  for (const item of items) announcedAt.set(key(item.name), now);
}

/** A direction is spoken when it changes, and repeated while it stays the same. */
export function shouldSpeakDirection(
  previous: Direction | null,
  next: Direction,
  lastSpokenAt: number,
  now: number,
  repeatMs: number = DIRECTION_REPEAT_MS,
): boolean {
  if (previous !== next) return true;
  return now - lastSpokenAt >= repeatMs;
}
