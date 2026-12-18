"""Original procedural body / clothing / face / hair parts for Person_Main.

Coordinate system: Blender Z-up, metres, character faces -Y (glTF/Three +Z).
Every part returns objects with analytic vertex-group weights already assigned.
"""
from __future__ import annotations

import bpy
from math import pi, sin, cos, radians, sqrt, exp, atan2, acos, asin
from mathutils import Vector, Matrix, Quaternion
from pgeo import *

# ------------------------------------------------------------------ skeleton constants
SIDES = (("L", 1.0), ("R", -1.0))

SHOULDER = {"L": Vector((0.158, 0.000, 1.360)), "R": Vector((-0.158, 0.000, 1.360))}
ELBOW = {"L": Vector((0.205, -0.012, 1.085)), "R": Vector((-0.205, -0.012, 1.085))}
WRIST = {"L": Vector((0.232, -0.062, 0.845)), "R": Vector((-0.232, -0.062, 0.845))}
HAND_TIP_DELTA = Vector((0.012, -0.060, -0.150))
HAND_DIR = {n: (HAND_TIP_DELTA * s).normalized() for n, s in SIDES}
HAND_TIP = {n: WRIST[n] + HAND_TIP_DELTA * s for n, s in SIDES}

HIP_JOINT = {"L": Vector((0.090, 0.0, 0.920)), "R": Vector((-0.090, 0.0, 0.920))}
KNEE = {"L": Vector((0.090, 0.0, 0.490)), "R": Vector((-0.090, 0.0, 0.490))}
ANKLE = {"L": Vector((0.095, 0.0, 0.090)), "R": Vector((-0.095, 0.0, 0.090))}
TOE = {"L": Vector((0.095, -0.185, 0.020)), "R": Vector((-0.095, -0.185, 0.020))}

ARM_LEN = (ELBOW["L"] - SHOULDER["L"]).length + (WRIST["L"] - ELBOW["L"]).length
T_ELBOW = (ELBOW["L"] - SHOULDER["L"]).length / ARM_LEN


def arm_point(side, t):
    """Point along arm centreline; t=0 shoulder, t=T_ELBOW elbow, t=1 wrist, t<0 goes into torso."""
    nm = "L" if side > 0 else "R"
    S, E, W = SHOULDER[nm], ELBOW[nm], WRIST[nm]
    du = (E - S).normalized()
    df = (W - E).normalized()
    if t <= 0:
        return S + du * (t * ARM_LEN)
    if t <= T_ELBOW:
        return S + du * (t * ARM_LEN)
    if t <= 1.0:
        return E + (W - E) * ((t - T_ELBOW) / (1.0 - T_ELBOW))
    return W + df * ((t - 1.0) * ARM_LEN)


def arm_param(co, side):
    nm = "L" if side > 0 else "R"
    S, E, W = SHOULDER[nm], ELBOW[nm], WRIST[nm]
    u = (co - S).dot(E - S) / (E - S).length_squared
    if u <= 1.0:
        return clamp(u, -0.5, 1.0) * T_ELBOW
    v = (co - E).dot(W - E) / (W - E).length_squared
    return T_ELBOW + clamp(v, 0.0, 1.35) * (1.0 - T_ELBOW)


def interp_keys(keys, x):
    if x <= keys[0][0]:
        return keys[0][1]
    if x >= keys[-1][0]:
        return keys[-1][1]
    for i in range(len(keys) - 1):
        x0, y0 = keys[i]
        x1, y1 = keys[i + 1]
        if x0 <= x <= x1:
            t = (x - x0) / (x1 - x0) if x1 > x0 else 0.0
            return y0 + (y1 - y0) * t
    return keys[-1][1]


# ------------------------------------------------------------------ weight functions
def w_head(co):
    return {"Head": 1.0}


def w_neck(co):
    z = co.z
    wh = ss(1.495, 1.548, z)
    wc = 1.0 - ss(1.405, 1.465, z)
    wn = max(0.0, 1.0 - wh - wc)
    return {"Chest": wc, "Neck": wn, "Head": wh}


def w_torso(co):
    z = co.z
    wh = 1.0 - ss(0.995, 1.095, z)
    wc = ss(1.150, 1.315, z)
    ws = max(0.0, 1.0 - wh - wc)
    return {"Hips": wh, "Spine": ws, "Chest": wc}


def make_w_sleeve(side):
    nm = "L" if side > 0 else "R"

    def f(co):
        t = arm_param(co, side)
        wu = 1.0 - ss(0.445, 0.620, t)
        return {f"UpperArm.{nm}": wu, f"Forearm.{nm}": 1.0 - wu}
    return f


def make_w_cuff(side):
    nm = "L" if side > 0 else "R"
    return lambda co: {f"Forearm.{nm}": 1.0}


def w_collar(co):
    return {"Chest": 0.88, "Neck": 0.12}


def pants_w(co):
    x, y, z = co.x, co.y, co.z
    nm = "L" if x >= 0 else "R"
    back = ss(-0.015, 0.065, y)
    z0 = 0.848 - 0.048 * back
    z1 = 0.942 - 0.042 * back
    t_hips = ss(z0, z1, z)
    # keep the crotch centreline on the pelvis, but below the crotch the legs follow their own bones 100%
    crotch = ss(0.775, 0.855, z)
    cf = ss(0.004, 0.060, abs(x))
    cf = 1.0 - (1.0 - cf) * crotch
    follow = 1.0 - t_hips
    w_hips = 1.0 - cf * follow
    leg = cf * follow
    w_shin = 1.0 - ss(0.425, 0.560, z)
    return {"Hips": w_hips, f"Thigh.{nm}": leg * (1.0 - w_shin), f"Shin.{nm}": leg * w_shin}


def make_w_shoe(side):
    nm = "L" if side > 0 else "R"

    def f(co):
        wt = ss(-0.090, -0.150, co.y)
        return {f"Foot.{nm}": 1.0 - wt, f"Toe.{nm}": wt}
    return f


def make_w_hand(side):
    nm = "L" if side > 0 else "R"
    return lambda co: {f"Hand.{nm}": 1.0}


def loft_torus(rings):
    """Closed loft through rings with wrap-around between last and first ring."""
    n = len(rings[0])
    m = len(rings)
    verts = []
    for r in rings:
        verts.extend(Vector(p) for p in r)
    faces = []
    for i in range(m):
        a = i * n
        b = ((i + 1) % m) * n
        for j in range(n):
            j2 = (j + 1) % n
            faces.append((a + j, a + j2, b + j2, b + j))
    return verts, faces


