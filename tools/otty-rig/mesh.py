"""Otty's rig data (D-95): half-size parts, and the meshes of the parts that bend.

    .venv/bin/python tools/otty-rig/mesh.py          # parts, meshes into scene.rml, audit
    .venv/bin/python tools/otty-rig/mesh.py --look   # also draws the meshes to build/meshes.png

The Rive CLI has no Auto Trace or Auto Weights (`rive docs rigging`, "Mesh craft"),
so this works them out from each part's alpha and the bones below, and writes
only the inside of each `<Mesh name="... mesh">` in scene.rml. Everything else in
scene.rml is written by hand; keep BONES in step with it.

Coordinates are the artboard's: float.webp halved (768 x 512).
"""
from __future__ import annotations

import base64
import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy import ndimage
from scipy.spatial import Delaunay

HERE = Path(__file__).resolve().parent
IMAGES = HERE / 'images'   # rig.py's full-size layers
PARTS = HERE / 'parts'     # what the .riv embeds
SCENE = HERE / 'scene.rml'
SCALE = 0.5

# World positions at bind time (artboard space), as scene.rml places them.
# 3-bone head (Neck Base welded to torso -> Head Base skull -> Face Turn 2.5D parallax),
# 3-bone near arm (Arm Base shoulder welded to chest -> Arm Lift elbow -> Arm Wrist paw flex),
# 3-bone tail (Tail Base tucked in rump -> Tail Mid -> Tail Tip),
# 2-bone body (Body Base anchored on water -> Breath ribcage swell).
BONES = {
    'head': {'Neck Base': (238, 286), 'Head Base': (320, 268), 'Face Turn': (246, 204)},
    'body': {'Body Base': (395, 330), 'Breath': (390, 305)},
    'arm-near': {'Arm Base': (212, 314), 'Arm Lift': (256, 336), 'Arm Wrist': (322, 286)},
    'tail': {'Tail Base': (603, 331), 'Tail Mid': (635, 287), 'Tail Tip': (661, 229)},
}
SHOULDER = (212, 314)
ELBOW = (256, 336)
WRIST = (322, 286)

# Use the real painted shut lid for Otty's right eye (eyes-sleep-l): mirroring eyes-sleep-r flipped its -21 deg tilt
# into +21 deg, fighting the head's angle. Fixed by widening the cut mask in rig.py (2026-12-19).
MIRRORED: dict[str, str] = {}

# Only arm-far still carries a thin cream chest rim; arm-near is now cut tightly along the brown forearm contour.
TRIM = {'arm-far'}


def trim(img: Image.Image) -> Image.Image:
    """Fade pale pixels (chest fur, lighter than the paw's brown) in the outer band of the layer's alpha."""
    px = np.asarray(img.convert('RGBA')).astype(float)
    alpha = px[..., 3] / 255
    pale = np.clip((px[..., :3].mean(-1) - 146) / 22, 0, 1)
    band = np.clip(1 - (ndimage.distance_transform_edt(alpha > 0.1) - 14) / 20, 0, 1)
    keep = ndimage.gaussian_filter(1 - pale * band, 1.4)
    return Image.fromarray(np.dstack([px[..., :3], alpha * keep * 255]).astype(np.uint8), 'RGBA')


def parts() -> dict:
    """Halve every layer into parts/, and say where each one's centre sits."""
    PARTS.mkdir(exist_ok=True)
    layout = json.loads((HERE / 'layout.json').read_text())
    out = {}
    for name, box in layout.items():
        img = ImageOps.mirror(Image.open(IMAGES / f'{MIRRORED[name]}.png')) if name in MIRRORED else Image.open(IMAGES / f'{name}.png')
        if name in TRIM:
            img = trim(img)
        w, h = max(1, round(img.width * SCALE)), max(1, round(img.height * SCALE))
        img.resize((w, h), Image.LANCZOS).save(PARTS / f'{name}.webp', quality=92, method=6)
        out[name] = {'cx': round((box['x'] + box['w'] / 2) * SCALE, 1),
                     'cy': round((box['y'] + box['h'] / 2) * SCALE, 1), 'w': w, 'h': h}
    for prop in IMAGES.glob('prop-*.webp'):
        img = Image.open(prop)
        img.save(PARTS / prop.name, quality=92, method=6)
        out[prop.stem] = {'w': img.width, 'h': img.height}
    (HERE / 'parts.json').write_text(json.dumps(out, indent=1) + '\n')
    return out


