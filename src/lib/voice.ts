// Sounds and spoken phrases. Browser APIs are touched only inside methods, after a tap.

export type BeepKind = "notice" | "danger";

/** Alerts and answers outrank direction words, so a direction never cuts a warning short. */
export type SpeechPriority = 1 | 2;

const CACHE_MAX_CHARS = 40;

export class Voice {
  private ctx: AudioContext | null = null;
  private current: AudioBufferSourceNode | null = null;
  private activePriority = 0;
  private ticket = 0;
  private cache = new Map<string, AudioBuffer>();

  /** Must run inside a tap: phones only allow sound after the person touches the screen. */
  unlock() {
    if (!this.ctx) this.ctx = new AudioContext();
    void this.ctx.resume();
  }

  beep(kind: BeepKind) {
    const ctx = this.ctx;
    if (!ctx) return;
    const tones = kind === "danger" ? [880, 660, 880] : [660, 990];
    tones.forEach((frequency, index) => {
      const start = ctx.currentTime + index * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === "danger" ? "square" : "sine";
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  }

  private async load(text: string): Promise<AudioBuffer | null> {
    const cached = this.cache.get(text);
    if (cached) return cached;
    const ctx = this.ctx;
    if (!ctx) return null;
    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) return null;
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      if (text.length <= CACHE_MAX_CHARS) this.cache.set(text, buffer);
      return buffer;
    } catch {
      return null;
    }
  }

  /** Fetch short fixed phrases ahead of time so they play without a delay. */
  prewarm(texts: string[]) {
    for (const text of texts) void this.load(text);
  }

  /** Says the phrase aloud. Returns false when it was skipped or could not be spoken. */
  async speak(text: string, priority: SpeechPriority): Promise<boolean> {
    const ctx = this.ctx;
    if (!ctx || !text.trim() || priority < this.activePriority) return false;
    const mine = ++this.ticket;
    this.activePriority = priority;
    const buffer = await this.load(text);
    if (mine !== this.ticket) return false;
    if (!buffer) {
      this.activePriority = 0;
      return false;
    }
    this.current?.stop();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    this.current = source;
    return new Promise((resolve) => {
      source.onended = () => {
        if (this.current === source) {
          this.current = null;
          this.activePriority = 0;
        }
        resolve(true);
      };
      source.start();
    });
  }

  stop() {
    this.ticket++;
    this.current?.stop();
    this.current = null;
    this.activePriority = 0;
  }
}
