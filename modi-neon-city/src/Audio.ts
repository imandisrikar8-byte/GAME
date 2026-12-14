export class Audio {
  private context: AudioContext | null = null;
  private lastTrafficHorn = 0;
  private lastImpact = 0;
  private lastPunch = 0;
  private lastSiren = 0;
  private lastGremlinGag = 0;
  private lastMachineGunShot = 0;
  private clubMusicActive = false;
  private nextClubBeatTime = 0;
  private clubBeatStep = 0;
  private clubNoiseBuffer: AudioBuffer | null = null;
  private machineGunNoiseBuffer: AudioBuffer | null = null;
  private cinemaAudioActive = false;
  private nextCinemaCueTime = 0;
  private cinemaCueIndex = 0;

  unlock(): void {
    if (!this.context) this.context = new window.AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  updateClubMusic(insideClub: boolean): void {
    if (!insideClub) {
      this.clubMusicActive = false;
      return;
    }

    const context = this.context;
    if (!context || context.state !== 'running') return;
    if (!this.clubMusicActive) {
      this.clubMusicActive = true;
      this.clubBeatStep = 0;
      this.nextClubBeatTime = context.currentTime + 0.04;
    }

    while (this.nextClubBeatTime < context.currentTime + 0.12) {
      this.scheduleClubBeat(context, this.nextClubBeatTime, this.clubBeatStep);
      this.nextClubBeatTime += 0.25;
      this.clubBeatStep++;
    }
  }

  playNeonDrink(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;

    const sip = context.createBufferSource();
    const sipFilter = context.createBiquadFilter();
    const sipGain = context.createGain();
    sip.buffer = this.getClubNoiseBuffer(context);
    sipFilter.type = 'lowpass';
    sipFilter.frequency.setValueAtTime(1150, now);
    sipFilter.frequency.exponentialRampToValueAtTime(360, now + 0.24);
    sipGain.gain.setValueAtTime(0.0001, now);
    sipGain.gain.exponentialRampToValueAtTime(0.045, now + 0.025);
    sipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    sip.connect(sipFilter);
    sipFilter.connect(sipGain);
    sipGain.connect(context.destination);
    sip.start(now);
    sip.stop(now + 0.26);

    for (const [index, frequency] of [1046.5, 1568] .entries()) {
      const start = now + 0.18 + index * 0.045;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.09, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.23);
    }
  }

  playBikeRev(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(92, now);
    oscillator.frequency.exponentialRampToValueAtTime(520, now + 0.32);
    oscillator.frequency.exponentialRampToValueAtTime(310, now + 0.78);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1300, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.3);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.12, now + 0.045);
    gain.gain.setValueAtTime(0.1, now + 0.34);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.84);
  }

  playSlayChime(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    for (const [index, frequency] of [784, 1174.66, 1567.98].entries()) {
      const start = now + index * 0.095;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.095, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.25);
    }
  }

  playGremlinGag(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - this.lastGremlinGag < 0.45) return;
    this.lastGremlinGag = now;

    const lowOscillator = context.createOscillator();
    const lowGain = context.createGain();
    lowOscillator.type = 'sawtooth';
    lowOscillator.frequency.setValueAtTime(150, now);
    lowOscillator.frequency.exponentialRampToValueAtTime(48, now + 0.42);
    lowGain.gain.setValueAtTime(0.0001, now);
    lowGain.gain.exponentialRampToValueAtTime(0.1, now + 0.018);
    lowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
    lowOscillator.connect(lowGain);
    lowGain.connect(context.destination);
    lowOscillator.start(now);
    lowOscillator.stop(now + 0.48);

    const whistle = context.createOscillator();
    const whistleGain = context.createGain();
    whistle.type = 'sine';
    whistle.frequency.setValueAtTime(1180, now + 0.035);
    whistle.frequency.exponentialRampToValueAtTime(360, now + 0.39);
    whistleGain.gain.setValueAtTime(0.0001, now + 0.035);
    whistleGain.gain.exponentialRampToValueAtTime(0.045, now + 0.065);
    whistleGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    whistle.connect(whistleGain);
    whistleGain.connect(context.destination);
    whistle.start(now + 0.035);
    whistle.stop(now + 0.44);
  }

  playElevatorDing(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    for (const [index, frequency] of [740, 988].entries()) {
      const start = now + index * 0.13;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.11, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.44);
    }
  }

  playMallChime(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    for (const [index, frequency] of [587.33, 880].entries()) {
      const start = now + index * 0.08;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.26);
    }
  }

  updateCinemaAudio(insideTheater: boolean): void {
    if (!insideTheater) {
      this.cinemaAudioActive = false;
      return;
    }
    const context = this.context;
    if (!context || context.state !== 'running') return;
    if (!this.cinemaAudioActive) {
      this.cinemaAudioActive = true;
      this.cinemaCueIndex = 0;
      this.nextCinemaCueTime = context.currentTime + 0.05;
    }
    while (this.nextCinemaCueTime < context.currentTime + 0.12) {
      this.scheduleCinemaCue(context, this.nextCinemaCueTime, this.cinemaCueIndex);
      this.nextCinemaCueTime += 1.15;
      this.cinemaCueIndex++;
    }
  }

  playHorn(frequency = 176, respectTrafficLimit = false): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;

    const now = context.currentTime;
    if (respectTrafficLimit && now - this.lastTrafficHorn < 1.25) return;
    this.lastTrafficHorn = now;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.16, now + 0.035);
    gain.gain.setValueAtTime(0.16, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
    gain.connect(context.destination);

    for (const [ratio, type] of [[1, 'triangle'], [1.48, 'sawtooth']] as const) {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency * ratio, now);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * ratio * 0.92, now + 0.5);
      oscillator.connect(gain);
      oscillator.start(now);
      oscillator.stop(now + 0.6);
    }
  }

  playImpact(intensity: number): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;

    const now = context.currentTime;
    if (now - this.lastImpact < 0.12) return;
    this.lastImpact = now;

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(180 + intensity * 65, now);
    oscillator.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    gain.gain.setValueAtTime(Math.min(0.22, 0.06 + intensity * 0.018), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.2);

    const metallic = context.createOscillator();
    const metallicGain = context.createGain();
    metallic.type = 'sawtooth';
    metallic.frequency.setValueAtTime(980 + intensity * 17, now);
    metallic.frequency.exponentialRampToValueAtTime(170, now + 0.11);
    metallicGain.gain.setValueAtTime(0.0001, now);
    metallicGain.gain.exponentialRampToValueAtTime(Math.min(0.12, 0.025 + intensity * 0.004), now + 0.008);
    metallicGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    metallic.connect(metallicGain);
    metallicGain.connect(context.destination);
    metallic.start(now);
    metallic.stop(now + 0.14);

    const noiseLength = Math.floor(context.sampleRate * 0.075);
    const noiseBuffer = context.createBuffer(1, noiseLength, context.sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = (Math.random() * 2 - 1) * (1 - i / noiseData.length);
    const noise = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const noiseGain = context.createGain();
    noise.buffer = noiseBuffer;
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(720, now);
    noiseGain.gain.setValueAtTime(Math.min(0.08, 0.018 + intensity * 0.003), now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(context.destination);
    noise.start(now);
  }

  playPunch(hit: boolean): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - this.lastPunch < 0.16) return;
    this.lastPunch = now;

    const length = Math.floor(context.sampleRate * 0.13);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(hit ? 1150 : 1850, now);
    filter.Q.setValueAtTime(0.65, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(hit ? 0.16 : 0.09, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start(now);

    if (hit) this.playImpact(2.4);
  }

  playMachineGunShot(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - this.lastMachineGunShot < 0.045) return;
    this.lastMachineGunShot = now;

    const oscillator = context.createOscillator();
    const toneGain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(165, now);
    oscillator.frequency.exponentialRampToValueAtTime(62, now + 0.075);
    toneGain.gain.setValueAtTime(0.0001, now);
    toneGain.gain.exponentialRampToValueAtTime(0.065, now + 0.004);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    oscillator.connect(toneGain);
    toneGain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.09);

    if (!this.machineGunNoiseBuffer) {
      const length = Math.floor(context.sampleRate * 0.045);
      this.machineGunNoiseBuffer = context.createBuffer(1, length, context.sampleRate);
      const samples = this.machineGunNoiseBuffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) {
        samples[index] = (Math.random() * 2 - 1) * (1 - index / samples.length);
      }
    }
    const noise = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const noiseGain = context.createGain();
    noise.buffer = this.machineGunNoiseBuffer;
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(740, now);
    noiseGain.gain.setValueAtTime(0.055, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(context.destination);
    noise.start(now);
    noise.stop(now + 0.052);
  }

  playPedestrianImpact(intensity: number): void {
    this.playImpact(Math.min(12, Math.max(2, intensity * 0.72)));
  }

  playSiren(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    if (now - this.lastSiren < 0.82) return;
    this.lastSiren = now;

    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(560, now);
    oscillator.frequency.exponentialRampToValueAtTime(880, now + 0.34);
    oscillator.frequency.setValueAtTime(880, now + 0.37);
    oscillator.frequency.exponentialRampToValueAtTime(560, now + 0.72);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.075, now + 0.045);
    gain.gain.setValueAtTime(0.075, now + 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now);
    oscillator.stop(now + 0.84);
  }

  private scheduleClubBeat(context: AudioContext, time: number, step: number): void {
    if (step % 2 === 0) {
      const kick = context.createOscillator();
      const kickGain = context.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(step % 8 === 0 ? 112 : 84, time);
      kick.frequency.exponentialRampToValueAtTime(42, time + 0.16);
      kickGain.gain.setValueAtTime(0.0001, time);
      kickGain.gain.exponentialRampToValueAtTime(0.22, time + 0.008);
      kickGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.2);
      kick.connect(kickGain);
      kickGain.connect(context.destination);
      kick.start(time);
      kick.stop(time + 0.21);
    }

    const hat = context.createBufferSource();
    const highpass = context.createBiquadFilter();
    const hatGain = context.createGain();
    hat.buffer = this.getClubNoiseBuffer(context);
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(6800, time);
    hatGain.gain.setValueAtTime(0.0001, time);
    hatGain.gain.exponentialRampToValueAtTime(step % 2 === 0 ? 0.022 : 0.035, time + 0.003);
    hatGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    hat.connect(highpass);
    highpass.connect(hatGain);
    hatGain.connect(context.destination);
    hat.start(time);
    hat.stop(time + 0.05);
  }

  private getClubNoiseBuffer(context: AudioContext): AudioBuffer {
    if (this.clubNoiseBuffer) return this.clubNoiseBuffer;
    const length = Math.floor(context.sampleRate * 0.3);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.clubNoiseBuffer = buffer;
    return buffer;
  }

  private scheduleCinemaCue(context: AudioContext, time: number, cue: number): void {
    const root = [110, 123.47, 98][cue % 3];
    for (const [index, ratio] of [1, 1.5, 2].entries()) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = index === 0 ? 'sine' : 'triangle';
      oscillator.frequency.setValueAtTime(root * ratio, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.035 : 0.012, time + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.95);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(time);
      oscillator.stop(time + 0.98);
    }
  }
}