# ================================================================== HEAD & FACE
def build_head(M):
    objs = []
    C = Vector((0.0, 0.006, 1.618))
    rx, ry, rz = 0.079, 0.097, 0.112
    nseg, nring = 56, 40
    verts = [Vector((0.0, C.y, C.z + rz))]
    for i in range(1, nring):
        th = pi * i / nring
        for j in range(nseg):
            ph = 2 * pi * j / nseg
            x = rx * sin(th) * cos(ph)
            y = C.y + ry * sin(th) * sin(ph)
            z = C.z + rz * cos(th)
            t = (z - C.z) / rz
            lower = max(0.0, -t)
            x *= 1.0 - 0.27 * (lower ** 1.70)
            z -= 0.004 * (lower ** 2.0)
            if y < C.y:  # front half
                y -= 0.009 * (lower ** 1.9)  # chin forward
                # soft eye sockets
                for s in (1.0, -1.0):
                    dx = x - s * 0.0308
                    dz = z - 1.6245
                    q = (dx / 0.0230) ** 2 + (dz / 0.0140) ** 2
                    y += 0.0072 * exp(-(q ** 1.6))
                    qb = (dx / 0.025) ** 2 + ((z - 1.652) / 0.011) ** 2
                    y -= 0.0016 * exp(-(qb ** 1.5))
                    qc = ((x - s * 0.046) / 0.026) ** 2 + ((z - 1.578) / 0.030) ** 2
                    y -= 0.0044 * exp(-(qc ** 1.6))
                    x += s * 0.0028 * exp(-(qc ** 1.6))
                # chin pad
                qch = (x / 0.024) ** 2 + ((z - 1.514) / 0.020) ** 2
                y -= 0.0028 * exp(-(qch ** 1.5))
                y = C.y + (y - C.y) * 0.97
            else:
                y = C.y + (y - C.y) * (1.0 - 0.20 * (lower ** 1.4))
            verts.append(Vector((x, y, z)))
    verts.append(Vector((0.0, C.y - 0.004, C.z - rz - 0.004)))
    faces = []
    for j in range(nseg):
        faces.append((0, 1 + j, 1 + (j + 1) % nseg))
    for i in range(nring - 2):
        a = 1 + i * nseg
        b = a + nseg
        for j in range(nseg):
            j2 = (j + 1) % nseg
            faces.append((a + j, b + j, b + j2, a + j2))
    bottom = len(verts) - 1
    a = 1 + (nring - 2) * nseg
    for j in range(nseg):
        faces.append((bottom, a + (j + 1) % nseg, a + j))

    # refined small nose
    add_ellipsoid(verts, faces, (0.0, -0.0828, 1.6170), (0.0052, 0.0095, 0.0195), 20, 12)
    add_ellipsoid(verts, faces, (0.0, -0.0918, 1.5905), (0.0090, 0.0100, 0.0108), 24, 14)
    for s in (1.0, -1.0):
        add_ellipsoid(verts, faces, (s * 0.0078, -0.0860, 1.5850), (0.0052, 0.0060, 0.0048), 16, 10)
    add_ellipsoid(verts, faces, (0.0, -0.0872, 1.5812), (0.0040, 0.0052, 0.0042), 14, 8)
    # ears
    for s in (1.0, -1.0):
        rot = Matrix.Rotation(radians(-8 * s), 3, "Z") @ Matrix.Rotation(radians(6), 3, "X")
        add_ellipsoid(verts, faces, (s * 0.0785, 0.013, 1.610), (0.0085, 0.0165, 0.0235), 18, 12, rot)

    tmp = make_obj("tmp_head", verts, faces, M["Skin"], recalc=True)
    head = fuse_objects([tmp], "Head", voxel=0.0032, smooth_iters=5, smooth_factor=0.52, target_tris=7400)
    head.data.materials.clear()
    head.data.materials.append(M["Skin"])
    assign_weights(head, w_head)
    for p in head.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.update()

    def surf_y(x, z):
        ok, loc, nrm, idx = head.ray_cast(Vector((x, -0.40, z)), Vector((0.0, 1.0, 0.0)))
        if ok:
            return loc.y
        return -0.084

    objs.append(head)

    # ---------------------------------------------------------- eyes
    eye_x, eye_z = 0.0310, 1.6245
    sy = surf_y(eye_x, eye_z)
    r_e = 0.0137
    eye_y = sy + r_e - 0.0026
    for nm, s in SIDES:
        ex = s * eye_x
        ec = Vector((ex, eye_y, eye_z))
        v, f = ellipsoid(ec, (r_e, r_e, r_e * 0.97), 20, 10)
        objs.append(make_obj(f"EyeWhite.{nm}", v, f, M["EyeWhite"], w_head))
        v, f = ellipsoid((ex, eye_y - r_e + 0.0012, eye_z), (0.0067, 0.0026, 0.0067), 18, 8)
        objs.append(make_obj(f"Iris.{nm}", v, f, M["Iris"], w_head))
        v, f = ellipsoid((ex, eye_y - r_e + 0.0000, eye_z), (0.00305, 0.0016, 0.00305), 14, 6)
        objs.append(make_obj(f"Pupil.{nm}", v, f, M["Pupil"], w_head))
        v, f = ellipsoid((ex - 0.0020, eye_y - r_e - 0.0007, eye_z + 0.0023), (0.00110, 0.00075, 0.00110), 8, 4)
        objs.append(make_obj(f"EyeSpark.{nm}", v, f, M["EyeWhite"], w_head))

        rl = r_e + 0.0010
        # upper eyelid rim
        pts, r1s, r2s = [], [], []
        for i in range(17):
            u = -1.0 + 2.0 * i / 16.0
            dx = u * 0.0166
            dz = 0.0080 * (max(0.0, 1.0 - u * u) ** 0.58) + 0.0016 * u * s - 0.0001
            dy = -sqrt(max(0.0000004, rl * rl - dx * dx - dz * dz))
            pts.append(Vector((ex + s * dx, eye_y + dy - 0.0002, eye_z + dz)))
            k = 0.55 + 0.45 * (1.0 - u * u) ** 0.5
            r1s.append(0.00175 * k)
            r2s.append(0.00150 * k)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=False)
        objs.append(make_obj(f"LidUpper.{nm}", v, f, M["Skin"], w_head))
        # lower eyelid rim
        pts, r1s, r2s = [], [], []
        for i in range(13):
            u = -0.94 + 1.88 * i / 12.0
            dx = u * 0.0162
            dz = -0.0056 * (max(0.0, 1.0 - u * u) ** 0.58) + 0.0016 * u * s - 0.0004
            dy = -sqrt(max(0.0000004, rl * rl - dx * dx - dz * dz))
            pts.append(Vector((ex + s * dx, eye_y + dy - 0.0002, eye_z + dz)))
            k = 0.60 + 0.40 * (1.0 - u * u) ** 0.5
            r1s.append(0.00135 * k)
            r2s.append(0.00110 * k)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=False)
        objs.append(make_obj(f"LidLower.{nm}", v, f, M["Skin"], w_head))
        # upper lash line + small wing
        pts, r1s, r2s = [], [], []
        for i in range(19):
            u = -0.90 + 2.06 * i / 18.0
            dx = u * 0.0172
            base_dz = 0.0082 * (max(0.0, 1.0 - min(abs(u), 1.0) ** 2) ** 0.58)
            dz = base_dz + 0.0017 * u * s + 0.0003 + (0.0018 * (u - 1.0) if u > 1.0 else 0.0)
            rr = rl + 0.0014
            dy = -sqrt(max(0.0000002, rr * rr - dx * dx - dz * dz))
            pts.append(Vector((ex + s * dx, eye_y + dy - 0.0008, eye_z + dz)))
            k = 0.45 + 0.55 * (1.0 - abs(u - 0.25) ** 2 if abs(u - 0.25) < 1 else 0.0)
            r1s.append(0.00086 * k)
            r2s.append(0.00072 * k)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=False)
        objs.append(make_obj(f"LashUpper.{nm}", v, f, M["Lash"], w_head))
        # subtle lower lash (outer half)
        pts, r1s, r2s = [], [], []
        for i in range(9):
            u = 0.08 + 0.96 * i / 8.0
            dx = u * 0.0160
            dz = -0.0057 * (max(0.0, 1.0 - u * u) ** 0.6) + 0.0016 * u * s + 0.0002
            rr = rl + 0.0012
            dy = -sqrt(max(0.0000002, rr * rr - dx * dx - dz * dz))
            pts.append(Vector((ex + s * dx, eye_y + dy - 0.0005, eye_z + dz)))
            r1s.append(0.00038)
            r2s.append(0.00032)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=False)
        objs.append(make_obj(f"LashLower.{nm}", v, f, M["Brow"], w_head))

        # eyebrows: calm, natural, gently arched
        pts, r1s, r2s = [], [], []
        for i in range(17):
            t = i / 16.0
            x = s * (0.0140 + 0.0430 * t)
            z = 1.6418 + 0.0046 * (sin(pi * (t ** 0.82))) - 0.0022 * t
            y = surf_y(x, z) - 0.0008
            pts.append(Vector((x, y, z)))
            h = 0.0046 * (1.0 - 0.45 * t) * (0.72 + 0.28 * sin(pi * t))
            r1s.append(0.0016)
            r2s.append(h)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=True)
        objs.append(make_obj(f"Brow.{nm}", v, f, M["Brow"], w_head))

    # ---------------------------------------------------------- lips
    zc, w = 1.5518, 0.0235
    for nm, up in (("Upper", True), ("Lower", False)):
        pts, r1s, r2s = [], [], []
        for i in range(23):
            t = -1.0 + 2.0 * i / 22.0
            x = t * w
            env = max(0.0, 1.0 - t * t)
            smile = 0.0019 * (t * t)
            if up:
                z = zc + 0.0010 + smile + 0.0038 * (env ** 0.80) - 0.0013 * exp(-(x / 0.0032) ** 2) * (env ** 0.5)
                ry = 0.0039 * (env ** 0.55) + 0.0004
                rz = 0.0029 * (env ** 0.68) + 0.0003
                y = surf_y(x, z) - 0.0006
            else:
                z = zc - 0.0010 + smile - 0.0042 * (env ** 0.80)
                ry = 0.0044 * (env ** 0.55) + 0.0004
                rz = 0.0038 * (env ** 0.68) + 0.0003
                y = surf_y(x, z) - 0.0009
            pts.append(Vector((x, y, z)))
            r1s.append(ry)
            r2s.append(rz)
        v, f = sweep_tube(pts, r1s, r2s, nseg=8, taper_ends=False)
        objs.append(make_obj(f"Lip{nm}", v, f, M["Lips"], w_head))
    pts, r1s, r2s = [], [], []
    for i in range(17):
        t = -1.0 + 2.0 * i / 16.0
        x = t * (w * 0.985)
        z = zc + 0.0019 * t * t
        y = surf_y(x, z) - 0.0046
        pts.append(Vector((x, y, z)))
        k = 0.45 + 0.55 * (1 - t * t) ** 0.5
        r1s.append(0.00085 * k)
        r2s.append(0.00075 * k)
    v, f = sweep_tube(pts, r1s, r2s, nseg=6, taper_ends=True)
    objs.append(make_obj("MouthLine", v, f, M["MouthLine"], w_head))

    # inner-ear shade + small gold hoops
    for nm, s in SIDES:
        v, f = ellipsoid((s * 0.0832, 0.008, 1.610), (0.0026, 0.0078, 0.0120), 14, 8)
        objs.append(make_obj(f"EarInner.{nm}", v, f, M["SkinShade"], w_head))
        R, tr = 0.0098, 0.00135
        cx, cy, cz = s * 0.0842, 0.004, 1.585
        nr, nt = 20, 6
        rings = []
        for i in range(nr):
            a = 2 * pi * i / nr
            cc = Vector((cx, cy + R * cos(a), cz + R * sin(a)))
            rad = Vector((0.0, cos(a), sin(a)))
            ax = Vector((1.0, 0.0, 0.0))
            rings.append([cc + rad * (tr * cos(2 * pi * j / nt)) + ax * (tr * sin(2 * pi * j / nt)) for j in range(nt)])
        v, f = loft_torus(rings)
        objs.append(make_obj(f"Earring.{nm}", v, f, M["Gold"], w_head))

    return objs, {"surf_y": surf_y, "eye": (eye_x, eye_y, eye_z, r_e), "center": C}


