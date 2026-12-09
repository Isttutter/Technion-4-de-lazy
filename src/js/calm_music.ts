// Calm study music, generated live on this device with the Web Audio API — no audio files, no downloads, no network.
// A slow pad of soft chords, sparse pentatonic chimes through a feedback delay, and optional "rain" (filtered noise).
// It is generative, so it plays on repeat for as long as you like without a loop seam.

type Voice = {osc: OscillatorNode[]; gain: GainNode};

// Gentle progression in A minor / C major (frequencies in Hz), each chord ~16 s.
const CHORDS: number[][] = [
	[220.0, 261.63, 329.63, 392.0], // Am7
	[174.61, 220.0, 261.63, 329.63], // Fmaj7
	[261.63, 329.63, 392.0, 493.88], // Cmaj7
	[196.0, 246.94, 293.66, 392.0], // G
];
const PENTA = [440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5]; // A minor pentatonic, upper register
const CHORD_SECONDS = 16;

export class CalmMusic {
	private ctx: AudioContext | null = null;
	private master: GainNode | null = null;
	private padBus: GainNode | null = null;
	private chimeBus: GainNode | null = null;
	private rainGain: GainNode | null = null;
	private voices: Voice[] = [];
	private timers: number[] = [];
	private chordIdx = 0;
	private _volume = 0.5;
	private _rain = false;
	playing = false;

	get volume() {
		return this._volume;
	}
	set volume(v: number) {
		this._volume = Math.min(1, Math.max(0, v));
		if (this.master && this.ctx) this.master.gain.setTargetAtTime(this._volume * 0.6, this.ctx.currentTime, 0.2);
	}
	get rain() {
		return this._rain;
	}
	set rain(on: boolean) {
		this._rain = on;
		if (this.rainGain && this.ctx) this.rainGain.gain.setTargetAtTime(on ? 0.18 : 0, this.ctx.currentTime, 0.8);
	}

	async start() {
		if (this.playing) return;
		const ctx = (this.ctx ??= new AudioContext());
		if (ctx.state === "suspended") await ctx.resume();

		this.master = ctx.createGain();
		this.master.gain.value = 0;
		this.master.connect(ctx.destination);
		this.master.gain.setTargetAtTime(this._volume * 0.6, ctx.currentTime, 1.5); // fade in

		// Warm pad: low-passed, slow attack.
		const lp = ctx.createBiquadFilter();
		lp.type = "lowpass";
		lp.frequency.value = 1200;
		lp.Q.value = 0.3;
		this.padBus = ctx.createGain();
		this.padBus.gain.value = 0.22;
		this.padBus.connect(lp).connect(this.master);

		// Chimes go through a soft feedback delay for a spacious, reverberant feel.
		this.chimeBus = ctx.createGain();
		this.chimeBus.gain.value = 0.1;
		const delay = ctx.createDelay(2);
		delay.delayTime.value = 0.62;
		const fb = ctx.createGain();
		fb.gain.value = 0.45;
		const dlp = ctx.createBiquadFilter();
		dlp.type = "lowpass";
		dlp.frequency.value = 2400;
		this.chimeBus.connect(this.master);
		this.chimeBus.connect(delay);
		delay.connect(dlp).connect(fb).connect(delay);
		dlp.connect(this.master);

		// Rain: looping pink-ish noise through a band-pass, faded in only when enabled.
		const len = ctx.sampleRate * 4;
		const buf = ctx.createBuffer(1, len, ctx.sampleRate);
		const data = buf.getChannelData(0);
		let last = 0;
		for (let i = 0; i < len; i++) {
			last = 0.97 * last + 0.03 * (Math.random() * 2 - 1);
			data[i] = last * 6;
		}
		const noise = ctx.createBufferSource();
		noise.buffer = buf;
		noise.loop = true;
		const bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.frequency.value = 900;
		bp.Q.value = 0.4;
		this.rainGain = ctx.createGain();
		this.rainGain.gain.value = 0;
		noise.connect(bp).connect(this.rainGain).connect(this.master);
		noise.start();
		this.rain = this._rain;

		this.playing = true;
		this.playChord();
		this.timers.push(window.setInterval(() => this.playChord(), CHORD_SECONDS * 1000));
		this.scheduleChime();
	}

	private playChord() {
		const ctx = this.ctx;
		if (!ctx || !this.padBus) return;
		const now = ctx.currentTime;
		// Fade out the previous chord slowly while the next fades in (crossfade, no gaps).
		for (const v of this.voices) {
			v.gain.gain.cancelScheduledValues(now);
			v.gain.gain.setValueAtTime(v.gain.gain.value, now);
			v.gain.gain.linearRampToValueAtTime(0, now + 6);
			for (const o of v.osc) o.stop(now + 6.2);
		}
		this.voices = [];
		const chord = CHORDS[this.chordIdx++ % CHORDS.length];
		for (const f of chord) {
			const g = ctx.createGain();
			g.gain.value = 0;
			g.gain.linearRampToValueAtTime(0.25, now + 5);
			g.connect(this.padBus);
			// Two slightly detuned oscillators per note for a soft chorus.
			const oscs = [-4, 4].map((cents) => {
				const o = ctx.createOscillator();
				o.type = "sine";
				o.frequency.value = f;
				o.detune.value = cents;
				o.connect(g);
				o.start(now);
				return o;
			});
			this.voices.push({osc: oscs, gain: g});
		}
	}

	private scheduleChime() {
		if (!this.playing) return;
		const wait = 2500 + Math.random() * 5000;
		this.timers.push(
			window.setTimeout(() => {
				this.chime();
				this.scheduleChime();
			}, wait)
		);
	}

	private chime() {
		const ctx = this.ctx;
		if (!ctx || !this.chimeBus) return;
		const now = ctx.currentTime;
		const f = PENTA[Math.floor(Math.random() * PENTA.length)];
		const o = ctx.createOscillator();
		o.type = "triangle";
		o.frequency.value = f;
		const g = ctx.createGain();
		g.gain.value = 0;
		g.gain.linearRampToValueAtTime(0.5, now + 0.02);
		g.gain.exponentialRampToValueAtTime(0.0001, now + 3.5);
		o.connect(g).connect(this.chimeBus);
		o.start(now);
		o.stop(now + 3.6);
	}

	async stop() {
		if (!this.playing || !this.ctx || !this.master) return;
		this.playing = false;
		for (const t of this.timers) {
			clearInterval(t);
			clearTimeout(t);
		}
		this.timers = [];
		const ctx = this.ctx;
		this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.4); // fade out
		await new Promise((r) => setTimeout(r, 1500));
		await ctx.close();
		this.ctx = null;
		this.master = this.padBus = this.chimeBus = this.rainGain = null;
		this.voices = [];
	}
}
