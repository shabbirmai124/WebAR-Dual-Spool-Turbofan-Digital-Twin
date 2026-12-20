export function createSoundCues() {
  let context;
  let enabled = false;
  function unlock() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      context ||= new AudioContextClass();
      if (context.state === 'suspended') context.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  function play(kind) {
    if (!enabled || !context || context.state !== 'running') return;
    const notes = {
      open: [180, 260, 0.45],
      select: [740, 980, 0.09],
      reset: [360, 170, 0.18]
    };
    const [start, end, duration] = notes[kind] || notes.select;
    const time = context.currentTime;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(start, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.035, time + duration * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  return {
    play,
    unlock,
    setEnabled(value) {
      enabled = Boolean(value);
      return enabled;
    },
    dispose() { if (context) context.close().catch(() => {}); }
  };
}

export async function drawShareCode(canvas, url) {
  const { default: QRCode } = await import('qrcode');
  await QRCode.toCanvas(canvas, url, { width: 360, margin: 2, errorCorrectionLevel: 'M' });
}

export function saveSceneSnapshot(renderer, scene, camera, assetName, video = null) {
  renderer.render(scene, camera);
  const canvas = document.createElement('canvas');
  canvas.width = renderer.domElement.width;
  canvas.height = renderer.domElement.height + 48;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#07101e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (video && video.videoWidth && video.videoHeight) {
    const height = canvas.height - 48;
    const scale = Math.max(canvas.width / video.videoWidth, height / video.videoHeight);
    const width = video.videoWidth * scale;
    const scaledHeight = video.videoHeight * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, height);
    ctx.clip();
    ctx.drawImage(video, (canvas.width - width) / 2, (height - scaledHeight) / 2, width, scaledHeight);
    ctx.restore();
  }
  ctx.drawImage(renderer.domElement, 0, 0);
  ctx.fillStyle = '#67e8f9';
  ctx.font = 'bold 18px system-ui';
  ctx.fillText('DESK TELEMETRY PORTAL · ' + assetName, 16, canvas.height - 17);
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'desk-portal-' + assetName + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