# ================================================================== HAIR
_HAIR_KEYS_POS = [(0.00, 63.0), (0.25, 57.0), (0.42, 50.0), (0.60, 54.0), (0.80, 64.0), (1.00, 82.0),
                  (1.30, 97.0), (1.65, 112.0), (2.00, 128.0), (2.40, 140.0), (pi, 146.0)]
_HAIR_KEYS_NEG = [(0.00, 63.0), (0.25, 67.0), (0.50, 70.0), (0.75, 73.0), (1.00, 83.0),
                  (1.30, 97.0), (1.65, 112.0), (2.00, 128.0), (2.40, 140.0), (pi, 146.0)]


def _hair_alpha_max(phi):
    """Asymmetric hairline: deep side part at +0.42 rad, fringe swept across the right forehead."""
    return radians(interp_keys(_HAIR_KEYS_POS if phi >= 0 else _HAIR_KEYS_NEG, abs(phi)))


def build_hair(M):
    objs = []
    C = Vector((0.0, 0.004, 1.618))
    rx, ry, rz = 0.0835, 0.0995, 0.1195
    nphi, nt = 40, 13

    def outer_point(phi, t):
        amax = _hair_alpha_max(phi)
        a = amax * t
        damp = 0.22 + 0.78 * t
        rr = 1.0 + 0.032 * sin(24 * phi + 0.8 * sin(2.5 * pi * t)) * sin(0.18 + 0.82 * pi * t) * damp \
            + 0.010 * sin(11 * phi - 1.5 * pi * t) * damp
        # soft side-part groove and a fuller, wavy fringe on the swept side
        rr -= 0.010 * exp(-((phi - 0.43) / 0.06) ** 2) * (0.25 + 0.75 * min(1.0, t * 2.0))
        if phi < 0.44:
            rr += 0.011 * exp(-((phi + 0.24) / 0.36) ** 2) * sin(pi * min(1.0, t * 1.18)) * 0.9
            rr += 0.004 * exp(-((phi + 0.30) / 0.45) ** 2) * sin(14.0 * t + 2.2 * phi + 0.6) * t
        ca, sa = cos(a), sin(a)
        back = max(0.0, -cos(phi))
        x = rx * rr * sa * sin(phi)
        y = C.y - ry * rr * sa * cos(phi) + 0.004 * back * sa
        z = C.z + rz * rr * ca + 0.004 * max(0.0, ca) ** 2
        return Vector((x, y, z))

    outer, inner = [], []
    for k in range(nt):
        t = 0.05 + 0.95 * (k / (nt - 1))
        outer.append([outer_point(-pi + 2 * pi * j / nphi, t) for j in range(nphi)])
    for k in range(nt - 1, -1, -1):
        t = 0.05 + 0.95 * (k / (nt - 1))
        ring = []
        for j in range(nphi):
            p = outer_point(-pi + 2 * pi * j / nphi, t)
            q = C + (p - C) * 0.86
            q.z = C.z + (p.z - C.z) * 0.93
            ring.append(q)
        inner.append(ring)
    v, f, _ = loft_rings(outer + inner, cap_start=True, cap_end=True)
    objs.append(make_obj("HairCap", v, f, M["Hair"], w_head))

    # low bun at the nape
    bc = Vector((0.0, 0.092, 1.566))
    br = (0.037, 0.030, 0.036)
    bn, bm = 24, 14
    bv = [bc + Vector((0, 0, br[2] * 1.02))]
    for i in range(1, bm):
        th = pi * i / bm
        for j in range(bn):
            ph = 2 * pi * j / bn
            d = Vector((sin(th) * cos(ph), sin(th) * sin(ph), cos(th)))
            rr = 1.0 + 0.050 * sin(5 * ph + 2.4 * th + 0.4) + 0.022 * sin(9 * ph - 1.7 * th)
            bv.append(bc + Vector((br[0] * d.x * rr, br[1] * d.y * rr, br[2] * d.z * rr)))
    bv.append(bc + Vector((0, 0, -br[2] * 1.02)))
    bf = []
    for j in range(bn):
        bf.append((0, 1 + j, 1 + (j + 1) % bn))
    for i in range(bm - 2):
        a = 1 + i * bn
        b = a + bn
        for j in range(bn):
            j2 = (j + 1) % bn
            bf.append((a + j, b + j, b + j2, a + j2))
    bottom = len(bv) - 1
    a = 1 + (bm - 2) * bn
    for j in range(bn):
        bf.append((bottom, a + (j + 1) % bn, a + j))
    objs.append(make_obj("HairBun", bv, bf, M["Hair"], w_head))

    # hair tie
    rings = []
    nr, ntb = 24, 6
    R, tr = 0.0295, 0.0038
    for i in range(nr):
        a = 2 * pi * i / nr
        cc = Vector((R * cos(a) * 1.06, 0.073, 1.571 + R * sin(a) * 1.02))
        rad = Vector((cos(a) * 1.06, 0.0, sin(a) * 1.02)).normalized()
        ax = Vector((0.0, 1.0, 0.0))
        rings.append([cc + rad * (tr * cos(2 * pi * j / ntb)) + ax * (tr * sin(2 * pi * j / ntb)) for j in range(ntb)])
    v, f = loft_torus(rings)
    objs.append(make_obj("HairTie", v, f, M["HairTie"], w_head))

    def lock(name, ctrl, widths, thicks, nsamp=20):
        P = [Vector(p) for p in ctrl]
        pts = []
        for i in range(nsamp):
            t = i / (nsamp - 1)
            q = [p.copy() for p in P]
            while len(q) > 1:
                q = [q[k].lerp(q[k + 1], t) for k in range(len(q) - 1)]
            pts.append(q[0])
        rings = []
        for i, p in enumerate(pts):
            t = i / (nsamp - 1)
            tan = (pts[min(i + 1, nsamp - 1)] - pts[max(i - 1, 0)]).normalized()
            rad = p - C
            rad = rad - rad.dot(tan) * tan
            if rad.length < 1e-5:
                rad = Vector((0, -1, 0))
            rad.normalize()
            wid = tan.cross(rad).normalized()
            wv = interp_keys([(k / (len(widths) - 1), v) for k, v in enumerate(widths)], t)
            tv = interp_keys([(k / (len(thicks) - 1), v) for k, v in enumerate(thicks)], t)
            ring = []
            for j in range(10):
                a = 2 * pi * j / 10
                ring.append(p + rad * (tv * cos(a)) + wid * (wv * sin(a)))
            rings.append(ring)
        v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
        return make_obj(name, v, f, M["Hair"], w_head)

    # fine face-framing strands in front of the ears
    for nm, s in SIDES:
        objs.append(lock(f"Strand.{nm}",
                         [(s * 0.073, -0.042, 1.672), (s * 0.082, -0.043, 1.646),
                          (s * 0.081, -0.039, 1.617), (s * 0.076, -0.033, 1.591), (s * 0.069, -0.028, 1.568)],
                         [0.005, 0.008, 0.007, 0.005, 0.0015], [0.003, 0.004, 0.0035, 0.003, 0.001], nsamp=18))
    return objs


