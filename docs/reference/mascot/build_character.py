"""Build an editable glTF character from the original textured scan."""
import math
import struct
import io
from collections import defaultdict
from PIL import Image

from optimize_glb import DST, SRC, read_glb, shrink_texture, write_glb

g, source = read_glb(SRC)
views, accessors, data = [], [], bytearray()


def source_view(index):
    view = g["bufferViews"][index]
    start = view.get("byteOffset", 0)
    return source[start:start + view["byteLength"]]


def add_view(payload):
    data.extend(bytes(-len(data) % 4))
    views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(payload)))
    data.extend(payload)
    return len(views) - 1


def accessor(rows, fmt, kind, bounds=False):
    rows = list(rows)
    pack = struct.Struct("<" + fmt).pack
    item = dict(bufferView=add_view(b"".join(pack(*r) for r in rows)),
                componentType={"f": 5126, "H": 5123}[fmt[-1]], count=len(rows), type=kind)
    if bounds:
        item.update(min=list(map(min, zip(*rows))), max=list(map(max, zip(*rows))))
    accessors.append(item)
    return len(accessors) - 1


def world(v):
    x, z, neg_y = v
    return x, -neg_y, z


positions = list(map(world, struct.iter_unpack("<fff", source_view(0))))
normals = list(map(world, struct.iter_unpack("<fff", source_view(1))))
uv = list(struct.iter_unpack("<ff", source_view(2)))
triangles = struct.iter_unpack("<HHH", source_view(3))
nodes, joints, points = [], {}, {}


def joint(name, parent, point):
    index = len(nodes)
    joints[name] = index
    points[name] = point
    origin = points.get(parent, (0, 0, 0))
    nodes.append(dict(name=name, translation=[a-b for a, b in zip(point, origin)]))
    if parent:
        nodes[joints[parent]].setdefault("children", []).append(index)


joint("Root", None, (0, 0, 0))
joint("Body", "Root", (0, .2, .04))
joint("Neck", "Body", (0, .44, .06))
joint("Head", "Neck", (0, .46, .06))
joint("Tail", "Body", (0, .22, -.13))
joint("TailTip", "Tail", (0, .23, -.40))
for side, sign in (("L", 1), ("R", -1)):
    for name, parent, x, y, z in (
        ("Eye", "Head", .131, .576, .19),
        ("Shoulder", "Body", .187, .418, .053),
        ("Elbow", "Shoulder."+side, .220, .315, .054),
        ("Hip", "Body", .104, .155, .046),
        ("Knee", "Hip."+side, .107, .09, .046),
        ("Foot", "Knee."+side, .113, .043, .046)):
        joint(name+"."+side, parent, (sign*x, y, z))


def smooth(lo, hi, value):
    t = min(1, max(0, (value-lo)/(hi-lo)))
    return t*t*(3-2*t)


def blend(weights, target, amount):
    for key in weights:
        weights[key] *= 1-amount
    weights[target] = weights.get(target, 0) + amount


def classify(p, darkness):
    x, y, z = p
    side = ".L" if x >= 0 else ".R"
    x = abs(x)
    head = smooth(.402, .491, y)
    arm = (darkness * smooth(.13, .155, x) * (1-smooth(.412, .45, y))
           * smooth(.15, .179, y) * smooth(-.09, -.008, z))
    leg = (1-smooth(.13, .17, y)) * smooth(-.07, -.01, z)
    tail = (1-smooth(-.19, -.106, z)) * (1-smooth(.30, .39, y))
    eye_distance = ((x-.131)/.026)**2 + ((y-.576)/.029)**2 + ((z-.19)/.039)**2
    eye = 1-smooth(.72, 2.2, eye_distance)
    w = {"Body": 1}
    blend(w, "Head", head)
    blend(w, "Eye"+side, eye)
    blend(w, "Shoulder"+side, arm)
    blend(w, "Elbow"+side, arm*(1-smooth(.287, .342, y)))
    blend(w, "Hip"+side, leg)
    blend(w, "Knee"+side, leg*(1-smooth(.073, .106, y)))
    blend(w, "Foot"+side, leg*(1-smooth(.032, .057, y)))
    blend(w, "Tail", tail)
    blend(w, "TailTip", tail*(1-smooth(-.48, -.34, z)))
    label = max([(1-max(head, arm, leg, tail, eye), "TorsoMesh"),
                 (head*(1-eye), "HeadMesh"), (eye, "EyeMesh"+side),
                 (arm, "ArmMesh"+side), (leg, "LegMesh"+side), (tail, "TailMesh")])[1]
    best = sorted(w.items(), key=lambda kv: -kv[1])[:4]
    total = sum(v for _, v in best)
    return label, tuple(joints[k] for k, _ in best), tuple(v/total for _, v in best)


