import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronsDown,
  ChevronsUp,
  Eye,
  EyeOff,
  Mic,
  ScanSearch,
  Search,
  Square,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import {
  DIRECTION_WORDS,
  markAnnounced,
  pickNewFindings,
  shouldSpeakDirection,
  type AiFailure,
  type Direction,
  type ItemKind,
  type Lang,
  type ScanItem,
} from "@/lib/shepherd";
import { TEXT } from "@/lib/shepherd-text";
import { answerQuestion, scanFrame, transcribeSpeech } from "@/lib/shepherd.functions";
import { Voice } from "@/lib/voice";

const TITLE = "Shopan — шопанның ақылды көмекшісі";
const DESCRIPTION =
  "Ақылды камера жануарды, өсімдікті және қауіпті таниды, дауыспен жауап береді және бағыттайды. Умная камера и голосовой помощник для чабана на казахском и русском.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const LANG_KEY = "shopan-lang";
const WATCH_PAUSE_MS = 3000;
const SEARCH_PAUSE_MS = 700;
const ERROR_PAUSE_MS = 5000;

const DIRECTION_ICON: Record<Direction, LucideIcon> = {
  left: ArrowLeft,
  right: ArrowRight,
  forward: ArrowUp,
  backward: ArrowDown,
  up: ChevronsUp,
  down: ChevronsDown,
  arrived: Check,
  unknown: Search,
};

const KIND_DOT: Record<ItemKind, string> = {
  animal: "bg-primary",
  plant: "bg-accent",
  object: "bg-muted-foreground",
  person: "bg-foreground",
  danger: "bg-destructive",
};

type Busy = "idle" | "listening" | "thinking";
type Purpose = "ask" | "target";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
  });
}

function Mark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      <path d="M32 44V22c0-10 7-16 14-16 6 0 10 4.500 10 10s-4 9-8.500 9c-3.500 0-6-2.500-6-5.500" />
      <path d="M32 22c0-10-7-16-14-16-6 0-10 4.500-10 10s4 9 8.500 9c3.500 0 6-2.500 6-5.500" />
    </svg>
  );
}

function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  return (
    <div
      className="flex rounded-full bg-scrim p-1 backdrop-blur-sm"
      role="group"
      aria-label="Тіл / Язык"
    >
      {(["kk", "ru"] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={lang === code}
          onClick={() => onChange(code)}
          className={cn(
            "min-h-11 rounded-full px-4 text-sm font-bold tracking-wide transition-colors",
            lang === code ? "bg-primary text-primary-foreground" : "text-foreground",
          )}
        >
          {code === "kk" ? "ҚАЗ" : "РУС"}
        </button>
      ))}
    </div>
  );
}