# ================================================================== NECK
def build_neck(M):
    rings = []
    prof = [(1.395, 0.065, 0.060, 0.012), (1.425, 0.058, 0.054, 0.012), (1.460, 0.051, 0.049, 0.011),
            (1.495, 0.048, 0.048, 0.009), (1.525, 0.049, 0.051, 0.007), (1.555, 0.052, 0.056, 0.006)]
    for (z, ax, ay, cy) in prof:
        rings.append([Vector((ax * sin(2 * pi * j / 28), cy - ay * cos(2 * pi * j / 28), z)) for j in range(28)])
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    return make_obj("Neck", v, f, M["Skin"], w_neck)


# ================================================================== SWEATER
TORSO_PROFILE = [
    (0.935, 0.145, 0.096, 0.000),
    (0.958, 0.148, 0.098, 0.000),
    (0.978, 0.150, 0.100, 0.000),
    (1.000, 0.152, 0.102, 0.000),
    (1.012, 0.166, 0.110, 0.000),
    (1.034, 0.170, 0.113, 0.000),
    (1.064, 0.166, 0.110, 0.000),
    (1.100, 0.155, 0.102, 0.000),
    (1.140, 0.150, 0.099, 0.000),
    (1.180, 0.156, 0.102, -0.003),
    (1.220, 0.168, 0.110, -0.005),
    (1.260, 0.178, 0.116, -0.006),
    (1.290, 0.183, 0.120, -0.007),
    (1.320, 0.181, 0.114, -0.005),
    (1.350, 0.176, 0.106, -0.002),
    (1.375, 0.169, 0.098, 0.000),
    (1.392, 0.158, 0.091, 0.000),
    (1.408, 0.140, 0.082, 0.002),
    (1.424, 0.114, 0.073, 0.004),
    (1.438, 0.088, 0.064, 0.006),
    (1.450, 0.070, 0.057, 0.006),
    (1.459, 0.061, 0.055, 0.006),
]
_TZ = [p[0] for p in TORSO_PROFILE]


