/**
 * Subtle, locally synthesized Web Audio UI cues (zero external files, 100% offline).
 * Controlled by settings.enableSoundEffects and degrades silently if AudioContext is unavailable.
 */

export type UiSoundCue = 'reveal' | 'again' | 'hard' | 'good' | 'easy' | 'complete';

let soundEffectsEnabled = false;
let sharedAudioCtx: AudioContext | null = null;

export function setSoundEffectsEnabled(enabled: boolean): void {
  soundEffectsEnabled = enabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {
      // Ignore autoplay restrictions until user gesture
    });
  }
  return sharedAudioCtx;
}

function scheduleTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq?: number;
    startOffset: number;
    duration: number;
    peakGain: number;
  }
): void {
  const now = ctx.currentTime + opts.startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.startFreq, now);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + opts.duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(opts.peakGain, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + opts.duration + 0.015);
}

export function playUiSound(cue: UiSoundCue): void {
  if (!soundEffectsEnabled) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    switch (cue) {
      case 'reveal':
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 480,
          endFreq: 620,
          startOffset: 0,
          duration: 0.055,
          peakGain: 0.032,
        });
        break;
      case 'again':
        scheduleTone(ctx, {
          type: 'triangle',
          startFreq: 290,
          endFreq: 235,
          startOffset: 0,
          duration: 0.11,
          peakGain: 0.038,
        });
        break;
      case 'hard':
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 392,
          startOffset: 0,
          duration: 0.085,
          peakGain: 0.035,
        });
        break;
      case 'good':
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 440,
          startOffset: 0,
          duration: 0.08,
          peakGain: 0.036,
        });
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 554.37,
          startOffset: 0.05,
          duration: 0.11,
          peakGain: 0.034,
        });
        break;
      case 'easy':
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 523.25,
          startOffset: 0,
          duration: 0.08,
          peakGain: 0.036,
        });
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 659.25,
          startOffset: 0.045,
          duration: 0.13,
          peakGain: 0.036,
        });
        break;
      case 'complete':
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 523.25,
          startOffset: 0,
          duration: 0.14,
          peakGain: 0.038,
        });
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 659.25,
          startOffset: 0.075,
          duration: 0.16,
          peakGain: 0.038,
        });
        scheduleTone(ctx, {
          type: 'sine',
          startFreq: 783.99,
          startOffset: 0.15,
          duration: 0.24,
          peakGain: 0.042,
        });
        break;
    }
  } catch {
    // Ignore audio context failures gracefully
  }
}
