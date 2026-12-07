import type { AiFailure, Lang } from "./shepherd";

interface Text {
  tagline: string;
  features: [string, string, string];
  start: string;
  permission: string;
  cameraBlocked: string;
  watching: string;
  paused: string;
  searching: (target: string) => string;
  watch: string;
  ask: string;
  stop: string;
  find: string;
  listening: string;
  thinking: string;
  nothing: string;
  notHeard: string;
  findTitle: string;
  findHint: string;
  sayIt: string;
  stopSearch: string;
  close: string;
  presets: string[];
  lookingFor: (target: string) => string;
  found: (names: string) => string;
  failure: Record<AiFailure, string>;
  micBlocked: string;
}

export const TEXT: Record<Lang, Text> = {
  kk: {
    tagline: "Шопанның ақылды көмекшісі",
    features: [
      "Камера жануарды, өсімдікті және қауіпті таниды",
      "Дауыспен сұраңыз — дауыспен жауап береді",
      "Іздегеніңізге дауыспен бағыттайды",
    ],
    start: "Бастау",
    permission: "Камера мен микрофонға рұқсат беріңіз",
    cameraBlocked: "Камера ашылмады. Рұқсат беріп, қайта басыңыз.",
    watching: "Бақылауда",
    paused: "Тоқтатылды",
    searching: (target) => `Іздеуде: ${target}`,
    watch: "Бақылау",
    ask: "Сұрау",
    stop: "Тоқтату",
    find: "Іздеу",
    listening: "Тыңдап тұрмын…",
    thinking: "Ойланып жатырмын…",
    nothing: "Камераны айналаға бағыттаңыз",
    notHeard: "Естілмеді, қайталаңыз",
    findTitle: "Нені іздейміз?",
    findHint: "Таңдаңыз немесе дауыспен айтыңыз",
    sayIt: "Дауыспен айту",
    stopSearch: "Іздеуді тоқтату",
    close: "Жабу",
    presets: ["Қой", "Қозы", "Су", "Жол", "Ит", "Адам"],
    lookingFor: (target) => `Іздеймін: ${target}`,
    found: (names) => `Назар аударыңыз: ${names}`,
    failure: {
      credits: "Қызмет уақытша тоқтады: баланс таусылды",
      busy: "Жүйе бос емес, сәл күтіңіз",
      unavailable: "Байланыс нашар, қайталап көремін",
    },
    micBlocked: "Микрофон ашылмады. Рұқсат беріңіз.",
  },
  ru: {
    tagline: "Умный помощник чабана",
    features: [
      "Камера узнаёт животных, растения и опасности",
      "Спросите голосом — ответит голосом",
      "Голосом направит к тому, что вы ищете",
    ],
    start: "Начать",
    permission: "Разрешите доступ к камере и микрофону",
    cameraBlocked: "Камера не открылась. Разрешите доступ и нажмите ещё раз.",
    watching: "Наблюдаю",
    paused: "Пауза",
    searching: (target) => `Ищу: ${target}`,
    watch: "Наблюдение",
    ask: "Спросить",
    stop: "Стоп",
    find: "Найти",
    listening: "Слушаю…",
    thinking: "Думаю…",
    nothing: "Наведите камеру вокруг",
    notHeard: "Не расслышал, повторите",
    findTitle: "Что ищем?",
    findHint: "Выберите или скажите голосом",
    sayIt: "Сказать голосом",
    stopSearch: "Остановить поиск",
    close: "Закрыть",
    presets: ["Овца", "Ягнёнок", "Вода", "Тропа", "Собака", "Человек"],
    lookingFor: (target) => `Ищу: ${target}`,
    found: (names) => `Внимание: ${names}`,
    failure: {
      credits: "Сервис временно остановлен: закончился баланс",
      busy: "Система занята, подождите немного",
      unavailable: "Плохая связь, пробую снова",
    },
    micBlocked: "Микрофон не открылся. Разрешите доступ.",
  },
};
