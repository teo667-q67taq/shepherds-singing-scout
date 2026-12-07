import { describe, expect, it } from "vitest";

import {
  DIRECTION_WORDS,
  markAnnounced,
  pickNewFindings,
  shouldSpeakDirection,
  type ScanItem,
} from "@/lib/shepherd";

const wolf: ScanItem = { name: "қасқыр", kind: "danger", important: true };
const grass: ScanItem = { name: "шөп", kind: "plant", important: false };
const lamb: ScanItem = { name: "Қозы", kind: "animal", important: true };

describe("announcing what the camera finds", () => {
  it("announces important things and dangers, not ordinary ones", () => {
    expect(pickNewFindings([wolf, grass, lamb], new Map(), 0)).toEqual([wolf, lamb]);
  });

  it("does not announce the same thing again while it stays in view", () => {
    const announced = new Map<string, number>();
    markAnnounced([wolf], announced, 1_000);
    expect(pickNewFindings([wolf], announced, 5_000)).toEqual([]);
    expect(pickNewFindings([{ ...wolf, name: " Қасқыр " }], announced, 5_000)).toEqual([]);
  });

  it("announces it again once the quiet period has passed", () => {
    const announced = new Map<string, number>();
    markAnnounced([wolf], announced, 1_000);
    expect(pickNewFindings([wolf], announced, 46_000)).toEqual([wolf]);
  });
});

describe("voice directions", () => {
  it("uses the six direction words in Kazakh and Russian", () => {
    const six = ["left", "right", "forward", "backward", "up", "down"] as const;
    expect(six.map((d) => DIRECTION_WORDS.kk[d])).toEqual([
      "Солға",
      "Оңға",
      "Алға",
      "Артқа",
      "Жоғары",
      "Төмен",
    ]);
    expect(six.map((d) => DIRECTION_WORDS.ru[d])).toEqual([
      "Налево",
      "Направо",
      "Вперёд",
      "Назад",
      "Вверх",
      "Вниз",
    ]);
  });

  it("speaks when the direction changes and repeats it only after a pause", () => {
    expect(shouldSpeakDirection(null, "left", 0, 0)).toBe(true);
    expect(shouldSpeakDirection("left", "right", 1_000, 1_500)).toBe(true);
    expect(shouldSpeakDirection("left", "left", 1_000, 3_000)).toBe(false);
    expect(shouldSpeakDirection("left", "left", 1_000, 7_000)).toBe(true);
  });
});
