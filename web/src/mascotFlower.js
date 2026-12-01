// Ring entries specify petal count, distance from the center, width and length.
const shapes = [
  {name:'poppy', rings:[[4,.020,.031,.031]], center:.011},
  {name:'daisy', rings:[[14,.030,.009,.026]], center:.016},
  {name:'cosmos', rings:[[8,.027,.017,.026]], center:.010},
  {name:'dahlia', rings:[[12,.030,.010,.025],[9,.019,.010,.019],[6,.009,.009,.013]], center:.007},
  {name:'peony', rings:[[7,.025,.023,.030],[6,.016,.021,.020],[4,.007,.014,.014]], center:.006},
  {name:'sunflower', rings:[[15,.033,.009,.023],[14,.029,.008,.021]], center:.023, disk:0x73411c},
  {name:'anemone', rings:[[7,.024,.020,.027]], center:.014, disk:0x403345},
  {name:'lily', rings:[[3,.029,.014,.033],[3,.022,.012,.029]], center:.008},
  {name:'buttercup', rings:[[5,.023,.021,.025]], center:.010},
  {name:'tulip', cup:true, rings:[[3,.013,.019,.032]], center:0},
  {name:'primrose', cluster:true, rings:[[5,.021,.020,.024]], center:.011},
  {name:'hydrangea', cluster:true, rings:[[4,.020,.023,.025]], center:.008}
];

const palettes = [
  [0xc81736,0xf45a60], [0xf37632,0xffbd6a], [0xeab326,0xffda70],
  [0xd73b80,0xff94bd], [0x9055c8,0xce9ef4], [0x4869bb,0xa3bff4],
  [0xf6d9c3,0xdf927b], [0xfbedea,0xe39ba8], [0xac3158,0xf79a58],
  [0xb983dc,0xffb5c6]
];
const styles = shapes.flatMap(shape => palettes.map(([outer,inner]) => ({shape,outer,inner})));
const storageKey = 'mingbai-flower-history-v1';
let recent = [];

export function clearFlowerHistory() {
  recent = [];
  try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
}

function drawFlower() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey));
    if (Array.isArray(saved)) recent = saved.filter(i => Number.isInteger(i) && styles[i]).slice(-99);
  } catch { /* Keep in-memory history when storage is unavailable. */ }
  const blocked = new Set(recent);
  const lastShape = styles[recent.at(-1)]?.shape;
  const choices = styles.map((_,i) => i).filter(i => !blocked.has(i) && styles[i].shape !== lastShape);
  const id = choices[Math.floor(Math.random()*choices.length)];
  recent = [...recent.slice(-98), id];
  try { sessionStorage.setItem(storageKey, JSON.stringify(recent)); } catch { /* Keep the in-memory draw. */ }
  return styles[id];
}

export function attachFlower(THREE, model) {
  const grip = new THREE.Group();
  grip.position.set(0, -.052, .006);
  model.getObjectByName('WristR').add(grip);
  const flower = new THREE.Group();
  grip.add(flower);
  flower.visible = false;
  const geometry = new THREE.SphereGeometry(1,16,12);
  const material = color => new THREE.MeshStandardMaterial({color,roughness:.78});
  const green = material(0x398249);
  const outer = material(0xffffff);
  const inner = material(0xffffff);
  const disk = material(0xffbc43);
  const petals = [];
  let used = 0;

  function oval(surface,x,y,z,a,b,c,angle=0) {
    let mesh = petals[used++];
    if (!mesh) {
      mesh = new THREE.Mesh(geometry,surface);
      petals.push(mesh);
      flower.add(mesh);
    }
    mesh.material = surface;
    mesh.position.set(x,y,z);
    mesh.scale.set(a,b,c);
    mesh.rotation.z = angle;
    mesh.visible = true;
  }

  function arrange({shape,outer:base,inner:accent}) {
    used = 0;
    outer.color.setHex(base);
    inner.color.setHex(accent);
    disk.color.setHex(shape.disk ?? 0xffbc43);
    oval(green,0,.05,0,.004,.079,.004);
    oval(green,.014,.064,0,.011,.024,.005,-.65);
    const heads = shape.cluster ? [[-.022,.122,.55],[.021,.127,.55],[0,.155,.59]] : [[0,.135,1]];
    for (const [x,y,size] of heads) {
      shape.rings.forEach(([count,r,w,h],layer) => {
        for (let i=0;i<count;i++) {
          const a = (i + (layer%2)*.5)*2*Math.PI/count;
          const tilt = shape.cup ? (i-1)*.47 : a;
          const dx = shape.cup ? (i-1)*r : -r*Math.sin(a);
          const dy = shape.cup ? Math.abs(i-1)*.005 : r*Math.cos(a);
          oval(layer%2 || (shape.cup && i===1) ? inner : outer, x+dx*size,y+dy*size,
            (layer*.012+(shape.cup && i===1 ? .009 : 0))*size,w*size,h*size,.009*size,tilt);
        }
      });
      if (shape.center) oval(disk,x,y,(shape.rings.length*.012+.004)*size,
        shape.center*size,shape.center*size,.008*size);
    }
    for (let i=used;i<petals.length;i++) petals[i].visible=false;
  }

  const world = new THREE.Quaternion();
  const upright = new THREE.Quaternion();
  let revealed = false;
  return function updateFlower(show,time) {
    if (!show || time <= .42) revealed = false;
    flower.visible = show && time > .42 && time < 2.68;
    if (!flower.visible) return;
    if (!revealed) {
      arrange(drawFlower());
      revealed = true;
    }
    flower.quaternion.copy(grip.getWorldQuaternion(world)).invert()
      .multiply(model.getWorldQuaternion(upright));
    flower.rotateZ(.22);
    flower.scale.setScalar(Math.min(1,(time-.42)/.16,(2.68-time)/.23));
  };
}
