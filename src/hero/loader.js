import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG } from './config.js';
import { bytes } from './prefetch.js';

/** The `extensionsUsed` list of a .glb (or .gltf JSON) file, read from its bytes without parsing the model. */
function extensionsUsed(buffer) {
  try {
    const head = new DataView(buffer, 0, Math.min(buffer.byteLength, 20));
    const isGlb = head.byteLength >= 20 && head.getUint32(0, true) === 0x46546c67; // "glTF"
    const json = isGlb ? new Uint8Array(buffer, 20, head.getUint32(12, true)) : new Uint8Array(buffer);
    return JSON.parse(new TextDecoder().decode(json)).extensionsUsed ?? [];
  } catch {
    return [];
  }
}

/**
 * GLTFLoader that understands Draco, Meshopt and KTX2/Basis. The decoders are separate modules (7 more files
 * from the CDN), so they are imported only when a file lists their extension; the current models use none of them.
 * `load(url, onProgress, buffer?)` downloads (or takes the given bytes), attaches what the file needs, then parses.
 */
export function createGLTFLoader(renderer) {
  const loader = new GLTFLoader();
  const file = new THREE.FileLoader().setResponseType('arraybuffer');
  const disposers = [];
  let draco, ktx2, meshopt;
  async function attach(ext) {
    if (ext.includes('KHR_draco_mesh_compression')) draco ??= import('three/addons/loaders/DRACOLoader.js').then(({ DRACOLoader }) => {
      const d = new DRACOLoader().setDecoderPath(CONFIG.dracoPath);
      loader.setDRACOLoader(d); disposers.push(() => d.dispose());
    });
    if (ext.includes('KHR_texture_basisu')) ktx2 ??= import('three/addons/loaders/KTX2Loader.js').then(({ KTX2Loader }) => {
      const k = new KTX2Loader().setTranscoderPath(CONFIG.basisPath).detectSupport(renderer);
      loader.setKTX2Loader(k); disposers.push(() => k.dispose());
    });
    if (ext.some((e) => e === 'EXT_meshopt_compression' || e === 'KHR_meshopt_compression')) meshopt ??= import('three/addons/libs/meshopt_decoder.module.js')
      .then(({ MeshoptDecoder }) => { loader.setMeshoptDecoder(MeshoptDecoder); });
    await Promise.all([draco, ktx2, meshopt]);
  }
  async function load(url, onProgress = () => {}, buffer = null) {
    // With gzip/brotli the reported total may be the compressed size (or 0), so clamp.
    buffer ??= await file.loadAsync(url, (e) => { if (e.total) onProgress(Math.min(0.99, e.loaded / e.total)); });
    await attach(extensionsUsed(buffer));
    return loader.parseAsync(buffer, url.slice(0, url.lastIndexOf('/') + 1));
  }
  return { loader, load, dispose: () => disposers.splice(0).forEach((d) => d()) };
}

/**
 * Loads the site model (CONFIG.model): land, roads, buildings, playground, pool, gates and furniture, with the empties
 * that mark the clickable zones. Every mesh gets its shadow flags from the glTF extras, and all matrices are
 * frozen, because nothing in it moves by itself.
 */
export async function loadSite(renderer) {
  const gltf = createGLTFLoader(renderer), clickable = [];
  /** Another model file through the same decoders; resolves to its scene. */
  const file = async (path) => (await gltf.load(path, undefined, await bytes(path))).scene;
  const root = await file(CONFIG.model);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !!o.userData.castShadow; o.receiveShadow = !!o.userData.receiveShadow;
      if (!o.geometry.attributes.normal || o.userData.recomputeNormals) {
        o.geometry.computeVertexNormals();
        // GLTFLoader gives meshes stored without normals a flat-shaded material; the normals are smooth now, so use them
        if (o.material?.flatShading) { o.material.flatShading = false; o.material.needsUpdate = true; }
      }
    }
    if (o.userData.hotspotId && !o.name.startsWith('Hotspot_')) clickable.push(o);
    o.updateMatrix();
    o.matrixAutoUpdate = false; // skip per-frame matrix recomposition
  });
  root.updateMatrixWorld(true);
  return {
    root, file, clickable,
    terrain: root.getObjectByName('Terrain'),
    anchors: root.getObjectByName('Hotspots')?.children ?? [],
    dispose: gltf.dispose,
  };
}
