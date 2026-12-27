"""Окружение. Все предметы лежат в одном props.glb, имя объекта = вид предмета в игре."""
import random
from math import sin, cos, tau
import bpy
import lib
from lib import Model


def P(name, seed=1, h=3, shade=0.7): return Model(name, seed, shade, h)


def pine(n, seed, c):
    m = P(n, seed, 5); m.lathe(None, (0, 0, 0), [(0, 0.34), (0.3, 0.22), (1.4, 0.16)], 6, ('#4a2f22', '#7a4f33'))
    for y, r, h in ((0.9, 1.5, 1.7), (1.9, 1.2, 1.6), (2.9, 0.86, 1.5), (3.8, 0.52, 1.2)): m.lathe(None, (0, y, 0), [(0, r * 0.35), (0.02, r), (h, 0)], 7, c, wob=0.12, phase=y)
    return m


def leafy(n, seed, c):
    m = P(n, seed, 4.4); m.lathe(None, (0, 0, 0), [(0, 0.38), (0.4, 0.24), (1.9, 0.18)], 6, ('#5a3b28', '#8a5f3c')); m.lathe(None, (0.1, 1.5, 0), [(0, 0.1), (0.9, 0.05)], 5, '#7a5236', r=(0, 0, -44))
    for x, y, z, r in ((0, 3.0, 0, 1.25), (0.85, 2.5, 0.3, 0.85), (-0.8, 2.6, -0.2, 0.9), (0.1, 2.4, -0.8, 0.8), (-0.1, 3.8, 0.1, 0.8)): m.ico(None, (x, y, z), (r, r * 0.82, r), c, 1, wob=0.12)
    return m


def dead(n, seed):
    m = P(n, seed, 4); c = ('#4f3a6c', '#a98ad0'); m.lathe(None, (0, 0, 0), [(0, 0.4), (0.4, 0.24), (2.0, 0.17), (3.2, 0.07), (3.7, 0)], 6, c, wob=0.12)
    for y, a, t, l in ((1.6, 20, 50, 1.3), (2.1, 150, 44, 1.2), (2.5, 260, 40, 1.0), (1.9, 300, 60, 0.9)): m.lathe(None, (0, y, 0), [(0, 0.1), (l * 0.6, 0.05), (l, 0)], 5, c, r=(t, a, 0))
    return m


def rock(n, seed, c=('#5b6270', '#a3adb8'), top=None):
    m = P(n, seed, 1.2); m.ico(None, (0, 0.34, 0), (0.95, 0.72, 0.88), c, 1, wob=0.16); m.ico(None, (0.62, 0.16, 0.4), (0.42, 0.34, 0.4), c, 1, wob=0.14)
    if top: m.ico(None, (-0.05, 0.84, 0), (0.74, 0.3, 0.68), top, 1, wob=0.05)
    return m


def stump():
    m = P('stump', 5, 0.9); m.lathe(None, (0, 0, 0), [(0, 0.68), (0.16, 0.5), (0.6, 0.45)], 8, ('#4a2f22', '#7a4f33'), wob=0.08); m.lathe(None, (0, 0.6, 0), [(0, 0.43), (0.03, 0.4)], 8, '#d9a86a')
    m.lathe(None, (0.4, 0.42, 0.24), [(0, 0.03), (0.12, 0.03)], 5, '#efe6cf'); m.lathe(None, (0.4, 0.52, 0.24), [(0, 0.13), (0.09, 0)], 6, '#e85d4a')
    return m


