"""Generates the Tread, Swim, and Sit artboards in tools/otty-rig/scene.rml (D-95 Milestone 3).

1. Cuts clean de-fringed RGBA body + open-eye + mouth sprites from tools/otty-art/source/{tread,swim,sit}.webp
   into tools/otty-rig/parts/, harmonically inpainting surrounding cream/brown fur under the removable eyes/mouth
   so blink/mood/emote expressions never poke through.
2. Builds Delaunay meshes & bone weights reusing tools/otty-rig/mesh.py primitives.
3. Injects Tread (512x512), Swim (768x512), and Sit (512x512) artboards + ImageAssets into scene.rml with
   strictly disjoint per-layer wrapper nodes (zero cross-layer key overlaps) bound to ViewModel Otty (0:900).

Run:
  .venv/bin/python tools/otty-rig/build_poses.py --prep   # cut sprites + build/pose-prep-preview.png
  .venv/bin/python tools/otty-rig/build_poses.py          # cut sprites + inject artboards into scene.rml
"""
from __future__ import annotations

import base64
import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from scipy.spatial import Delaunay

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/otty-art'))
sys.path.insert(0, str(ROOT / 'tools/otty-rig'))

from prepare import background, matte  # noqa: E402
from mesh import audit, inside, outline, pack, varuint  # noqa: E402

HERE = Path(__file__).resolve().parent
SRC = ROOT / 'tools/otty-art/source'
PARTS = HERE / 'parts'
BUILD = HERE / 'build'
SCENE = HERE / 'scene.rml'

# Shared ViewModel / Enum / ImageAsset IDs defined in scene.rml
VM_OTTY = '0:900'
VMI_DEFAULT = '0:901'
ENUM_MOOD = '0:950'
MOOD_VALS = {
    'idle': '0:951',
    'thinking': '0:952',
    'happy': '0:953',
    'oops': '0:954',
    'sleepy': '0:955',
    'hungry': '0:956',
    'munch': '0:957',
    'caught': '0:958',
    'working': '0:959',
    'waiting': '0:960',
}
PROP_TRIGGERS = {
    'lookX': '0:902',
    'lookY': '0:903',
    'heart': '0:904',
    'mood': '0:905',
    'laugh': '0:910',
    'aha': '0:911',
    'curious': '0:912',
    'frustrated': '0:913',
    'celebrate': '0:914',
    'eat': '0:915',
    'drink': '0:916',
    'tickle': '0:917',
    'music': '0:918',
    'shy': '0:919',
    'sweat': '0:920',
    'energy': '0:921',
    'swimSpeed': '0:922',
    'turn': '0:923',
}
SHARED_ASSETS = {
    'eyes-sleep-r': '0:824',
    'eyes-sleep-l': '0:825',
    'eyes-happy-r': '0:826',
    'eyes-happy-l': '0:827',
    'mouth-aah': '0:833',
    'mouth-o': '0:834',
    'mouth-laugh': '0:835',
    'mouth-munch': '0:836',
    'mouth-flat': '0:837',
    'mouth-pout': '0:838',
    'prop-heart': '0:830',
    'prop-sparkle': '0:840',
    'prop-lightbulb': '0:841',
    'prop-question': '0:842',
    'prop-tornado': '0:843',
    'prop-sweat': '0:844',
    'prop-note': '0:845',
    'prop-petal': '0:846',
    'prop-splash': '0:847',
}


@dataclass(frozen=True)
class PoseSpec:
    name: str
    artboard_name: str
    size: tuple[int, int]  # (W, H) artboard size (half of source webp)
    id_base: int
    asset_base: int
    head_pos: tuple[float, float]
    root_pos: tuple[float, float]
    root_scale: float
    eye_l_box: tuple[int, int, int, int]  # x0, y0, x1, y1 in artboard px
    eye_r_box: tuple[int, int, int, int]
    mouth_box: tuple[int, int, int, int]
    eye_scale: float
    mouth_scale: float
    prop_anchor: tuple[float, float]  # relative to head


POSES: dict[str, PoseSpec] = {
    'tread': PoseSpec(
        name='tread',
        artboard_name='Tread',
        size=(512, 512),
        id_base=3000,
        asset_base=860,
        head_pos=(268.0, 212.0),
        root_pos=(256.0, 260.0),
        root_scale=1.0,
        eye_l_box=(196, 178, 240, 220),
        eye_r_box=(312, 169, 349, 210),
        mouth_box=(242, 228, 326, 250),
        eye_scale=0.86,
        mouth_scale=0.78,
        prop_anchor=(0.0, -132.0),
    ),
    'swim': PoseSpec(
        name='swim',
        artboard_name='Swim',
        size=(768, 512),
        id_base=4000,
        asset_base=864,
        head_pos=(596.0, 224.0),
        root_pos=(384.0, 256.0),
        root_scale=0.90,
        eye_l_box=(540, 196, 577, 232),
        eye_r_box=(637, 199, 666, 233),
        mouth_box=(574, 247, 648, 266),
        eye_scale=0.70,
        mouth_scale=0.64,
        prop_anchor=(0.0, -112.0),
    ),
    'sit': PoseSpec(
        name='sit',
        artboard_name='Sit',
        size=(512, 512),
        id_base=5000,
        asset_base=868,
        head_pos=(266.0, 176.0),
        root_pos=(256.0, 266.0),
        root_scale=0.96,
        eye_l_box=(214, 151, 246, 182),
        eye_r_box=(303, 144, 331, 174),
        mouth_box=(248, 190, 314, 208),
        eye_scale=0.68,
        mouth_scale=0.62,
        prop_anchor=(0.0, -120.0),
    ),
}


