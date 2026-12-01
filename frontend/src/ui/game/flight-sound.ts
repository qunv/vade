// Short synth tones leave space for Vade's spoken pronunciation.
export function playFlightSound(audio: AudioContext, wrong: boolean, complete: boolean) {
  if (audio.state !== "running") return;
  const start = audio.currentTime;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  const duration = complete ? 0.22 : 0.1;
  tone.type = wrong ? "triangle" : "sine";
  tone.frequency.setValueAtTime(wrong ? 220 : 560, start);
  tone.frequency.exponentialRampToValueAtTime(wrong ? 115 : complete ? 1120 : 800, start + duration);
  volume.gain.setValueAtTime(0.001, start);
  volume.gain.exponentialRampToValueAtTime(0.065, start + 0.008);
  volume.gain.exponentialRampToValueAtTime(0.001, start + duration);
  tone.connect(volume).connect(audio.destination);
  tone.onended = () => {
    tone.disconnect();
    volume.disconnect();
  };
  tone.start(start);
  tone.stop(start + duration);
}
