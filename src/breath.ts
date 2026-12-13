// One audio graph per tab. Sources only live for one phase.
export function breathGuide(enabled: () => boolean) {
  let audio: AudioContext | undefined,
    source: AudioScheduledSourceNode | undefined,
    gain: GainNode | undefined;
  let lock: WakeLockSentinel | undefined,
    epoch = 0;
  function silence() {
    if (audio && source && gain) {
      const now = audio.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.025);
      source.stop(now + 0.15);
    }
    source = undefined;
  }
  function play(phase: number, seconds: number) {
    silence();
    if (!enabled() || !window.AudioContext || seconds < 0.1) return;
    try {
      const ctx = (audio ??= new AudioContext());
      void ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      gain = ctx.createGain();
      gain.connect(ctx.destination);
      const air = phase === 0 || phase === 2;
      if (air) {
        const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.random() * 2 - 1;
        const breeze = ctx.createBufferSource();
        breeze.buffer = buffer;
        breeze.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.Q.value = 0.72;
        filter.frequency.setValueAtTime(phase === 0 ? 300 : 880, now);
        filter.frequency.exponentialRampToValueAtTime(
          phase === 0 ? 1000 : 240,
          now + seconds,
        );
        breeze.connect(filter).connect(gain);
        source = breeze;
      } else {
        const tone = ctx.createOscillator();
        tone.frequency.value = phase === 1 ? 220 : 165;
        tone.connect(gain);
        source = tone;
      }
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(
        air ? 0.16 : 0.026,
        now + seconds * (phase === 0 ? 0.73 : 0.24),
      );
      gain.gain.linearRampToValueAtTime(0, now + seconds);
      source.start(now);
      source.stop(now + seconds);
    } catch {
      silence();
    }
  }
  async function awake() {
    const id = ++epoch;
    try {
      const held = await navigator.wakeLock.request("screen");
      if (id !== epoch) await held.release();
      else lock = held;
    } catch {
      /* Timer remains usable without the browser capability. */
    }
  }
  function release() {
    epoch++;
    silence();
    void lock?.release().catch(() => {});
    lock = undefined;
    document.body.classList.remove("quiet");
  }
  return { awake, play, release };
}
