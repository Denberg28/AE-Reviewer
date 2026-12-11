export function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

export function formatDurationHuman(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export class SessionTimer {
  constructor({ totalSeconds, onTick, onExpire }) {
    this.totalSeconds = Math.max(0, Math.floor(totalSeconds));
    this.remainingSeconds = this.totalSeconds;
    this.elapsedSeconds = 0;
    this.paused = false;
    this.onTick = onTick;
    this.onExpire = onExpire;
    this._intervalId = null;
  }

  start() {
    if (this._intervalId) return;
    this._intervalId = globalThis.setInterval(() => {
      if (this.paused) return;
      this.elapsedSeconds += 1;
      if (this.totalSeconds > 0) {
        this.remainingSeconds = Math.max(0, this.remainingSeconds - 1);
      }
      if (this.onTick) {
        this.onTick(this.getSnapshot());
      }
      if (this.totalSeconds > 0 && this.remainingSeconds <= 0) {
        this.stop();
        if (this.onExpire) this.onExpire();
      }
    }, 1000);
  }

  togglePause() {
    this.paused = !this.paused;
    if (this.onTick) this.onTick(this.getSnapshot());
    return this.paused;
  }

  setPaused(val) {
    this.paused = Boolean(val);
    if (this.onTick) this.onTick(this.getSnapshot());
  }

  stop() {
    if (this._intervalId) {
      globalThis.clearInterval(this._intervalId);
      this._intervalId = null;
    }
  }

  getUrgency() {
    if (this.totalSeconds <= 0) return 'normal';
    const ratio = this.remainingSeconds / this.totalSeconds;
    if (this.remainingSeconds <= 120 || ratio <= 0.08) return 'critical';
    if (this.remainingSeconds <= 600 || ratio <= 0.2) return 'warning';
    return 'normal';
  }

  getSnapshot() {
    return {
      totalSeconds: this.totalSeconds,
      remainingSeconds: this.remainingSeconds,
      elapsedSeconds: this.elapsedSeconds,
      paused: this.paused,
      urgency: this.getUrgency(),
    };
  }
}