def house():
    m = P('house', 6, 4.6); wall, beam, roof = ('#8f7f6a', '#d9c9a8'), '#4a3226', ('#7a3328', '#c25a3c')
    m.box(None, (0, 1.2, 0), (5.7, 2.4, 4.5), wall, bevel=0.02)
    for x in (-2.85, 0, 2.85):
        for z in (-2.25, 2.25): m.box(None, (x, 1.25, z), (0.24, 2.5, 0.24), beam, bevel=0.1)
    for z in (-2.27, 2.27): m.box(None, (0, 2.4, z), (6, 0.24, 0.22), beam, bevel=0.1); m.box(None, (-1.4, 1.3, z), (2.8, 0.16, 0.16), beam, r=(0, 0, 34), bevel=0)
    for s in (1, -1):
        for i in range(5):
            if (s, i) == (1, 3): continue
            m.box(None, (-2.56 + i * 1.28, 3.4, s * 1.34), (1.24, 0.18, 3.5), roof, r=(s * 38, 0, m.rng.uniform(-2, 2)), bevel=0.1)
    for x in (-2.8, 2.8): m.blade(None, (x, 2.5, 0), [(-2.2, 0), (2.2, 0), (0, 1.8)], 0.06, wall, r=(0, 90, 0))
    m.box(None, (0, 4.42, 0), (6.4, 0.26, 0.36), beam); m.box(None, (1.5, 0.95, 2.28), (0.95, 1.9, 0.1), ('#3a2419', '#6d4429')); m.box(None, (-1.5, 1.5, 2.28), (0.8, 0.8, 0.08), ('#ff9a3c', '#ffd27a'), bevel=0, glow=True); m.box(None, (-1.5, 1.5, 2.33), (0.08, 0.84, 0.06), beam, bevel=0); m.box(None, (-1.5, 1.5, 2.33), (0.84, 0.08, 0.06), beam, bevel=0)
    m.box(None, (2.88, 1.5, 0.4), (0.08, 0.8, 0.8), ('#ff9a3c', '#ffd27a'), bevel=0, glow=True); m.box(None, (1.9, 4.2, -0.9), (0.7, 1.7, 0.7), ('#5b6270', '#8d97a5'))
    return m


def well():
    m = P('well', 7, 2.4); st = ('#5b6270', '#a3adb8')
    for i in range(9): a = i / 9 * tau; m.box(None, (sin(a) * 1.0, 0.36, cos(a) * 1.0), (0.66, 0.72, 0.34), st, r=(0, a * 57.3, 0), bevel=0.12)
    m.lathe(None, (0, 0.3, 0), [(0, 0.9), (0.02, 0.9)], 9, ('#2f7fb8', '#59c4e8'), glow=True)
    for s in (1, -1): m.box(None, (s * 0.95, 1.25, 0), (0.15, 1.7, 0.15), '#5a3b28'); m.box(None, (0, 2.24, s * 0.5), (2.5, 0.12, 1.2), ('#7a3328', '#c25a3c'), r=(s * 34, 0, 0))
    m.lathe(None, (0.95, 1.6, 0), [(0, 0.08), (1.9, 0.08)], 6, '#8a5f3c', r=(0, 0, 90))
    return m


def cart():
    m = P('cart', 8, 1.5, 0.8); w = ('#5a3b28', '#a87448'); m.box(None, (0, 0.72, 0), (2.4, 0.14, 1.3), w)
    for s in (1, -1): m.box(None, (0, 1.0, s * 0.64), (2.4, 0.42, 0.1), w, r=(s * 8, 0, 0)); m.lathe(None, (0.35, 0.48, s * 0.76), [(-0.07, 0.48), (0.07, 0.48)], 10, '#4a3226', r=(90, 0, 0)); m.lathe(None, (0.35, 0.48, s * 0.82), [(-0.05, 0.13), (0.07, 0.13)], 6, '#7c8696', r=(90, 0, 0)); m.box(None, (-1.7, 0.6, s * 0.4), (1.2, 0.09, 0.09), w, r=(0, 0, 14))
    m.ico(None, (0.3, 0.98, 0), (0.8, 0.34, 0.5), ('#c9973a', '#f0cf6a'), 1, wob=0.14)
    return m


def pillar(n, seed, h, c=('#5f62a0', '#b4b6ee'), rune='#6ff0ff'):
    m = P(n, seed, 4.6); m.box(None, (0, 0.18, 0), (1.9, 0.36, 1.9), c, bevel=0.1); m.lathe(None, (0, 0.36, 0), [(0, 0.82), (0.22, 0.68), (h, 0.6)], 8, c, wob=0.04 if h > 2 else 0.12)
    if h > 2: m.box(None, (0, h + 0.5, 0), (1.6, 0.34, 1.6), c, bevel=0.12); m.lathe(None, (0, 1.7, 0), [(0, 0.665), (0.12, 0.66)], 8, rune, glow=True)
    else: m.box(None, (1.2, 0.26, 0.5), (0.8, 0.5, 0.7), c, r=(12, 30, 20)); m.box(None, (-0.7, 0.2, 1.1), (0.5, 0.36, 0.5), c, r=(0, 50, 10))
    return m