def outline(alpha: np.ndarray, pad: float) -> np.ndarray:
    """The art's edge (alpha > 10%), grown by `pad`, traced in order; then the fewest points that keep it."""
    mask = ndimage.binary_dilation(alpha > 26, iterations=max(2, round(pad)))
    labels, n = ndimage.label(mask)
    if n > 1:
        mask = labels == (np.argmax(ndimage.sum(mask, labels, range(1, n + 1))) + 1)
    mask = np.pad(mask, 1)
    # Moore-neighbour tracing, clockwise, from the topmost-leftmost pixel.
    ys, xs = np.nonzero(mask)
    start = (ys.min(), xs[ys == ys.min()].min())
    nbrs = [(-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1)]
    path, cur, d = [start], start, 6
    while True:
        for k in range(8):
            dd = (d + k) % 8
            y, x = cur[0] + nbrs[dd][0], cur[1] + nbrs[dd][1]
            if mask[y, x]:
                cur, d = (y, x), (dd + 5) % 8
                break
        if cur == start or len(path) > mask.size:
            break
        path.append(cur)
    pts = np.array([(x - 1 + 0.5, y - 1 + 0.5) for y, x in path], float)
    return simplify(pts, tol=max(1.0, pad * 0.4))


def simplify(pts: np.ndarray, tol: float) -> np.ndarray:
    """Douglas-Peucker on a closed loop, split at the point farthest from the first."""
    def dp(seg):
        a, b = seg[0], seg[-1]
        ab = b - a
        n = np.hypot(*ab) + 1e-9
        d = np.abs(ab[0] * (seg[:, 1] - a[1]) - ab[1] * (seg[:, 0] - a[0])) / n
        i = int(np.argmax(d))
        if d[i] <= tol or len(seg) < 3:
            return [a]
        return dp(seg[:i + 1]) + dp(seg[i:])
    far = int(np.argmax(np.hypot(*(pts - pts[0]).T)))
    loop = np.vstack([pts, pts[:1]])
    return np.array(dp(loop[:far + 1]) + dp(loop[far:]))


