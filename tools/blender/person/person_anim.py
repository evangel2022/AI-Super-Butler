"""Procedural skeleton animation for Person_Main.

All clips are authored as analytic poses solved per frame (FK spine, IK legs, FK/IK arms)
and baked to quaternion keys at 30 fps.  Root bone never moves; the only translation
lives on the Hips bone.  Character faces -Y in Blender (= +Z in glTF / Three.js).

Clips
-----
Idle     3.0 s  loop   breathing + weight shift, standing at root origin
Walk     1.0 s  loop   in-place walk cycle (ground speed 0.74 m/s, no root motion)
Sit      1.2 s  once   standing (local +Z 0.58 m ahead of root) -> seated at seat anchor
StandUp  0.9 s  once   seated -> standing (local +Z 0.58 m ahead of root)
SitIdle  3.2 s  loop   seated breathing; first/last frame == Sit last frame
"""
from __future__ import annotations

import bpy
from math import pi, sin, cos, radians, sqrt, exp
from mathutils import Vector, Matrix, Quaternion

FPS = 30
CLIP_LENGTHS = {"Idle": 3.0, "Walk": 1.0, "Sit": 1.2, "StandUp": 0.9, "SitIdle": 3.2}
CLIP_FRAMES = {k: int(round(v * FPS)) for k, v in CLIP_LENGTHS.items()}

SIDES = (("L", 1.0), ("R", -1.0))

# --- contract constants (Three.js coordinates; Blender y = -Three z, forward = -Y) -------------
SIT_ANCHOR_THREE = (-0.65, 0.0, 0.88)      # runtime seat anchor S
FRONT_OFFSET = 0.58                        # standing body is 0.58 m in front of S
P_FRONT_THREE = (-0.65, 0.0, 0.30)         # = S + FRONT_OFFSET * forward
SIT_HIPS_T = Vector((0.0, -0.06653, -0.31030))  # Blender (x, y, z) Hips delta at seated end (hip joint y=0.610)
SIT_HIPS_RX = -10.0
SIT_ANKLE_Y = -FRONT_OFFSET                # Blender y of both ankles in Sit / StandUp (planted)
SIT_HIP_FORWARD = 0.070
SIT_HIP_HEIGHT = 0.610
WALK_GROUND_SPEED = 0.74

WALK_STRIDE = 0.185      # ankle forward/back amplitude (m)
WALK_STANCE = 0.60       # fraction of cycle in stance