texture = Image.open(io.BytesIO(source_view(g["images"][0]["bufferView"]))).convert("RGB")
tones = defaultdict(list)
for p, (u, v) in zip(positions, uv):
    texel = texture.getpixel((round(u*(texture.width-1)), round(v*(texture.height-1))))
    tones[p].append(1-smooth(72, 175, sum(texel)/3))
classified = [classify(p, sum(tones[p])/len(tones[p])) for p in positions]
parts = defaultdict(list)
for tri in triangles:
    labels = [classified[i][0] for i in tri]
    parts[max(labels, key=labels.count)].append(tri)

def attachment_weights(name, p):
    if name.startswith("ArmMesh"):
        side = name[-2:]
        elbow = 1-smooth(.287, .342, p[1])
        return ((joints["Shoulder"+side], joints["Elbow"+side], 0, 0),
                (1-elbow, elbow, 0, 0))
    return classify(p, 0)[1:]


def close_arm_socket(name):
    # Cancel interior edges by position, including duplicated UV seam vertices.
    edges = {}
    for triangle in parts[name]:
        for i, j in zip(triangle, triangle[1:]+triangle[:1]):
            key = tuple(sorted((positions[i], positions[j])))
            if key in edges:
                del edges[key]
            else:
                edges[key] = (i, j)
    rim = {positions[i] for edge in edges.values() for i in edge}
    center = tuple(sum(p[k] for p in rim)/len(rim) for k in range(3))
    side = 1 if center[0] > 0 else -1
    for arm in (True, False):
        target = name if arm else "TorsoMesh"
        normal_x = -side if arm else side
        # Sample solid interior fur, keeping the white flank and black arm distinct.
        sample = min((i for tri in parts[target] for i in tri),
                     key=lambda i: math.dist(positions[i], (side*(.238 if arm else .15),
                                                             .28, .065 if arm else .18)))
        def vertex(p):
            positions.append(p)
            normals.append((normal_x, 0, 0))
            uv.append(uv[sample])
            return len(positions)-1
        hub = vertex((center[0]+normal_x*.009, center[1], center[2]))
        ring = {p:vertex(p) for p in rim}
        for i,j in edges.values():
            a,b = ring[positions[i]], ring[positions[j]]
            parts[target].append((b,a,hub) if arm else (a,b,hub))


for side_name in ("ArmMesh.L", "ArmMesh.R"):
    close_arm_socket(side_name)

meshes, scene_nodes = [], [0]
for name, faces in parts.items():
    ids = list(dict.fromkeys(i for face in faces for i in face))
    local = {old: new for new, old in enumerate(ids)}
    weights = {i:attachment_weights(name, positions[i]) for i in ids}
    attrs = dict(POSITION=accessor((positions[i] for i in ids), "3f", "VEC3", True),
                 NORMAL=accessor((normals[i] for i in ids), "3f", "VEC3"),
                 TEXCOORD_0=accessor((uv[i] for i in ids), "2f", "VEC2"),
                 JOINTS_0=accessor((weights[i][0] for i in ids), "4H", "VEC4"),
                 WEIGHTS_0=accessor((weights[i][1] for i in ids), "4f", "VEC4"))
    indices = accessor(((local[i],) for face in faces for i in face), "H", "SCALAR")
    scene_nodes.append(len(nodes))
    nodes.append(dict(name=name, mesh=len(meshes), skin=0))
    meshes.append(dict(name=name, primitives=[dict(attributes=attrs, indices=indices, material=0)]))