def ring(cx: float, cy: float, rx: float, ry: float, n: int) -> list:
    return [(cx + rx * np.cos(a), cy + ry * np.sin(a)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]


def inside(poly: np.ndarray, shape) -> np.ndarray:
    img = Image.new('L', (shape[1], shape[0]), 0)
    ImageDraw.Draw(img).polygon([tuple(p) for p in poly], fill=1)
    return np.array(img, bool)


def build(name: str, interior: list, weigh) -> dict:
    """One mesh: outline + interior points, triangles inside the outline, weights by `weigh(x, y, depth)`."""
    img = Image.open(PARTS / f'{name}.webp')
    alpha = np.array(img)[:, :, 3]
    edge = outline(alpha, pad=0.028 * max(alpha.shape))
    hull = inside(edge, alpha.shape)
    inner = [p for p in interior if 0 <= p[0] < alpha.shape[1] and 0 <= p[1] < alpha.shape[0]
             and hull[int(p[1]), int(p[0])]]
    pts = np.vstack([edge, np.array(inner).reshape(-1, 2)])
    tri = Delaunay(pts).simplices
    cen = pts[tri].mean(1)
    # Keep a triangle when its middle is inside the outline (Delaunay fills the hull's dents too).
    tri = tri[[hull[min(int(y), hull.shape[0] - 1), min(int(x), hull.shape[1] - 1)] for x, y in cen]]
    depth = ndimage.distance_transform_edt(alpha > 26)
    depth = depth / depth.max()
    weights = []
    for x, y in pts:
        xi, yi = min(int(x), alpha.shape[1] - 1), min(int(y), alpha.shape[0] - 1)
        weights.append(weigh(x, y, depth[yi, xi]))
    return {'name': name, 'size': alpha.shape[::-1], 'pts': pts, 'edge': len(edge), 'tri': tri,
            'weights': weights, 'alpha': alpha}


def varuint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def pack(w) -> tuple[int, int]:
    """Pack 2- or 3-bone weights into Rive's 1-based tendon indices and bytes summing strictly to 255."""
    ws = (1.0 - float(w), float(w)) if isinstance(w, (int, float, np.floating)) else tuple(float(v) for v in w)
    total = sum(max(0.0, v) for v in ws) or 1.0
    ws = [max(0.0, v) / total for v in ws]
    slots = [(i + 1, v) for i, v in enumerate(ws) if v >= 0.01]
    slots.sort(key=lambda s: -s[1])
    slots = slots[:4]
    st = sum(v for _, v in slots) or 1.0
    bs = [int(round(v / st * 255)) for _, v in slots]
    bs[0] += 255 - sum(bs)
    idx = val = 0
    for slot_i, ((ti, _), b) in enumerate(zip(slots, bs)):
        if b > 0:
            idx |= ti << (8 * slot_i)
            val |= b << (8 * slot_i)
    return idx, val


def xml(mesh: dict, center: tuple, indent: str) -> str:
    """The inside of the Mesh element: vertices, then the Skin with its tendons."""
    w, h = mesh['size']
    lines = []
    for i, ((x, y), wt) in enumerate(zip(mesh['pts'], mesh['weights'])):
        kind = 'ContourMeshVertex' if i < mesh['edge'] else 'MeshVertex'
        idx, val = pack(wt)
        lines.append(f'{indent}<{kind} x="{x - w / 2:.1f}" y="{y - h / 2:.1f}" '
                     f'u="{x / w:.4f}" v="{y / h:.4f}"><Weight values="{val}" indices="{idx}"/></{kind}>')
    lines.append(f'{indent}<Skin tx="{center[0]:.1f}" ty="{center[1]:.1f}" name="Skin">')
    for (bone, (bx, by)), bid in zip(BONES[mesh['name']].items(), mesh['bone_ids']):
        lines.append(f'{indent}    <Tendon boneId="{bid}" tx="{bx}" ty="{by}" name="{bone}"/>')
    lines.append(f'{indent}</Skin>')
    return '\n'.join(lines)


def write(mesh: dict, center: tuple) -> None:
    """Replace only the vertices and skin of this mesh in scene.rml."""
    text = SCENE.read_text()
    pat = re.compile(r'(?P<open>( *)<Mesh triangleIndexBytes=")[^"]*(?P<rest>" name="' +
                     re.escape(mesh['name']) + r' mesh"[^>]*>)(?P<body>.*?)(?P<close>\n *</Mesh>)', re.S)
    m = pat.search(text)
    if not m:
        sys.exit(f'scene.rml has no <Mesh name="{mesh["name"]} mesh">')
    tris = base64.b64encode(b''.join(varuint(int(i)) for t in mesh['tri'] for i in t)).decode()
    indent = m.group(2) + '    '
    body = '\n' + xml(mesh, center, indent)
    text = text[:m.start()] + m.group('open') + tris + m.group('rest') + body + m.group('close') + text[m.end():]
    SCENE.write_text(text)


def bone_ids(name: str) -> list[str]:
    text = SCENE.read_text()
    ids = []
    for bone in BONES[name]:
        m = re.search(r'<(?:Root)?Bone [^>]*name="' + re.escape(bone) + r'" id="([^"]+)"', text)
        if not m:
            sys.exit(f'scene.rml has no bone named {bone}')
        ids.append(m.group(1))
    return ids


def audit(mesh: dict) -> dict:
    """Rive's mesh checks: art left outside, empty share, smallest angles."""
    pts, tri, alpha = mesh['pts'], mesh['tri'], mesh['alpha']
    cover = Image.new('L', alpha.shape[::-1], 0)
    d = ImageDraw.Draw(cover)
    for t in tri:
        d.polygon([tuple(pts[i]) for i in t], fill=1)
    cover = np.array(cover, bool)
    outside = int(((alpha > 26) & ~cover).sum())
    empty = float(((alpha <= 26) & cover).sum() / max(1, cover.sum()))
    angles = []
    for t in tri:
        p = pts[t]
        for k in range(3):
            a, b, c = p[k], p[(k + 1) % 3], p[(k + 2) % 3]
            v1, v2 = b - a, c - a
            cos = np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9)
            angles.append(np.degrees(np.arccos(np.clip(cos, -1, 1))))
    small = np.array(angles).reshape(-1, 3).min(1)
    return {'vertices': len(pts), 'triangles': len(tri), 'art_outside_px': outside,
            'empty_share': round(empty, 3), 'median_min_angle': round(float(np.median(small)), 1),
            'under_20deg': round(float((small < 20).mean()), 3)}


