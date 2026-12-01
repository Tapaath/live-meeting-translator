// Audio capture helpers: microphone, meeting (tab / screen) audio, or both mixed.
// Produces a single MediaStream, a level meter, and an optional 16 kHz PCM16 tap
// (used to feed the Azure Speech SDK push stream).

export async function listMicrophones() {
  try {
    // Labels are only visible after permission was granted once.
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter(d => d.kind === 'audioinput');
  } catch { return []; }
}

async function getMic(deviceId) {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
}

async function getMeetingAudio() {
  // Chrome / Edge require video:true to show the picker. User must tick "Share tab audio"
  // (or "Share system audio" when sharing the entire screen on Windows).
  const s = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    systemAudio: 'include',
    preferCurrentTab: false,
  });
  if (s.getAudioTracks().length === 0) {
    s.getTracks().forEach(t => t.stop());
    throw new Error('ไม่มีเสียงถูกแชร์ (No audio shared). ตอนเลือกแท็บ/หน้าจอ ให้ติ๊ก "Share tab audio" หรือ "Share system audio" ด้วย');
  }
  // We only need audio. Keep the video track alive (stopping it ends the share in some browsers)
  // but disable it so it costs nothing.
  s.getVideoTracks().forEach(t => { t.enabled = false; });
  return s;
}

/**
 * Open an audio capture session.
 * @param {'mic'|'meeting'|'mix'} source
 * @param {{deviceId?:string, onLevel?:(n:number)=>void, onPcm16?:(buf:ArrayBuffer)=>void, onEnded?:()=>void}} opts
 */
export async function openAudio(source, opts = {}) {
  const raw = [];
  if (source === 'mic' || source === 'mix') raw.push(await getMic(opts.deviceId));
  if (source === 'meeting' || source === 'mix') {
    try { raw.push(await getMeetingAudio()); }
    catch (e) { raw.forEach(s => s.getTracks().forEach(t => t.stop())); throw e; }
  }

  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  const mixer = ctx.createGain();
  mixer.connect(dest);
  for (const s of raw) {
    const src = ctx.createMediaStreamSource(new MediaStream(s.getAudioTracks()));
    src.connect(mixer);
    s.getTracks().forEach(t => t.addEventListener('ended', () => opts.onEnded && opts.onEnded()));
  }

  // Level meter
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  mixer.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  let raf = 0;
  const tick = () => {
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    opts.onLevel && opts.onLevel(Math.min(1, rms * 4));
    raf = requestAnimationFrame(tick);
  };
  tick();

  // PCM16 @16 kHz tap (AudioWorklet loaded from a Blob so no extra file is needed)
  let worklet = null;
  if (opts.onPcm16) {
    const code = `
      class PcmTap extends AudioWorkletProcessor {
        process(inputs) {
          const ch = inputs[0] && inputs[0][0];
          if (ch) this.port.postMessage(ch.slice(0));
          return true;
        }
      }
      registerProcessor('pcm-tap', PcmTap);`;
    const url = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    worklet = new AudioWorkletNode(ctx, 'pcm-tap', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    mixer.connect(worklet);

    const ratio = ctx.sampleRate / 16000;
    let pending = [];
    let pendingLen = 0;
    let leftover = new Float32Array(0); // source samples not yet consumed
    worklet.port.onmessage = (ev) => {
      const block = ev.data; // Float32Array at ctx.sampleRate
      const input = new Float32Array(leftover.length + block.length);
      input.set(leftover, 0);
      input.set(block, leftover.length);
      const outLen = Math.floor(input.length / ratio);
      const out = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        // Box-filter average over the source window (cheap anti-aliasing)
        const start = Math.floor(i * ratio);
        const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
        let acc = 0;
        for (let j = start; j < end; j++) acc += input[j];
        const v = acc / (end - start);
        out[i] = Math.max(-1, Math.min(1, v)) * 0x7fff;
      }
      leftover = input.slice(Math.floor(outLen * ratio));
      pending.push(out);
      pendingLen += out.length;
      if (pendingLen >= 1600) { // ~100 ms
        const merged = new Int16Array(pendingLen);
        let o = 0;
        for (const p of pending) { merged.set(p, o); o += p.length; }
        pending = []; pendingLen = 0;
        opts.onPcm16(merged.buffer);
      }
    };
  }

  if (ctx.state === 'suspended') await ctx.resume();

  return {
    stream: dest.stream,
    close() {
      cancelAnimationFrame(raf);
      try { worklet && worklet.disconnect(); } catch {}
      raw.forEach(s => s.getTracks().forEach(t => t.stop()));
      ctx.close().catch(() => {});
    },
  };
}
