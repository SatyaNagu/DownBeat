/*
 * The clock everything follows. With a song it is the audio clock, so picture and
 * sound cannot drift apart; without one it is a silent clock, so the empty screen
 * can still play its demo.
 */
export class Player {
  /** Seconds the sound takes to fade out at the end, the same as the picture. 0 for none. */
  fade = 1;
  ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private src: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private base = 0;
  private anchor = 0;
  playing = false;
  t0 = 0;
  t1 = 1;

  context() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private now() {
    return this.buffer && this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  time() {
    if (!this.playing) return this.base;
    // Sound reaches the ears a little after it is scheduled (more over Bluetooth). The picture waits for it.
    const late = this.buffer && this.ctx ? Math.min(0.3, Math.max(0, this.ctx.outputLatency || 0)) : 0;
    return Math.max(this.base, this.base + this.now() - this.anchor - late);
  }

  /** The current time, wrapped back to the start once the end is reached. Call once per frame. */
  tick() {
    let t = this.time();
    if (t >= this.t1 || t < this.t0 - 0.001) {
      this.seek(this.t0);
      t = this.t0;
    }
    return t;
  }

  setBuffer(buffer: AudioBuffer | null) {
    this.stopSource();
    this.playing = false;
    this.buffer = buffer;
    this.base = this.t0;
  }

  setRange(t0: number, t1: number) {
    const t = this.time();
    this.t0 = t0;
    this.t1 = t1;
    if (this.playing) this.seek(Math.min(Math.max(t, t0), Math.max(t0, t1 - 0.05)));
    else this.base = Math.min(Math.max(t, t0), t1);
  }

  private stopSource() {
    if (this.src) {
      this.src.onended = null;
      try {
        this.src.stop();
      } catch {
        /* never started */
      }
      this.src.disconnect();
      this.src = null;
    }
  }

  private startSource(t: number) {
    if (!this.buffer || !this.ctx || !this.gain) return;
    this.stopSource();
    const now = this.ctx.currentTime;
    const left = Math.max(0.01, this.t1 - t);
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.gain);
    const g = this.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(1, now);
    // The video ends with a fade, so the preview does too.
    if (this.fade > 0) {
      if (left > this.fade) {
        g.setValueAtTime(1, now + left - this.fade);
      } else {
        g.setValueAtTime(left / this.fade, now);
      }
      g.linearRampToValueAtTime(0, now + left);
    }
    src.start(now, Math.max(0, t), left);
    this.src = src;
  }

  async play() {
    if (this.playing) return;
    if (this.buffer) {
      const ctx = this.context();
      if (ctx.state !== "running") await ctx.resume();
    }
    const t = Math.min(Math.max(this.base, this.t0), this.t1 - 0.01);
    this.base = t;
    this.anchor = this.now();
    this.playing = true;
    this.startSource(t);
  }

  pause() {
    if (!this.playing) return;
    this.base = this.time();
    this.playing = false;
    this.stopSource();
  }

  seek(t: number) {
    this.base = Math.min(Math.max(t, this.t0), this.t1);
    this.anchor = this.now();
    if (this.playing) this.startSource(this.base);
  }

  setFade(seconds: number) {
    if (seconds === this.fade) return;
    this.fade = seconds;
    if (this.playing) this.seek(this.time());
  }
}