def look(meshes: list) -> None:
    sheets = []
    for m in meshes:
        img = Image.open(PARTS / f'{m["name"]}.webp').convert('RGBA').resize(
            (m['size'][0] * 2, m['size'][1] * 2))
        d = ImageDraw.Draw(img)
        for t in m['tri']:
            p = [tuple(m['pts'][i] * 2) for i in t]
            d.polygon(p, outline=(0, 120, 255, 255))
        for (x, y), w in zip(m['pts'], m['weights']):
            if isinstance(w, (int, float, np.floating)):
                col = (int(255 * w), 0, int(255 * (1 - w)), 255)
            else:
                # 3-bone tail: base=blue, mid=green, tip=red
                col = (int(255 * w[2]), int(255 * w[1]), int(255 * w[0]), 255)
            d.ellipse((x * 2 - 4, y * 2 - 4, x * 2 + 4, y * 2 + 4), fill=col)
        sheets.append(img)
    out = Image.new('RGBA', (sum(s.width for s in sheets), max(s.height for s in sheets)), 'white')
    x = 0
    for s in sheets:
        out.alpha_composite(s, (x, 0))
        x += s.width
    (HERE / 'build').mkdir(exist_ok=True)
    out.save(HERE / 'build/meshes.png')
    print('wrote build/meshes.png')


def smooth(t: float) -> float:
    t = float(np.clip(t, 0, 1))
    return t * t * (3 - 2 * t)


