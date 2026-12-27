import { t } from '../i18n';
import type { AcustikaConfig, AudioEnergySnapshot, YtMusicPlayerApi } from '../types';

export const EQ_BAND_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_BAND_LABELS = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '14 kHz'] as const;

export const EQ_PRESETS: Record<
  string,
  { readonly label: string; bands: [number, number, number, number, number] }
> = {
  flat: {
    get label() {
      return t('Flat', 'Plano');
    },
    bands: [0, 0, 0, 0, 0],
  },
  'bass-boost': {
    get label() {
      return t('Bass Boost', 'Graves +');
    },
    bands: [6, 4, 0, 1, 2],
  },
  pop: { label: 'Pop', bands: [2, 4, 2, 3, 4] },
  rock: { label: 'Rock', bands: [5, 2, -1, 3, 4] },
  vocal: {
    get label() {
      return t('Clear Vocal', 'Voz clara');
    },
    bands: [-2, 1, 5, 4, 1],
  },
  night: {
    get label() {
      return t('Night Mode', 'Modo noche');
    },
    bands: [4, 2, 0, 2, -1],
  },
};

export interface AudioOutputOption {
  deviceId: string;
  label: string;
}

interface AudioCtxWithSink extends AudioContext {
  setSinkId?: (sinkId: string) => Promise<void>;
}

export async function listAudioOutputDevices(
  requestPermission = false,
): Promise<AudioOutputOption[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  if (requestPermission && navigator.mediaDevices.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      for (const track of stream.getTracks()) track.stop();
    } catch {
      // Fall back to unlabelled/cached output devices if permission is declined
    }
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((d) => d.kind === 'audiooutput')
    .map((d, idx) => ({
      deviceId: d.deviceId,
      label:
        d.label ||
        (d.deviceId === 'default'
          ? t('System Default', 'Predeterminado del sistema')
          : t(`Audio Output ${idx + 1}`, `Salida de audio ${idx + 1}`)),
    }));
}

export interface AudioEffectsController {
  sync: () => void;
  onTrackChanged: (videoId: string) => void;
  setVisualizerActive: (active: boolean) => void;
  sampleAudioEnergy: () => AudioEnergySnapshot;
  destroy: () => void;
}

const ZERO_SPECTRUM: number[] = Array(16).fill(0);

const ZERO_ENERGY: AudioEnergySnapshot = {
  bass: 0,
  mid: 0,
  treble: 0,
  energy: 0,
  beat: 0,
  spectrum: ZERO_SPECTRUM,
};

const BAND_EDGES: ReadonlyArray<[number, number]> = [
  [0, 2],
  [2, 4],
  [4, 6],
  [6, 9],
  [9, 13],
  [13, 18],
  [18, 25],
  [25, 34],
  [34, 46],
  [46, 62],
  [62, 82],
  [82, 108],
  [108, 140],
  [140, 180],
  [180, 230],
  [230, 300],
];