def crate():
    m = P('crate', 11, 1.2); w = ('#6d4429', '#b87f4c'); m.box(None, (0, 0.5, 0), (1.05, 1.0, 1.05), w, bevel=0.05)
    for s in (1, -1):
        for y in (0.1, 0.9): m.box(None, (0, y, s * 0.53), (1.12, 0.17, 0.1), '#4a3226', bevel=0.1); m.box(None, (s * 0.53, y, 0), (0.1, 0.17, 1.12), '#4a3226', bevel=0.1)
        m.box(None, (0, 0.5, s * 0.53), (0.15, 0.95, 0.07), '#4a3226', r=(0, 0, 42), bevel=0)
    m.box(None, (0.15, 1.2, -0.1), (0.62, 0.42, 0.62), w, r=(0, 26, 0), bevel=0.06)
    return m


def brazier():
    m = P('brazier', 12, 1.6); i = ('#2e323c', '#6b7484'); m.lathe(None, (0, 0.6, 0), [(0, 0.16), (0.12, 0.42), (0.36, 0.56), (0.42, 0.52)], 8, i)
    for a in (0, 120, 240): m.box(None, (0.3 * sin(a / 57.3), 0.34, 0.3 * cos(a / 57.3)), (0.09, 0.76, 0.09), i, r=(-22 * cos(a / 57.3), 0, 22 * sin(a / 57.3)), bevel=0)
    m.lathe(None, (0, 0.94, 0), [(0, 0.46), (0.1, 0.4), (0.16, 0)], 8, ('#ff5a1f', '#ffd23c'), glow=True)
    return m


def spire(n, seed, h):
    m = P(n, seed, 5, 0.5); c = ('#3c2c58', '#9a78b4'); m.lathe(None, (0, 0, 0), [(0, 1.25), (h * 0.35, 0.8), (h * 0.7, 0.46), (h, 0)], 6, c, wob=0.14, r=(4, 0, -5)); m.lathe(None, (0.8, 0, 0.5), [(0, 0.6), (h * 0.3, 0.36), (h * 0.55, 0)], 5, c, wob=0.12, r=(14, 0, -14)); m.lathe(None, (-0.7, 0, 0.5), [(0, 0.5), (h * 0.4, 0)], 5, c, r=(12, 0, 14))
    m.blade(None, (0.0, h * 0.32, 0.78), [(-0.06, -h * 0.26), (0.08, -0.2), (-0.02, 0.1), (0.05, h * 0.22), (-0.09, 0.2), (-0.03, -0.1)], 0.03, ('#ff5a1f', '#ffb52e'), r=(-12, 0, 0), glow=True)
    return m


def wall(n, seed, c, rune=None):
    """Блок стены 2x2, верх чуть неровный."""
    m = P(n, seed, 3, 0.55); m.box(None, (0, 1.2, 0), (2.02, 2.4, 2.02), c, bevel=0.03)
    for y in (0.55, 1.35): m.box(None, (0.0, y, 0), (2.1, 0.1, 2.1), '#7a6f9a', bevel=0)
    m.box(None, (0, 2.5, 0), (2.14, 0.32, 2.14), c, bevel=0.14)
    for x, z in ((-0.55, 0.5), (0.5, -0.4)): m.box(None, (x, 2.72, z), (0.7, 0.2, 0.6), c, r=(0, m.rng.uniform(-14, 14), 0))
    if rune: m.box(None, (0, 1.75, 1.03), (0.3, 0.3, 0.06), rune, r=(0, 0, 45), bevel=0, glow=True)
    return m