function Index() {
  const [lang, setLang] = useState<Lang>("kk");
  const [started, setStarted] = useState(false);
  const [startError, setStartError] = useState(false);
  const [watching, setWatching] = useState(true);
  const [target, setTarget] = useState<string | null>(null);
  const [items, setItems] = useState<ScanItem[]>([]);
  const [direction, setDirection] = useState<Direction | null>(null);
  const [alert, setAlert] = useState<{ text: string; danger: boolean } | null>(null);
  const [busy, setBusy] = useState<Busy>("idle");
  const [talk, setTalk] = useState<{ question: string; answer: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);

  const t = TEXT[lang];

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const voiceRef = useRef<Voice | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const micBusyRef = useRef(false);
  const announcedRef = useRef(new Map<string, number>());
  const alertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scan = useServerFn(scanFrame);
  const transcribe = useServerFn(transcribeSpeech);
  const ask = useServerFn(answerQuestion);

  const voice = () => (voiceRef.current ??= new Voice());

  useEffect(() => {
    const saved = localStorage.getItem(LANG_KEY);
    if (saved === "kk" || saved === "ru") setLang(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const changeLang = (next: Lang) => {
    setLang(next);
    localStorage.setItem(LANG_KEY, next);
    setItems([]);
    setTalk(null);
    setNotice(null);
  };

  // Attach the camera once the live screen (and its <video>) is on the page.
  useEffect(() => {
    const video = videoRef.current;
    if (started && video && streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => undefined);
    }
  }, [started]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      voiceRef.current?.stop();
      if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    },
    [],
  );

  const start = async () => {
    voice().unlock();
    setStartError(false);
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      setStarted(true);
      // Keep the screen on while the phone is in the shepherd's hand.
      void navigator.wakeLock?.request("screen").catch(() => undefined);
    } catch {
      setStartError(true);
    }
  };

  const captureFrame = useCallback((): string => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return "";
    const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.6).split(",")[1] ?? "";
  }, []);

  const showAlert = useCallback((text: string, danger: boolean) => {
    setAlert({ text, danger });
    if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
    alertTimerRef.current = setTimeout(() => setAlert(null), 8000);
  }, []);

  // The camera loop: look, announce what is new and important, and give a direction when searching.
  useEffect(() => {
    if (!started || (!watching && !target)) return;
    let cancelled = false;
    let lastDirection: Direction | null = null;
    let lastSpokenAt = 0;
    const text = TEXT[lang];
    const speaker = voiceRef.current;

    const failed = (error: AiFailure) => {
      setNotice(text.failure[error]);
      if (error === "credits") {
        setWatching(false);
        setTarget(null);
      }
    };

    void (async () => {
      while (!cancelled) {
        const image = micBusyRef.current ? "" : captureFrame();
        if (!image) {
          await sleep(400);
          continue;
        }
        let response: Awaited<ReturnType<typeof scan>> | null = null;
        try {
          response = await scan({ data: { image, lang, target: target ?? "" } });
        } catch {
          response = null;
        }
        if (cancelled) return;
        if (!response || !response.ok) {
          failed(response ? response.error : "unavailable");
          await sleep(ERROR_PAUSE_MS);
          continue;
        }
        setNotice(null);
        const { result } = response;
        setItems(result.items);

        const now = Date.now();
        const fresh = pickNewFindings(result.items, announcedRef.current, now);
        if (fresh.length > 0) {
          markAnnounced(fresh, announcedRef.current, now);
          const danger = fresh.some((item) => item.kind === "danger");
          const sentence = result.alert || text.found(fresh.map((item) => item.name).join(", "));
          speaker?.beep(danger ? "danger" : "notice");
          showAlert(sentence, danger);
          void speaker?.speak(sentence, 2);
        }

        if (target) {
          setDirection(result.direction);
          if (shouldSpeakDirection(lastDirection, result.direction, lastSpokenAt, now)) {
            lastSpokenAt = now;
            if (result.direction === "arrived") speaker?.beep("notice");
            void speaker?.speak(DIRECTION_WORDS[lang][result.direction], 1);
          }
          lastDirection = result.direction;
          if (result.direction === "arrived") {
            showAlert(DIRECTION_WORDS[lang].arrived, false);
            setTarget(null);
            return;
          }
        }
        await sleep(target ? SEARCH_PAUSE_MS : WATCH_PAUSE_MS);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [started, watching, target, lang, scan, captureFrame, showAlert]);

  const beginSearch = (what: string) => {
    voice().unlock();
    voice().prewarm(Object.values(DIRECTION_WORDS[lang]));
    setDirection(null);
    setFindOpen(false);
    setTarget(what);
    void voice().speak(t.lookingFor(what), 2);
  };

  const stopSearch = () => {
    setTarget(null);
    setDirection(null);
    setFindOpen(false);
  };

  const handleSpeech = async (blob: Blob, purpose: Purpose) => {
    setBusy("thinking");
    try {
      const audio = await blobToBase64(blob);
      const heard =
        audio.length > 100 ? await transcribe({ data: { audio, mime: blob.type, lang } }) : null;
      if (heard && !heard.ok) {
        setNotice(t.failure[heard.error]);
        return;
      }
      const question = heard?.text ?? "";
      if (!question) {
        setNotice(t.notHeard);
        void voice().speak(t.notHeard, 2);
        return;
      }
      setNotice(null);
      if (purpose === "target") {
        beginSearch(question.replace(/[.!?…]+$/u, "").slice(0, 80));
        return;
      }
      setTalk({ question, answer: "" });
      const reply = await ask({
        data: { question: question.slice(0, 500), image: captureFrame(), lang },
      });
      if (!reply.ok) {
        setNotice(t.failure[reply.error]);
        return;
      }
      setTalk({ question, answer: reply.text });
      void voice().speak(reply.text, 2);
    } catch {
      setNotice(t.failure.unavailable);
    } finally {
      micBusyRef.current = false;
      setBusy("idle");
    }
  };

  const toggleMic = async (purpose: Purpose) => {
    voice().unlock();
    if (busy === "thinking") return;
    if (busy === "listening") {
      recorderRef.current?.stop();
      return;
    }
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(mic);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        mic.getTracks().forEach((track) => track.stop());
        void handleSpeech(new Blob(chunks, { type: recorder.mimeType || "audio/webm" }), purpose);
      };
      voice().stop();
      micBusyRef.current = true;
      recorderRef.current = recorder;
      recorder.start();
      setFindOpen(false);
      setBusy("listening");
    } catch {
      setNotice(t.micBlocked);
    }
  };

  if (!started) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between gap-10 bg-background px-6 pt-6 pb-10">
        <div className="flex justify-end">
          <LangSwitch lang={lang} onChange={changeLang} />
        </div>
        <div>
          <Mark className="h-16 w-20 text-primary" />
          <h1 className="mt-6 font-display text-5xl font-extrabold tracking-tight text-foreground">
            Shopan
          </h1>
          <p className="mt-3 text-xl font-medium text-primary">{t.tagline}</p>
          <ul className="mt-8 space-y-4">
            {([ScanSearch, Mic, ArrowUp] as const).map((Icon, index) => (
              <li key={index} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-card text-primary">
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="text-lg leading-snug text-foreground">{t.features[index]}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          {startError && (
            <p
              role="alert"
              className="mb-4 rounded-2xl bg-destructive px-4 py-3 text-base font-medium text-destructive-foreground"
            >
              {t.cameraBlocked}
            </p>
          )}
          <button
            type="button"
            onClick={() => void start()}
            className="min-h-20 w-full rounded-3xl bg-primary font-display text-2xl font-extrabold text-primary-foreground transition-transform active:scale-[0.98]"
          >
            {t.start}
          </button>
          <p className="mt-4 text-center text-base text-muted-foreground">{t.permission}</p>
        </div>
      </main>
    );
  }

  const DirectionIcon = direction ? DIRECTION_ICON[direction] : Search;
  const status = target ? t.searching(target) : watching ? t.watching : t.paused;
  const caption =
    busy === "listening" ? t.listening : busy === "thinking" && !talk?.answer ? t.thinking : null;

  return (
    <main className="relative mx-auto h-dvh max-w-md overflow-hidden bg-background">
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className="absolute inset-0 size-full object-cover"
      />
      <div className="pointer-events-none absolute inset-0 bg-veil" />

      <div className="absolute inset-0 flex flex-col p-4 pb-6">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Mark className="h-8 w-10 shrink-0 text-primary" />
            <p
              role="status"
              className="flex min-w-0 items-center gap-2 rounded-full bg-scrim px-4 py-2.5 text-base font-semibold text-foreground backdrop-blur-sm"
            >
              <span
                className={cn(
                  "size-2.5 shrink-0 rounded-full",
                  target || watching ? "animate-pulse bg-accent" : "bg-muted-foreground",
                )}
              />
              <span className="truncate">{status}</span>
            </p>
          </div>
          <LangSwitch lang={lang} onChange={changeLang} />
        </header>

        {alert && (
          <p
            role="alert"
            className={cn(
              "mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-3xl px-4 py-4 text-lg leading-snug font-semibold",
              alert.danger
                ? "bg-destructive text-destructive-foreground"
                : "bg-primary text-primary-foreground",
            )}
          >
            {alert.text === DIRECTION_WORDS[lang].arrived ? (
              <Check className="size-7 shrink-0" aria-hidden />
            ) : (
              <TriangleAlert className="size-7 shrink-0" aria-hidden />
            )}
            <span>{alert.text}</span>
          </p>
        )}

        <div className="flex min-h-0 flex-1 items-center justify-center">
          {target && (
            <div
              aria-live="assertive"
              className={cn(
                "flex flex-col items-center gap-2 rounded-[2.5rem] px-10 py-8 backdrop-blur-sm",
                direction === "arrived"
                  ? "bg-accent text-accent-foreground"
                  : "bg-scrim text-primary",
              )}
            >
              <DirectionIcon className="size-28" strokeWidth={2.5} aria-hidden />
              <span className="font-display text-4xl font-extrabold">
                {direction ? DIRECTION_WORDS[lang][direction] : "…"}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {notice && (
            <p
              role="status"
              className="rounded-2xl bg-scrim px-4 py-3 text-base font-medium text-primary backdrop-blur-sm"
            >
              {notice}
            </p>
          )}

          {(caption || talk) && (
            <div className="relative max-h-44 overflow-y-auto rounded-3xl bg-scrim p-4 pr-12 backdrop-blur-sm">
              {talk && <p className="text-base text-muted-foreground">{talk.question}</p>}
              {talk?.answer && (
                <p className="mt-1 text-lg leading-snug font-medium text-foreground">
                  {talk.answer}
                </p>
              )}
              {caption && <p className="text-lg font-semibold text-primary">{caption}</p>}
              {talk && busy === "idle" && (
                <button
                  type="button"
                  aria-label={t.close}
                  onClick={() => {
                    voice().stop();
                    setTalk(null);
                  }}
                  className="absolute top-2 right-2 flex size-11 items-center justify-center rounded-full text-foreground"
                >
                  <X className="size-5" aria-hidden />
                </button>
              )}
            </div>
          )}

          {items.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label={t.watching}>
              {items.map((item, index) => (
                <li
                  key={`${item.name}-${index}`}
                  className={cn(
                    "flex items-center gap-2 rounded-full px-3.5 py-2 text-base font-semibold backdrop-blur-sm",
                    item.kind === "danger"
                      ? "bg-destructive text-destructive-foreground"
                      : "bg-scrim text-foreground",
                  )}
                >
                  {item.kind !== "danger" && (
                    <span className={cn("size-2.5 rounded-full", KIND_DOT[item.kind])} />
                  )}
                  {item.name}
                </li>
              ))}
            </ul>
          ) : (
            (watching || target) &&
            !talk &&
            !caption && <p className="text-center text-base text-muted-foreground">{t.nothing}</p>
          )}

          <nav className="grid grid-cols-3 items-end gap-3 pt-1">
            <button
              type="button"
              aria-pressed={watching}
              onClick={() => {
                voice().unlock();
                setWatching((on) => !on);
                if (watching) setItems([]);
              }}
              className="flex flex-col items-center gap-1.5 text-base font-semibold text-foreground"
            >
              <span
                className={cn(
                  "flex size-16 items-center justify-center rounded-full backdrop-blur-sm",
                  watching ? "bg-accent text-accent-foreground" : "bg-scrim text-foreground",
                )}
              >
                {watching ? (
                  <Eye className="size-7" aria-hidden />
                ) : (
                  <EyeOff className="size-7" aria-hidden />
                )}
              </span>
              {t.watch}
            </button>

            <button
              type="button"
              disabled={busy === "thinking"}
              onClick={() => void toggleMic("ask")}
              className="flex flex-col items-center gap-1.5 text-base font-bold text-foreground disabled:opacity-60"
            >
              <span
                className={cn(
                  "flex size-24 items-center justify-center rounded-full transition-transform active:scale-95",
                  busy === "listening"
                    ? "animate-pulse bg-destructive text-destructive-foreground"
                    : "bg-primary text-primary-foreground shadow-glow",
                )}
              >
                {busy === "listening" ? (
                  <Square className="size-9 fill-current" aria-hidden />
                ) : (
                  <Mic className="size-11" aria-hidden />
                )}
              </span>
              {busy === "listening" ? t.stop : t.ask}
            </button>

            <button
              type="button"
              aria-pressed={Boolean(target)}
              onClick={() => {
                voice().unlock();
                setFindOpen(true);
              }}
              className="flex flex-col items-center gap-1.5 text-base font-semibold text-foreground"
            >
              <span
                className={cn(
                  "flex size-16 items-center justify-center rounded-full backdrop-blur-sm",
                  target ? "bg-accent text-accent-foreground" : "bg-scrim text-foreground",
                )}
              >
                <ScanSearch className="size-7" aria-hidden />
              </span>
              {t.find}
            </button>
          </nav>
        </div>
      </div>

      {findOpen && (
        <div className="absolute inset-0 flex flex-col justify-end bg-scrim">
          <button
            type="button"
            aria-label={t.close}
            className="flex-1"
            onClick={() => setFindOpen(false)}
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="find-title"
            className="rounded-t-[2rem] bg-card p-5 pb-8"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <h2
                  id="find-title"
                  className="font-display text-2xl font-extrabold text-foreground"
                >
                  {t.findTitle}
                </h2>
                <p className="mt-1 text-base text-muted-foreground">{t.findHint}</p>
              </div>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setFindOpen(false)}
                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
              >
                <X className="size-6" aria-hidden />
              </button>
            </div>
            <div className="mt-5 grid grid-cols-3 gap-3">
              {t.presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => beginSearch(preset)}
                  className="min-h-16 rounded-2xl bg-secondary px-2 text-lg font-semibold text-secondary-foreground active:bg-primary active:text-primary-foreground"
                >
                  {preset}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void toggleMic("target")}
              className="mt-4 flex min-h-16 w-full items-center justify-center gap-3 rounded-2xl bg-primary text-lg font-bold text-primary-foreground"
            >
              <Mic className="size-6" aria-hidden />
              {t.sayIt}
            </button>
            {target && (
              <button
                type="button"
                onClick={stopSearch}
                className="mt-3 min-h-14 w-full rounded-2xl bg-destructive text-lg font-bold text-destructive-foreground"
              >
                {t.stopSearch}
              </button>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