def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def ss(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * (3.0 - 2.0 * t)


def sss(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = clamp((x - a) / (b - a))
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def lerp(a, b, t):
    return a + (b - a) * t


def lerp_tuple(a, b, t):
    return tuple(lerp(x, y, t) for x, y in zip(a, b))


def rx(deg):
    return Quaternion((1.0, 0.0, 0.0), radians(deg))


def ry(deg):
    return Quaternion((0.0, 1.0, 0.0), radians(deg))


def rz(deg):
    return Quaternion((0.0, 0.0, 1.0), radians(deg))


def rot3(p, r, y):
    return rx(p) @ ry(r) @ rz(y)


def _basis(d, n):
    e1 = d.normalized()
    n2 = n - n.dot(e1) * e1
    if n2.length < 1e-6:
        n2 = Vector((0.0, 0.0, 1.0)) - e1.z * e1
        if n2.length < 1e-6:
            n2 = Vector((1.0, 0.0, 0.0))
    n2.normalize()
    e3 = e1.cross(n2)
    return Matrix((e1, n2, e3)).transposed()


def frame_q(d0, n0, d1, n1):
    return (_basis(d1, n1) @ _basis(d0, n0).transposed()).to_quaternion()


def twist_q(d0, d1):
    return frame_q(d0, Vector((0.0, -1.0, 0.0)), d1, Vector((0.0, -1.0, 0.0)))


def two_bone_ik(H, A, L1, L2, hint):
    """Analytic two-bone IK. Returns (knee/elbow K, clamped end A2)."""
    dvec = A - H
    d = dvec.length
    dmax = L1 + L2 - 0.0004
    dmin = abs(L1 - L2) + 0.02
    d = max(dmin, min(d, dmax))
    u = dvec.normalized() if dvec.length > 1e-9 else Vector((0, 0, -1))
    A2 = H + u * d
    a = (L1 * L1 - L2 * L2 + d * d) / (2.0 * d)
    h = sqrt(max(0.0, L1 * L1 - a * a))
    pole = hint - hint.dot(u) * u
    if pole.length < 1e-6:
        pole = Vector((0.0, -1.0, 0.0))
    pole.normalize()
    K = H + u * a + pole * h
    return K, A2


def foot_ground_z(pitch_deg):
    """Ankle height that keeps heel (toe-up) or ball (toe-down) on the floor for a given foot pitch."""
    th = radians(pitch_deg)
    # toe-off (positive pitch) needs a little extra clearance for the flexed toe box
    return 0.09 * cos(th) + (0.132 if pitch_deg > 0.0 else 0.10) * abs(sin(th))


class Rig:
    def __init__(self, rest):
        self.rest = rest
        self.order = ["Root", "Hips", "Spine", "Chest", "Neck", "Head",
                      "Clavicle.L", "UpperArm.L", "Forearm.L", "Hand.L",
                      "Clavicle.R", "UpperArm.R", "Forearm.R", "Hand.R",
                      "Thigh.L", "Shin.L", "Foot.L", "Toe.L",
                      "Thigh.R", "Shin.R", "Foot.R", "Toe.R"]
        self.parent = {k: v["parent"] for k, v in rest.items()}
        self.head = {k: v["head"].copy() for k, v in rest.items()}
        self.tail = {k: v["tail"].copy() for k, v in rest.items()}
        self.rrot = {k: v["rot"].copy() for k, v in rest.items()}
        self.arm = {}
        self.leg = {}
        for nm, s in SIDES:
            u0 = (self.head[f"Forearm.{nm}"] - self.head[f"UpperArm.{nm}"]).normalized()
            f0 = (self.head[f"Hand.{nm}"] - self.head[f"Forearm.{nm}"]).normalized()
            h0 = (self.tail[f"Hand.{nm}"] - self.head[f"Hand.{nm}"]).normalized()
            n0 = Vector((-s, 0.0, 0.0))
            self.arm[nm] = dict(side=s, u0=u0, f0=f0, h0=h0, n0=n0,
                                L1=(self.head[f"Forearm.{nm}"] - self.head[f"UpperArm.{nm}"]).length,
                                L2=(self.head[f"Hand.{nm}"] - self.head[f"Forearm.{nm}"]).length)
            t0 = (self.tail[f"Thigh.{nm}"] - self.head[f"Thigh.{nm}"]).normalized()
            s0 = (self.tail[f"Shin.{nm}"] - self.head[f"Shin.{nm}"]).normalized()
            f0l = (self.tail[f"Foot.{nm}"] - self.head[f"Foot.{nm}"]).normalized()
            to0 = (self.tail[f"Toe.{nm}"] - self.head[f"Toe.{nm}"]).normalized()
            self.leg[nm] = dict(side=s, t0=t0, s0=s0, f0=f0l, to0=to0,
                                L1=(self.head[f"Shin.{nm}"] - self.head[f"Thigh.{nm}"]).length,
                                L2=(self.head[f"Foot.{nm}"] - self.head[f"Shin.{nm}"]).length)

    # ------------------------------------------------------------------ solver
    def solve(self, spec):
        R = self.rest
        T = Vector(spec["T"])
        arms = spec["arms"]
        # torso chain
        D = {}
        D["Root"] = Quaternion()
        hp = spec["hips"]
        D["Hips"] = rot3(*hp)
        D["Spine"] = D["Hips"] @ rot3(*spec["spine"])
        D["Chest"] = D["Spine"] @ rot3(*spec["chest"])
        nk = spec["neck"]
        D["Neck"] = D["Chest"] @ rot3(nk[0], 0.0, nk[1])
        D["Head"] = D["Neck"] @ rot3(*spec["head"])

        # FK positions of torso chain heads
        P = {}
        P["Hips"] = self.head["Hips"] + T
        P["Spine"] = P["Hips"] + D["Hips"] @ (self.head["Spine"] - self.head["Hips"])
        P["Chest"] = P["Spine"] + D["Spine"] @ (self.head["Chest"] - self.head["Spine"])
        P["Neck"] = P["Chest"] + D["Chest"] @ (self.head["Neck"] - self.head["Chest"])
        P["Head"] = P["Neck"] + D["Neck"] @ (self.head["Head"] - self.head["Neck"])

        clav_shrug, clav_yaw = spec["clav"]
        dbg = {"shoulder": {}, "elbow": {}, "wrist": {}, "hand_dir": {}, "palm": {},
               "hip": {}, "knee": {}, "ankle": {}}

        for nm, s in SIDES:
            A = self.arm[nm]
            # clavicle + arm root position
            P[f"Clavicle.{nm}"] = P["Chest"] + D["Chest"] @ (self.head[f"Clavicle.{nm}"] - self.head["Chest"])
            D[f"Clavicle.{nm}"] = D["Chest"] @ ry(-s * clav_shrug) @ rz(clav_yaw)
            P[f"UpperArm.{nm}"] = P[f"Clavicle.{nm}"] + D[f"Clavicle.{nm}"] @ (
                self.head[f"UpperArm.{nm}"] - self.head[f"Clavicle.{nm}"])
            S = P[f"UpperArm.{nm}"]
            dbg["shoulder"][nm] = S.copy()

            if arms["mode"] == "fk":
                a = arms[nm]
                swing, bend, out, hand_bend = a["swing"], a["bend"], a["out"], a["hand_bend"]
                q_out = ry(-s * out)
                u_t = q_out @ rx(-swing) @ A["u0"]
                f_t = ry(-s * out * 0.65) @ rx(-(swing + bend)) @ A["f0"]
                qh = ry(-s * out * 0.35) @ rx(-(swing + bend + hand_bend))
                h_t = qh @ A["h0"]
                n_t = qh @ A["n0"]
                D[f"UpperArm.{nm}"] = D["Chest"] @ twist_q(A["u0"], u_t)
                D[f"Forearm.{nm}"] = D["Chest"] @ twist_q(A["f0"], f_t)
                D[f"Hand.{nm}"] = D["Chest"] @ frame_q(A["h0"], A["n0"], h_t, n_t)
                E = S + D[f"UpperArm.{nm}"] @ (self.head[f"Forearm.{nm}"] - self.head[f"UpperArm.{nm}"])
                W = E + D[f"Forearm.{nm}"] @ (self.head[f"Hand.{nm}"] - self.head[f"Forearm.{nm}"])
                hd = D[f"Hand.{nm}"] @ A["h0"]
                pl = D[f"Hand.{nm}"] @ A["n0"]
            else:
                a = arms[nm]
                hint = a.get("pole", Vector((s * 0.8, 0.5, 0.1)))
                K, W = two_bone_ik(S, a["wrist"], A["L1"], A["L2"], hint)
                E = K
                D[f"UpperArm.{nm}"] = twist_q(A["u0"], (E - S).normalized())
                D[f"Forearm.{nm}"] = twist_q(A["f0"], (W - E).normalized())
                hd = Vector(a["hand_dir"]).normalized()
                pl = Vector(a["palm"]).normalized()
                D[f"Hand.{nm}"] = frame_q(A["h0"], A["n0"], hd, pl)
            P[f"Forearm.{nm}"] = S + D[f"UpperArm.{nm}"] @ (self.head[f"Forearm.{nm}"] - self.head[f"UpperArm.{nm}"])
            P[f"Hand.{nm}"] = P[f"Forearm.{nm}"] + D[f"Forearm.{nm}"] @ (
                self.head[f"Hand.{nm}"] - self.head[f"Forearm.{nm}"])
            dbg["elbow"][nm] = E.copy()
            dbg["wrist"][nm] = W.copy()
            dbg["hand_dir"][nm] = hd.copy()
            dbg["palm"][nm] = pl.copy()

            # legs (always IK, feet planted at absolute targets)
            L = self.leg[nm]
            H = P["Hips"] + D["Hips"] @ (self.head[f"Thigh.{nm}"] - self.head["Hips"])
            ank = spec["ankles"][nm]
            At = Vector(ank["pos"])
            hint = Vector(ank.get("knee_hint", (s * 0.05, -1.0, 0.0)))
            K2, A2 = two_bone_ik(H, At, L["L1"], L["L2"], hint)
            D[f"Thigh.{nm}"] = twist_q(L["t0"], (K2 - H).normalized())
            D[f"Shin.{nm}"] = twist_q(L["s0"], (A2 - K2).normalized())
            D[f"Foot.{nm}"] = rz(s * ank["yaw"]) @ rx(ank["pitch"])
            D[f"Toe.{nm}"] = D[f"Foot.{nm}"] @ rx(ank.get("toe", 0.0))
            P[f"Thigh.{nm}"] = H
            dbg["hip"][nm] = H.copy()
            dbg["knee"][nm] = K2.copy()
            dbg["ankle"][nm] = A2.copy()

        # local deltas -> pose-bone basis quaternions
        basis = {}
        for name in self.order:
            par = self.parent[name]
            Dp = D[par] if par else Quaternion()
            Db = D[name]
            Llocal = Dp.inverted() @ Db
            Rr = self.rrot[name]
            B = Rr.inverted() @ Llocal.to_matrix() @ Rr
            q = B.to_quaternion()
            # slow path: matrix from quaternion
            basis[name] = q
        hips_loc = self.rrot["Hips"].inverted() @ T
        return basis, hips_loc, dbg

    # ------------------------------------------------------------------ specs
    def stand_ankles(self, fwd=0.0, yaw=5.0):
        return {"L": {"pos": Vector((0.095, -fwd, 0.09)), "pitch": 0.0, "yaw": yaw, "toe": 0.0},
                "R": {"pos": Vector((-0.095, -fwd, 0.09)), "pitch": 0.0, "yaw": yaw, "toe": 0.0}}

    def idle_spec(self, p):
        w = 2.0 * pi * p
        b = sin(w)
        sw = sin(w + 0.5)
        sway = 0.012 * sw
        T = Vector((sway, 0.0, -0.007 + 0.0015 * sin(2.0 * w + 0.3)))
        spec = {
            "T": T,
            "hips": (0.7 + 0.3 * b, 0.7 * sin(w + 0.45), 0.4 * sin(w)),
            "spine": (1.3 + 0.7 * b, -0.8 * sin(w + 0.5), -0.4 * sin(w)),
            "chest": (0.7 + 0.9 * b, -0.4 * sin(w + 0.5), -0.2 * sin(w)),
            "neck": (-0.7 - 0.4 * b, 0.8 * sin(w + 0.7)),
            "head": (-0.4 - 0.3 * b + 0.5 * sin(w + 0.4), 0.6 * sin(w + 0.3), 1.8 * sin(w + 0.9)),
            "clav": (0.9 + 0.9 * b, 0.4 * sin(w + 0.2)),
            "arms": {"mode": "fk",
                     "L": {"swing": 1.4 * sin(w + 0.4), "bend": 15.0 + 2.2 * b, "out": 1.6, "hand_bend": -4.0},
                     "R": {"swing": 1.1 * sin(w + 0.9), "bend": 14.2 + 2.0 * b, "out": 1.6, "hand_bend": -4.0}},
            "ankles": self.stand_ankles(0.0, 5.0),
        }
        return spec

    def sit_base_spec(self):
        arms = {"mode": "ik"}
        for nm, s in SIDES:
            hd = Vector((s * -0.020, -0.900, -0.435)).normalized()
            palm_des = Vector((0.0, 0.0, -1.0))
            palm = (palm_des - palm_des.dot(hd) * hd).normalized()
            arms[nm] = {
                "wrist": Vector((s * 0.142, -0.288, 0.668)),
                "hand_dir": hd,
                "palm": palm,
                "pole": Vector((s * 0.36, 0.86, 0.06)),
            }
        ankles = {"L": {"pos": Vector((0.095, SIT_ANKLE_Y, 0.09)), "pitch": 0.0, "yaw": 7.0, "toe": 0.0,
                        "knee_hint": Vector((0.055, -1.0, 0.0))},
                  "R": {"pos": Vector((-0.095, SIT_ANKLE_Y, 0.09)), "pitch": 0.0, "yaw": 7.0, "toe": 0.0,
                        "knee_hint": Vector((-0.055, -1.0, 0.0))}}
        return {
            "T": SIT_HIPS_T.copy(),
            "hips": (SIT_HIPS_RX, 0.0, 0.0),
            "spine": (8.0, 0.0, 0.0),
            "chest": (6.0, 0.0, 0.0),
            "neck": (-2.0, 0.0),
            "head": (-2.0, 0.0, 0.0),
            "clav": (0.6, -3.0),
            "arms": arms,
            "ankles": ankles,
        }

    def arm_targets_from_spec(self, spec):
        basis, loc, dbg = self.solve(spec)
        out = {}
        for nm, s in SIDES:
            S, E, W = dbg["shoulder"][nm], dbg["elbow"][nm], dbg["wrist"][nm]
            u = (W - S).normalized()
            pole = (E - S) - (E - S).dot(u) * u
            if pole.length < 1e-5:
                pole = Vector((s * 0.8, 0.5, 0.1))
            pole.normalize()
            out[nm] = {"wrist": W.copy(), "hand_dir": dbg["hand_dir"][nm].copy(),
                       "palm": dbg["palm"][nm].copy(), "pole": pole}
        return out

    def _arm_target_blend(self, a, b, e):
        return {
            "wrist": a["wrist"].lerp(b["wrist"], e),
            "hand_dir": a["hand_dir"].slerp(b["hand_dir"], e),
            "palm": a["palm"].slerp(b["palm"], e),
            "pole": a["pole"].lerp(b["pole"], e),
        }

    @staticmethod
    def _shift_arm_targets(arms, dy):
        out = {}
        for nm in ("L", "R"):
            a = arms[nm]
            out[nm] = {"wrist": a["wrist"] + Vector((0.0, dy, 0.0)),
                       "hand_dir": a["hand_dir"].copy(), "palm": a["palm"].copy(),
                       "pole": a["pole"].copy()}
        return out

    def transition_spec(self, q, mode, stand_arms, sit_arms, idle0, sitb):
        """Sit (standing -> seated) or StandUp (seated -> standing), both with root fixed."""
        q = clamp(q)
        if mode == "sit":
            start, end = idle0, sitb
            # the standing body is shifted 0.58 m forward of the root, so are its arm targets
            start_arms, end_arms = self._shift_arm_targets(stand_arms, -FRONT_OFFSET), sit_arms
            e_f = sss(0.08, 0.88, q)
            e_z = sss(0.12, 0.86, q)
            e_hr = sss(0.12, 0.88, q)
            e_t = sss(0.10, 0.86, q)
            extra = sin(pi * clamp((q - 0.08) / 0.70)) if 0.08 < q < 0.78 else 0.0
            e_aL = sss(0.16, 0.80, q)
            e_aR = sss(0.22, 0.86, q)
            sink = -0.006 * sin(pi * clamp((q - 0.86) / 0.14)) if q > 0.86 else 0.0
            ex_spine, ex_chest, ex_neck, ex_head = 13.0, 9.0, -7.0, -7.0
        else:
            start, end = sitb, idle0
            start_arms, end_arms = sit_arms, self._shift_arm_targets(stand_arms, -FRONT_OFFSET)
            e_f = sss(0.10, 0.88, q)
            e_z = sss(0.14, 0.86, q)
            e_hr = sss(0.15, 0.88, q)
            e_t = sss(0.15, 0.92, q)
            extra = sin(pi * clamp((q - 0.04) / 0.62)) if 0.04 < q < 0.66 else 0.0
            e_aL = sss(0.34, 0.96, q)
            e_aR = sss(0.30, 0.94, q)
            sink = 0.0
            ex_spine, ex_chest, ex_neck, ex_head = 14.0, 9.0, -8.0, -7.0

        # hips translation & rotations (start/end; standing endpoint is shifted forward 0.58 m)
        Tstart = Vector(start["T"])
        Tend = Vector(end["T"])
        if mode == "sit":
            # start = idle0 standing; shift body forward 0.58
            Tstart = Tstart + Vector((0.0, -FRONT_OFFSET, 0.0))
        else:
            # end = idle0 standing shifted forward 0.58
            Tend = Tend + Vector((0.0, -FRONT_OFFSET, 0.0))
        T = Vector((lerp(Tstart.x, Tend.x, e_t), lerp(Tstart.y, Tend.y, e_f),
                    lerp(Tstart.z, Tend.z, e_z) + sink))

        hips = lerp_tuple(start["hips"], end["hips"], e_hr)
        spine = lerp_tuple(start["spine"], end["spine"], e_t)
        chest = lerp_tuple(start["chest"], end["chest"], e_t)
        neck = lerp_tuple(start["neck"], end["neck"], e_t)
        head = lerp_tuple(start["head"], end["head"], e_t)
        spine = (spine[0] + ex_spine * extra, spine[1], spine[2])
        chest = (chest[0] + ex_chest * extra, chest[1], chest[2])
        neck = (neck[0] + ex_neck * extra, neck[1])
        head = (head[0] + ex_head * extra, head[1], head[2])
        clav = lerp_tuple(start["clav"], end["clav"], e_t)

        arms = {"mode": "ik"}
        for nm, s in SIDES:
            e_a = e_aL if nm == "L" else e_aR
            arms[nm] = self._arm_target_blend(start_arms[nm], end_arms[nm], e_a)

        # both feet stay planted at the seat-front spot for the whole transition
        yaw = lerp(start["ankles"]["L"]["yaw"], end["ankles"]["L"]["yaw"], e_t)
        ankles = {"L": {"pos": Vector((0.095, SIT_ANKLE_Y, 0.09)), "pitch": 0.0, "yaw": yaw, "toe": 0.0,
                        "knee_hint": Vector((0.055, -1.0, 0.0))},
                  "R": {"pos": Vector((-0.095, SIT_ANKLE_Y, 0.09)), "pitch": 0.0, "yaw": yaw, "toe": 0.0,
                        "knee_hint": Vector((-0.055, -1.0, 0.0))}}
        return {"T": T, "hips": hips, "spine": spine, "chest": chest, "neck": neck, "head": head,
                "clav": clav, "arms": arms, "ankles": ankles}

    def sit_idle_spec(self, p):
        w = 2.0 * pi * p
        b = 0.5 * (1.0 - cos(w))          # 0 at p=0, peaks at p=0.5, 0 at p=1
        s1 = sin(w)
        s2 = sin(2.0 * w)
        base = self.sit_base_spec()
        out = {
            "T": base["T"] + Vector((0.0018 * s1, -0.0012 * s1, 0.0014 * b)),
            "hips": (SIT_HIPS_RX + 0.4 * b, 0.4 * s1, 0.2 * s1),
            "spine": (8.0 + 0.9 * b, 0.5 * s1, 0.4 * s1),
            "chest": (6.0 + 1.2 * b, 0.4 * s1, 0.3 * s1),
            "neck": (-2.0 - 0.6 * b, 1.2 * s1 + 0.4 * s2),
            "head": (-2.0 - 0.5 * b + 0.5 * s2, 0.7 * s1, 2.0 * s1 + 0.6 * s2),
            "clav": (0.6 + 0.9 * b, -3.0 + 0.5 * s1),
            "arms": {"mode": "ik"},
            "ankles": base["ankles"],
        }
        for nm, s in SIDES:
            a = base["arms"][nm]
            e = s1 * 0.5 + b * 0.5
            out["arms"][nm] = {
                "wrist": a["wrist"] + Vector((s * -0.0020 * b, 0.0025 * b, 0.0028 * b + 0.0010 * s1)),
                "hand_dir": a["hand_dir"].copy(),
                "palm": a["palm"].copy(),
                "pole": a["pole"].copy(),
            }
        return out

    def walk_spec(self, p):
        w = 2.0 * pi * p
        cw, sw = cos(w), sin(w)

        def leg_cycle(pl, s):
            pl = pl % 1.0
            if pl < WALK_STANCE:
                u = pl / WALK_STANCE
                f = WALK_STRIDE - 2.0 * WALK_STRIDE * u
                sm = ss(0.0, 0.13, u)
                hr = sss(0.72, 1.0, u)
                pitch = -8.0 * (1.0 - sm) + 14.0 * hr
                lift = 0.0
                toe = -0.82 * max(0.0, pitch) if hr > 0 else 0.0
            else:
                u = (pl - WALK_STANCE) / (1.0 - WALK_STANCE)
                f = -WALK_STRIDE + 2.0 * WALK_STRIDE * sss(0.0, 1.0, u)
                lift = 0.078 * (sin(pi * u) ** 1.15)
                pitch = 14.0 * (1.0 - sss(0.0, 0.55, u)) - 8.0 * sss(0.55, 1.0, u)
                toe = -10.0 * (1.0 - sss(0.0, 0.45, u))
            z = foot_ground_z(pitch) + lift
            return {"pos": Vector((s * 0.095, -f, z)), "pitch": pitch, "yaw": s * 4.5, "toe": toe,
                    "knee_hint": Vector((s * 0.05, -1.0, 0.0))}

        T = Vector((0.016 * sw, 0.008 * sin(2.0 * w + 0.4), -0.026 - 0.013 * cos(2.0 * w)))
        spec = {
            "T": T,
            "hips": (2.4, -2.6 * sw, -5.0 * cw),
            "spine": (1.7 + 0.5 * sin(2.0 * w), 1.3 * sw, 4.6 * cw),
            "chest": (0.8 + 0.3 * sin(2.0 * w), 0.8 * sw, 4.0 * cw),
            "neck": (-3.0 + 0.4 * sin(2.0 * w + 0.3), -1.1 * cw),
            "head": (-1.5 + 0.4 * sin(2.0 * w + 0.5), -0.8 * sw, -2.2 * cw),
            "clav": (0.8 + 0.6 * sin(2.0 * w), 3.2 * cw),
            "arms": {"mode": "fk",
                     "L": {"swing": -21.0 * cw, "bend": 21.0 - 11.0 * cw, "out": 4.0, "hand_bend": -6.0},
                     "R": {"swing": 21.0 * cw, "bend": 21.0 + 11.0 * cw, "out": 4.0, "hand_bend": -6.0}},
            "ankles": {"L": leg_cycle(p, 1.0), "R": leg_cycle(p + 0.5, -1.0)},
        }
        return spec

    # ------------------------------------------------------------------ clips
    def clip_spec(self, name, t):
        dur = CLIP_LENGTHS[name]
        if name == "Idle":
            return self.idle_spec((t / dur) % 1.0)
        if name == "Walk":
            return self.walk_spec((t / dur) % 1.0)
        if name == "SitIdle":
            return self.sit_idle_spec((t / dur) % 1.0)
        raise ValueError(name)


def prepare_rig_state(rig):
    idle0 = rig.idle_spec(0.0)
    sitb = rig.sit_base_spec()
    stand_arms = rig.arm_targets_from_spec(idle0)
    sit_arms = sitb["arms"]
    return {"idle0": idle0, "sitb": sitb, "stand_arms": stand_arms, "sit_arms": sit_arms}


def spec_for(rig, state, name, t):
    dur = CLIP_LENGTHS[name]
    if name == "Sit":
        q = clamp(t / dur)
        return rig.transition_spec(q, "sit", state["stand_arms"], state["sit_arms"], state["idle0"], state["sitb"])
    if name == "StandUp":
        q = clamp(t / dur)
        return rig.transition_spec(q, "standup", state["stand_arms"], state["sit_arms"], state["idle0"], state["sitb"])
    return rig.clip_spec(name, t)


def bake_all_clips(arm_obj, rig):
    """Bake the five clips to Actions and push each to its own NLA track."""
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    ad = arm_obj.animation_data
    # clear old tracks/actions
    for tr in list(ad.nla_tracks):
        ad.nla_tracks.remove(tr)
    for a in list(bpy.data.actions):
        if a.name in CLIP_LENGTHS:
            bpy.data.actions.remove(a)

    state = prepare_rig_state(rig)
    actions = {}
    for name, dur in CLIP_LENGTHS.items():
        n = CLIP_FRAMES[name]
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        ad.action = act
        prev = {}
        for f in range(n + 1):
            scene.frame_set(f)
            t = f / FPS
            spec = spec_for(rig, state, name, min(t, dur))
            basis, hips_loc, dbg = rig.solve(spec)
            for pb in arm_obj.pose.bones:
                pb.rotation_mode = "QUATERNION"
                q = basis.get(pb.name, Quaternion()).copy()
                if pb.name in prev and prev[pb.name].dot(q) < 0.0:
                    q = -q
                prev[pb.name] = q.copy()
                pb.rotation_quaternion = q
                pb.location = hips_loc.copy() if pb.name == "Hips" else Vector((0.0, 0.0, 0.0))
                pb.scale = (1.0, 1.0, 1.0)
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f, group=pb.name)
                if pb.name == "Hips":
                    pb.keyframe_insert(data_path="location", frame=f, group=pb.name)
        # linear interpolation between per-frame keys
        try:
            for fc in act.fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = "LINEAR"
        except Exception as e:
            print("note: act.fcurves unavailable:", e)
        actions[name] = act
        print(f"baked {name}: {n + 1} frames, {dur}s")

    ad.action = None
    for name in CLIP_LENGTHS:
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 0, actions[name])
        st.name = name
        st.action_frame_start = 0
        st.action_frame_end = CLIP_FRAMES[name]
        st.frame_start = 0
        st.frame_end = CLIP_FRAMES[name]
        st.blend_type = "REPLACE"
        tr.mute = False
    scene.frame_set(0)
    return actions