def fence():
    m = P('fence', 14, 1.4, 0.8)
    for i in range(4): m.box(None, (-0.9 + i * 0.6, 0.55, 0), (0.22, 1.1 + m.rng.uniform(-0.25, 0.15), 0.12), ('#4a3226', '#8a6a4a'), r=(m.rng.uniform(-6, 6), 0, m.rng.uniform(-8, 8)))
    for y in (0.35, 0.8): m.box(None, (0, y, -0.09), (2.4, 0.12, 0.08), '#5a3b28', r=(0, 0, m.rng.uniform(-3, 3)))
    return m


def grass(n, seed, c):
    m = P(n, seed, 0.5, 0.85)
    for i in range(7):
        a = i * 51 + 10; m.blade(None, (0.14 * sin(a), 0, 0.14 * cos(a)), [(-0.045, 0), (0.045, 0), (0.0, m.rng.uniform(0.32, 0.6))], 0.012, c, r=(m.rng.uniform(8, 26), a, 0))
    return m


def flower(n, seed, c):
    m = P(n, seed, 0.5, 0.7)
    for i in range(3):
        a = i * 2.1; x, z, h = 0.17 * sin(a), 0.17 * cos(a), m.rng.uniform(0.28, 0.46); m.lathe(None, (x, 0, z), [(0, 0.016), (h, 0.012)], 4, '#4f9a3f'); m.ico(None, (x, h, z), (0.09, 0.05, 0.09), c, 1); m.ico(None, (x, h + 0.04, z), 0.035, '#ffe27a', 1)
    return m


def mushroom():
    m = P('mushroom', 17, 0.6, 0.8)
    for x, z, s in ((0, 0, 1), (0.24, 0.12, 0.6), (-0.14, 0.2, 0.7)): m.lathe(None, (x, 0, z), [(0, 0.06 * s), (0.28 * s, 0.045 * s)], 5, '#efe6cf'); m.lathe(None, (x, 0.26 * s, z), [(0, 0.2 * s), (0.06 * s, 0.18 * s), (0.17 * s, 0)], 7, ('#3fb8c9', '#9df0f5'), glow=True)
    return m


def grave():
    m = P('grave', 18, 1.1); c = ('#6a68a8', '#c0bef4'); m.box(None, (0, 0.08, 0), (0.86, 0.16, 0.5), c); m.box(None, (0, 0.55, 0), (0.62, 0.9, 0.18), c, r=(-6, 0, 5), bevel=0.3); m.box(None, (0, 0.66, 0.12), (0.08, 0.4, 0.05), '#3a3f4a', r=(-6, 0, 5), bevel=0); m.box(None, (0, 0.72, 0.13), (0.28, 0.08, 0.05), '#3a3f4a', r=(-6, 0, 5), bevel=0)
    return m


def rubble():
    m = P('rubble', 19, 0.6); c = ('#6664a0', '#aeb0ea')
    for i in range(5): m.box(None, (m.rng.uniform(-0.6, 0.6), 0.12, m.rng.uniform(-0.6, 0.6)), (m.rng.uniform(0.2, 0.5), m.rng.uniform(0.16, 0.34), m.rng.uniform(0.2, 0.5)), c, r=(m.rng.uniform(-14, 14), m.rng.uniform(0, 90), m.rng.uniform(-14, 14)))
    return m


def portal():
    m = P('portal', 20, 4.4); c = ('#4a5068', '#a3adc9')
    for i in range(11):
        a = (i / 10 - 0.5) * 3.9; m.box(None, (sin(a) * 1.75, 2.0 + cos(a) * 1.75, 0), (0.78, 0.62, 0.74), c, r=(0, 0, -a * 57.3), bevel=0.12)
        if i % 2 == 0: m.box(None, (sin(a) * 1.75, 2.0 + cos(a) * 1.75, 0.38), (0.22, 0.22, 0.06), '#7ff0ff', r=(0, 0, 45 - a * 57.3), bevel=0, glow=True)
    m.lathe(None, (0, 0, 0), [(0, 2.5), (0.14, 2.4)], 10, c); m.lathe(None, (0, 0.14, 0), [(0, 2.1), (0.12, 2.0)], 10, c)
    return m


