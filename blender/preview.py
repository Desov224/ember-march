"""Контрольный лист: каждая модель в нескольких позах. -- выходной.png имя[:клип@время] ..."""
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, lib
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
out, cols, step, items = a[0], int(a[1]), float(a[2]), a[3:]
lib.reset()
sc = bpy.context.scene
for i, it in enumerate(items):
    name, _, clip = it.partition(':')
    clip, _, t = clip.partition('@')
    before = set(bpy.data.objects)
    ac = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.join(lib.OUT, name + '.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        if o.type == 'ARMATURE':
            o.hide_set(True)
            for tr in o.animation_data.nla_tracks if o.animation_data else []:
                tr.mute = tr.name != (clip or 'idle')
                for s in tr.strips:
                    ln = s.frame_end - s.frame_start; s.frame_start = 1 - float(t or 0) * 30; s.frame_end = s.frame_start + ln; s.scale = 1; s.extrapolation = 'HOLD'
            if o.animation_data: o.animation_data.action = None
        if o.parent is None: o.location += Vector(((i % cols) * step, 0, -(i // cols) * step * 1.15))
        if o.type == 'MESH' and o.name.startswith('Icosphere'): o.hide_render = True
        elif o.type == 'MESH' and o.data.color_attributes: o.data.color_attributes.active_color_index = 0; o.data.attributes.active_color_name = o.data.color_attributes[0].name
sc.frame_set(1)
rows = math.ceil(len(items) / cols)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; w, h = cols * step, rows * step * 1.15
cam.data.ortho_scale = max(w, h)
cx, cz = (cols - 1) * step / 2, -(rows - 1) * step * 1.15 / 2 + step * 0.42
d = Vector((0.32, -1, 0.35)).normalized()
cam.location = Vector((cx, 0, cz)) + d * 60
cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.data.clip_end = 200
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'VERTEX'; sh.show_shadows = True; sh.show_cavity = True
sc.world = bpy.data.worlds.new('w'); sc.render.film_transparent = False
sc.view_settings.view_transform = 'Standard'
k = 1500 / max(w, h)
sc.render.resolution_x, sc.render.resolution_y = int(w * k), int(h * k)
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
