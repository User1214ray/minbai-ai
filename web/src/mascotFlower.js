export function attachFlower(THREE, model) {
  const grip = new THREE.Group();
  grip.position.set(0, -.052, .006);
  model.getObjectByName('WristR').add(grip);
  const flower = new THREE.Group();
  grip.add(flower);
  flower.visible = false;
  function material(color) {
    return new THREE.MeshStandardMaterial({color, roughness:.78});
  }
  const green = material(0x398249);
  const red = material(0xd82437);
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  function oval(x, y, z, a, b, c, surface, angle = 0) {
    const mesh = new THREE.Mesh(sphere, surface);
    mesh.position.set(x,y,z);
    mesh.scale.set(a,b,c);
    mesh.rotation.z = angle;
    flower.add(mesh);
  }
  oval(0,.05,0,.004,.079,.004,green);
  oval(.014,.064,0,.011,.024,.005,green,-.65);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    oval(-.023*Math.sin(angle), .135+.023*Math.cos(angle), 0,
      .022,.029,.012,red,angle);
  }
  oval(0,.135,.014,.014,.014,.009,material(0xffbc43));
  const world = new THREE.Quaternion();
  const upright = new THREE.Quaternion();
  return function updateFlower(show, time) {
    flower.visible = show && time > .42 && time < 2.68;
    if (!flower.visible) return;
    // Keep the stem upright in character space as the hand swings forward.
    flower.quaternion.copy(grip.getWorldQuaternion(world)).invert()
      .multiply(model.getWorldQuaternion(upright));
    flower.rotateZ(.22);
    const scale = Math.min(1, (time-.42)/.16, (2.68-time)/.23);
    flower.scale.setScalar(scale);
  };
}