def obelisk():
    m = P('obelisk', 21, 3.4, 0.6); c = ('#2b2329', '#6a5358'); m.lathe(None, (0, 0, 0), [(0, 1.0), (0.3, 0.8)], 6, c); m.lathe(None, (0, 0.6, 0), [(0, 0), (0.9, 0.62), (2.0, 0.36), (2.6, 0)], 5, ('#ff4a14', '#ffd23c'), glow=True)
    for a in (0, 90, 180, 270): m.blade(None, (0.8 * sin(a / 57.3), 0.2, 0.8 * cos(a / 57.3)), [(-0.24, 0), (0.24, 0), (0.12, 0.9), (0, 1.5), (-0.12, 0.8)], 0.12, c, r=(-14, a, 0))
    return m


def campfire():
    m = P('campfire', 22, 0.8, 0.8)
    for i in range(8): a = i / 8 * tau; m.ico(None, (sin(a) * 0.72, 0.1, cos(a) * 0.72), (0.2, 0.16, 0.18), ('#5b6270', '#a3adb8'), 1, wob=0.12)
    for a in (0, 60, 120): m.lathe(None, (-0.5 * cos(a / 57.3), 0.16, 0.5 * sin(a / 57.3)), [(0, 0.09), (1.0, 0.08)], 6, ('#3a2419', '#6d4429'), r=(0, a, -84))
    m.lathe(None, (0, 0.12, 0), [(0, 0.34), (0.12, 0.28), (0.18, 0)], 7, ('#ff5a1f', '#ffd23c'), glow=True)
    return m



def snowpine():
    m = pine('snowpine', 28, ('#2f6a78', '#5f9aa6'))
    # Снежные шапки поверх ярусов
    for y, r, h in ((1.35, 1.2, 1.35), (2.32, 0.95, 1.25), (3.28, 0.7, 1.2), (4.08, 0.42, 1.0)): m.lathe(None, (0, y, 0), [(0, r * 0.4), (0.02, r), (h, 0)], 7, ('#cfe2f0', '#ffffff'), wob=0.16, phase=y)
    return m


def shroom():
    m = P('shroom', 23, 3.4, 0.7); m.lathe(None, (0, 0, 0), [(0, 0.44), (0.5, 0.3), (1.7, 0.24)], 7, ('#b8ab8a', '#efe6cf'), r=(0, 0, 4)); m.lathe(None, (-0.1, 1.55, 0), [(-0.1, 0.82), (0.12, 0.9), (0.45, 0.68), (0.75, 0.3), (0.82, 0)], 9, ('#6a2f7a', '#c86ad0'), wob=0.05)
    for a, d, r in ((20, 0.6, 0.15), (110, 0.52, 0.11), (200, 0.62, 0.14), (290, 0.54, 0.12)): m.ico(None, (-0.1 + sin(a / 57.3) * d, 2.02, cos(a / 57.3) * d), (r, r * 0.6, r), ('#c8ff9a', '#f4ffe0'), 1, glow=True)
    m.lathe(None, (0.62, 0, 0.4), [(0, 0.16), (0.6, 0.11)], 6, '#efe6cf'); m.lathe(None, (0.62, 0.55, 0.4), [(0, 0.45), (0.2, 0.34), (0.36, 0)], 7, ('#6a2f7a', '#c86ad0'))
    return m


def ice():
    m = P('ice', 24, 2.4, 0.75); c = ('#5a9ac8', '#dff6ff')
    for x, z, r, h, t, a in ((0, 0, 0.5, 2.3, 4, 0), (0.55, 0.25, 0.34, 1.5, 22, 60), (-0.5, 0.2, 0.36, 1.7, 20, 300), (0.1, -0.5, 0.3, 1.3, 18, 180), (-0.2, 0.6, 0.24, 0.9, 26, 340)): m.lathe(None, (x, 0, z), [(0, r * 0.8), (h * 0.6, r), (h, 0)], 5, c, r=(t, a, 0))
    m.lathe(None, (0, 0, 0), [(0, 1.05), (0.16, 0.8)], 8, ('#b8d4e8', '#f4fbff'), wob=0.12)
    return m


