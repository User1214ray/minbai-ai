import {createPerformance} from './performance.js';
import {mascotFrame} from './mascotFraming.js';

const MODEL_URL = `${import.meta.env.BASE_URL}models/liukanshan-rigged.glb`;

const FORWARD = { x: 0, y: 0 };

export async function mountMascot(canvas, options = {}) {
  const { reducedMotion = false, onReady, onError } = options;

  let THREE;
  let GLTFLoader;
  try {
    THREE = await import('three');
    ({ GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'));
  } catch (error) {
    onError?.(error);
    return null;
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: true, powerPreference: 'high-performance',
      // 减少动效时只画一帧，必须保留缓冲，否则合成器取走内容后画面变空白
      preserveDrawingBuffer: reducedMotion
    });
  } catch (error) {
    onError?.(error);
    return null;
  }

  renderer.setClearAlpha(0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  camera.position.set(0, 0.72, 2.26);
  camera.lookAt(0, 0.52, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9d3e0, 2.1));
  const key = new THREE.DirectionalLight(0xffffff, 1.7);
  key.position.set(-1.8, 3.2, 2.6);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5);
  fill.position.set(2.4, 1.4, 1.6);
  scene.add(fill);
  // 背后补一盏，勾出耳朵和尾巴的白边，否则白身白底看不出轮廓
  const rim = new THREE.DirectionalLight(0xe8eef8, 0.85);
  rim.position.set(-1.2, 2.2, -2.6);
  scene.add(rim);

  let gltf;
  try {
    gltf = await new GLTFLoader().loadAsync(MODEL_URL);
  } catch (error) {
    onError?.(error);
    disposeRenderer(renderer);
    return null;
  }

  const model = gltf.scene;
  model.traverse(node => {
    if (!node.isMesh) return;
    node.frustumCulled = false;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    materials.forEach(material => {
      if (material.map) material.map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      material.metalness = 0;
      material.roughness = 0.82;
      material.envMapIntensity = 0.4;
    });
  });

  // 统一到「脚在原点、高度为 1」的坐标，相机取景就与模型原始尺度无关了
  const bounds = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  bounds.getSize(size);
  bounds.getCenter(center);

  const stage = new THREE.Group();
  model.position.set(-center.x, -bounds.min.y, -center.z);
  stage.add(model);

  const rig = new THREE.Group();
  rig.add(stage);
  rig.scale.setScalar(1 / (size.y || 1));
  rig.position.y = 0;
  scene.add(rig);

  const shadow = createContactShadow(THREE);
  shadow.position.y = 0.004;
  scene.add(shadow);

  const motion = {
    gaze: { x: 0, y: 0 },
    target: { x: 0, y: 0 },
    pokeAt: -1e9,
    pointerInside: false
  };

  const performanceRig = createPerformance(THREE, model, gltf.animations, reducedMotion, state => {
    canvas.dataset.pose = state;
  });
  canvas.dataset.pose = 'Idle';
  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const width = Math.max(1, Math.round(parent.clientWidth));
    const height = Math.max(1, Math.round(parent.clientHeight));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Include the nose and tail throughout a full turn, with room for gestures.
    const frame = mascotFrame(size, camera.aspect, camera.fov);
    camera.position.set(0, frame.targetY + frame.distance * .04, frame.distance);
    camera.far = Math.max(20, frame.distance + 4);
    camera.lookAt(0, frame.targetY, 0);
    camera.updateProjectionMatrix();
    if (reducedMotion) renderer.render(scene, camera);
  }

  function applyPose(time, dt) {
    performanceRig.tick(dt, motion.target);
    const height = model.getObjectByName('Root').position.y;
    shadow.scale.setScalar(1 - Math.max(0,height)*1.6);
    shadow.material.opacity = .16 - Math.max(0,height)*.65;
  }

  let raf = 0;
  let last = 0;
  let running = false;

  function frame(now) {
    if (!running) return;
    const dt = last ? (now - last) / 1000 : 0.016;
    last = now;
    applyPose(now, dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (running || reducedMotion) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  function onPointerMove(event) {
    if (press) {
      if (event.pointerId !== press.id) return;
      const dx = event.clientX - press.x;
      if (Math.hypot(dx, event.clientY - press.y) > 7) press.moved = true;
      if (press.turning) {
        rig.rotation.y = press.yaw + dx * Math.PI * 2 / canvas.clientWidth;
        if (reducedMotion) renderer.render(scene, camera);
      }
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    motion.target.x = clamp(nx, -1, 1);
    motion.target.y = clamp(ny, -1, 1);
  }

  function resetGaze() {
    motion.target.x = FORWARD.x;
    motion.target.y = FORWARD.y;
  }

  function poke() {
    performanceRig.tap();
    motion.pokeAt = performance.now();
    if (reducedMotion) {
      applyPose(motion.pokeAt, 0.016);
      renderer.render(scene, camera);
      return;
    }
    start();
  }

  function onCue(event) {
    if (event.detail === 'Release') performanceRig.release();
    else performanceRig.cue(event.detail);
    if (reducedMotion) {
      performanceRig.tick(0, motion.target);
      renderer.render(scene, camera);
    }
  }
  canvas.addEventListener('mascot-cue', onCue);

  let press = null;
  const holdMs = 300;
  function onPointerDown(event) {
    if (press || !event.isPrimary || event.button !== 0) return;
    press = {id:event.pointerId, x:event.clientX, y:event.clientY, yaw:rig.rotation.y,
      start:event.timeStamp, moved:false, turning:false};
    canvas.setPointerCapture(event.pointerId);
    press.timer = setTimeout(() => {
      press.turning = true;
      canvas.dataset.turning = 'true';
      resetGaze();
      if (canvas.dataset.pose === 'Greet') onCue({detail:'Idle'});
    }, holdMs);
  }

  function cancelPress(event) {
    if (!press || (event?.pointerId != null && event.pointerId !== press.id)) return;
    clearTimeout(press.timer);
    const id = press.id;
    press = null;
    delete canvas.dataset.turning;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }

  function onPointerUp(event) {
    if (!press || event.pointerId !== press.id) return;
    const tap = !press.turning && !press.moved && event.timeStamp - press.start < holdMs
      && Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 7;
    cancelPress(event);
    if (tap) poke();
  }

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
  const intersection = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        entries.forEach(entry => (entry.isIntersecting ? start() : stop()));
      }, { threshold: 0.1 })
    : null;

  resize();
  if (observer) observer.observe(canvas.parentElement || canvas);
  if (intersection) intersection.observe(canvas);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', cancelPress);
  canvas.addEventListener('lostpointercapture', cancelPress);
  window.addEventListener('blur', cancelPress);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', resetGaze);

  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener('visibilitychange', onVisibility);

  applyPose(performance.now(), 0.016);
  renderer.render(scene, camera);
  if (reducedMotion) {
    // 单帧模式下再补画一次，确保首帧已经进合成器，不会闪一下空白
    requestAnimationFrame(() => renderer.render(scene, camera));
  } else {
    start();
  }
  onReady?.();

  return {
    poke,
    dispose() {
      stop();
      performanceRig.dispose();
      canvas.removeEventListener('mascot-cue', onCue);
      canvas.removeEventListener('pointerdown', onPointerDown);
      cancelPress();
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', cancelPress);
      canvas.removeEventListener('lostpointercapture', cancelPress);
      window.removeEventListener('blur', cancelPress);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerleave', resetGaze);
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      intersection?.disconnect();
      scene.traverse(node => {
        if (node.isMesh) {
          node.geometry?.dispose();
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach(material => {
            material?.map?.dispose();
            material?.dispose();
          });
        }
      });
      shadow.geometry.dispose();
      shadow.material.map?.dispose();
      shadow.material.dispose();
      disposeRenderer(renderer);
    }
  };
}

function createContactShadow(THREE) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(31, 35, 41, 0.55)');
  gradient.addColorStop(0.55, 'rgba(31, 35, 41, 0.22)');
  gradient.addColorStop(1, 'rgba(31, 35, 41, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.CircleGeometry(0.34, 48);
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 0.16,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.y = 0.62;
  return mesh;
}

function disposeRenderer(renderer) {
  renderer.dispose();
  renderer.forceContextLoss?.();
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