def _torso_rad(z):
    if z <= _TZ[0]:
        p = TORSO_PROFILE[0]
        return p[1], p[2], p[3]
    if z >= _TZ[-1]:
        p = TORSO_PROFILE[-1]
        return p[1], p[2], p[3]
    for i in range(len(_TZ) - 1):
        if _TZ[i] <= z <= _TZ[i + 1]:
            t = (z - _TZ[i]) / (_TZ[i + 1] - _TZ[i])
            a, b = TORSO_PROFILE[i], TORSO_PROFILE[i + 1]
            return lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)
    p = TORSO_PROFILE[-1]
    return p[1], p[2], p[3]


def build_torso(M):
    zs = [0.935, 0.943, 0.954, 0.966, 0.978, 0.989, 0.998, 1.004, 1.012, 1.024, 1.040, 1.060,
          1.084, 1.110, 1.138, 1.166, 1.194, 1.222, 1.248, 1.272, 1.294, 1.316, 1.338, 1.358,
          1.376, 1.392, 1.406, 1.420, 1.434, 1.446, 1.454, 1.459]
    n = 28
    rings, uvrows = [], []
    for z in zs:
        rx, ry, cy = _torso_rad(z)
        ring, urow = [], []
        for j in range(n):
            a = 2 * pi * j / n + pi  # seam at centre back
            sa, ca = sin(a), cos(a)
            sx = math.copysign(abs(sa) ** (2.0 / 2.25), sa)
            sy = math.copysign(abs(ca) ** (2.0 / 2.25), ca)
            x = rx * sx
            y = cy - ry * sy
            if y < cy:
                y -= 0.0058 * exp(-((z - 1.278) / 0.060) ** 2) * exp(-((abs(x) - 0.050) / 0.052) ** 2)
            if z < 1.004:
                rf = 1.0 + 0.016 * cos(40 * a) * ss(1.004, 0.962, z)
                x *= rf
                y = cy + (y - cy) * rf
            fold = 0.0055 * exp(-((z - 1.050) / 0.034) ** 2) * sin(4 * a + 0.6) \
                 + 0.0035 * exp(-((z - 1.112) / 0.040) ** 2) * sin(3 * a - 1.1)
            x += sx * fold
            y -= sy * fold
            ring.append(Vector((x, y, z)))
            urow.append((j / n * 10.0, (z - 0.925) * 8.2))
        rings.append(ring)
        uvrows.append(urow)
    v, f, uvs = loft_rings(rings, cap_start=True, cap_end=True, uv_rows=uvrows)
    obj = make_obj("SweaterTorso", v, f, M["Sweater"], w_torso, uvs=uvs)
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    set_active(obj)
    bpy.ops.object.modifier_apply(modifier=sub.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


SLEEVE_R = [(-0.036, 0.007), (-0.030, 0.022), (-0.018, 0.038), (-0.004, 0.049), (0.018, 0.056),
            (0.055, 0.059), (0.110, 0.061), (0.200, 0.061), (0.320, 0.060), (0.440, 0.059),
            (T_ELBOW, 0.058), (0.600, 0.056), (0.700, 0.053), (0.800, 0.050), (0.880, 0.046),
            (0.935, 0.0435), (0.972, 0.041)]


def build_sleeves(M):
    objs = []
    for nm, s in SIDES:
        ts = [-0.036, -0.028, -0.016, 0.000, 0.016, 0.038, 0.066, 0.100, 0.140, 0.190, 0.248,
              0.310, 0.372, 0.430, 0.478, 0.514, 0.546, 0.588, 0.636, 0.690, 0.745, 0.800,
              0.850, 0.898, 0.940, 0.972]
        n = 18
        rings, uvrows = [], []
        for t in ts:
            c = arm_point(s, t)
            c2 = arm_point(s, t + 0.01)
            c1 = arm_point(s, t - 0.01)
            tan = (c2 - c1).normalized()
            e1 = Vector((0.0, -1.0, 0.0))
            e1 = (e1 - e1.dot(tan) * tan).normalized()
            e2 = tan.cross(e1).normalized()
            r0 = interp_keys(SLEEVE_R, t)
            ring, urow = [], []
            for j in range(n):
                a = 2 * pi * j / n + pi
                rr = r0 * (1.0 + 0.028 * exp(-((t - 0.525) / 0.085) ** 2) * sin(2 * a + 26 * t)
                           + 0.014 * exp(-((t - 0.33) / 0.11) ** 2) * sin(3 * a + 8 * t)
                           + 0.010 * exp(-((t - 0.80) / 0.09) ** 2) * sin(2 * a - 12 * t))
                ring.append(c + e1 * (rr * 0.97 * cos(a)) + e2 * (rr * sin(a)))
                urow.append((j / n * 5.0, t * 4.6))
            rings.append(ring)
            uvrows.append(urow)
        v, f, uvs = loft_rings(rings, cap_start=True, cap_end=True, uv_rows=uvrows)
        obj = make_obj(f"SweaterSleeve.{nm}", v, f, M["Sweater"], make_w_sleeve(s), uvs=uvs)
        sub = obj.modifiers.new("Subsurf", "SUBSURF")
        sub.levels = 1
        sub.render_levels = 1
        set_active(obj)
        bpy.ops.object.modifier_apply(modifier=sub.name)
        for p in obj.data.polygons:
            p.use_smooth = True
        objs.append(obj)

        # ribbed cuff
        ts2 = [0.888, 0.908, 0.928, 0.948, 0.968, 0.990, 1.015, 1.036, 1.050, 1.052, 1.046, 1.028, 1.015]
        rad2 = [0.0440, 0.0434, 0.0428, 0.0422, 0.0416, 0.0410, 0.0402, 0.0392, 0.0388, 0.0345, 0.0338, 0.0333, 0.0325]
        n2 = 20
        rings, uvrows = [], []
        for t, r0 in zip(ts2, rad2):
            c = arm_point(s, t)
            tan = (arm_point(s, t + 0.008) - arm_point(s, t - 0.008)).normalized()
            e1 = Vector((0.0, -1.0, 0.0))
            e1 = (e1 - e1.dot(tan) * tan).normalized()
            e2 = tan.cross(e1).normalized()
            ring, urow = [], []
            for j in range(n2):
                a = 2 * pi * j / n2 + pi
                r = r0 * (1.0 + 0.064 * cos(16 * a)) if r0 > 0.038 else r0
                ring.append(c + e1 * (r * 0.97 * cos(a)) + e2 * (r * sin(a)))
                urow.append((j / n2 * 4.0, t * 5.0))
            rings.append(ring)
            uvrows.append(urow)
        v, f, uvs = loft_rings(rings, cap_start=True, cap_end=True, uv_rows=uvrows)
        objs.append(make_obj(f"SweaterCuff.{nm}", v, f, M["Sweater"], make_w_cuff(s), uvs=uvs))
    return objs


def build_collar(M):
    nr, nb = 56, 10
    rings = []
    cx, cy, cz = 0.0, 0.006, 1.4625
    rx, ry = 0.059, 0.055
    for i in range(nr):
        a = 2 * pi * i / nr
        cc = Vector((cx + rx * cos(a), cy + ry * sin(a), cz))
        rad = Vector((cos(a), sin(a), 0.0)).normalized()
        tube = 0.0088 * (1.0 + 0.10 * cos(26 * a))
        rings.append([cc + rad * (tube * cos(2 * pi * j / nb)) + Vector((0, 0, 1)) * (tube * 0.95 * sin(2 * pi * j / nb))
                      for j in range(nb)])
    v, f = loft_torus(rings)
    return make_obj("SweaterCollar", v, f, M["Sweater"], w_collar)


# ================================================================== PANTS
def _pants_profile(z):
    keys = [
        (0.098, 0.061, 0.067), (0.110, 0.061, 0.067), (0.150, 0.061, 0.067), (0.210, 0.062, 0.069),
        (0.290, 0.064, 0.072), (0.370, 0.065, 0.075), (0.440, 0.065, 0.076), (0.490, 0.067, 0.078),
        (0.540, 0.068, 0.080), (0.600, 0.071, 0.083), (0.660, 0.074, 0.086), (0.720, 0.078, 0.090),
        (0.780, 0.082, 0.093), (0.840, 0.085, 0.096), (0.900, 0.086, 0.097), (0.940, 0.084, 0.095),
    ]
    if z <= keys[0][0]:
        return keys[0][1], keys[0][2]
    if z >= keys[-1][0]:
        return keys[-1][1], keys[-1][2]
    for i in range(len(keys) - 1):
        if keys[i][0] <= z <= keys[i + 1][0]:
            t = (z - keys[i][0]) / (keys[i + 1][0] - keys[i][0])
            return lerp(keys[i][1], keys[i + 1][1], t), lerp(keys[i][2], keys[i + 1][2], t)
    return keys[-1][1], keys[-1][2]


def _leg_center(s, z):
    x = s * (0.088 + 0.006 * ss(0.90, 0.10, z))
    y = -0.008 * exp(-((z - 0.49) / 0.16) ** 2) + 0.004 * ss(0.30, 0.10, z)
    return x, y


def build_pants(M):
    tmp = []
    rings = []
    pel = [(1.005, 0.160, 0.104, 0.000), (0.982, 0.164, 0.107, 0.000), (0.952, 0.167, 0.110, 0.000),
           (0.920, 0.168, 0.112, 0.002), (0.890, 0.165, 0.112, 0.004), (0.862, 0.154, 0.106, 0.004),
           (0.840, 0.135, 0.092, 0.002), (0.826, 0.100, 0.064, 0.000)]
    for z, rx, ry, cy in pel:
        ring = []
        for j in range(32):
            a = 2 * pi * j / 32
            yy = cy - ry * cos(a) * (1.0 + 0.03 * max(0.0, cos(a)))
            ring.append(Vector((rx * sin(a), yy, z)))
        rings.append(ring)
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    tmp.append(make_obj("tmp_pelvis", v, f, M["Pants"]))

    zs = [0.098, 0.104, 0.115, 0.130, 0.150, 0.185, 0.225, 0.270, 0.320, 0.370, 0.420, 0.460,
          0.490, 0.520, 0.560, 0.600, 0.650, 0.700, 0.750, 0.800, 0.850, 0.890, 0.925, 0.955]
    for nm, s in SIDES:
        rings = []
        for z in zs:
            rx, ry = _pants_profile(z)
            cx, cy = _leg_center(s, z)
            ring = []
            for j in range(28):
                a = 2 * pi * j / 28 + pi
                ring.append(Vector((cx + rx * sin(a), cy - ry * cos(a), z)))
            rings.append(ring)
        v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
        tmp.append(make_obj(f"tmp_leg.{nm}", v, f, M["Pants"]))

    def displace(co):
        x, y, z = co.x, co.y, co.z
        s = 1.0 if x >= 0 else -1.0
        cx, cy = _leg_center(s, z)
        dx, dy = x - cx, y - cy
        r = sqrt(dx * dx + dy * dy) + 1e-9
        rx, ry_ = dx / r, dy / r
        a = atan2(dx, -dy + 1e-9)
        amp = 0.0
        amp += 0.0024 * exp(-((z - 0.505) / 0.055) ** 2) * sin((z - 0.43) * 82 + 1.7 * a + 0.6) * (0.50 + 0.50 * max(0.0, -ry_ + 0.25))
        amp += 0.0022 * exp(-((z - 0.155) / 0.055) ** 2) * sin((z - 0.09) * 96 + 1.3 * a + 1.4)
        amp += 0.0014 * exp(-((z - 0.77) / 0.09) ** 2) * sin(2.1 * a + 14 * z + 0.3)
        amp *= ss(0.83, 0.78, z)
        return Vector((x + rx * amp, y + ry_ * amp, z))

    obj = fuse_objects(tmp, "Pants", voxel=0.0055, smooth_iters=3, smooth_factor=0.5,
                       target_tris=6600, extra_displace=displace)
    obj.data.materials.clear()
    obj.data.materials.append(M["Pants"])
    assign_weights(obj, pants_w)
    uv = obj.data.uv_layers.new(name="UVMap")
    for poly in obj.data.polygons:
        for li in poly.loop_indices:
            co = obj.data.vertices[obj.data.loops[li].vertex_index].co
            x, y, z = co.x, co.y, co.z
            s = 1.0 if x >= 0 else -1.0
            if z > 0.885:
                u = (atan2(x, -y + 1e-9) / (2 * pi)) * 3.5 + 0.5
                vv = z * 8.0
            else:
                cx, cy = _leg_center(s, z)
                u = (atan2(x - cx, -(y - cy) + 1e-9) / (2 * pi)) * 3.0 + (0.0 if s > 0 else 0.5)
                vv = z * 9.0
            uv.data[li].uv = (u, vv)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


# ================================================================== SHOES
_SOLE_K = [(-0.184, 0.012, 0.020, 0.046), (-0.176, 0.027, 0.012, 0.047), (-0.160, 0.038, 0.006, 0.047),
           (-0.140, 0.045, 0.003, 0.045), (-0.118, 0.048, 0.0015, 0.043), (-0.092, 0.049, 0.001, 0.041),
           (-0.064, 0.047, 0.001, 0.038), (-0.036, 0.044, 0.001, 0.036), (-0.008, 0.041, 0.001, 0.035),
           (0.020, 0.040, 0.0015, 0.035), (0.048, 0.040, 0.002, 0.036), (0.072, 0.039, 0.0035, 0.038),
           (0.090, 0.033, 0.007, 0.041), (0.100, 0.020, 0.015, 0.044)]
_UPPER_K = [(-0.180, 0.020, 0.055), (-0.168, 0.031, 0.066), (-0.150, 0.040, 0.078), (-0.128, 0.045, 0.088),
            (-0.104, 0.046, 0.094), (-0.078, 0.045, 0.100), (-0.052, 0.043, 0.106), (-0.026, 0.041, 0.112),
            (0.000, 0.039, 0.117), (0.026, 0.038, 0.119), (0.052, 0.037, 0.114), (0.074, 0.033, 0.104),
            (0.090, 0.026, 0.092), (0.098, 0.016, 0.080)]


def _interp3(k, y):
    if y <= k[0][0]:
        return k[0][1:]
    if y >= k[-1][0]:
        return k[-1][1:]
    for i in range(len(k) - 1):
        if k[i][0] <= y <= k[i + 1][0]:
            t = (y - k[i][0]) / (k[i + 1][0] - k[i][0])
            return tuple(lerp(k[i][j], k[i + 1][j], t) for j in range(1, len(k[0])))
    return k[-1][1:]


def build_shoe(M, nm, s):
    wfn = make_w_shoe(s)
    off = Vector((s * 0.095, 0.0, 0.0))
    objs = []

    def tr(ring):
        return [p + off for p in ring]

    def sole_ring(y, layer):
        w, zb, zt = _interp3(_SOLE_K, y)
        if layer == "gum":
            zb2 = zb - 0.0005
            zt2 = zb + 0.0100
            w += 0.0016
        else:
            zb2 = zb + 0.0085
            zt2 = zt
        zc, rz = 0.5 * (zb2 + zt2), 0.5 * (zt2 - zb2)
        pts = []
        for j in range(20):
            a = 2 * pi * j / 20
            sx = math.copysign(abs(sin(a)) ** (2.0 / 3.2), sin(a))
            sz = math.copysign(abs(cos(a)) ** (2.0 / 3.2), cos(a))
            pts.append(Vector((w * sx, y, zc + rz * sz)))
        return tr(pts)

    ys_sole = [-0.184, -0.180, -0.172, -0.160, -0.146, -0.130, -0.112, -0.092, -0.072, -0.052, -0.032,
               -0.012, 0.008, 0.028, 0.048, 0.064, 0.078, 0.090, 0.097, 0.101]
    for layer, mat in (("gum", M["ShoeGum"]), ("mid", M["ShoeSole"])):
        rings = [sole_ring(y, layer) for y in ys_sole]
        v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
        objs.append(make_obj(f"Shoe.{nm}.{layer}", v, f, mat, wfn))

    def upper_ring(y, grow=0.0, z0=0.028, nseg=24, power=2.25):
        w, top = _interp3(_UPPER_K, y)
        w += grow
        top += grow
        zc = 0.5 * (z0 + top)
        rz = 0.5 * (top - z0)
        pts = []
        for j in range(nseg):
            a = 2 * pi * j / nseg
            sx = math.copysign(abs(sin(a)) ** (2.0 / power), sin(a))
            sz = math.copysign(abs(cos(a)) ** (2.0 / power), cos(a))
            pts.append(Vector((w * sx, y, zc + rz * sz)))
        return tr(pts)

    ys_up = [-0.180, -0.175, -0.167, -0.156, -0.143, -0.128, -0.111, -0.092, -0.072, -0.052, -0.032,
             -0.012, 0.008, 0.028, 0.048, 0.066, 0.080, 0.090, 0.096, 0.100]
    rings = [upper_ring(y) for y in ys_up]
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    objs.append(make_obj(f"Shoe.{nm}.upper", v, f, M["ShoeUpper"], wfn))

    # padded ankle collar
    rings = []
    for k in range(10):
        t = k / 9.0
        zz = 0.100 + 0.030 * t
        rr_x = 0.038 + 0.0042 * sin(pi * t)
        rr_y = 0.046 + 0.0042 * sin(pi * t)
        ring = []
        for j in range(24):
            a = 2 * pi * j / 24
            ring.append(off + Vector((rr_x * sin(a), 0.006 - rr_y * cos(a) * 0.95, zz)))
        rings.append(ring)
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    objs.append(make_obj(f"Shoe.{nm}.collar", v, f, M["ShoeUpper"], wfn))

    # tongue strip
    rings = []
    for i in range(10):
        yy = -0.108 + 0.082 * i / 9
        w, top = _interp3(_UPPER_K, yy)
        zz = top + 0.0040 + 0.0015 * sin(pi * i / 9)
        ww = 0.018 + 0.005 * sin(pi * i / 9)
        ring = []
        for j in range(12):
            a = 2 * pi * j / 12
            ring.append(off + Vector((ww * sin(a), yy, zz + 0.0040 * cos(a))))
        rings.append(ring)
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    objs.append(make_obj(f"Shoe.{nm}.tongue", v, f, M["ShoeUpper"], wfn))

    # oat suede toe cap
    rings = [upper_ring(y, grow=0.0016, z0=0.030) for y in [-0.1815, -0.178, -0.175, -0.171, -0.166, -0.160, -0.154]]
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    objs.append(make_obj(f"Shoe.{nm}.toe", v, f, M["ShoeSuede"], wfn))

    # oat suede heel counter
    rings = [upper_ring(min(y, 0.098), grow=0.0016, z0=0.030) for y in [0.056, 0.064, 0.072, 0.081, 0.089, 0.096, 0.101]]
    v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
    objs.append(make_obj(f"Shoe.{nm}.heel", v, f, M["ShoeSuede"], wfn))

    def upper_surface_z(yy, xx):
        w, top = _interp3(_UPPER_K, yy)
        z0 = 0.028
        zc, rz = 0.5 * (z0 + top), 0.5 * (top - z0)
        frac = sqrt(max(0.0, 1.0 - (xx / max(w, 1e-6)) ** 2))
        return zc + rz * frac

    # eyestay strips (suede) along both sides of the lacing
    for sd in (-1.0, 1.0):
        pts, r1s, r2s = [], [], []
        for i in range(10):
            t = i / 9
            yy = -0.110 + 0.090 * t
            xx = sd * 0.0280
            pts.append(off + Vector((xx, yy, upper_surface_z(yy, xx) + 0.0018)))
            r1s.append(0.0038)
            r2s.append(0.0052)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, ref=(0, 1, 0), taper_ends=True)
        objs.append(make_obj(f"Shoe.{nm}.eyestay{sd}", v, f, M["ShoeSuede"], wfn))

    # laces: four rounded bars arching over the tongue between the eyestays
    for k, yy in enumerate([-0.100, -0.079, -0.058, -0.037]):
        w, top = _interp3(_UPPER_K, yy)
        z_mid = top + 0.0105
        pts, r1s, r2s = [], [], []
        for i in range(13):
            u = -1.0 + 2.0 * i / 12
            x = u * (0.0285 + 0.0012 * k / 3)
            z_end = upper_surface_z(yy, x) + 0.0030
            zz = z_end + (z_mid - z_end) * (1.0 - u * u) ** 0.85 + 0.0006 * k
            pts.append(off + Vector((x, yy + 0.0030 * u * (1 - k * 0.4), zz)))
            r1s.append(0.0037)
            r2s.append(0.0033)
        v, f = sweep_tube(pts, r1s, r2s, nseg=6, ref=(0, 1, 0), taper_ends=False)
        objs.append(make_obj(f"Shoe.{nm}.lace{k}", v, f, M["Laces"], wfn))

    # heel pull tab
    pts = []
    for i in range(8):
        t = i / 7
        pts.append(off + Vector((0.0, 0.099 + 0.007 * sin(pi * t), 0.078 + 0.032 * t)))
    v, f = sweep_tube(pts, [0.0080] * 8, [0.0026] * 8, nseg=6, ref=(0, 1, 0), taper_ends=False)
    objs.append(make_obj(f"Shoe.{nm}.tab", v, f, M["ShoeSuede"], wfn))

    return objs


