export class Audio {
  private context: AudioContext | null = null;
  private lastTrafficHorn = 0;
  private lastImpact = 0;
  private lastPunch = 0;
  private lastSiren = 0;
  private lastGremlinGag = 0;
  private lastMachineGunShot = 0;
  private clubMusicActive = false;
  private clubOutput: GainNode | null = null;
  private nextClubBeatTime = 0;
  private clubBeatStep = 0;
  private clubNoiseBuffer: AudioBuffer | null = null;
  private machineGunNoiseBuffer: AudioBuffer | null = null;
  private cinemaAudioActive = false;
  private nextCinemaCueTime = 0;
  private cinemaCueIndex = 0;
  private streetMusicActive = false;
  private streetMusicOutput: GainNode | null = null;
  private streetMusicTargetGain = 0;
  private nextStreetMusicNoteTime = 0;
  private streetMusicStep = 0;
  private radioStation = 0;
  private radioOutput: GainNode | null = null;
  private nextRadioBeatTime = 0;
  private radioBeatStep = 0;

  unlock(): void {
    if (!this.context) this.context = new window.AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  get radioStationName(): string {
    return ['OFF', 'DARK TRAP', 'SYNTHWAVE', 'LO-FI CHILL'][this.radioStation] ?? 'OFF';
  }

  setRadioStation(station: number): void {
    this.radioStation = (Math.trunc(station) + 4) % 4;
    const context = this.context;
    if (!context) return;
    const output = this.getRadioOutput(context);
    const now = context.currentTime;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(this.radioStation === 0 ? 0.0001 : 0.17, now, 0.12);
    this.radioBeatStep = 0;
    this.nextRadioBeatTime = now + 0.04;
  }

  cycleRadioStation(): void {
    this.setRadioStation(this.radioStation + 1);
  }

  updateRadio(): void {
    const context = this.context;
    if (this.radioStation === 0 || !context || context.state !== 'running') return;
    const output = this.getRadioOutput(context);
    const bpm = this.radioStation === 1 ? 76 : this.radioStation === 2 ? 106 : 78;
    const beatLength = 60 / bpm;
    while (this.nextRadioBeatTime < context.currentTime + 0.12) {
      this.scheduleRadioBeat(context, this.nextRadioBeatTime, this.radioBeatStep++, output);
      this.nextRadioBeatTime += beatLength;
    }
  }

  updateClubMusic(insideClub: boolean): void {
    const context = this.context;
    if (!insideClub) {
      if (context && this.clubMusicActive && this.clubOutput) {
        const now = context.currentTime;
        this.clubOutput.gain.cancelScheduledValues(now);
        this.clubOutput.gain.setTargetAtTime(0.0001, now, 0.22);
      }
      this.clubMusicActive = false;
      return;
    }

    if (!context || context.state !== 'running') return;
    const output = this.getClubOutput(context);
    if (!this.clubMusicActive) {
      this.clubMusicActive = true;
      this.clubBeatStep = 0;
      const now = context.currentTime;
      this.nextClubBeatTime = now + 0.04;
      output.gain.cancelScheduledValues(now);
      output.gain.setTargetAtTime(0.42, now, 0.28);
    }

    while (this.nextClubBeatTime < context.currentTime + 0.12) {
      this.scheduleClubBeat(context, this.nextClubBeatTime, this.clubBeatStep, output);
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

  playCourtScore(): void {
    const context = this.context;
    if (!context || context.state !== 'running') return;
    const now = context.currentTime;
    for (const [index, frequency] of [523.25, 783.99, 1046.5].entries()) {
      const start = now + index * 0.055;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.075, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.34);
    }
  }

  updateStreetMusic(distanceSquared: number): void {
    const context = this.context;
    if (!context) return;
    const now = context.currentTime;
    if (context.state !== 'running' || distanceSquared > 15 * 15) {
      if (this.streetMusicActive && this.streetMusicOutput) {
        this.streetMusicOutput.gain.setTargetAtTime(0.0001, now, 0.24);
      }
      this.streetMusicActive = false;
      this.streetMusicTargetGain = 0;
      return;
    }

    const output = this.getStreetMusicOutput(context);
    const distance = Math.sqrt(Math.max(0, distanceSquared));
    const targetGain = Math.max(0.0001, (1 - distance / 15) * 0.065);
    if (Math.abs(targetGain - this.streetMusicTargetGain) > 0.003) {
      output.gain.setTargetAtTime(targetGain, now, 0.18);
      this.streetMusicTargetGain = targetGain;
    }
    if (!this.streetMusicActive) {
      this.streetMusicActive = true;
      this.streetMusicStep = 0;
      this.nextStreetMusicNoteTime = now + 0.03;
    }
    while (this.nextStreetMusicNoteTime < now + 0.12) {
      this.scheduleStreetMusicNote(context, this.nextStreetMusicNoteTime, this.streetMusicStep++);
      this.nextStreetMusicNoteTime += 0.62;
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

  private scheduleClubBeat(context: AudioContext, time: number, step: number, output: GainNode): void {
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
      kickGain.connect(output);
      kick.start(time);
      kick.stop(time + 0.21);

      const bass = context.createOscillator();
      const bassFilter = context.createBiquadFilter();
      const bassGain = context.createGain();
      const bassNotes = [55, 55, 73.42, 82.41, 65.41, 65.41, 73.42, 98];
      bass.type = 'sawtooth';
      bass.frequency.setValueAtTime(bassNotes[Math.floor(step / 2) % bassNotes.length], time);
      bassFilter.type = 'lowpass';
      bassFilter.frequency.setValueAtTime(280, time);
      bassGain.gain.setValueAtTime(0.0001, time);
      bassGain.gain.exponentialRampToValueAtTime(0.085, time + 0.012);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
      bass.connect(bassFilter);
      bassFilter.connect(bassGain);
      bassGain.connect(output);
      bass.start(time);
      bass.stop(time + 0.23);
    } else if (step % 4 === 1) {
      const chordRoots = [220, 196, 246.94, 174.61];
      const root = chordRoots[Math.floor(step / 4) % chordRoots.length];
      for (const [index, ratio] of [1, 1.25, 1.5].entries()) {
        const chord = context.createOscillator();
        const chordGain = context.createGain();
        chord.type = 'triangle';
        chord.frequency.setValueAtTime(root * ratio, time);
        chordGain.gain.setValueAtTime(0.0001, time);
        chordGain.gain.exponentialRampToValueAtTime(0.018 / (index + 1), time + 0.012);
        chordGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);
        chord.connect(chordGain);
        chordGain.connect(output);
        chord.start(time);
        chord.stop(time + 0.17);
      }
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
    hatGain.connect(output);
    hat.start(time);
    hat.stop(time + 0.05);
  }

  private scheduleRadioBeat(context: AudioContext, time: number, step: number, output: GainNode): void {
    const station = this.radioStation;
    const playTone = (
      frequency: number,
      endFrequency: number,
      duration: number,
      volume: number,
      type: OscillatorType,
    ): void => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, time);
      if (endFrequency > 0 && endFrequency !== frequency) {
        oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration * 0.72);
      }
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(volume, time + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      oscillator.connect(gain);
      gain.connect(output);
      oscillator.start(time);
      oscillator.stop(time + duration + 0.01);
    };
    const playNoise = (volume: number, cutoff: number, duration: number): void => {
      const noise = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      noise.buffer = this.getClubNoiseBuffer(context);
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(cutoff, time);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(volume, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(output);
      noise.start(time);
      noise.stop(time + duration + 0.01);
    };

    if (station === 1) {
      if (step % 4 === 0) playTone(104, 38, 0.28, 0.31, 'sine');
      if (step % 2 === 0) {
        const bassNotes = [55, 55, 49, 65, 58, 58, 73.42, 49];
        playTone(bassNotes[Math.floor(step / 2) % bassNotes.length] ?? 55, 0, 0.23, 0.09, 'triangle');
      }
      if (step % 4 === 2) playNoise(0.075, 1150, 0.13);
      playNoise(step % 2 === 0 ? 0.012 : 0.019, 6200, 0.035);
      return;
    }

    if (station === 2) {
      if (step % 2 === 0) playTone(112, 42, 0.24, 0.2, 'sine');
      if (step % 4 === 2) playNoise(0.052, 950, 0.16);
      if (step % 4 === 0) {
        const roots = [110, 98, 123.47, 87.31];
        const root = roots[Math.floor(step / 4) % roots.length] ?? 110;
        for (const ratio of [1, 1.5, 2]) playTone(root * ratio, root * ratio, 0.72, 0.018, 'triangle');
      }
      const melody = [440, 523.25, 659.25, 587.33, 392, 523.25, 493.88, 587.33];
      playTone(melody[step % melody.length] ?? 440, 0, 0.2, 0.028, 'sawtooth');
      return;
    }

    if (step % 4 === 0) playTone(92, 40, 0.27, 0.17, 'sine');
    if (step % 4 === 2) playNoise(0.035, 700, 0.14);
    if (step % 4 === 0) {
      const roots = [220, 196, 246.94, 174.61];
      const root = roots[Math.floor(step / 4) % roots.length] ?? 220;
      for (const ratio of [1, 1.2, 1.5]) playTone(root * ratio, root * ratio, 0.8, 0.014, 'triangle');
    }
    if (step % 2 === 1) playNoise(0.008, 6800, 0.03);
  }

  private getRadioOutput(context: AudioContext): GainNode {
    if (this.radioOutput) return this.radioOutput;
    const output = context.createGain();
    output.gain.value = 0.0001;
    output.connect(context.destination);
    this.radioOutput = output;
    return output;
  }

  private getClubOutput(context: AudioContext): GainNode {
    if (this.clubOutput) return this.clubOutput;
    const output = context.createGain();
    output.gain.value = 0.0001;
    output.connect(context.destination);
    this.clubOutput = output;
    return output;
  }

  private getStreetMusicOutput(context: AudioContext): GainNode {
    if (this.streetMusicOutput) return this.streetMusicOutput;
    const output = context.createGain();
    output.gain.value = 0.0001;
    output.connect(context.destination);
    this.streetMusicOutput = output;
    return output;
  }

  private scheduleStreetMusicNote(context: AudioContext, time: number, step: number): void {
    const notes = [196, 293.66, 246.94, 220, 174.61, 261.63, 196, 146.83];
    const frequency = notes[step % notes.length] ?? 196;
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(frequency, time);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1050, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.075, time + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.52);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.getStreetMusicOutput(context));
    oscillator.start(time);
    oscillator.stop(time + 0.54);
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
