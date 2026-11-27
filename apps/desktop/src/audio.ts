import { getChord } from "@harmony/core";
import * as Tone from "tone";

class Transport {
  element = new Audio();
  loop: [number, number] | null = null;
  playing = false;
  rate = 1;
  overlay = false;
  private grain: Tone.GrainPlayer | null = null;
  private grainOffset = 0;
  private grainStarted = 0;
  private sampler: Tone.Sampler | null = null;
  private samplerReady: Promise<void> | null = null;

  async load(url: string) {
    this.pause();
    this.element.crossOrigin = "anonymous";
    this.element.preload = "auto";
    this.element.src = url;
    this.element.load();
    this.grain?.dispose();
    this.grain = null;
    if (!("preservesPitch" in this.element)) {
      this.grain = new Tone.GrainPlayer({
        url,
        grainSize: 0.2,
        overlap: 0.1,
      }).toDestination();
      await Tone.loaded();
    }
  }

  /** Always reflects the exact hardware audio output clock (AVFoundation in macOS WKWebView). */
  get time() {
    if (this.grain && this.playing) {
      return this.grainOffset + (Tone.now() - this.grainStarted) * this.rate;
    }
    return this.element.currentTime || 0;
  }

  seek(t: number) {
    const time = Math.max(
      0,
      Math.min(
        Number.isFinite(this.element.duration)
          ? this.element.duration
          : Infinity,
        t,
      ),
    );
    this.element.currentTime = time;
    if (this.grain) {
      this.grainOffset = time;
      if (this.playing) {
        this.grain.stop();
        this.grain.start(Tone.now(), time);
        this.grainStarted = Tone.now();
      }
    }
  }

  async play() {
    if (this.grain) {
      await Tone.start();
      this.grainStarted = Tone.now();
      this.grainOffset = this.element.currentTime;
      this.grain.playbackRate = this.rate;
      this.grain.start(Tone.now(), this.grainOffset);
    } else {
      // Play directly through native AVFoundation HTMLAudioElement (no pointless Web Audio
      // MediaElementAudioSourceNode proxy, which causes macOS WKWebView startup buffer hitches!)
      this.element.preservesPitch = true;
      this.element.playbackRate = this.rate;
      await this.element.play();
    }
    this.playing = true;
  }

  pause() {
    const t = this.time;
    this.grain?.stop();
    this.element.pause();
    if (this.grain) this.element.currentTime = t;
    this.playing = false;
  }

  speed(rate: number) {
    const t = this.time;
    this.rate = rate;
    this.element.playbackRate = rate;
    if (this.grain) {
      this.grain.playbackRate = rate;
      this.seek(t);
    }
  }

  async audition(symbol: string) {
    await Tone.start();
    if (!this.sampler) {
      this.sampler = new Tone.Sampler({
        urls: {
          A2: "A2.mp3",
          C3: "C3.mp3",
          "D#3": "Ds3.mp3",
          "F#3": "Fs3.mp3",
          A3: "A3.mp3",
          C4: "C4.mp3",
          "D#4": "Ds4.mp3",
          "F#4": "Fs4.mp3",
          A4: "A4.mp3",
          C5: "C5.mp3",
        },
        baseUrl: "/samples/salamander/",
        release: 1,
      }).toDestination();
      this.samplerReady = Tone.loaded();
    }
    await this.samplerReady;
    const chord = getChord(symbol);
    const notes = chord.empty ? [symbol] : chord.notes.map((n) => n + "3");
    this.sampler.triggerAttackRelease(notes, "2n");
  }
}

export const transport = new Transport();
export const timecode = (t: number) =>
  `${String(Math.floor(t / 60)).padStart(2, "0")}:${(t % 60).toFixed(2).padStart(5, "0")}`;