def build_shoes(M):
    objs = []
    for nm, s in SIDES:
        objs.extend(build_shoe(M, nm, s))
    return objs


# ================================================================== HANDS
def build_hands(M):
    objs = []
    for nm, s in SIDES:
        W = WRIST[nm]
        u_ax = HAND_DIR[nm]
        v_ax = Vector((0.0, -1.0, 0.0))
        v_ax = (v_ax - v_ax.dot(u_ax) * u_ax).normalized()
        n_ax = u_ax.cross(v_ax).normalized()

        def P(u, v, w):
            return W + u_ax * u + v_ax * v + n_ax * w

        tmp = []

        def add_capsule(p0, p1, r0, r1, nseg=12):
            d = p1 - p0
            t = d.normalized()
            e1 = Vector((0, 1, 0)) - Vector((0, 1, 0)).dot(t) * t
            if e1.length < 1e-4:
                e1 = Vector((1, 0, 0))
            e1.normalize()
            e2 = t.cross(e1).normalized()
            rings = []
            m = 6
            for i in range(m + 1):
                f = i / m
                c = p0 + d * f
                r = lerp(r0, r1, f)
                if i == 0:
                    r *= 0.55
                elif i == m:
                    r *= 0.60
                rings.append([c + e1 * (r * cos(2 * pi * j / nseg)) + e2 * (r * sin(2 * pi * j / nseg)) for j in range(nseg)])
            v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
            return v, f

        palm_st = [(-0.035, 0.027, 0.020), (-0.015, 0.030, 0.021), (0.005, 0.037, 0.020), (0.025, 0.042, 0.018),
                   (0.048, 0.042, 0.0165), (0.068, 0.039, 0.0145), (0.084, 0.035, 0.0125)]
        rings = []
        n = 20
        for (u, rv, rw) in palm_st:
            ring = []
            for j in range(n):
                a = 2 * pi * j / n
                sv = math.copysign(abs(sin(a)) ** (2.0 / 2.5), sin(a))
                sw = math.copysign(abs(cos(a)) ** (2.0 / 2.5), cos(a))
                ring.append(P(u, rv * sv, rw * sw + 0.002 * ss(-0.02, 0.04, u)))
            rings.append(ring)
        v, f, _ = loft_rings(rings, cap_start=True, cap_end=True)
        tmp.append(make_obj("tmp_palm", v, f, M["Skin"], recalc=True))

        fdefs = [
            ("index", 0.0275, 0.076, [0.027, 0.021, 0.017], 0.0086, 0.0063, 4.0, 12.0),
            ("middle", 0.0090, 0.080, [0.030, 0.024, 0.018], 0.0090, 0.0066, 0.0, 13.0),
            ("ring", -0.0095, 0.078, [0.028, 0.022, 0.017], 0.0086, 0.0062, -3.5, 15.0),
            ("pinky", -0.0270, 0.072, [0.022, 0.018, 0.014], 0.0075, 0.0055, -7.5, 17.0),
        ]
        for fname, fv, fu, segs, rb, rt, fan_deg, curl0 in fdefs:
            cur = P(fu, fv, 0.0)
            fan = radians(fan_deg)
            angle = radians(9.0)
            nfr = len(segs)
            for k, L in enumerate(segs):
                ang = angle + radians([7.0, 12.0, 16.0][k] * (curl0 / 14.0))
                du = cos(ang) * cos(fan)
                dv = sin(fan)
                dw = sin(ang)
                nxt = cur + (u_ax * du + v_ax * dv + n_ax * dw) * L
                r0 = lerp(rb, rt, k / nfr)
                r1 = lerp(rb, rt, (k + 1) / nfr)
                v, f = add_capsule(cur, nxt, r0, r1, nseg=10)
                tmp.append(make_obj("tmp_f", v, f, M["Skin"]))
                cur = nxt
            v, f = ellipsoid(cur, (rt * 1.05, rt * 1.05, rt * 1.05), 10, 6)
            tmp.append(make_obj("tmp_tip", v, f, M["Skin"]))

        base = P(0.020, 0.032, 0.002)
        d1 = (u_ax * 0.32 + v_ax * 0.92 + n_ax * 0.18).normalized()
        d2 = (u_ax * 0.62 + v_ax * 0.74 + n_ax * 0.22).normalized()
        p1 = base + d1 * 0.034
        p2 = p1 + d2 * 0.030
        for (a, b, ra, rb2) in ((base, p1, 0.0120, 0.0100), (p1, p2, 0.0100, 0.0082)):
            v, f = add_capsule(a, b, ra, rb2, nseg=12)
            tmp.append(make_obj("tmp_th", v, f, M["Skin"]))
        v, f = ellipsoid(p2, (0.0084, 0.0084, 0.0084), 10, 6)
        tmp.append(make_obj("tmp_th", v, f, M["Skin"]))

        hand = fuse_objects(tmp, f"Hand.{nm}", voxel=0.0032, smooth_iters=2, smooth_factor=0.45, target_tris=1900)
        hand.data.materials.clear()
        hand.data.materials.append(M["Skin"])
        assign_weights(hand, make_w_hand(s))
        for p in hand.data.polygons:
            p.use_smooth = True
        objs.append(hand)
    return objs
