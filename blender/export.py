"""Экспорт отредактированных вручную .blend обратно в GLB. Исходники не меняет.

blender --background --python blender/export.py -- [имя ...]
"""
import os, sys, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, lib

want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for f in sorted(glob.glob(os.path.join(lib.SRC, '*.blend'))):
    name = os.path.splitext(os.path.basename(f))[0]
    if not want or name in want:
        bpy.ops.wm.open_mainfile(filepath=f)
        lib.export(name)
