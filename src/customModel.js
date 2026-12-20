import * as THREE from 'three';
import { CONFIG } from './portalConfig.ts';
import { createHologramMaterial } from './shaders/hologramMaterial.js';

export async function loadCustomModel(renderer) {
  const [{ GLTFLoader }, { DRACOLoader }, { KTX2Loader }] = await Promise.all([
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/loaders/DRACOLoader.js'),
    import('three/examples/jsm/loaders/KTX2Loader.js')
  ]);
  const base = new URL(CONFIG.decoderBase, new URL('./', window.location.href)).href;
  const draco = new DRACOLoader().setDecoderPath(base);
  const ktx = new KTX2Loader().setTranscoderPath(base).detectSupport(renderer);
  try {
    const gltf = await new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx).loadAsync(CONFIG.customModelUrl);
    const model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model);
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
    if (!Number.isFinite(sphere.radius) || sphere.radius <= 0) throw new Error('Model has no usable bounds');
    const center = bounds.getCenter(new THREE.Vector3());
    const scale = 0.13 / sphere.radius;
    const root = new THREE.Group();
    model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
    const scaled = new THREE.Group();
    scaled.scale.setScalar(scale);
    scaled.add(model);
    root.add(scaled);
    const shaderMats = [];
    if (CONFIG.hologramCustomModel) {
      const shader = createHologramMaterial({ color: '#00f0ff', doubleSided: true });
      model.traverse(object => {
        if (!object.isMesh) return;
        const old = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of old) {
          for (const value of Object.values(material)) if (value?.isTexture) value.dispose();
          material.dispose();
        }
        object.material = shader;
      });
      shaderMats.push(shader);
    }
    return { root, shaderMats, wireMats: [], hotspots: [], updateAsset() {} };
  } finally {
    draco.dispose();
    ktx.dispose();
  }
}

