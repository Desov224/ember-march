"""Готовые скелеты и наборы анимаций."""


def humanoid(m, k=1.0, sh=0.33, hip=0.15):
    """Двуногий скелет ростом около 1.9 при k=1. sh: полуширина плеч."""
    P = lambda x, y, z=0.0: (x * k, y * k, z * k)
    m.bone('root', (0, 0, 0), P(0, 0.2))
    m.bone('hips', P(0, 0.78), P(0, 0.96), 'root')
    m.bone('spine', P(0, 0.96), P(0, 1.36), 'hips')
    m.bone('head', P(0, 1.38), P(0, 1.85), 'spine')
    m.bone('cape', P(0, 1.3, -0.16), P(0, 0.8, -0.22), 'spine')
    m.bone('cape2', P(0, 0.8, -0.22), P(0, 0.3, -0.26), 'cape')
    for s, n in ((1, 'L'), (-1, 'R')):
        m.bone('arm' + n, P(s * sh, 1.28), P(s * (sh + 0.07), 1.02), 'spine')
        m.bone('fore' + n, P(s * (sh + 0.07), 1.02), P(s * (sh + 0.1), 0.76, 0.02), 'arm' + n)
        m.bone('hand' + n, P(s * (sh + 0.1), 0.76, 0.02), P(s * (sh + 0.1), 0.62, 0.04), 'fore' + n)
    for s, n in ((1, 'L'), (-1, 'R')):
        m.bone('leg' + n, P(s * hip, 0.78), P(s * hip, 0.42, 0.01), 'hips')
        m.bone('shin' + n, P(s * hip, 0.42, 0.01), P(s * hip, 0.06), 'leg' + n)


def cyc(m, name, dur, fn, n=8):
    """Циклическая анимация: fn(фаза 0..1) -> поза."""
    m.clip(name, [(dur * i / n, fn(i / n % 1)) for i in range(n + 1)])


from math import sin, cos, tau


def move_set(m, stride=38, dur=0.62, lean=12, arm=30, bob=0.05, k=1.0, armR=None, sway=6):
    """Покой и бег двуногого."""
    aR = arm if armR is None else armR

    def run(p):
        a, b = sin(p * tau), cos(p * tau)
        return {
            'legL': (-stride * a, 0, 0), 'legR': (stride * a, 0, 0),
            'shinL': (max(6, 62 * max(0, -b) ** 1.0 * 1.1), 0, 0), 'shinR': (max(6, 62 * max(0, b) * 1.1), 0, 0),
            'armL': (arm * a, 0, 0), 'armR': (-aR * a, 0, 0), 'foreL': (-arm * 0.5 - 8, 0, 0), 'foreR': (-aR * 0.4, 0, 0),
            'spine': (lean, -8 * a, 0), 'head': (-lean * 0.7, 6 * a, 0), 'hips': (0, 7 * a, 3 * a),
            'hips+': (0, bob * k * (abs(b) * 2 - 1), 0),
            'cape': (28 + 7 * b, 0, 4 * a), 'cape2': (14 - 9 * b, 0, 3 * a),
        }

    def idle(p):
        a, b = sin(p * tau), cos(p * tau)
        return {
            'spine': (1.5 * a, 0, 0), 'head': (-1.5 * b, 3 * a, 0), 'armL': (1.5 * b, 0, 2 * a), 'armR': (1.5 * b, 0, -2 * a),
            'hips+': (0, -0.012 * k * (1 + a), 0), 'legL': (-1.5 - a, 0, 2), 'legR': (-1.5 - a, 0, -2), 'shinL': (3 + 2 * a, 0, 0), 'shinR': (3 + 2 * a, 0, 0),
            'cape': (4 + 2 * a, 0, sway * 0.3 * b), 'cape2': (3 - 2 * b, 0, sway * 0.4 * a),
        }
    # Ходьба делит фазу с бегом: левая нога впереди в тот же момент, поэтому клипы плавно смешиваются
    ws, wa, wr = stride * 0.62, min(arm, 20) * 0.6, min(aR, 20) * 0.6

    def walk(p):
        a, b = sin(p * tau), cos(p * tau)
        return {
            'legL': (-ws * a, 0, 0), 'legR': (ws * a, 0, 0),
            'shinL': (5 + 34 * max(0, -b), 0, 0), 'shinR': (5 + 34 * max(0, b), 0, 0),
            'armL': (wa * a, 0, 2), 'armR': (-wr * a, 0, -2), 'foreL': (-wa * 0.4 - 4, 0, 0), 'foreR': (-wr * 0.3, 0, 0),
            'spine': (lean * 0.3, -5 * a, 0), 'head': (-lean * 0.2, 4 * a, 0), 'hips': (0, 4 * a, 2 * a),
            'hips+': (0, bob * 0.45 * k * (abs(b) * 2 - 1), 0),
            'cape': (13 + 4 * b, 0, 3 * a), 'cape2': (7 - 5 * b, 0, 2 * a),
        }
    cyc(m, 'run', dur, run)
    cyc(m, 'walk', 0.9, walk)
    cyc(m, 'idle', 2.4, idle, 6)


def fall_set(m, k=1.0):
    """Гибель и лежащая поза."""
    lie = {'hips': (-84, 0, 6), 'hips+': (0, -0.6 * k, -0.25 * k), 'spine': (-4, 0, 4), 'head': (-10, 24, 0), 'armL': (-10, 0, 55), 'armR': (-14, 0, -60),
           'foreL': (-20, 0, 0), 'foreR': (-14, 0, 0), 'legL': (-14, 0, 12), 'legR': (6, 0, -10), 'shinL': (32, 0, 0), 'shinR': (10, 0, 0)}
    m.clip('die', [(0, {}), (0.14, {'spine': (-22, 10, 0), 'head': (-22, 0, 0), 'armL': (-40, 0, 40), 'armR': (-40, 0, -40), 'shinL': (30, 0, 0), 'shinR': (30, 0, 0), 'hips+': (0, -0.1 * k, 0)}),
                   (0.45, lie), (0.55, {**lie, 'hips+': (0, -0.56 * k, -0.25 * k)}), (0.65, lie)])
