import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {mascotFrame} from '../src/mascotFraming.js';

test('the actual mascot fits at every turn, including animated poses and narrow stages', async () => {
  const bytes = readFileSync(new URL('../public/models/liukanshan-rigged.glb', import.meta.url));
  // Textures do not affect geometry; no browser/GPU is needed for this projection test.
  const loader = new GLTFLoader().register(() => ({name:'test-textures', loadTexture:() => Promise.resolve(new THREE.Texture())}));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength), '');
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x,-box.min.y,-center.z);
  const rig = new THREE.Group(); rig.add(model); rig.scale.setScalar(1/size.y);
  const mixer = new THREE.AnimationMixer(model);
  const camera = new THREE.PerspectiveCamera(28,1,.1,20);
  for (const clip of gltf.animations) {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).play();
    for (const fraction of [0,.25,.5,.75]) {
      action.time = clip.duration*fraction; mixer.update(0);
      for (let angle=0;angle<360;angle+=30) {
        rig.rotation.y=angle*Math.PI/180; rig.updateMatrixWorld(true);
        const posed = new THREE.Box3().setFromObject(rig,true);
        for (const aspect of [.6,.75,300/280,1.5]) {
          const frame=mascotFrame(size,aspect);
          camera.aspect=aspect;
          camera.position.set(0,frame.targetY+frame.distance*.04,frame.distance);
          camera.lookAt(0,frame.targetY,0);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
          for (const x of [posed.min.x,posed.max.x]) for(const y of [posed.min.y,posed.max.y]) for(const z of [posed.min.z,posed.max.z]) {
            const point=new THREE.Vector3(x,y,z).project(camera);
            assert.ok(Math.abs(point.x)<1 && Math.abs(point.y)<1 && Math.abs(point.z)<1,
              `${clip.name} ${fraction}, yaw ${angle}, aspect ${aspect}: ${point.toArray()}`);
          }
        }
      }
    }
  }
});
