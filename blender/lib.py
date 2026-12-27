"""Общие инструменты: детали, скелет, анимации, экспорт.

Координаты в сценариях моделей игровые: X влево от персонажа, Y вверх, Z вперёд.
Перевод в систему Blender выполняется здесь.
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
OUT = os.path.normpath(os.path.join(ROOT, '..', 'client', 'public', 'models'))
C = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))
CI = C.transposed()
FPS = 30


def lin(h):
    h = h.lstrip('#')
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return Vector([f(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)])


def rot(r):
    return Euler([math.radians(a) for a in r], 'XYZ').to_matrix()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def material(name, glow=False):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    a = nt.nodes.new('ShaderNodeVertexColor')
    a.layer_name = 'Color'
    nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.85
    if glow:
        nt.links.new(a.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1.0
    return m


class Model:
    def __init__(self, name, seed=1, shade=0.72, height=1.9):
        self.name, self.rng = name, random.Random(seed)
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('Color')
        self.dl = self.bm.verts.layers.deform.verify()
        self.bones, self.order, self.clips = {}, [], []
        self.shade, self.height = shade, height
        self.base = {}

    # ── скелет ──
    def bone(self, name, head, tail, parent=None):
        self.bones[name] = (Vector(head), Vector(tail), parent)
        self.order.append(name)

    # ── детали ──
    def _put(self, verts, faces, bone, color, pos, r, glow, jitter=0.015):
        M = rot(r)
        P = Vector(pos)
        pts = [M @ Vector(v) + P for v in verts]
        vs = [self.bm.verts.new(C @ p) for p in pts]
        if bone is not None:
            gi = self.order.index(bone)
            for v in vs:
                v[self.dl][gi] = 1.0
        c0, c1 = (lin(color[0]), lin(color[1])) if isinstance(color, (tuple, list)) else (lin(color),) * 2
        ys = [p.y for p in pts]
        lo, hi = min(ys), max(ys)
        idx = {v: i for i, v in enumerate(vs)}
        for f in faces:
            try:
                bf = self.bm.faces.new([vs[i] for i in f])
            except ValueError:
                continue
            bf.material_index = 1 if glow else 0
            j = 1 + self.rng.uniform(-jitter, jitter) * (0 if glow else 1)
            for lp in bf.loops:
                y = pts[idx[lp.vert]].y
                c = c0.lerp(c1, (y - lo) / (hi - lo) if hi > lo else 1) * j
                if not glow:
                    # Мягкое затемнение книзу заменяет запечённые тени
                    c = c * (self.shade + (1 - self.shade) * min(1, max(0, y / self.height)))
                lp[self.col] = (c.x, c.y, c.z, 1)

    def box(self, bone, pos, size, color, r=(0, 0, 0), taper=1.0, bevel=0.18, glow=False):
        """Брусок со скошенными рёбрами. taper: ширина верха относительно низа."""
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1)
        tx, tz = taper if isinstance(taper, tuple) else (taper, taper)
        for v in t.verts:
            k = v.co.y + 0.5
            v.co = Vector((v.co.x * size[0] * (1 + (tx - 1) * k), v.co.y * size[1], v.co.z * size[2] * (1 + (tz - 1) * k)))
        if bevel:
            bmesh.ops.bevel(t, geom=list(t.edges), offset=min(size) * bevel, segments=1, affect='EDGES', profile=0.5)
        t.verts.index_update()
        self._put([v.co.copy() for v in t.verts], [[v.index for v in f.verts] for f in t.faces], bone, color, pos, r, glow)
        t.free()

    def lathe(self, bone, pos, prof, sides, color, r=(0, 0, 0), sx=1.0, sz=1.0, glow=False, wob=0.0, phase=0.0):
        """Тело вращения по профилю [(y, радиус), ...]: конусы, мантии, шляпы, посохи."""
        # Мягкий стиль: круглые детали получают больше граней, а шипы и кристаллы (до 5 граней) остаются острыми
        if sides > 5: sides, wob = round(sides * 1.5), wob * 0.5
        vs, fs, rings = [], [], []
        for y, rad in prof:
            if rad < 1e-4:
                vs.append((0, y, 0)); rings.append([len(vs) - 1]); continue
            ring = []
            for i in range(sides):
                a = (i + phase) / sides * math.tau
                k = rad * (1 + self.rng.uniform(-wob, wob))
                vs.append((math.sin(a) * k * sx, y, math.cos(a) * k * sz)); ring.append(len(vs) - 1)
            rings.append(ring)
        for a, b in zip(rings, rings[1:]):
            for i in range(sides):
                j = (i + 1) % sides
                if len(a) == 1 and len(b) == 1: continue
                if len(a) == 1: fs.append((a[0], b[j], b[i]))
                elif len(b) == 1: fs.append((a[i], a[j], b[0]))
                else: fs.append((a[i], a[j], b[j], b[i]))
        if len(rings[0]) > 1: fs.append(tuple(reversed(rings[0])))
        if len(rings[-1]) > 1: fs.append(tuple(rings[-1]))
        self._put(vs, fs, bone, color, pos, r, glow)

    def ico(self, bone, pos, size, color, sub=1, r=(0, 0, 0), wob=0.0, glow=False):
        t = bmesh.new()
        bmesh.ops.create_icosphere(t, subdivisions=sub + 1, radius=1)
        s = size if isinstance(size, (tuple, list)) else (size,) * 3
        vs = [Vector((v.co.x * s[0], v.co.z * s[1], v.co.y * s[2])) * (1 + self.rng.uniform(-wob, wob) * 0.45) for v in t.verts]
        t.verts.index_update()
        self._put(vs, [[v.index for v in reversed(f.verts)] for f in t.faces], bone, color, pos, r, glow)
        t.free()

    def blade(self, bone, pos, outline, thick, color, r=(0, 0, 0), glow=False):
        """Плоская фигура с ребром жёсткости: клинки, листья, крылья. Контур в плоскости XY."""
        n = len(outline)
        cx, cy = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
        vs = [(x, y, 0) for x, y in outline] + [(cx, cy, thick), (cx, cy, -thick)]
        area = sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1] for i in range(n))
        fs = []
        for i in range(n):
            j = (i + 1) % n
            a, b = (i, j) if area > 0 else (j, i)
            fs += [(a, b, n), (b, a, n + 1)]
        self._put(vs, fs, bone, color, pos, r, glow)

    # ── анимации ──
    def clip(self, name, keys):
        """keys: [(время, {кость: (rx, ry, rz)[, 'hips+': (x, y, z)]})]. Поворот добавляется к базовой позе."""
        self.clips.append((name, keys))

    # ── сборка ──
    def build(self):
        me = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(me); self.bm.free()
        me.materials.append(material('body')); me.materials.append(material('glow', True))
        me.attributes.active_color_name = 'Color'
        me.attributes.default_color_name = 'Color'
        me.color_attributes.render_color_index = me.color_attributes.active_color_index = 0
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        if not self.bones:
            return ob
        ad = bpy.data.armatures.new(self.name + '_rig')
        arm = bpy.data.objects.new(self.name + '_rig', ad)
        bpy.context.scene.collection.objects.link(arm)
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='EDIT')
        for n in self.order:
            h, t, p = self.bones[n]
            e = ad.edit_bones.new(n)
            e.head, e.tail = C @ h, C @ t
            if p: e.parent = ad.edit_bones[p]
        bpy.ops.object.mode_set(mode='OBJECT')
        for n in self.order:
            ob.vertex_groups.new(name=n)
        ob.parent = arm
        ob.modifiers.new('Armature', 'ARMATURE').object = arm
        rest = {n: ad.bones[n].matrix_local.to_3x3() for n in self.order}
        arm.animation_data_create()
        for pb in arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
        for name, keys in self.clips:
            act = bpy.data.actions.new(name)
            arm.animation_data.action = act
            prev = {}
            for t, pose in keys:
                f = 1 + t * FPS
                for pb in arm.pose.bones:
                    b, d = self.base.get(pb.name, (0, 0, 0)), pose.get(pb.name, (0, 0, 0))
                    W = C @ rot([x + y for x, y in zip(b, d)]) @ CI
                    q = (rest[pb.name].inverted() @ W @ rest[pb.name]).to_quaternion()
                    if pb.name in prev: q.make_compatible(prev[pb.name])
                    prev[pb.name] = q.copy()
                    pb.rotation_quaternion = q
                    pb.keyframe_insert('rotation_quaternion', frame=f)
                    if pb.name + '+' in pose or pb.name == 'hips':
                        pb.location = rest[pb.name].inverted() @ (C @ Vector(pose.get(pb.name + '+', (0, 0, 0))))
                        pb.keyframe_insert('location', frame=f)
            tr = arm.animation_data.nla_tracks.new()
            tr.name = name
            st = tr.strips.new(name, 1, act)
            st.name = name
            tr.mute = True
            arm.animation_data.action = None
        for pb in arm.pose.bones:
            pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
        return arm

    def save(self):
        """Собирает, сохраняет исходник .blend и экспортирует GLB."""
        self.build()
        os.makedirs(SRC, exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SRC, self.name + '.blend'), compress=True)
        export(self.name)


def export(name):
    os.makedirs(OUT, exist_ok=True)
    for o in bpy.data.objects:
        if o.animation_data:
            for t in o.animation_data.nla_tracks: t.mute = False
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', export_yup=True, export_apply=False,
        export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_frame_step=2,
        export_optimize_animation_size=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_materials='EXPORT', export_texcoords=False, export_normals=True, export_skins=True, export_morph=False, export_cameras=False, export_lights=False)
    print('GLB', name, os.path.getsize(path) // 1024, 'КБ')
