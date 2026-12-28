import { PROTOCOL } from '/shared/config.js';
import { patched } from '/shared/patch.js';

export class Net {
  constructor(join, onMessage, onStatus) {
    this.join = join;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.delay = 250;
    this.sequence = 0;
    this.connect();
    this.interval = setInterval(() => {
      if (this.stopped) return;
      if (!document.hidden && this.ws?.readyState === 1 && !this.probeTimer) this.probe();
      else if (!document.hidden && this.ws?.readyState !== 1 && !this.timer) this.connect();
    }, 4000);
    document.addEventListener('visibilitychange', () => {
      if (this.stopped) return;
      if (document.hidden) {
        clearTimeout(this.probeTimer);
        this.probeTimer = null;
      } else if (this.ws?.readyState === 1) {
        this.probe();
      } else if (!this.timer) {
        this.connect();
      }
    });
  }
  stop() {
    this.stopped = true;
    clearInterval(this.interval);
    clearTimeout(this.timer);
    clearTimeout(this.probeTimer);
    this.timer = null;
    this.probeTimer = null;
    try { this.ws?.close(); } catch {}
  }
  probe() {
    clearTimeout(this.probeTimer);
    const ws = this.ws;
    const n = ++this.sequence;
    this.pendingProbe = n;
    this.send({ t: 'ping', n });
    this.probeTimer = setTimeout(() => {
      this.probeTimer = null;
      if (!document.hidden && this.ws === ws && this.pendingProbe === n) ws.close();
    }, 1500);
  }
  connect() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.stopped || this.ws?.readyState === WebSocket.CONNECTING || this.ws?.readyState === WebSocket.OPEN) return;
    const ws = this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => this.send({ t: 'join', v: PROTOCOL, patches: true, ...this.join });
    ws.onmessage = e => {
      if (this.ws !== ws || this.stopped) return;
      let message;
      try { message = JSON.parse(e.data); } catch { return; }
      if (message.t === 'welcome' || message.t === 'snap') {
        try {
          if (message.D) message.S = patched(this.known, message.D);
        } catch { ws.close(); return; } // the next welcome brings everything again
        this.known = message.S;
      }
      if (message.t === 'pong' && message.n === this.pendingProbe) {
        this.pendingProbe = null;
        clearTimeout(this.probeTimer);
        this.probeTimer = null;
      }
      if (message.t === 'welcome') { this.delay = 250; this.onStatus(false); }
      if (message.t === 'err' && (message.code === 'crowded' || message.code === 'full' || message.code === 'version' || message.code === 'room' || message.code === 'locked' || message.code === 'code' || message.code === 'wait')) this.stopped = true;
      this.onMessage(message);
    };
    ws.onclose = e => {
      if (this.ws !== ws || this.stopped) return;
      if (e.reason === 'replaced') { // this player joined from another tab: don't fight over the seat
        this.stopped = true;
        this.onMessage({ t: 'err', code: 'replaced' });
        return;
      }
      clearTimeout(this.probeTimer);
      this.probeTimer = null;
      this.onStatus(true);
      this.timer = setTimeout(() => this.connect(), this.delay);
      this.delay = Math.min(3000, this.delay * 2);
    };
  }
  send(message) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
  }
}