def inpaint_region(rgba: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Harmonically fills `mask` from nearest valid surrounding fur pixels (Laplace boundary-pinned smoothing)."""
    out = rgba.copy().astype(np.float32)
    grow_mask = ndimage.binary_dilation(mask, iterations=3)
    cur = out[..., :3].copy()
    _, idx = ndimage.distance_transform_edt(grow_mask, return_indices=True)
    cur[grow_mask] = cur[idx[0][grow_mask], idx[1][grow_mask]]
    pinned = cur.copy()
    for _ in range(45):
        cur = np.stack([ndimage.gaussian_filter(cur[..., c], 1.4) for c in range(3)], axis=2)
        cur[~grow_mask] = pinned[~grow_mask]
    blend = ndimage.gaussian_filter(mask.astype(np.float32), 1.4)[..., None]
    out[..., :3] = np.clip(cur * blend + out[..., :3] * (1.0 - blend), 0.0, 255.0)
    return out.astype(np.uint8)


def extract_feathered_box(rgba: np.ndarray, box: tuple[int, int, int, int], ink_only: bool = True) -> tuple[Image.Image, np.ndarray]:
    """Extracts a feathered sprite from `rgba` inside `box=(x0,y0,x1,y1)` and returns (sprite_img, remove_mask)."""
    x0, y0, x1, y1 = box
    h, w = rgba.shape[:2]
    yy, xx = np.ogrid[:h, :w]
    cx, cy = (x0 + x1) / 2.0, (y0 + y1) / 2.0
    rx, ry = max(4.0, (x1 - x0) / 2.0), max(4.0, (y1 - y0) / 2.0)
    ell = (((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) <= 1.0

    # Cut only dark iris/lash or dark mouth pixels + tight 2px fur feather
    lum = rgba[..., :3].mean(axis=2)
    dark = (lum < (145 if ink_only else 160)) & ell
    dark = ndimage.binary_fill_holes(dark)
    if not dark.any():
        dark = (((xx - cx) / (rx * 0.7)) ** 2 + ((yy - cy) / (ry * 0.7)) ** 2) <= 1.0
    # Slight dilation + soft Gaussian feather so the cut sprite blends invisibly over the patched fur
    core = ndimage.binary_dilation(dark, iterations=3)
    feather = np.clip(ndimage.gaussian_filter(core.astype(np.float32), 1.2) * 1.4, 0.0, 1.0)
    sprite = rgba[y0:y1, x0:x1].copy()
    sprite[..., 3] = np.round(sprite[..., 3].astype(np.float32) * feather[y0:y1, x0:x1]).astype(np.uint8)
    return Image.fromarray(sprite, 'RGBA'), core


def dehalo_rgba(rgb: np.ndarray) -> np.ndarray:
    """Removes white background via floodfill + matte, pulling edge alpha slightly inward for dark-UI cleanliness."""
    bg = background(rgb, bottom=True)
    color, alpha = matte(rgb, bg)
    # Gently pull edge alpha in by ~1px and feather 0.8px so white paper edges disappear on dark backgrounds
    a_u8 = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    a_u8 = np.asarray(Image.fromarray(a_u8).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.75)))
    return np.dstack([np.clip(color, 0, 255).astype(np.uint8), a_u8])


def prepare_pose_parts() -> dict:
    PARTS.mkdir(exist_ok=True)
    BUILD.mkdir(exist_ok=True)
    layout: dict[str, dict] = {}
    previews: list[Image.Image] = []

    for pose_key, spec in POSES.items():
        w_art, h_art = spec.size
        src_img = Image.open(SRC / f'{pose_key}.webp').convert('RGB')
        # De-fringe at full resolution, then downsample with LANCZOS for subpixel crispness
        rgba_full = dehalo_rgba(np.asarray(src_img).astype(np.float32))
        rgba_art = np.asarray(Image.fromarray(rgba_full, 'RGBA').resize((w_art, h_art), Image.LANCZOS))

        eye_l_img, eye_l_mask = extract_feathered_box(rgba_art, spec.eye_l_box, ink_only=True)
        eye_r_img, eye_r_mask = extract_feathered_box(rgba_art, spec.eye_r_box, ink_only=True)
        mouth_img, mouth_mask = extract_feathered_box(rgba_art, spec.mouth_box, ink_only=True)

        eye_l_img.save(PARTS / f'{pose_key}-eye-l.webp', quality=94, method=6)
        eye_r_img.save(PARTS / f'{pose_key}-eye-r.webp', quality=94, method=6)
        mouth_img.save(PARTS / f'{pose_key}-mouth.webp', quality=94, method=6)

        patched = inpaint_region(rgba_art, eye_l_mask | eye_r_mask | mouth_mask)
        # Tight crop around non-transparent body with 4px pad
        ys, xs = np.nonzero(patched[..., 3] > 6)
        bx0 = max(0, int(xs.min()) - 4)
        by0 = max(0, int(ys.min()) - 4)
        bx1 = min(w_art, int(xs.max()) + 5)
        by1 = min(h_art, int(ys.max()) + 5)
        body_crop = Image.fromarray(patched[by0:by1, bx0:bx1], 'RGBA')
        body_crop.save(PARTS / f'{pose_key}-body.webp', quality=94, method=6)

        # Save QA preview comparing patched-closed vs open composite
        comp_open = Image.new('RGBA', (w_art, h_art), (40, 52, 68, 255))
        comp_open.alpha_composite(body_crop, (bx0, by0))
        comp_open.alpha_composite(eye_l_img, (spec.eye_l_box[0], spec.eye_l_box[1]))
        comp_open.alpha_composite(eye_r_img, (spec.eye_r_box[0], spec.eye_r_box[1]))
        comp_open.alpha_composite(mouth_img, (spec.mouth_box[0], spec.mouth_box[1]))

        comp_blank = Image.new('RGBA', (w_art, h_art), (242, 238, 230, 255))
        comp_blank.alpha_composite(body_crop, (bx0, by0))
        pair = Image.new('RGBA', (w_art * 2, h_art), (255, 255, 255, 255))
        pair.paste(comp_open.resize((w_art, h_art)), (0, 0))
        pair.paste(comp_blank.resize((w_art, h_art)), (w_art, 0))
        previews.append(pair)

        def box_center(b: tuple[int, int, int, int]) -> tuple[float, float]:
            return round((b[0] + b[2]) / 2.0, 1), round((b[1] + b[3]) / 2.0, 1)

        elx, ely = box_center(spec.eye_l_box)
        erx, ery = box_center(spec.eye_r_box)
        mx, my = box_center(spec.mouth_box)
        layout[pose_key] = {
            'body': {
                'cx': round((bx0 + bx1) / 2.0, 1),
                'cy': round((by0 + by1) / 2.0, 1),
                'w': body_crop.width,
                'h': body_crop.height,
                'bx0': bx0,
                'by0': by0,
            },
            'eye-l': {'cx': elx, 'cy': ely, 'w': eye_l_img.width, 'h': eye_l_img.height},
            'eye-r': {'cx': erx, 'cy': ery, 'w': eye_r_img.width, 'h': eye_r_img.height},
            'mouth': {'cx': mx, 'cy': my, 'w': mouth_img.width, 'h': mouth_img.height},
        }

    # Combine previews vertically
    max_w = max(p.width for p in previews)
    sheet = Image.new('RGBA', (max_w, sum(p.height for p in previews)), (255, 255, 255, 255))
    cy = 0
    for p in previews:
        sheet.alpha_composite(p, (0, cy))
        cy += p.height
    sheet.save(BUILD / 'pose-prep-preview.png')
    (HERE / 'poses_layout.json').write_text(json.dumps(layout, indent=2) + '\n')
    return layout


def smooth(t: float) -> float:
    t = float(np.clip(t, 0.0, 1.0))
    return t * t * (3.0 - 2.0 * t)


def build_pose_mesh(pose_key: str, layout: dict, bone_defs: list[tuple[str, tuple[float, float]]], weigh_fn) -> dict:
    """Builds Delaunay contour + interior mesh for `{pose_key}-body.webp` with normalized weights up to 4 bones."""
    info = layout[pose_key]['body']
    img = Image.open(PARTS / f'{pose_key}-body.webp')
    alpha = np.array(img)[:, :, 3]
    edge = outline(alpha, pad=0.025 * max(alpha.shape))
    hull = inside(edge, alpha.shape)

    step = 24
    interior = [
        (float(x), float(y))
        for y in np.arange(step * 0.6, img.height - 6, step)
        for x in np.arange(step * 0.6 + (step * 0.45 if int(y / step) % 2 else 0), img.width - 6, step)
        if 0 <= int(x) < img.width and 0 <= int(y) < img.height and hull[int(y), int(x)]
    ]
    # Add extra dense points around head circle & spine for smooth curves
    pts = np.vstack([edge, np.array(interior).reshape(-1, 2)]) if interior else edge
    tri = Delaunay(pts).simplices
    cen = pts[tri].mean(1)
    tri = tri[[hull[min(int(y), hull.shape[0] - 1), min(int(x), hull.shape[1] - 1)] for x, y in cen]]

    weights = []
    for x, y in pts:
        art_x = info['bx0'] + x
        art_y = info['by0'] + y
        weights.append(weigh_fn(art_x, art_y))

    m = {'name': f'{pose_key}-body', 'size': (img.width, img.height), 'pts': pts, 'edge': len(edge),
         'tri': tri, 'weights': weights, 'alpha': alpha, 'bones': bone_defs, 'center': (info['cx'], info['cy'])}
    print(f'{pose_key}-body', audit(m))
    return m


class Ids:
    def __init__(self, start: int):
        self.n = start

    def next(self) -> str:
        val = self.n
        self.n += 1
        return f'0:{val}'


def key_prop(obj_id: str, prop: str, frames: list[tuple[int, float, str | None]], indent: str = '            ') -> str:
    lines = [f'{indent}<KeyedObject objectId="{obj_id}">', f'{indent}    <KeyedProperty property="{prop}">']
    for frame, val, interp in frames:
        if interp == 'hold':
            lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" interpolationType="hold" />')
        elif interp == 'cubic':
            lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" interpolationType="cubic">')
            lines.append(f'{indent}            <CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1" />')
            lines.append(f'{indent}        </KeyFrameDouble>')
        else:
            lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" />')
    lines.append(f'{indent}    </KeyedProperty>')
    lines.append(f'{indent}</KeyedObject>')
    return '\n'.join(lines)


def key_multi(obj_id: str, props: dict[str, list[tuple[int, float, str | None]]], indent: str = '            ') -> str:
    lines = [f'{indent}<KeyedObject objectId="{obj_id}">']
    for prop, frames in props.items():
        lines.append(f'{indent}    <KeyedProperty property="{prop}">')
        for frame, val, interp in frames:
            if interp == 'hold':
                lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" interpolationType="hold" />')
            elif interp == 'cubic':
                lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" interpolationType="cubic">')
                lines.append(f'{indent}            <CubicEaseInterpolator x1="0.42" y1="0" x2="0.58" y2="1" />')
                lines.append(f'{indent}        </KeyFrameDouble>')
            else:
                lines.append(f'{indent}        <KeyFrameDouble frame="{frame}" value="{val}" />')
        lines.append(f'{indent}    </KeyedProperty>')
    lines.append(f'{indent}</KeyedObject>')
    return '\n'.join(lines)


def build_artboard(spec: PoseSpec, layout: dict) -> tuple[list[tuple[str, str, str]], str]:
    ids = Ids(spec.id_base)
    p = layout[spec.name]
    ab_id = ids.next()
    style_id = ids.next()
    sm_id = ids.next()

    a_body = f'0:{spec.asset_base}'
    a_eye_l = f'0:{spec.asset_base + 1}'
    a_eye_r = f'0:{spec.asset_base + 2}'
    a_mouth = f'0:{spec.asset_base + 3}'
    assets = [
        (a_body, f'parts/{spec.name}-body.webp', f'{spec.name}-body'),
        (a_eye_l, f'parts/{spec.name}-eye-l.webp', f'{spec.name}-eye-l'),
        (a_eye_r, f'parts/{spec.name}-eye-r.webp', f'{spec.name}-eye-r'),
        (a_mouth, f'parts/{spec.name}-mouth.webp', f'{spec.name}-mouth'),
    ]

    hx, hy = spec.head_pos
    rx, ry = spec.root_pos

    # Define skeleton bones in artboard space (0, 0 top-left)
    if spec.name == 'tread':
        bones = [
            ('Base', (256.0, 396.0)),
            ('Breath', (256.0, 326.0)),
            ('Head', (hx, hy)),
        ]

        def weigh(x: float, y: float) -> tuple[float, float, float]:
            # Below y=290 stays with Base/Breath; above y=235 rides Head cleanly
            w_head = smooth((292.0 - y) / 62.0)
            w_breath = (1.0 - w_head) * smooth((y - 260.0) / 70.0) * (1.0 - smooth((y - 365.0) / 55.0))
            w_base = max(0.0, 1.0 - w_head - w_breath)
            return (w_base, w_breath, w_head)

    elif spec.name == 'swim':
        bones = [
            ('Chest', (440.0, 272.0)),
            ('Belly', (290.0, 272.0)),
            ('TailMid', (158.0, 250.0)),
            ('TailTip', (78.0, 212.0)),
            ('Head', (hx, hy)),
        ]

        def weigh(x: float, y: float) -> tuple[float, float, float, float, float]:
            # 5-bone horizontal spine blend: Tip (~78) -> Mid (~158) -> Belly (~290) -> Chest (~440) -> Head (~596)
            xs = np.array([440.0, 290.0, 158.0, 78.0, hx])
            # Smooth Gaussian RBF along x with tight head stiffness past x=510
            if x >= 525.0:
                t = smooth((x - 505.0) / 55.0)
                return (1.0 - t, 0.0, 0.0, 0.0, t)
            sigma = np.array([95.0, 90.0, 75.0, 65.0, 75.0])
            raw = np.exp(-0.5 * ((x - xs) / sigma) ** 2)
            raw[4] = raw[4] if x > 470.0 else 0.0
            raw /= raw.sum()
            return tuple(float(v) for v in raw)

    else:  # sit
        bones = [
            ('Rump', (256.0, 412.0)),
            ('Breath', (256.0, 310.0)),
            ('TailMid', (152.0, 428.0)),
            ('TailTip', (186.0, 468.0)),
            ('Head', (hx, hy)),
        ]

        def weigh(x: float, y: float) -> tuple[float, float, float, float, float]:
            # Tail on bottom-left (x < 208 and y > 350) gets TailMid -> TailTip
            is_tail = smooth((215.0 - x) / 38.0) * smooth((y - 348.0) / 36.0)
            w_tip = is_tail * smooth((x - 148.0) / 50.0) * smooth((y - 432.0) / 40.0)
            w_mid = max(0.0, is_tail - w_tip)
            rem = 1.0 - is_tail
            w_head = rem * smooth((248.0 - y) / 44.0)
            w_breath = (rem - w_head) * smooth((390.0 - y) / 65.0) * (1.0 - smooth((270.0 - y) / 45.0))
            w_rump = max(0.0, rem - w_head - w_breath)
            return (w_rump, w_breath, w_mid, w_tip, w_head)

    bone_ids_map = {bname: ids.next() for bname, _ in bones}
    bone_defs = [(bname, bone_ids_map[bname], bpos) for bname, bpos in bones]
    mesh = build_pose_mesh(spec.name, layout, [(bname, bpos) for bname, bpos in bones], weigh)

    # Node IDs (strictly disjoint wrapper layers)
    n_pose_root = ids.next()  # Base idle float/tread/sit motion
    n_pose_turn = ids.next()  # Swim turn pitch (only Swim uses)
    n_pose_mood = ids.next()  # Mood body bounce/lean
    n_pose_emote = ids.next()  # Emote body bounce
    n_body_img = ids.next()
    n_mesh = ids.next()

    # Limb/spine bone wrapper nodes
    wrapper_ids: dict[str, str] = {}
    for bname, _ in bones:
        if bname == 'Head':
            continue
        wrapper_ids[f'{bname}_base'] = ids.next()
        wrapper_ids[f'{bname}_swim'] = ids.next()
        wrapper_ids[f'{bname}_turn'] = ids.next()
        wrapper_ids[f'{bname}_mood'] = ids.next()
        wrapper_ids[f'{bname}_emote'] = ids.next()

    # Head nested wrappers + Face layers
    n_head_base = ids.next()
    n_head_swim = ids.next()
    n_head_turn = ids.next()
    n_head_mood = ids.next()
    n_head_emote = ids.next()
    n_head_lookx = ids.next()
    n_head_looky = ids.next()
    n_face = ids.next()

    # Eyes (Left and Right, strictly separate Mood / Emote / Blink wrappers + LookX/LookY shine shift)
    elx, ely = p['eye-l']['cx'] - hx, p['eye-l']['cy'] - hy
    erx, ery = p['eye-r']['cx'] - hx, p['eye-r']['cy'] - hy
    mx, my = p['mouth']['cx'] - hx, p['mouth']['cy'] - hy

    def make_eye_ids():
        return {k: ids.next() for k in (
            'lookx', 'looky', 'mood_wrap', 'emote_wrap', 'blink_wrap',
            'open_img', 'blink_shut', 'emote_shut', 'emote_happy', 'mood_shut', 'mood_happy'
        )}

    eye_l = make_eye_ids()
    eye_r = make_eye_ids()

    mouth = {k: ids.next() for k in (
        'lookx', 'looky', 'mood_wrap', 'emote_wrap', 'open_img',
        'emote_aah', 'emote_laugh',
        'mood_aah', 'mood_o', 'mood_laugh', 'mood_munch', 'mood_flat', 'mood_pout'
    )}

    # Props anchored above head
    props = {k: ids.next() for k in (
        'heart_1', 'heart_2', 'sparkle_1', 'sparkle_2', 'lightbulb', 'question', 'tornado',
        'sweat_emote', 'sweat_mood', 'note_1', 'note_2', 'petal_1', 'petal_2', 'splash'
    )}

    # Build Skin XML
    bw, bh = mesh['size']
    skin_cx, skin_cy = mesh['center']
    mesh_lines = []
    tris = base64.b64encode(b''.join(varuint(int(i)) for t in mesh['tri'] for i in t)).decode()
    for i, ((vx, vy), wt) in enumerate(zip(mesh['pts'], mesh['weights'])):
        kind = 'ContourMeshVertex' if i < mesh['edge'] else 'MeshVertex'
        # Pack weights up to 4 strongest tendons
        pairs = sorted([(ti + 1, float(v)) for ti, v in enumerate(wt) if v >= 0.01], key=lambda item: -item[1])[:4]
        tot = sum(v for _, v in pairs) or 1.0
        bs = [int(round(v / tot * 255)) for _, v in pairs]
        bs[0] += 255 - sum(bs)
        idx_int = val_int = 0
        for si, ((ti, _), bval) in enumerate(zip(pairs, bs)):
            if bval > 0:
                idx_int |= ti << (8 * si)
                val_int |= bval << (8 * si)
        mesh_lines.append(
            f'                            <{kind} x="{vx - bw / 2:.1f}" y="{vy - bh / 2:.1f}" '
            f'u="{vx / bw:.4f}" v="{vy / bh:.4f}"><Weight values="{val_int}" indices="{idx_int}"/></{kind}>'
        )
    # Important: Skin tx,ty and Tendon tx,ty are in root-local coordinates where Root node (rx, ry) has scale root_scale!
    #Wait: place Rig Root at (rx, ry) scaled cleanly, and compute Image x,y + Bones inside a fixed unscaled Artboard frame,
    # OR place Skin & Bone root cleanly INSIDE the n_pose_root so they transform together!
    # Let's place Image & RootBones at exact artboard coordinates when idle, i.e., parent n_pose_root starts at (0, 0) scale 1 (Wait: if scale != 1 we scale Canvas/Root or keep body mesh unscaled!).
    # Wait: if Swim has root_scale=1.0 (keeping Swim unscaled at 768x512!), let's check Swim bbox: x=36..714, y=115..392 inside 768x512 -> plenty of vertical margin (115px top, 120px bottom)! So root_scale=1.0 keeps bind coordinates exact 1:1 in artboard pixels!
    mesh_lines.append(f'                            <Skin tx="{skin_cx:.1f}" ty="{skin_cy:.1f}" name="Skin">')
    for bname, bid, (bx, by) in bone_defs:
        mesh_lines.append(f'                                <Tendon boneId="{bid}" tx="{bx:.1f}" ty="{by:.1f}" name="{bname}"/>')
    mesh_lines.append('                            </Skin>')
    mesh_body_xml = '\n'.join(mesh_lines)

    def eye_node_xml(e: dict, name_prefix: str, ex: float, ey: float, asset_open: str, asset_shut: str, asset_happy: str) -> str:
        s = spec.eye_scale
        return f"""                                        <Node x="{ex:.1f}" y="{ey:.1f}" name="{name_prefix}">
                                            <Node name="{name_prefix} LookX" id="{e['lookx']}">
                                                <Node name="{name_prefix} LookY" id="{e['looky']}">
                                                    <Image opacity="0" scaleX="{s:.2f}" scaleY="{s:.2f}" assetId="{asset_shut}" name="{name_prefix} Mood Shut" id="{e['mood_shut']}" />
                                                    <Image opacity="0" scaleX="{s:.2f}" scaleY="{s:.2f}" assetId="{asset_happy}" name="{name_prefix} Mood Happy" id="{e['mood_happy']}" />
                                                    <Node name="{name_prefix} Mood Wrap" id="{e['mood_wrap']}">
                                                        <Image opacity="0" scaleX="{s:.2f}" scaleY="{s:.2f}" assetId="{asset_shut}" name="{name_prefix} Emote Shut" id="{e['emote_shut']}" />
                                                        <Image opacity="0" scaleX="{s:.2f}" scaleY="{s:.2f}" assetId="{asset_happy}" name="{name_prefix} Emote Happy" id="{e['emote_happy']}" />
                                                        <Node name="{name_prefix} Emote Wrap" id="{e['emote_wrap']}">
                                                            <Image opacity="0" scaleX="{s:.2f}" scaleY="{s:.2f}" assetId="{asset_shut}" name="{name_prefix} Blink Shut" id="{e['blink_shut']}" />
                                                            <Node name="{name_prefix} Blink Wrap" id="{e['blink_wrap']}">
                                                                <Image assetId="{asset_open}" name="{name_prefix} Open" id="{e['open_img']}" />
                                                            </Node>
                                                        </Node>
                                                    </Node>
                                                </Node>
                                            </Node>
                                        </Node>"""

    ms = spec.mouth_scale
    px_anc, py_anc = spec.prop_anchor

    bone_hierarchy_lines = []
    for bname, bid, (bx, by) in bone_defs:
        if bname == 'Head':
            continue
        bone_hierarchy_lines.append(f"""                <Node x="{bx:.1f}" y="{by:.1f}" name="{bname} Anchor">
                    <Node name="{bname} Base" id="{wrapper_ids[bname + '_base']}">
                        <Node name="{bname} Swim" id="{wrapper_ids[bname + '_swim']}">
                            <Node name="{bname} Turn" id="{wrapper_ids[bname + '_turn']}">
                                <Node name="{bname} Mood" id="{wrapper_ids[bname + '_mood']}">
                                    <Node name="{bname} Emote" id="{wrapper_ids[bname + '_emote']}">
                                        <RootBone length="20" name="{bname}" id="{bid}" />
                                    </Node>
                                </Node>
                            </Node>
                        </Node>
                    </Node>
                </Node>""")
    bones_xml = '\n'.join(bone_hierarchy_lines)

    # Animation IDs
    anim_base = ids.next()
    anim_swim_0 = ids.next()
    anim_swim_50 = ids.next()
    anim_swim_100 = ids.next()
    anim_turn_l = ids.next()
    anim_turn_0 = ids.next()
    anim_turn_r = ids.next()
    anim_blinks = [ids.next() for _ in range(4)]
    anim_lx = [ids.next() for _ in range(3)]
    anim_ly = [ids.next() for _ in range(3)]
    anim_moods = {m: ids.next() for m in MOOD_VALS}
    anim_emote_muted = ids.next()
    emote_names = ['heart', 'laugh', 'aha', 'curious', 'frustrated', 'celebrate', 'eat', 'drink', 'tickle', 'music', 'shy', 'sweat']
    anim_emotes = {e: ids.next() for e in emote_names}

    # Layer + State IDs
    def make_layer_ids(n_states: int):
        return {'layer': ids.next(), 'states': [ids.next() for _ in range(n_states)]}

    l_base = make_layer_ids(1)
    l_swim = make_layer_ids(1) if spec.name == 'swim' else None
    l_turn = make_layer_ids(1) if spec.name == 'swim' else None
    l_blink = make_layer_ids(4)
    l_lx = make_layer_ids(1)
    l_ly = make_layer_ids(1)
    l_mood = make_layer_ids(len(MOOD_VALS))
    l_emote = make_layer_ids(1 + len(emote_names))  # 0: Muted, 1..12: triggers

    # Transitions for Mood & Emote
    mood_order = list(MOOD_VALS.keys())
    mood_trans = '\n'.join(
        f"""                    <StateTransition stateToId="{l_mood['states'][i]}" duration="180">
                        <TransitionViewModelCondition>
                            <TransitionPropertyViewModelComparator>
                                <BindablePropertyEnum><DataBindContext sourcePathIds="0:900-0:905" propertyKey="637" /></BindablePropertyEnum>
                            </TransitionPropertyViewModelComparator>
                            <TransitionValueEnumComparator value="{MOOD_VALS[m]}" />
                        </TransitionViewModelCondition>
                    </StateTransition>"""
        for i, m in enumerate(mood_order)
    )
    mood_states = '\n'.join(
        f'                <AnimationState animationId="{anim_moods[m]}" x="{160 + (i % 5) * 140}" y="{(i // 5) * 120}" id="{l_mood["states"][i]}" />'
        for i, m in enumerate(mood_order)
    )

    emote_trans = '\n'.join(
        f"""                    <StateTransition stateToId="{l_emote['states'][i + 1]}" duration="120">
                        <TransitionViewModelCondition>
                            <TransitionPropertyViewModelComparator>
                                <BindablePropertyTrigger><DataBindContext sourcePathIds="0:900-{PROP_TRIGGERS[en]}" propertyKey="686" /></BindablePropertyTrigger>
                            </TransitionPropertyViewModelComparator>
                            <TransitionValueTriggerComparator />
                        </TransitionViewModelCondition>
                        <TransitionViewModelCondition opValue="notEqual">
                            <TransitionPropertyViewModelComparator>
                                <BindablePropertyEnum><DataBindContext sourcePathIds="0:900-0:905" propertyKey="637" /></BindablePropertyEnum>
                            </TransitionPropertyViewModelComparator>
                            <TransitionValueEnumComparator value="{MOOD_VALS['waiting']}" />
                        </TransitionViewModelCondition>
                        <TransitionViewModelCondition opValue="notEqual">
                            <TransitionPropertyViewModelComparator>
                                <BindablePropertyEnum><DataBindContext sourcePathIds="0:900-0:905" propertyKey="637" /></BindablePropertyEnum>
                            </TransitionPropertyViewModelComparator>
                            <TransitionValueEnumComparator value="{MOOD_VALS['caught']}" />
                        </TransitionViewModelCondition>
                    </StateTransition>"""
        for i, en in enumerate(emote_names)
    )
    emote_states = f'                <AnimationState animationId="{anim_emote_muted}" x="160" y="0" id="{l_emote["states"][0]}" />\n'
    emote_states += '\n'.join(
        f"""                <AnimationState animationId="{anim_emotes[en]}" x="{320 + (i % 4) * 160}" y="{(i // 4) * 120}" id="{l_emote['states'][i + 1]}">
                    <StateTransition stateToId="{l_emote['states'][0]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" duration="150" />
                </AnimationState>"""
        for i, en in enumerate(emote_names)
    )

    swim_layers_xml = ''
    if spec.name == 'swim' and l_swim and l_turn:
        swim_layers_xml = f"""
            <StateMachineLayer name="Swim Speed" id="{l_swim['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_swim['states'][0]}" /></EntryState>
                <BlendState1DViewModel x="160" y="0" id="{l_swim['states'][0]}">
                    <BindablePropertyNumber><DataBindContext sourcePathIds="0:900-0:922" propertyKey="636" /></BindablePropertyNumber>
                    <BlendAnimation1D animationId="{anim_swim_0}" value="0" />
                    <BlendAnimation1D animationId="{anim_swim_50}" value="50" />
                    <BlendAnimation1D animationId="{anim_swim_100}" value="100" />
                </BlendState1DViewModel>
            </StateMachineLayer>
            <StateMachineLayer name="Turn" id="{l_turn['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_turn['states'][0]}" /></EntryState>
                <BlendState1DViewModel x="160" y="0" id="{l_turn['states'][0]}">
                    <BindablePropertyNumber><DataBindContext sourcePathIds="0:900-0:923" propertyKey="636" /></BindablePropertyNumber>
                    <BlendAnimation1D animationId="{anim_turn_l}" value="-100" />
                    <BlendAnimation1D animationId="{anim_turn_0}" value="0" />
                    <BlendAnimation1D animationId="{anim_turn_r}" value="100" />
                </BlendState1DViewModel>
            </StateMachineLayer>"""

    # Build animations
    anims: list[str] = []

    # 1. Base animation
    if spec.name == 'tread':
        anims.append(f"""        <LinearAnimation duration="210" fps="60" loopValue="loop" name="Tread Idle" id="{anim_base}">
{key_multi(n_pose_root, {'y': [(0, 0, 'cubic'), (105, -5.5, 'cubic'), (210, 0, None)], 'rotation': [(0, -0.015, 'cubic'), (105, 0.015, 'cubic'), (210, -0.015, None)]})}
{key_multi(wrapper_ids['Breath_base'], {'scaleX': [(0, 1, 'cubic'), (95, 1.035, 'cubic'), (210, 1, None)], 'scaleY': [(0, 1, 'cubic'), (95, 1.045, 'cubic'), (210, 1, None)]})}
{key_multi(n_head_base, {'y': [(0, 0, 'cubic'), (112, -2.5, 'cubic'), (210, 0, None)], 'rotation': [(0, 0.012, 'cubic'), (108, -0.012, 'cubic'), (210, 0.012, None)]})}
        </LinearAnimation>""")
    elif spec.name == 'swim':
        anims.append(f"""        <LinearAnimation duration="180" fps="60" loopValue="loop" name="Swim Idle" id="{anim_base}">
{key_multi(n_pose_root, {'y': [(0, 0, 'cubic'), (90, -4.5, 'cubic'), (180, 0, None)]})}
{key_multi(wrapper_ids['TailTip_base'], {'rotation': [(0, -0.04, 'cubic'), (90, 0.04, 'cubic'), (180, -0.04, None)]})}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="120" fps="60" loopValue="loop" name="Swim Blend 0" id="{anim_swim_0}">
{key_multi(wrapper_ids['TailMid_swim'], {'rotation': [(0, -0.03, 'cubic'), (60, 0.03, 'cubic'), (120, -0.03, None)]})}
{key_multi(wrapper_ids['TailTip_swim'], {'rotation': [(0, 0.04, 'cubic'), (60, -0.04, 'cubic'), (120, 0.04, None)]})}
{key_prop(n_head_swim, 'rotation', [(0, 0, None)])}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="90" fps="60" loopValue="loop" name="Swim Blend 50" id="{anim_swim_50}">
{key_multi(wrapper_ids['Chest_swim'], {'rotation': [(0, -0.03, 'cubic'), (45, 0.03, 'cubic'), (90, -0.03, None)]})}
{key_multi(wrapper_ids['Belly_swim'], {'rotation': [(0, 0.05, 'cubic'), (45, -0.05, 'cubic'), (90, 0.05, None)]})}
{key_multi(wrapper_ids['TailMid_swim'], {'rotation': [(0, -0.11, 'cubic'), (45, 0.11, 'cubic'), (90, -0.11, None)]})}
{key_multi(wrapper_ids['TailTip_swim'], {'rotation': [(0, 0.14, 'cubic'), (45, -0.14, 'cubic'), (90, 0.14, None)]})}
{key_prop(n_head_swim, 'rotation', [(0, 0.035, 'cubic'), (45, -0.02, 'cubic'), (90, 0.035, None)])}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="60" fps="60" loopValue="loop" name="Swim Blend 100" id="{anim_swim_100}">
{key_multi(wrapper_ids['Chest_swim'], {'rotation': [(0, -0.08, 'cubic'), (30, 0.08, 'cubic'), (60, -0.08, None)]})}
{key_multi(wrapper_ids['Belly_swim'], {'rotation': [(0, 0.14, 'cubic'), (30, -0.14, 'cubic'), (60, 0.14, None)]})}
{key_multi(wrapper_ids['TailMid_swim'], {'rotation': [(0, -0.24, 'cubic'), (30, 0.24, 'cubic'), (60, -0.24, None)]})}
{key_multi(wrapper_ids['TailTip_swim'], {'rotation': [(0, 0.32, 'cubic'), (30, -0.32, 'cubic'), (60, 0.32, None)]})}
{key_prop(n_head_swim, 'rotation', [(0, 0.06, 'cubic'), (30, -0.03, 'cubic'), (60, 0.06, None)])}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="1" fps="60" name="Swim Turn Up" id="{anim_turn_l}">
{key_prop(n_pose_turn, 'rotation', [(0, -0.16, None)])}
{key_prop(wrapper_ids['TailTip_turn'], 'rotation', [(0, 0.12, None)])}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="1" fps="60" name="Swim Turn Level" id="{anim_turn_0}">
{key_prop(n_pose_turn, 'rotation', [(0, 0.0, None)])}
{key_prop(wrapper_ids['TailTip_turn'], 'rotation', [(0, 0.0, None)])}
        </LinearAnimation>""")
        anims.append(f"""        <LinearAnimation duration="1" fps="60" name="Swim Turn Down" id="{anim_turn_r}">
{key_prop(n_pose_turn, 'rotation', [(0, 0.16, None)])}
{key_prop(wrapper_ids['TailTip_turn'], 'rotation', [(0, -0.12, None)])}
        </LinearAnimation>""")
    else:  # sit
        anims.append(f"""        <LinearAnimation duration="240" fps="60" loopValue="loop" name="Sit Idle" id="{anim_base}">
{key_multi(wrapper_ids['Breath_base'], {'scaleX': [(0, 1, 'cubic'), (110, 1.03, 'cubic'), (240, 1, None)], 'scaleY': [(0, 1, 'cubic'), (110, 1.035, 'cubic'), (240, 1, None)]})}
{key_multi(n_head_base, {'y': [(0, 0, 'cubic'), (120, -2.0, 'cubic'), (240, 0, None)], 'rotation': [(0, -0.015, 'cubic'), (120, 0.015, 'cubic'), (240, -0.015, None)]})}
{key_multi(wrapper_ids['TailMid_base'], {'rotation': [(0, -0.03, 'cubic'), (120, 0.05, 'cubic'), (240, -0.03, None)]})}
{key_multi(wrapper_ids['TailTip_base'], {'rotation': [(0, 0.06, 'cubic'), (120, -0.07, 'cubic'), (240, 0.06, None)]})}
        </LinearAnimation>""")

    # 2. Blink animations
    for bi, dur in enumerate((210, 145, 290, 260)):
        c = dur - 20
        objs = [
            key_multi(eye_l['blink_wrap'], {
                'scaleY': [(0, 1, 'hold'), (c, 1, 'cubic'), (c + 5, 0.2, 'hold'), (c + 11, 0.2, 'cubic'), (c + 17, 1, None)],
                'opacity': [(0, 1, 'hold'), (c + 4, 0, 'hold'), (c + 11, 1, 'hold')],
            }),
            key_multi(eye_r['blink_wrap'], {
                'scaleY': [(0, 1, 'hold'), (c, 1, 'cubic'), (c + 5, 0.2, 'hold'), (c + 11, 0.2, 'cubic'), (c + 17, 1, None)],
                'opacity': [(0, 1, 'hold'), (c + 4, 0, 'hold'), (c + 11, 1, 'hold')],
            }),
            key_prop(eye_l['blink_shut'], 'opacity', [(0, 0, 'hold'), (c + 4, 1, 'hold'), (c + 11, 0, 'hold')]),
            key_prop(eye_r['blink_shut'], 'opacity', [(0, 0, 'hold'), (c + 4, 1, 'hold'), (c + 11, 0, 'hold')]),
        ]
        anims.append(f'        <LinearAnimation duration="{dur}" fps="60" name="Blink {bi}" id="{anim_blinks[bi]}">\n' + '\n'.join(objs) + '\n        </LinearAnimation>')

    # 3. LookX & LookY blends
    for idx, (dx, rot) in enumerate(((-4.5, -0.055), (0.0, 0.0), (4.5, 0.055))):
        objs = [
            key_multi(n_head_lookx, {'x': [(0, dx * 0.65, None)], 'rotation': [(0, rot, None)]}),
            key_prop(eye_l['lookx'], 'x', [(0, dx * 0.65, None)]),
            key_prop(eye_r['lookx'], 'x', [(0, dx * 0.65, None)]),
            key_prop(mouth['lookx'], 'x', [(0, dx * 0.45, None)]),
        ]
        anims.append(f'        <LinearAnimation duration="1" fps="60" name="Look X {idx}" id="{anim_lx[idx]}">\n' + '\n'.join(objs) + '\n        </LinearAnimation>')

    for idx, dy in enumerate((-3.5, 0.0, 3.5)):
        objs = [
            key_prop(n_head_looky, 'y', [(0, dy * 0.55, None)]),
            key_prop(eye_l['looky'], 'y', [(0, dy * 0.65, None)]),
            key_prop(eye_r['looky'], 'y', [(0, dy * 0.65, None)]),
            key_prop(mouth['looky'], 'y', [(0, dy * 0.45, None)]),
        ]
        anims.append(f'        <LinearAnimation duration="1" fps="60" name="Look Y {idx}" id="{anim_ly[idx]}">\n' + '\n'.join(objs) + '\n        </LinearAnimation>')

    # 4. Mood animations (all key ONLY mood_wrap / mood_* / n_pose_mood / n_head_mood / _mood wrappers + sweat_mood!)
    for m_name in mood_order:
        happy_eyes = m_name in ('happy', 'munch')
        shut_eyes = m_name == 'sleepy'
        open_op = 0.0 if (happy_eyes or shut_eyes) else 1.0
        m_open = 1.0 if m_name in ('idle', 'thinking', 'sleepy', 'working', 'waiting') else 0.0
        mouth_keys = {
            mouth['mood_wrap']: 1.0 if m_open else 0.0,
            mouth['mood_laugh']: 1.0 if m_name == 'happy' else 0.0,
            mouth['mood_aah']: 1.0 if m_name == 'hungry' else 0.0,
            mouth['mood_munch']: 1.0 if m_name == 'munch' else 0.0,
            mouth['mood_o']: 1.0 if m_name in ('oops', 'caught') else 0.0,
            mouth['mood_flat']: 0.0,
            mouth['mood_pout']: 0.0,
        }
        if m_name in ('working', 'waiting', 'thinking'):
            mouth_keys[mouth['mood_wrap']] = 0.0
            mouth_keys[mouth['mood_flat']] = 1.0

        objs = [
            key_prop(eye_l['mood_wrap'], 'opacity', [(0, open_op, None)]),
            key_prop(eye_r['mood_wrap'], 'opacity', [(0, open_op, None)]),
            key_prop(eye_l['mood_shut'], 'opacity', [(0, 1.0 if shut_eyes else 0.0, None)]),
            key_prop(eye_r['mood_shut'], 'opacity', [(0, 1.0 if shut_eyes else 0.0, None)]),
            key_prop(eye_l['mood_happy'], 'opacity', [(0, 1.0 if happy_eyes else 0.0, None)]),
            key_prop(eye_r['mood_happy'], 'opacity', [(0, 1.0 if happy_eyes else 0.0, None)]),
            key_prop(props['sweat_mood'], 'opacity', [(0, 1.0 if m_name == 'working' else 0.0, None)]),
        ]
        for oid, val in mouth_keys.items():
            objs.append(key_prop(oid, 'opacity', [(0, val, None)]))

        head_rot = 0.08 if m_name == 'thinking' else (-0.12 if m_name == 'oops' else (0.04 if m_name == 'sleepy' else 0.0))
        body_y = -4.0 if m_name in ('happy', 'hungry', 'caught') else (3.0 if m_name == 'sleepy' else 0.0)
        if m_name == 'happy':
            objs.append(key_prop(n_pose_mood, 'y', [(0, 0, 'cubic'), (90, -5, 'cubic'), (180, 0, None)]))
        elif m_name == 'munch':
            objs.append(key_prop(n_head_mood, 'scaleY', [(0, 1, 'cubic'), (22, 0.96, 'cubic'), (45, 1, 'cubic'), (67, 0.96, 'cubic'), (90, 1, None)]))
        elif m_name == 'working':
            objs.append(key_prop(props['sweat_mood'], 'y', [(0, py_anc + 18, 'cubic'), (50, py_anc + 24, 'cubic'), (100, py_anc + 18, None)]))
            objs.append(key_prop(n_head_mood, 'rotation', [(0, -0.04, 'cubic'), (50, 0.04, 'cubic'), (100, -0.04, None)]))
        else:
            objs.append(key_prop(n_pose_mood, 'y', [(0, body_y, None)]))
            objs.append(key_prop(n_head_mood, 'rotation', [(0, head_rot, None)]))

        anims.append(f'        <LinearAnimation duration="180" fps="60" loopValue="loop" name="Mood {m_name}" id="{anim_moods[m_name]}">\n' + '\n'.join(objs) + '\n        </LinearAnimation>')

    # 5. Emote animations (muted + 12 triggers, zero Mood overlap!)
    muted_objs = [
        key_prop(eye_l['emote_wrap'], 'opacity', [(0, 1, None)]),
        key_prop(eye_r['emote_wrap'], 'opacity', [(0, 1, None)]),
        key_prop(eye_l['emote_shut'], 'opacity', [(0, 0, None)]),
        key_prop(eye_r['emote_shut'], 'opacity', [(0, 0, None)]),
        key_prop(eye_l['emote_happy'], 'opacity', [(0, 0, None)]),
        key_prop(eye_r['emote_happy'], 'opacity', [(0, 0, None)]),
        key_prop(mouth['emote_wrap'], 'opacity', [(0, 1, None)]),
        key_prop(mouth['emote_aah'], 'opacity', [(0, 0, None)]),
        key_prop(mouth['emote_laugh'], 'opacity', [(0, 0, None)]),
        key_prop(n_pose_emote, 'y', [(0, 0, None)]),
        key_prop(n_head_emote, 'rotation', [(0, 0, None)]),
    ] + [key_prop(props[pk], 'opacity', [(0, 0, None)]) for pk in props if pk != 'sweat_mood']
    anims.append(f'        <LinearAnimation duration="60" fps="60" loopValue="loop" name="Emote Muted" id="{anim_emote_muted}">\n' + '\n'.join(muted_objs) + '\n        </LinearAnimation>')

    emote_to_prop = {
        'heart': ('heart_1', 'heart_2'),
        'laugh': ('sparkle_1', 'sparkle_2'),
        'aha': ('lightbulb', 'sparkle_1'),
        'curious': ('question',),
        'frustrated': ('tornado',),
        'celebrate': ('petal_1', 'petal_2'),
        'eat': ('splash', 'sparkle_1'),
        'drink': ('splash',),
        'tickle': ('sparkle_1', 'sparkle_2'),
        'music': ('note_1', 'note_2'),
        'shy': ('heart_1',),
        'sweat': ('sweat_emote',),
    }
    for en in emote_names:
        active_pks = emote_to_prop[en]
        use_happy = en in ('heart', 'laugh', 'celebrate', 'eat', 'drink', 'tickle', 'music', 'shy')
        use_laugh_mouth = en in ('laugh', 'celebrate', 'tickle')
        objs = [
            key_prop(n_pose_emote, 'y', [(0, 0, 'cubic'), (25, -7.0, 'cubic'), (70, 0, None)]),
            key_prop(n_head_emote, 'rotation', [(0, 0, 'cubic'), (25, 0.08 if en != 'curious' else -0.14, 'cubic'), (90, 0, None)]),
            key_prop(eye_l['emote_wrap'], 'opacity', [(0, 1, 'hold'), (6, 0 if use_happy else 1, 'hold'), (108, 1, 'hold')]),
            key_prop(eye_r['emote_wrap'], 'opacity', [(0, 1, 'hold'), (6, 0 if use_happy else 1, 'hold'), (108, 1, 'hold')]),
            key_prop(eye_l['emote_happy'], 'opacity', [(0, 0, 'hold'), (6, 1 if use_happy else 0, 'hold'), (108, 0, 'hold')]),
            key_prop(eye_r['emote_happy'], 'opacity', [(0, 0, 'hold'), (6, 1 if use_happy else 0, 'hold'), (108, 0, 'hold')]),
            key_prop(mouth['emote_wrap'], 'opacity', [(0, 1, 'hold'), (6, 0 if use_laugh_mouth else 1, 'hold'), (108, 1, 'hold')]),
            key_prop(mouth['emote_laugh'], 'opacity', [(0, 0, 'hold'), (6, 1 if use_laugh_mouth else 0, 'hold'), (108, 0, 'hold')]),
        ]
        for pk in props:
            if pk == 'sweat_mood':
                continue
            val = 1.0 if pk in active_pks else 0.0
            objs.append(key_prop(props[pk], 'opacity', [(0, 0, 'hold'), (10, val, 'hold'), (105, val, 'cubic'), (128, 0, None)]))
        anims.append(f'        <LinearAnimation duration="130" fps="60" name="Emote {en}" id="{anim_emotes[en]}">\n' + '\n'.join(objs) + '\n        </LinearAnimation>')

    anims_xml = '\n'.join(anims)

    artboard_xml = f"""    <Artboard viewModelId="{VM_OTTY}" viewModelInstanceId="{VMI_DEFAULT}" defaultStateMachineId="{sm_id}" styleId="{style_id}" width="{spec.size[0]}" height="{spec.size[1]}" name="{spec.artboard_name}" id="{ab_id}">
        <LayoutComponentStyle name="Artboard Style" id="{style_id}" />
        <Node name="{spec.artboard_name} Root" id="{n_pose_root}">
            <Node name="{spec.artboard_name} Turn" id="{n_pose_turn}">
                <Node x="{hx:.1f}" y="{hy:.1f}" name="Head Anchor">
                    <Node name="Head Base" id="{n_head_base}">
                        <Node name="Head Swim" id="{n_head_swim}">
                            <Node name="Head Turn" id="{n_head_turn}">
                                <Node name="Head Mood" id="{n_head_mood}">
                                    <Node name="Head Emote" id="{n_head_emote}">
                                        <Node name="Head LookX" id="{n_head_lookx}">
                                            <Node name="Head LookY" id="{n_head_looky}">
                                                <Node name="Props">
                                                    <Node x="{px_anc - 24:.1f}" y="{py_anc:.1f}" opacity="0" scaleX="0.34" scaleY="0.34" name="Heart 1" id="{props['heart_1']}"><Image assetId="{SHARED_ASSETS['prop-heart']}" name="heart1"/></Node>
                                                    <Node x="{px_anc + 32:.1f}" y="{py_anc - 8:.1f}" opacity="0" scaleX="0.26" scaleY="0.26" name="Heart 2" id="{props['heart_2']}"><Image assetId="{SHARED_ASSETS['prop-heart']}" name="heart2"/></Node>
                                                    <Node x="{px_anc - 68:.1f}" y="{py_anc + 8:.1f}" opacity="0" scaleX="0.20" scaleY="0.20" name="Sparkle 1" id="{props['sparkle_1']}"><Image assetId="{SHARED_ASSETS['prop-sparkle']}" name="sp1"/></Node>
                                                    <Node x="{px_anc + 68:.1f}" y="{py_anc + 6:.1f}" opacity="0" scaleX="0.18" scaleY="0.18" name="Sparkle 2" id="{props['sparkle_2']}"><Image assetId="{SHARED_ASSETS['prop-sparkle']}" name="sp2"/></Node>
                                                    <Node x="{px_anc:.1f}" y="{py_anc - 6:.1f}" opacity="0" scaleX="0.34" scaleY="0.34" name="Lightbulb" id="{props['lightbulb']}"><Image assetId="{SHARED_ASSETS['prop-lightbulb']}" name="bulb"/></Node>
                                                    <Node x="{px_anc + 22:.1f}" y="{py_anc - 4:.1f}" opacity="0" scaleX="0.32" scaleY="0.32" name="Question" id="{props['question']}"><Image assetId="{SHARED_ASSETS['prop-question']}" name="quest"/></Node>
                                                    <Node x="{px_anc:.1f}" y="{py_anc - 6:.1f}" opacity="0" scaleX="0.34" scaleY="0.34" name="Tornado" id="{props['tornado']}"><Image assetId="{SHARED_ASSETS['prop-tornado']}" name="torn"/></Node>
                                                    <Node x="{px_anc - 54:.1f}" y="{py_anc + 20:.1f}" opacity="0" scaleX="0.22" scaleY="0.24" name="Sweat Emote" id="{props['sweat_emote']}"><Image assetId="{SHARED_ASSETS['prop-sweat']}" name="sw1"/></Node>
                                                    <Node x="{px_anc - 54:.1f}" y="{py_anc + 18:.1f}" opacity="0" scaleX="0.20" scaleY="0.22" name="Sweat Mood" id="{props['sweat_mood']}"><Image assetId="{SHARED_ASSETS['prop-sweat']}" name="sw2"/></Node>
                                                    <Node x="{px_anc - 24:.1f}" y="{py_anc:.1f}" opacity="0" scaleX="0.22" scaleY="0.22" name="Note 1" id="{props['note_1']}"><Image assetId="{SHARED_ASSETS['prop-note']}" name="nt1"/></Node>
                                                    <Node x="{px_anc + 32:.1f}" y="{py_anc - 10:.1f}" opacity="0" scaleX="0.18" scaleY="0.18" name="Note 2" id="{props['note_2']}"><Image assetId="{SHARED_ASSETS['prop-note']}" name="nt2"/></Node>
                                                    <Node x="{px_anc - 48:.1f}" y="{py_anc - 12:.1f}" opacity="0" scaleX="0.18" scaleY="0.18" name="Petal 1" id="{props['petal_1']}"><Image assetId="{SHARED_ASSETS['prop-petal']}" name="pt1"/></Node>
                                                    <Node x="{px_anc + 48:.1f}" y="{py_anc - 16:.1f}" opacity="0" scaleX="0.17" scaleY="0.17" name="Petal 2" id="{props['petal_2']}"><Image assetId="{SHARED_ASSETS['prop-petal']}" name="pt2"/></Node>
                                                    <Node x="{px_anc + 56:.1f}" y="{py_anc + 18:.1f}" opacity="0" scaleX="0.34" scaleY="0.34" name="Splash" id="{props['splash']}"><Image assetId="{SHARED_ASSETS['prop-splash']}" name="spl"/></Node>
                                                </Node>
                                                <Node name="Face" id="{n_face}">
{eye_node_xml(eye_l, 'Eye L', elx, ely, a_eye_l, SHARED_ASSETS['eyes-sleep-l'], SHARED_ASSETS['eyes-happy-l'])}
{eye_node_xml(eye_r, 'Eye R', erx, ery, a_eye_r, SHARED_ASSETS['eyes-sleep-r'], SHARED_ASSETS['eyes-happy-r'])}
                                                    <Node x="{mx:.1f}" y="{my:.1f}" name="Mouth">
                                                        <Node name="Mouth LookX" id="{mouth['lookx']}">
                                                            <Node name="Mouth LookY" id="{mouth['looky']}">
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-aah']}" name="Mouth Mood Aah" id="{mouth['mood_aah']}" />
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-o']}" name="Mouth Mood O" id="{mouth['mood_o']}" />
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-laugh']}" name="Mouth Mood Laugh" id="{mouth['mood_laugh']}" />
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-munch']}" name="Mouth Mood Munch" id="{mouth['mood_munch']}" />
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-flat']}" name="Mouth Mood Flat" id="{mouth['mood_flat']}" />
                                                                <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-pout']}" name="Mouth Mood Pout" id="{mouth['mood_pout']}" />
                                                                <Node name="Mouth Mood Wrap" id="{mouth['mood_wrap']}">
                                                                    <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-aah']}" name="Mouth Emote Aah" id="{mouth['emote_aah']}" />
                                                                    <Image opacity="0" scaleX="{ms:.2f}" scaleY="{ms:.2f}" assetId="{SHARED_ASSETS['mouth-laugh']}" name="Mouth Emote Laugh" id="{mouth['emote_laugh']}" />
                                                                    <Node name="Mouth Emote Wrap" id="{mouth['emote_wrap']}">
                                                                        <Image assetId="{a_mouth}" name="Mouth Open" id="{mouth['open_img']}" />
                                                                    </Node>
                                                                </Node>
                                                            </Node>
                                                        </Node>
                                                    </Node>
                                                </Node>
                                                <RootBone length="20" name="Head" id="{bone_ids_map['Head']}" />
                                            </Node>
                                        </Node>
                                    </Node>
                                </Node>
                            </Node>
                        </Node>
                    </Node>
                </Node>
{bones_xml}
                <Node name="{spec.artboard_name} Mood" id="{n_pose_mood}">
                    <Node name="{spec.artboard_name} Emote" id="{n_pose_emote}">
                        <Image x="{skin_cx:.1f}" y="{skin_cy:.1f}" assetId="{a_body}" name="{spec.name}-body" id="{n_body_img}">
                            <Mesh triangleIndexBytes="{tris}" name="{spec.name}-body mesh" id="{n_mesh}">
{mesh_body_xml}
                            </Mesh>
                        </Image>
                    </Node>
                </Node>
            </Node>
        </Node>
        <StateMachine name="Otty" id="{sm_id}">
            <StateMachineLayer name="Base" id="{l_base['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_base['states'][0]}" /></EntryState>
                <AnimationState animationId="{anim_base}" x="160" y="0" id="{l_base['states'][0]}" />
            </StateMachineLayer>{swim_layers_xml}
            <StateMachineLayer name="Blink" id="{l_blink['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_blink['states'][0]}" /></EntryState>
                <AnimationState animationId="{anim_blinks[0]}" random="true" x="160" y="0" id="{l_blink['states'][0]}">
                    <StateTransition stateToId="{l_blink['states'][1]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                    <StateTransition stateToId="{l_blink['states'][2]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="1" />
                </AnimationState>
                <AnimationState animationId="{anim_blinks[1]}" random="true" x="340" y="0" id="{l_blink['states'][1]}">
                    <StateTransition stateToId="{l_blink['states'][0]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                    <StateTransition stateToId="{l_blink['states'][3]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                </AnimationState>
                <AnimationState animationId="{anim_blinks[2]}" random="true" x="250" y="120" id="{l_blink['states'][2]}">
                    <StateTransition stateToId="{l_blink['states'][0]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                    <StateTransition stateToId="{l_blink['states'][3]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="1" />
                </AnimationState>
                <AnimationState animationId="{anim_blinks[3]}" random="true" x="480" y="0" id="{l_blink['states'][3]}">
                    <StateTransition stateToId="{l_blink['states'][0]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                    <StateTransition stateToId="{l_blink['states'][1]}" enableExitTime="true" exitTimeIsPercetange="true" exitTime="100" randomWeight="2" />
                </AnimationState>
            </StateMachineLayer>
            <StateMachineLayer name="Look X" id="{l_lx['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_lx['states'][0]}" /></EntryState>
                <BlendState1DViewModel x="160" y="0" id="{l_lx['states'][0]}">
                    <BindablePropertyNumber><DataBindContext sourcePathIds="0:900-0:902" propertyKey="636" /></BindablePropertyNumber>
                    <BlendAnimation1D animationId="{anim_lx[0]}" value="-100" />
                    <BlendAnimation1D animationId="{anim_lx[1]}" value="0" />
                    <BlendAnimation1D animationId="{anim_lx[2]}" value="100" />
                </BlendState1DViewModel>
            </StateMachineLayer>
            <StateMachineLayer name="Look Y" id="{l_ly['layer']}">
                <EntryState x="0" y="0"><StateTransition stateToId="{l_ly['states'][0]}" /></EntryState>
                <BlendState1DViewModel x="160" y="0" id="{l_ly['states'][0]}">
                    <BindablePropertyNumber><DataBindContext sourcePathIds="0:900-0:903" propertyKey="636" /></BindablePropertyNumber>
                    <BlendAnimation1D animationId="{anim_ly[0]}" value="-100" />
                    <BlendAnimation1D animationId="{anim_ly[1]}" value="0" />
                    <BlendAnimation1D animationId="{anim_ly[2]}" value="100" />
                </BlendState1DViewModel>
            </StateMachineLayer>
            <StateMachineLayer name="Mood" id="{l_mood['layer']}">
                <AnyState x="160" y="-140">
{mood_trans}
                </AnyState>
                <EntryState x="0" y="0"><StateTransition stateToId="{l_mood['states'][0]}" /></EntryState>
{mood_states}
            </StateMachineLayer>
            <StateMachineLayer name="Emote" id="{l_emote['layer']}">
                <AnyState x="160" y="-140">
{emote_trans}
                </AnyState>
                <EntryState x="0" y="0"><StateTransition stateToId="{l_emote['states'][0]}" /></EntryState>
{emote_states}
            </StateMachineLayer>
        </StateMachine>
{anims_xml}
    </Artboard>"""
    return assets, artboard_xml


def inject_scene(layout: dict) -> None:
    text = SCENE.read_text()
    # Strip any prior generated blocks cleanly
    text = re.sub(r'\n?    <!-- POSE ARTBOARDS START -->.*?<!-- POSE ARTBOARDS END -->', '', text, flags=re.S)
    text = re.sub(r'\n?    <!-- POSE ASSETS START -->.*?<!-- POSE ASSETS END -->', '', text, flags=re.S)

    all_assets: list[tuple[str, str, str]] = []
    artboards: list[str] = []
    for k in ('tread', 'swim', 'sit'):
        assets, ab_xml = build_artboard(POSES[k], layout)
        all_assets.extend(assets)
        artboards.append(ab_xml)

    assets_block = '    <!-- POSE ASSETS START -->\n' + '\n'.join(
        f'    <ImageAsset file="{f}" name="{n}" id="{aid}" />' for aid, f, n in all_assets
    ) + '\n    <!-- POSE ASSETS END -->'
    artboards_block = '    <!-- POSE ARTBOARDS START -->\n' + '\n'.join(artboards) + '\n    <!-- POSE ARTBOARDS END -->'

    # Insert artboards right before first <ImageAsset, and insert pose assets right before <DataEnumCustom
    text = text.replace('    <ImageAsset ', f'{artboards_block}\n    <ImageAsset ', 1)
    text = text.replace('    <DataEnumCustom ', f'{assets_block}\n    <DataEnumCustom ', 1)
    SCENE.write_text(text)
    print('Updated scene.rml with Tread, Swim, and Sit artboards.')


def main() -> None:
    layout = prepare_pose_parts()
    print('Prepared parts and wrote build/pose-prep-preview.png')
    if '--prep' in sys.argv:
        return
    inject_scene(layout)


if __name__ == '__main__':
    main()
