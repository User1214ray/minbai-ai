/**
 * 刘看山的 3D 舞台。
 *
 * 模型（混元 To3D 输出）没有骨骼也没有内置动画，所以全部动效都是对整体
 * 节点做程序化变换：呼吸、轻微摇摆、跟随指针的注视、点击时的一次小跳。
 * 视觉目标很克制 —— 首页上它应该像「在这里待着」，而不是一个转圈的展品。
 */

const MODEL_URL = `${import.meta.env.BASE_URL}models/liukanshan.glb`;

// 模型是正面对着相机生成的，略转一点才像「站在那儿」而不是证件照
const BASE_YAW = 0.42;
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

  function resize() {
    const parent = canvas.parentElement;
    if (!parent) return;
    const width = Math.max(1, Math.round(parent.clientWidth));
    const height = Math.max(1, Math.round(parent.clientHeight));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 竖屏时稍微退后一点，别让耳朵被裁掉
    camera.position.z = camera.aspect < 0.95 ? 2.46 : 2.26;
    camera.updateProjectionMatrix();
  }

  function applyPose(time, dt) {
    const idle = reducedMotion ? 0 : time;
    const sway = Math.sin(idle / 2400);
    const breath = Math.sin(idle / 1500);

    // 指针注视：快进慢出，避免抖动
    const ease = 1 - Math.pow(0.0016, Math.max(dt, 0.001));
    motion.gaze.x += (motion.target.x - motion.gaze.x) * ease;
    motion.gaze.y += (motion.target.y - motion.gaze.y) * ease;

    let hop = 0;
    let tilt = 0;
    let squash = 0;
    const since = (time - motion.pokeAt) / 1000;
    if (since >= 0 && since < 0.9) {
      const progress = since / 0.9;
      hop = Math.sin(progress * Math.PI) * 0.05;
      tilt = Math.sin(progress * Math.PI * 2) * 0.05;
      squash = Math.sin(progress * Math.PI) * 0.035;
    }

    rig.rotation.y = BASE_YAW + motion.gaze.x * 0.4 + sway * 0.045 + tilt;
    rig.rotation.x = motion.gaze.y * 0.16;
    rig.rotation.z = sway * 0.012;
    rig.position.y = hop + breath * 0.008;

    const stretch = 1 + squash * 0.6 - breath * 0.006;
    const widen = 1 - squash * 0.5 + breath * 0.005;
    const base = 1 / (size.y || 1);
    rig.scale.set(base * widen, base * stretch, base * widen);

    shadow.scale.setScalar(1 - hop * 1.6);
    shadow.material.opacity = 0.16 - hop * 0.7;
  }

  let raf = 0;
  let last = 0;
  let running = false;

  function frame(now) {
    if (!running) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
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
    motion.pokeAt = performance.now();
    if (reducedMotion) {
      applyPose(motion.pokeAt, 0.016);
      renderer.render(scene, camera);
      return;
    }
    start();
  }

  function onPointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    poke();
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
      canvas.removeEventListener('pointerdown', onPointerDown);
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