def sarcophagus():
    m = P('sarcophagus', 25, 1.3, 0.62); c = ('#6662a4', '#bcb8f0'); m.box(None, (0, 0.12, 0), (1.6, 0.24, 2.9), c, bevel=0.1); m.box(None, (0, 0.55, 0), (1.3, 0.7, 2.6), c, bevel=0.05); m.box(None, (0.1, 1.0, 0.04), (1.5, 0.24, 2.8), c, r=(0, 5, 0), taper=0.88, bevel=0.1)
    m.box(None, (0.1, 1.14, 0.1), (0.16, 0.06, 1.5), '#4fe3d2', r=(0, 5, 0), bevel=0, glow=True); m.box(None, (0.06, 1.14, -0.3), (0.7, 0.06, 0.16), '#4fe3d2', r=(0, 5, 0), bevel=0, glow=True)
    return m


def furnace():
    m = P('furnace', 26, 4.0, 0.5); c, i = ('#3a2f3a', '#8a7078'), ('#2e2a30', '#6b626c'); m.box(None, (0, 1.2, 0), (3.2, 2.4, 2.6), c, taper=0.84, bevel=0.06); m.box(None, (0, 2.5, 0), (2.9, 0.3, 2.4), i, bevel=0.1); m.lathe(None, (0, 2.6, -0.3), [(0, 0.8), (0.8, 0.55), (1.8, 0.5)], 7, c)
    m.box(None, (0, 0.95, 1.2), (1.5, 1.3, 0.3), ('#ff4a14', '#ffd23c'), bevel=0, glow=True)
    for x in (-0.5, 0, 0.5): m.box(None, (x, 0.95, 1.38), (0.12, 1.4, 0.1), i, bevel=0)
    m.box(None, (0, 1.72, 1.36), (1.9, 0.24, 0.3), i); m.box(None, (0, 0.2, 1.4), (2.0, 0.4, 0.6), i)
    for s in (1, -1): m.box(None, (s * 1.1, 1.9, 1.16), (0.26, 0.26, 0.1), '#ff8a3c', r=(0, 0, 45), bevel=0, glow=True)
    return m


def bones():
    m = P('bones', 27, 0.7, 0.85); c = ('#b8a98a', '#f2ead6'); m.ico(None, (0, 0.2, 0), (0.22, 0.2, 0.25), c, 1); m.box(None, (0, 0.08, 0.2), (0.2, 0.12, 0.16), c)
    for s in (1, -1): m.ico(None, (s * 0.09, 0.22, 0.22), (0.06, 0.06, 0.04), '#2a2030', 1)
    for x, z, a, l in ((0.5, 0.1, 30, 0.6), (-0.45, 0.25, 110, 0.55), (0.1, -0.45, 70, 0.7)): m.lathe(None, (x, 0.07, z), [(-l / 2, 0.07), (-l / 2 + 0.1, 0.035), (l / 2 - 0.1, 0.035), (l / 2, 0.07)], 5, c, r=(90, a, 0))
    return m


def curb():
    """Блок бортика 1.9 м, пухлые края. Светлый: цвет задаёт тема уровня."""
    m = P('curb', 31, 1.0, 0.62); m.box(None, (0, 0.1, 0), (1.86, 1.3, 0.86), ('#a79cc4', '#f4eeff'), bevel=0.14); m.box(None, (0, 0.74, 0), (1.92, 0.24, 0.98), '#ffffff', bevel=0.4)
    return m


def post():
    m = P('post', 32, 1.6, 0.62); m.box(None, (0, 0.3, 0), (1.86, 1.9, 1.1), ('#a79cc4', '#f4eeff'), bevel=0.14); m.box(None, (0, 1.32, 0), (2.0, 0.34, 1.26), '#ffffff', bevel=0.4)
    m.ico(None, (0, 1.66, 0), (0.36, 0.3, 0.36), '#ffffff', 2)
    return m