export function createAudioEffectsController(
  getConfig: () => AcustikaConfig,
  getPlayerApi: () => YtMusicPlayerApi | null,
): AudioEffectsController {
  let ctx: AudioCtxWithSink | null = null;
  let boundVideo: HTMLVideoElement | null = null;
  let source: MediaElementAudioSourceNode | null = null;
  let eqFilters: BiquadFilterNode[] = [];
  let compressor: DynamicsCompressorNode | null = null;
  let crossfadeGain: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let timeDomainBuf: Float32Array<ArrayBuffer> | null = null;
  let freqBuf: Uint8Array<ArrayBuffer> | null = null;

  let compressorActive = false;
  let visualizerActive = false;
  let lastVideoId = '';
  let fadingOutForVid = '';
  let silentStreak = 0;

  let smoothBass = 0;
  let smoothMid = 0;
  let smoothTreble = 0;
  let rollingBassAvg = 0;
  let beatEnvelope = 0;
  const smoothSpectrum = Array<number>(16).fill(0);

  const ensureGraph = (): boolean => {
    const video = document.querySelector<HTMLVideoElement>('video');
    if (!video) return false;

    if (!ctx) {
      ctx = new AudioContext() as AudioCtxWithSink;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (boundVideo === video && source) {
      return true;
    }

    try {
      source = ctx.createMediaElementSource(video);
      boundVideo = video;
      eqFilters = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const node = ctx!.createBiquadFilter();
        node.type = idx === 0 ? 'lowshelf' : idx === 4 ? 'highshelf' : 'peaking';
        node.frequency.value = freq;
        node.Q.value = 1.05;
        node.gain.value = 0;
        return node;
      });

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 24;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.25;

      crossfadeGain = ctx.createGain();
      crossfadeGain.gain.value = 1.0;

      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      timeDomainBuf = new Float32Array(analyser.fftSize);
      freqBuf = new Uint8Array(analyser.frequencyBinCount);

      // Default chain without compressor
      connectChain(false);
      return true;
    } catch (err) {
      console.error('[acustika-audio] failed initializing Web Audio graph:', err);
      return false;
    }
  };

  const connectChain = (withCompressor: boolean) => {
    if (!ctx || !source || !eqFilters.length || !compressor || !crossfadeGain || !analyser) {
      return;
    }
    const safeDisconnect = (n: AudioNode) => {
      try {
        n.disconnect();
      } catch {}
    };
    safeDisconnect(source);
    for (const f of eqFilters) safeDisconnect(f);
    safeDisconnect(compressor);
    safeDisconnect(crossfadeGain);
    safeDisconnect(analyser);

    let tail: AudioNode = source;
    for (const f of eqFilters) {
      tail.connect(f);
      tail = f;
    }
    if (withCompressor) {
      tail.connect(compressor);
      tail = compressor;
    }
    tail.connect(crossfadeGain);
    crossfadeGain.connect(analyser);
    analyser.connect(ctx.destination);
    compressorActive = withCompressor;
  };

  const applySinkDevice = async (deviceId: string) => {
    const sink = deviceId.trim();
    if (!sink) return;
    try {
      if (ctx?.setSinkId) {
        await ctx.setSinkId(sink);
      } else {
        const video = document.querySelector<HTMLVideoElement>('video');
        if (typeof video?.setSinkId === 'function') await video.setSinkId(sink);
      }
    } catch {
      // Ignore unavailable audio sink devices
    }
  };

  const sync = () => {
    const cfg = getConfig();
    const needsDsp =
      cfg.equalizer.enabled ||
      cfg.audioCompressor ||
      cfg.crossfade.enabled ||
      cfg.skipSilences ||
      Boolean(cfg.audioOutputDevice.trim()) ||
      (visualizerActive && cfg.visualizers.audioReactive);

    if (!needsDsp && !ctx) return;
    if (!ensureGraph()) return;

    if (cfg.audioCompressor !== compressorActive) {
      connectChain(cfg.audioCompressor);
    }

    const eqActive = cfg.equalizer.enabled;
    for (let i = 0; i < eqFilters.length; i++) {
      const targetGain = eqActive ? (cfg.equalizer.bands[i] ?? 0) : 0;
      eqFilters[i].gain.value = Math.max(-12, Math.min(12, targetGain));
    }

    if (!cfg.crossfade.enabled && crossfadeGain && ctx) {
      crossfadeGain.gain.setValueAtTime(1.0, ctx.currentTime);
    }

    if (cfg.audioOutputDevice.trim()) {
      void applySinkDevice(cfg.audioOutputDevice);
    }
  };

  const onTrackChanged = (videoId: string) => {
    if (!videoId || videoId === lastVideoId) return;
    lastVideoId = videoId;
    fadingOutForVid = '';
    silentStreak = 0;

    const cfg = getConfig();
    if (cfg.crossfade.enabled && ensureGraph() && crossfadeGain && ctx) {
      const dur = Math.max(0.5, Math.min(3.0, cfg.crossfade.durationSec * 0.65));
      const now = ctx.currentTime;
      crossfadeGain.gain.cancelScheduledValues(now);
      crossfadeGain.gain.setValueAtTime(0.08, now);
      crossfadeGain.gain.linearRampToValueAtTime(1.0, now + dur);
    }
  };

  const tickTimer = window.setInterval(() => {
    const cfg = getConfig();
    const video = document.querySelector<HTMLVideoElement>('video');
    if (!video || video.paused || video.seeking) return;

    // Resume Web Audio context if browser suspended it on first gesture
    if (ctx?.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    // Crossfade fade-out approaching track end
    if (cfg.crossfade.enabled && ensureGraph() && crossfadeGain && ctx) {
      const api = getPlayerApi();
      const dur = api?.getDuration?.() ?? video.duration ?? 0;
      const cur = api?.getCurrentTime?.() ?? video.currentTime ?? 0;
      const fadeSec = Math.max(1, Math.min(8, cfg.crossfade.durationSec));
      if (dur > 18 && dur - cur > 0 && dur - cur <= fadeSec && fadingOutForVid !== lastVideoId) {
        fadingOutForVid = lastVideoId;
        const now = ctx.currentTime;
        crossfadeGain.gain.cancelScheduledValues(now);
        crossfadeGain.gain.setValueAtTime(crossfadeGain.gain.value, now);
        crossfadeGain.gain.linearRampToValueAtTime(0.05, now + (dur - cur));
      }
    }

    // Skip prolonged digital silence
    if (cfg.skipSilences && ensureGraph() && analyser && timeDomainBuf) {
      analyser.getFloatTimeDomainData(timeDomainBuf);
      let sqSum = 0;
      for (let i = 0; i < timeDomainBuf.length; i++) {
        sqSum += timeDomainBuf[i] * timeDomainBuf[i];
      }
      const rms = Math.sqrt(sqSum / timeDomainBuf.length);
      const db = rms > 0 ? 20 * Math.log10(rms) : -100;
      if (db < -52 && !video.muted && video.volume > 0) {
        silentStreak += 1;
        if (silentStreak >= 6 && Number.isFinite(video.duration) && video.currentTime + 0.5 < video.duration) {
          video.currentTime += 0.28;
        }
      } else {
        silentStreak = 0;
      }
    }
  }, 150);

  const setVisualizerActive = (active: boolean) => {
    visualizerActive = active;
    if (active && getConfig().visualizers.audioReactive) {
      ensureGraph();
    }
  };

  const sampleAudioEnergy = (): AudioEnergySnapshot => {
    if (!getConfig().visualizers.audioReactive) {
      return ZERO_ENERGY;
    }
    const video = document.querySelector<HTMLVideoElement>('video');
    if (!video || video.paused || video.muted || !analyser || !freqBuf) {
      smoothBass *= 0.85;
      smoothMid *= 0.85;
      smoothTreble *= 0.85;
      beatEnvelope *= 0.82;
      for (let b = 0; b < 16; b++) smoothSpectrum[b] *= 0.82;
      return {
        bass: smoothBass,
        mid: smoothMid,
        treble: smoothTreble,
        energy: Math.min(1, smoothBass * 0.55 + smoothMid * 0.35 + smoothTreble * 0.1),
        beat: beatEnvelope,
        spectrum: smoothSpectrum,
      };
    }

    if (ctx?.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    analyser.getByteFrequencyData(freqBuf);
    const avgSlice = (start: number, end: number) => {
      const hi = Math.min(freqBuf!.length, end);
      if (hi <= start) return 0;
      let sum = 0;
      for (let i = start; i < hi; i++) sum += freqBuf![i];
      return sum / ((hi - start) * 255);
    };

    const rawBass = avgSlice(0, 4);
    const rawMid = avgSlice(4, 46);
    const rawTreble = avgSlice(46, 210);

    for (let b = 0; b < 16; b++) {
      const [s, e] = BAND_EDGES[b];
      const v = avgSlice(s, e);
      smoothSpectrum[b] = smoothSpectrum[b] * 0.45 + v * 0.55;
    }

    smoothBass = smoothBass * 0.58 + rawBass * 0.42;
    smoothMid = smoothMid * 0.62 + rawMid * 0.38;
    smoothTreble = smoothTreble * 0.65 + rawTreble * 0.35;

    if (rawBass > rollingBassAvg + 0.08 && rawBass > 0.24) {
      beatEnvelope = Math.min(1, Math.max(beatEnvelope, 0.55) + (rawBass - rollingBassAvg) * 1.4);
    } else {
      beatEnvelope *= 0.86;
    }
    rollingBassAvg = rollingBassAvg * 0.92 + rawBass * 0.08;

    return {
      bass: smoothBass,
      mid: smoothMid,
      treble: smoothTreble,
      energy: Math.min(1, smoothBass * 0.55 + smoothMid * 0.35 + smoothTreble * 0.1),
      beat: beatEnvelope,
      spectrum: smoothSpectrum,
    };
  };

  return {
    sync,
    onTrackChanged,
    setVisualizerActive,
    sampleAudioEnergy,
    destroy: () => {
      window.clearInterval(tickTimer);
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}
