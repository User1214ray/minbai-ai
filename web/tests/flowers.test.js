import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {attachFlower, clearFlowerHistory} from '../src/mascotFlower.js';

test('every rolling hundred offers has distinct geometry or colors, including after remount', () => {
  clearFlowerHistory();
  const signatures = [];
  for (let visit=0; visit<4; visit++) {
    const model = new THREE.Group();
    const wrist = new THREE.Group();
    wrist.name = 'WristR';
    model.add(wrist);
    const update = attachFlower(THREE,model);
    const bloom = wrist.children[0].children[0];
    function signature() {
      return JSON.stringify(bloom.children.filter(p=>p.visible).map(p=>[
        p.position.toArray(),p.scale.toArray(),p.rotation.z,p.material.color.getHex()
      ]));
    }
    for (let offer=0; offer<75; offer++) {
      update(false,0);
      update(true,.1);
      assert.equal(bloom.visible,false);
      update(true,1);
      const shown = signature();
      assert.ok(!signatures.slice(-99).includes(shown));
      signatures.push(shown);
      update(true,2);
      assert.equal(signature(),shown);
    }
  }
});