def tent():
    m = P('tent', 33, 2.2, 0.72); c, d = ('#e0873a', '#ffc85c'), '#8a4a2a'
    for s in (1, -1): m.box(None, (s * 0.72, 0.86, 0), (0.16, 2.2, 2.6), c, r=(0, 0, s * 40), bevel=0.4); m.box(None, (s * 0.72, 0.9, 0), (0.2, 2.1, 0.5), '#fff0c8', r=(0, 0, s * 40), bevel=0.3)
    m.blade(None, (0, 0.02, -1.15), [(-1.3, 0), (1.3, 0), (0, 1.66)], 0.06, d); m.blade(None, (0, 0.02, 0.7), [(-1.2, 0), (1.2, 0), (0, 1.6)], 0.04, '#4a2a4a')
    m.lathe(None, (0, 1.72, -1.4), [(0, 0.09), (2.8, 0.09)], 8, d, r=(90, 0, 0)); m.box(None, (0, 0.05, 0.2), (3.2, 0.12, 3.4), ('#5a2f5a', '#7a4478'), bevel=0.4)
    return m


def backpack():
    m = P('backpack', 34, 1.4, 0.75); m.box(None, (0, 0.55, 0), (0.95, 1.05, 0.62), ('#3f78d8', '#7fb4ff'), bevel=0.3); m.box(None, (0, 0.98, 0.06), (1.0, 0.4, 0.72), ('#ffb84a', '#ffd98a'), bevel=0.35); m.box(None, (0, 0.4, 0.36), (0.62, 0.46, 0.22), ('#5a90ea', '#9cc8ff'), bevel=0.3)
    m.lathe(None, (-0.6, 1.3, 0), [(0, 0.2), (1.2, 0.2)], 10, '#e8566a', r=(0, 0, -90))
    for x in (-0.3, 0.3): m.lathe(None, (x - 0.05, 1.3, 0), [(0, 0.22), (0.1, 0.22)], 10, '#ffd98a', r=(0, 0, -90))
    return m


def lantern():
    m = P('lantern', 35, 1.2, 0.8); m.lathe(None, (0, 0, 0), [(0, 0.3), (0.12, 0.26)], 10, '#5a4a7a'); m.lathe(None, (0, 0.12, 0), [(0, 0.18), (0.24, 0.24), (0.46, 0.16)], 10, ('#ffb52e', '#fff0a0'), glow=True); m.lathe(None, (0, 0.58, 0), [(0, 0.27), (0.2, 0.08), (0.28, 0)], 10, '#5a4a7a')
    return m


BUILD = [
    lambda: pine('tree', 1, ('#1f5f86', '#45c4a4')), lambda: leafy('tree2', 2, ('#2a6f9a', '#62dcc0')), lambda: leafy('tree3', 3, ('#8a3f9a', '#f58cc4')), lambda: dead('deadtree', 4),
    lambda: rock('rock', 5, ('#5c5c9c', '#aaaae6'), top=('#2f8a80', '#6fe0b0')), lambda: rock('rock2', 6, ('#5c5c9c', '#aaaae6')), lambda: rock('basalt', 7, ('#3c2c58', '#8f70ac')), stump, house, well, cart,
    lambda: pillar('pillar', 9, 3.6), lambda: pillar('brokenPillar', 10, 1.3), lambda: pillar('pillar2', 9, 3.4, ('#4f3a72', '#a884c8'), '#ff7a5c'), crate, brazier, lambda: spire('spire', 13, 4.6), lambda: spire('spire2', 14, 3.0),
    lambda: wall('wall', 15, ('#9a92b8', '#ffffff'), '#6ff0ff'), lambda: wall('wall2', 16, ('#9a92b8', '#ffffff')), fence,
    lambda: grass('grass', 15, ('#2f9a88', '#8cf4b8')), lambda: grass('grass2', 16, ('#5a5a9c', '#b0a4ec')), lambda: flower('flower', 17, '#ff7ab0'), lambda: flower('flower2', 18, '#7fb8ff'), mushroom, grave, rubble, portal, obelisk, campfire,
    shroom, ice, sarcophagus, furnace, bones, lambda: snowpine(), curb, post, tent, backpack, lantern,
]


class props:
    """Собирает общий файл с предметами, разложенными по сетке для удобного редактирования."""
    __name__ = 'props'

    def save(self):
        for i, f in enumerate(BUILD):
            o = f().build()
            o.location = ((i % 7) * 8, (i // 7) * 8, 0)
        import os
        os.makedirs(lib.SRC, exist_ok=True)
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(lib.SRC, 'props.blend'), compress=True)
        lib.export('props')


props.__name__ = 'props'
ALL = [props]
