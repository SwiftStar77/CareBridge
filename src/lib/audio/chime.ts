/**
 * In-App Web Audio API Chime & AudioContext Lifecycle
 * Generates an audible multi-tone chime for due doses without external audio files,
 * and manages a shared AudioContext that can be unlocked on user interaction.
 */

let sharedAudioCtx: AudioContext | null = null;
let chimeIntervalId: ReturnType<typeof setInterval> | null = null;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioContextClass();
  }
  return sharedAudioCtx;
}

export function isAudioContextRunning(): boolean {
  return Boolean(sharedAudioCtx && sharedAudioCtx.state === 'running');
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getSharedAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function closeSharedAudioContext(): void {
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    sharedAudioCtx.close().catch(() => {});
  }
  sharedAudioCtx = null;
}

/**
 * Start a recurring chime that plays immediately and then repeats every `intervalMs` ms.
 */
export function startRecurringChime(intervalMs = 30000): void {
  stopRecurringChime();
  playDueDoseChime();
  chimeIntervalId = setInterval(playDueDoseChime, intervalMs);
}

/**
 * Stop the recurring chime interval if one is running.
 */
export function stopRecurringChime(): void {
  if (chimeIntervalId !== null) {
    clearInterval(chimeIntervalId);
    chimeIntervalId = null;
  }
}

export function playDueDoseChime(): void {
  if (typeof window === 'undefined') return;

  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Crisp three-tone rapid chime (C5 -> E5 -> G5) for immediate dose attention
    const tones = [
      { freq: 523.25, start: now, duration: 0.14 },        // C5
      { freq: 659.25, start: now + 0.14, duration: 0.14 }, // E5
      { freq: 783.99, start: now + 0.28, duration: 0.28 }, // G5
    ];

    for (const tone of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, tone.start);

      // Envelope: smooth ramp up, smooth fade out
      gain.gain.setValueAtTime(0.001, tone.start);
      gain.gain.linearRampToValueAtTime(0.3, tone.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, tone.start + tone.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(tone.start);
      osc.stop(tone.start + tone.duration);
    }
  } catch (err) {
    console.warn('Web Audio API chime could not play:', err);
  }
}
