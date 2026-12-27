"""Полная сборка моделей из сценариев. ВНИМАНИЕ: перезаписывает blender/src/*.blend.

blender --background --python blender/build.py -- [имя ...]
"""
import os, sys, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib

want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for mod in ('heroes', 'enemies', 'props'):
    try:
        fns = importlib.import_module(mod).ALL
    except ModuleNotFoundError:
        continue
    for fn in fns:
        if not want or fn.__name__ in want:
            lib.reset()
            fn().save()