matrices = [(1,0,0,0, 0,1,0,0, 0,0,1,0, -x,-y,-z,1) for x,y,z in points.values()]
skin = dict(name="CharacterRig", joints=list(joints.values()), skeleton=0,
            inverseBindMatrices=accessor(matrices, "16f", "MAT4"))


def clip(name, times, rotations, heights):
    # Bake eased spacing into portable glTF keys. Keep the airborne root ballistic.
    samples = [(i, j / 8) for i in range(len(times)-1) for j in range(8)]
    samples.append((len(times)-2, 1))
    def interpolate(values, i, t):
        ease = t*t*(3-2*t)
        return values[i] + (values[i+1]-values[i])*ease
    frames = accessor(((times[i]+(times[i+1]-times[i])*t,) for i,t in samples),
                      "f", "SCALAR", True)
    channels, samplers = [], []

    def track(bone, path, values, fmt, kind):
        channels.append(dict(sampler=len(samplers), target=dict(node=joints[bone], path=path)))
        samplers.append(dict(input=frames, output=accessor(values, fmt, kind), interpolation="LINEAR"))

    def height(i, t):
        at = times[i] + (times[i+1]-times[i])*t
        if name == "Jump" and .22 <= at <= .68:
            phase = (at-.22)/.46
            return .17*4*phase*(1-phase)
        if name == "Jump" and .17 < at < .22:
            return -.017*(.22-at)/.05
        if name == "Jump" and .68 < at < .73:
            return -.017*(at-.68)/.05
        return interpolate(heights, i, t)
    track("Root", "translation", [(0,height(i,t),0) for i,t in samples], "3f", "VEC3")
    for bone, (axis, angles) in rotations.items():
        values = []
        for i,t in samples:
            angle = interpolate(angles, i, t)
            radians = math.radians(angle)/2
            q = [0, 0, 0, math.cos(radians)]
            q[axis] = math.sin(radians)
            values.append(q)
        track(bone, "rotation", values, "4f", "VEC4")
    return dict(name=name, channels=channels, samplers=samplers)


idle = {"Head": (2, [0,2,0,-2,0]), "Tail": (1,[0,14,0,-14,0]),
        "TailTip": (1,[-5,9,5,-9,-5])}
jump = {"Head": (0,[0,8,-6,-3,8,0]), "Tail": (0,[0,-12,22,16,-18,0]),
        "TailTip": (0,[0,0,12,22,-8,0])}
for side, sign in ((".L",1),(".R",-1)):
    idle["Shoulder"+side] = (0,[0,3*sign,0,-3*sign,0])
    jump["Shoulder"+side] = (2,[0,sign*9,sign*58,sign*40,sign*12,0])
    jump["Elbow"+side] = (0,[0,12,-22,-30,8,0])
    jump["Hip"+side] = (0,[0,-35,-12,-20,-35,0])
    jump["Knee"+side] = (0,[0,65,36,24,65,0])
    jump["Foot"+side] = (0,[0,-30,8,0,-30,0])
explain = {"Head": (2,[0,-9,-5,3,0]), "Shoulder.L": (2,[0,18,46,40,0]),
           "Elbow.L": (0,[0,-12,-36,-22,0])}
calm = {"Head": (0,[0,7,6,2,0]), "Body": (0,[0,3,2,1,0])}
clips = [clip("Idle", [0,.8,1.6,2.4,3.2], idle, [0,.003,0,.003,0]),
         clip("Jump", [0,.17,.36,.54,.73,.94], jump, [0,-.017,.09,.12,-.017,0]),
         clip("Explain",[0,.22,.49,.94,1.33],explain,[0]*5),
         clip("Comfort",[0,.36,.88,1.35,1.8],calm,[0]*5)]
image = g["images"][0]
jpeg, _, _ = shrink_texture(source_view(image["bufferView"]))
image.update(bufferView=add_view(jpeg), mimeType="image/jpeg")
data.extend(bytes(-len(data) % 4))
g.update(nodes=nodes, meshes=meshes, scenes=[dict(nodes=scene_nodes)], scene=0, skins=[skin],
         animations=clips, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(data))])
write_glb(DST.with_name("liukanshan-rigged.glb"), g, bytes(data))
print(f"Built {len(meshes)} parts, {len(joints)} joints, {len(clips)} clips.")