def main() -> None:
    info = parts()
    head, body = info['head'], info['body']
    hx0, hy0 = head['cx'] - head['w'] / 2, head['cy'] - head['h'] / 2
    bx0, by0 = body['cx'] - body['w'] / 2, body['cy'] - body['h'] / 2

    def local(name, x, y):
        return x - (info[name]['cx'] - info[name]['w'] / 2), y - (info[name]['cy'] - info[name]['h'] / 2)

    # Head: rings around each eye and the muzzle, so the features ride the turn whole.
    face = []
    for f in ('eye-l', 'eye-r'):
        e = info[f]
        face += ring(*local('head', e['cx'], e['cy']), e['w'] * 0.75, e['h'] * 0.75, 8)
    n, mo = info['nose'], info['mouth']
    face += ring(*local('head', n['cx'], (n['cy'] + mo['cy']) / 2), mo['w'] * 0.75, (mo['cy'] - n['cy']) + n['h'], 10)
    face += [local('head', n['cx'], n['cy'])]
    # A loose middle ring, for the cheeks and brow.
    face += ring(*local('head', n['cx'] - 10, n['cy'] - 6), head['w'] * 0.32, head['h'] * 0.3, 10)
    fx, fy = local('head', *BONES['head']['Face Turn'])

    def head_w(x, y, depth):
        # 3-bone seamless neck->skull->face weights:
        # - Lower throat edge (near Neck Base) stays welded to torso so chin never floats like a sticker!
        # - Face center rides Face Turn (2.5D spherical parallax).
        # - Crown/sides follow Head Base.
        near_face = np.hypot((x - fx) / (head['w'] * 0.30), (y - fy) / (head['h'] * 0.30))
        w_face = smooth(max(depth * 1.45, 1.12 - near_face * 0.85))
        # Lower throat/neck anchor band: strong along bottom 22% of head height (and bottom edge).
        v = y / max(1.0, head['h'])
        u = x / max(1.0, head['w'])
        throat = smooth((v - 0.72) / 0.24) * smooth((u - 0.14) / 0.28) * (1.0 - smooth((u - 0.90) / 0.12))
        w_neck = np.clip(throat * 0.92, 0.0, 0.95)
        w_face = w_face * (1.0 - w_neck)
        w_head = max(0.0, 1.0 - w_neck - w_face)
        return (w_neck, w_head, w_face)

    # Body: rows across the belly, so the chest can swell when it breathes.
    belly = []
    for row, v in enumerate((0.32, 0.5, 0.68)):
        shift = 0.06 if row % 2 else 0
        for t in np.linspace(0.12, 0.82, 6):
            belly.append((body['w'] * (t + shift), body['h'] * v))
    brx, bry = local('body', *BONES['body']['Breath'])

    def body_w(x, y, depth):
        # The chest and belly breathe; the back edge (on the water) and the hips stay.
        along = np.exp(-(((x - brx) / (body['w'] * 0.30)) ** 2))
        return smooth(along * min(1, depth * 3))

    # Near arm (3-bone intact Nano Banana limb): shoulder welded to chest (Arm Base),
    # smooth rounded bend across elbow (Arm Lift), wrist/paw flex (Arm Wrist).
    arm = info['arm-near']
    a_pts = [local('arm-near', *p) for p in (SHOULDER, ELBOW, WRIST)]
    aseg0 = np.array(a_pts[1]) - np.array(a_pts[0])
    aseg1 = np.array(a_pts[2]) - np.array(a_pts[1])
    al0, al1 = np.hypot(*aseg0), np.hypot(*aseg1)
    alt = al0 + al1
    span = [(x, y) for y in np.arange(14, arm['h'] - 6, 18)
            for x in np.arange(14 + 9 * (int(y / 18) % 2), arm['w'] - 6, 18)]

    def arm_w(x, y, depth):
        p = np.array([x, y])
        u0 = np.clip(np.dot(p - a_pts[0], aseg0) / max(1e-6, al0 * al0), 0, 1)
        u1 = np.clip(np.dot(p - a_pts[1], aseg1) / max(1e-6, al1 * al1), 0, 1)
        d0 = np.hypot(*(p - (np.array(a_pts[0]) + u0 * aseg0)))
        d1 = np.hypot(*(p - (np.array(a_pts[1]) + u1 * aseg1)))
        s = (u0 * al0 / alt) if d0 <= d1 else ((al0 + u1 * al1) / alt)
        # Shoulder stays firmly welded on left root (s < 0.25); elbow bends smoothly mid; wrist flexes paw (s > 0.72).
        w_base = 1.0 - smooth((s - 0.10) / 0.28)
        w_wrist = smooth((s - 0.68) / 0.26)
        w_elbow = max(0.0, 1.0 - w_base - w_wrist)
        return (w_base, w_elbow, w_wrist)

    # Tail (3-bone rudder spine, shifted cleanly into nb-body's rounded rump):
    tail = info['tail']
    t_pts = [local('tail', *p) for p in ((603, 331), (635, 287), (661, 229))]
    # Spine progress s in [0, 1] along polyline base -> mid -> tip.
    seg0 = np.array(t_pts[1]) - np.array(t_pts[0])
    seg1 = np.array(t_pts[2]) - np.array(t_pts[1])
    l0, l1 = np.hypot(*seg0), np.hypot(*seg1)
    lt = l0 + l1
    t_inner = [(x, y) for y in np.arange(16, tail['h'] - 10, 18)
               for x in np.arange(14 + 9 * (int(y / 18) % 2), tail['w'] - 10, 18)]

    def tail_w(x, y, depth):
        p = np.array([x, y])
        u0 = np.clip(np.dot(p - t_pts[0], seg0) / (l0 * l0), 0, 1)
        u1 = np.clip(np.dot(p - t_pts[1], seg1) / (l1 * l1), 0, 1)
        d0 = np.hypot(*(p - (np.array(t_pts[0]) + u0 * seg0)))
        d1 = np.hypot(*(p - (np.array(t_pts[1]) + u1 * seg1)))
        s = (u0 * l0 / lt) if d0 <= d1 else ((l0 + u1 * l1) / lt)
        # Smooth overlapping partition: base (0..0.48), mid (0.18..0.85), tip (0.55..1.0)
        w0 = 1.0 - smooth((s - 0.14) / 0.34)
        w2 = smooth((s - 0.56) / 0.36)
        w1 = max(0.0, 1.0 - w0 - w2)
        return (w0, w1, w2)

    meshes = []
    specs = (('head', face, head_w), ('body', belly, body_w), ('arm-near', span, arm_w), ('tail', t_inner, tail_w))
    for name, interior, weigh in specs:
        m = build(name, interior, weigh)
        m['bone_ids'] = bone_ids(name)
        write(m, (info[name]['cx'], info[name]['cy']))
        print(name, audit(m))
        meshes.append(m)
    if '--look' in sys.argv:
        look(meshes)


if __name__ == '__main__':
    main()
