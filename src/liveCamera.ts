import * as THREE from 'three';

// Orientation-assisted placement. Browsers do not expose positional SLAM here.
export function createLiveCamera(video: HTMLVideoElement, camera: THREE.PerspectiveCamera) {
  let stream: MediaStream | null = null;
  let active = false;
  let generation = 0;
  let reference: THREE.Quaternion | null = null;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const orientation = new THREE.Quaternion();
  const inverse = new THREE.Quaternion();
  const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.55, 0, 0));
  const correction = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const screen = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.38);
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const point = new THREE.Vector3();

  function onOrientation(event: DeviceOrientationEvent) {
    if (!active || event.alpha == null || event.beta == null || event.gamma == null) return;
    const rad = Math.PI / 180;
    euler.set(event.beta * rad, event.alpha * rad, -event.gamma * rad, 'YXZ');
    orientation.setFromEuler(euler).multiply(correction);
    const angle = window.screen.orientation?.angle || 0;
    orientation.multiply(screen.setFromAxisAngle(axis, -angle * rad));
    if (!reference) reference = orientation.clone().invert();
    camera.quaternion.copy(base).multiply(reference).multiply(orientation);
  }

  async function start() {
    const request = ++generation;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is unavailable in this browser.');
    const OrientationEvent = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
      requestPermission?: () => Promise<string>;
    };
    if (typeof OrientationEvent?.requestPermission === 'function') {
      OrientationEvent.requestPermission().catch(() => {});
    }
    const acquired = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } }, audio: false
    });
    if (request !== generation || document.hidden) {
      acquired.getTracks().forEach(track => track.stop());
      throw new Error('Camera start interrupted');
    }
    stream = acquired;
    video.srcObject = stream;
    try { await video.play(); } catch (error) { stop(); throw error; }
    active = true;
    reference = null;
    video.hidden = false;
    camera.position.set(0, 0, 0);
    camera.quaternion.copy(base);
    window.addEventListener('deviceorientation', onOrientation);
  }

  function stop() {
    generation++;
    active = false;
    window.removeEventListener('deviceorientation', onOrientation);
    if (stream) for (const track of stream.getTracks()) track.stop();
    stream = null;
    video.pause();
    video.srcObject = null;
    video.hidden = true;
    reference = null;
  }

  function intersect(x: number, y: number, rect: DOMRect, target: THREE.Vector3) {
    ndc.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1);
    camera.updateMatrixWorld();
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(plane, point) || point.distanceTo(camera.position) > 3) return false;
    target.copy(point);
    return true;
  }
  return { start, stop, intersect };
}
