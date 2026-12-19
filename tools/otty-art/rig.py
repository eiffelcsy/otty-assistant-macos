"""Splits the floating Otty (source/float.webp) into the layers of its Rive rig (D-95), each in its exact place.

Painting a part on its own moves and resizes it, so instead the model *removes* parts one stage at a time, top
first, inpainting what they hid inside a mask (SHAPES). Each part is then cut from the picture before its stage:
fur parts by their shape, feathered, and face features by what changed, so they keep the original pixels and line
up. Expressions (closed eyes, mouths) are painted into the blank face the same way and cut by what changed.

Stages are kept in source/rig/ (paid for once; --force repaints one); layers go to tools/otty-rig/images/ with
their boxes in layout.json, and check.png stacks them back up beside the original.

Run:  .venv/bin/python tools/otty-art/rig.py [stage ...] [--force]   (no stage: paint what's missing, then cut)
      .venv/bin/python tools/otty-art/rig.py --shapes                (draws the masks over the float, pays nothing)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from generate import paint
from prepare import background, matte, piece

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'tools/otty-art/source'
STAGES_DIR = SRC / 'rig'
OUT = ROOT / 'tools/otty-rig/images'
SIZE = '1536x1024'
PROP_MAX = 256  # longest side of a prop; shown at about 40 points

# Each part's region on float.webp, as polygons or ellipses (cx, cy, rx, ry). Fur parts are cut along these lines;
# features only use them to bound what changed.
SHAPES: dict[str, list] = {
    'eye-l': [(376, 411, 40, 44)],
    'eye-r': [(563, 332, 38, 42)],
    'brow-l': [(349, 349, 24, 16)],
    'brow-r': [(537, 268, 24, 14)],
    'nose': [(486, 386, 42, 32)],
    'mouth': [(498, 432, 66, 36)],
    'blush-l': [(378, 470, 50, 34)],
    'blush-r': [(616, 366, 42, 32)],
    'whisker-l': [[(232, 452), (352, 452), (352, 515), (285, 590), (232, 590)]],
    'whisker-r': [[(600, 325), (748, 325), (748, 400), (600, 395)]],
    'ear-l': [(230, 447, 40, 48)],
    'ear-top': [(648, 280, 34, 32)],
    # Tight fluffy cuts matching the actual painted contours in float.webp (2026-12-19):
    # - arm-near: forearm + paw + rounded elbow ONLY (the upper arm/shoulder stays smoothly on the body, so lifting
    #   the paw never drags a pale chest wedge or slices into the belly or arm-far's toes).
    # - arm-far: paw ONLY, below the right cheek whisker (y>=400), no cream halo.
    # - foot-front / foot-back: tight around each hind foot so neither carries a chunk of the other or the hip.
    'arm-near': [[(360, 586), (440, 566), (518, 536), (595, 502), (656, 480), (702, 484), (728, 508), (732, 544),
                  (716, 578), (668, 616), (608, 654), (546, 686), (484, 698), (416, 686), (362, 654), (338, 616)]],
    'arm-far': [[(662, 456), (680, 418), (718, 400), (762, 406), (802, 434), (812, 470), (788, 502), (750, 520),
                 (722, 514), (694, 490), (666, 476)]],
    'head': [[(130, 140), (730, 140), (745, 300), (722, 385), (680, 430), (640, 475), (585, 515), (520, 545),
              (450, 560), (380, 580), (320, 600), (250, 575), (170, 520), (130, 450)]],
    'foot-front': [[(1142, 434), (1166, 414), (1204, 418), (1236, 444), (1240, 486), (1222, 540), (1208, 588),
                    (1192, 628), (1152, 636), (1124, 610), (1122, 550), (1120, 496), (1126, 460)]],
    'foot-back': [[(1045, 368), (1076, 338), (1116, 340), (1146, 358), (1158, 396), (1150, 436), (1124, 460),
                   (1118, 514), (1094, 524), (1054, 504), (1040, 460), (1034, 410)]],
    'tail': [[(1208, 642), (1236, 588), (1262, 532), (1282, 468), (1320, 416), (1372, 398), (1412, 412), (1408, 460),
              (1386, 528), (1368, 598), (1332, 668), (1268, 712), (1216, 708)]],
}
# Wider bounds for painted shut/happy lids so outer eyelashes and arc tips are never clipped (eyes-sleep-l sat lower
# than the open eye ellipse, which led to the old mirrored-lid workaround).
SHAPES['eye-l-wide'] = [(378, 422, 68, 60)]
SHAPES['eye-r-wide'] = [(565, 336, 58, 58)]
# What the first cut left of the near arm on the body: below the forearm, down to the body's lower edge. Taken off the
# finished body (no-upper-arm); the chest under the forearm stays as no-arm-near painted it.
SHAPES['upper-arm'] = [[(290, 635), (330, 695), (390, 705), (470, 675), (560, 645), (640, 612), (705, 590), (748, 560),
                        (725, 585), (695, 625), (665, 670), (640, 715), (615, 760), (590, 805), (480, 805), (380, 775),
                        (300, 705), (270, 625)]]
# The chin under the near arm, cleaned once its arm is gone (the arm's repaint left a faint mouth line there).
SHAPES['chin'] = [[(330, 515), (610, 495), (620, 560), (450, 600), (330, 600)]]
# Expressions may need more room than the feature they replace.
SHAPES['mouth-wide'] = [(498, 440, 80, 52)]

FACE = ['eye-l', 'eye-r', 'brow-l', 'brow-r', 'nose', 'mouth', 'blush-l', 'blush-r', 'whisker-l', 'whisker-r']
KEEP = (' Keep everything else in the picture exactly as it is: the same size, position, angle, fur and brush style, '
        'and the plain pure white background.')
REMOVE = 'This is Otty floating on its back, for an animation rig. '
SOFT = (' The new outline is soft and fluffy, never a straight or flat cut, and nothing inside the body is left '
        'white or hazy.')

# name: (painted from, parts it removes or paints, prompt). Removals go top first; expressions paint into 'face'.
STAGES: dict[str, tuple[str, list[str], str]] = {
    'face': ('float', FACE, REMOVE + 'Remove the eyes, eyebrows, nose, mouth, whiskers and pink cheek blush, leaving a '
             'blank face: smooth cream face fur and brown head fur continuing where they were, with no features at all.'
             + KEEP),
    'no-arm-near': ('face', ['arm-near'], REMOVE + 'Remove the near front arm: the brown furry arm that sweeps from the '
                    'shoulder on the left, across the chest under the chin, to the lower small paw, with that paw. '
                    'Paint what is under it: the cream chest and throat fur and the brown body fur continue, and the '
                    'other paw stays.' + SOFT + KEEP),
    'no-arms': ('no-arm-near', ['arm-far'], REMOVE + 'Remove the small front paw on the chest with its whole arm; the '
                'cream chest and brown body fur continue naturally where it was, and where it touched the face, the '
                'face continues.' + SOFT + KEEP),
    'no-ears': ('no-arms', ['ear-l', 'ear-top'], REMOVE + 'Remove both ears; the head continues as a smooth rounded '
                'outline of brown fur where they were.' + KEEP),
    'chin': ('no-ears', ['chin'], REMOVE + 'Clean the throat under the chin: plain soft cream and brown fur only, with '
             'no lines, no mouth, no whiskers and no marks.' + KEEP),
    'no-head': ('chin', ['head'], REMOVE + 'Remove the whole head. Paint what is under it: the upper chest and '
                'shoulders continue up and round off in a soft, fluffy, rounded neck of brown fur with cream throat '
                'fur, as wide as the body, as if the head were tucked behind it.' + SOFT + KEEP),
    'no-foot-front': ('no-head', ['foot-front'], REMOVE + 'Remove the raised hind foot in front (the lower one, on the '
                      'right of the two) with its leg; the other foot and the body continue naturally where it was.'
                      + SOFT + KEEP),
    'no-feet': ('no-foot-front', ['foot-back'], REMOVE + 'Remove the raised hind foot with its leg; the belly continues '
                'as a soft rounded edge of fur where it was.' + SOFT + KEEP),
    'body': ('no-feet', ['tail'], REMOVE + 'Remove the tail; the body ends in a soft rounded edge of fur where it '
             'joined, in a soft rounded fluffy curve.' + SOFT + KEEP),
    'no-upper-arm': ('body', ['upper-arm'], REMOVE + 'Remove what is left of the near front arm: the darker brown upper '
                     'arm that runs from the chest down to the lower edge of the body. Paint what is under it: the '
                     'cream chest fur and the brown belly and side fur continue, and the body keeps its soft, fluffy '
                     'lower edge in the same place.' + SOFT + KEEP),
    # Expressions, painted into the blank face; cut by what changed.
    'eyes-happy': ('face', ['eye-l', 'eye-r'], REMOVE + 'Paint the two eyes closed in happy, upward-curving arcs '
                   '(like ^ ^), thin soft dark brown brush lines, each as wide as an open eye, in the same places as '
                   'the eyes in the reference.' + KEEP, ),
    'eyes-sleep': ('face', ['eye-l', 'eye-r'], REMOVE + 'Paint the two eyes gently closed as soft downward-curving '
                   'lines with tiny lashes, thin dark brown brush lines, each as wide as an open eye.' + KEEP),
    'mouth-laugh': ('face', ['mouth-wide'], REMOVE + 'Paint a mouth open in a big happy laugh under the nose: a wide '
                    'open smile, dark brown inside with a small pink tongue. No nose (it is a separate part).' + KEEP),
    'mouth-o': ('face', ['mouth'], REMOVE + 'Paint a small round "o" mouth of surprise, dark brown inside. No nose.'
                + KEEP),
    'mouth-aah': ('face', ['mouth-wide'], REMOVE + 'Paint a mouth open WIDE and round in a hungry "aah", dark brown '
                  'inside with a pink tongue. No nose.' + KEEP),
    'mouth-munch': ('face', ['mouth'], REMOVE + 'Paint a closed, chewing mouth: a small wavy closed line, pushed a '
                    'little to one side. No nose.' + KEEP),
    'mouth-flat': ('face', ['mouth'], REMOVE + 'Paint a small, short, straight closed mouth line, calm and focused. '
                   'No nose.' + KEEP),
    'mouth-pout': ('face', ['mouth'], REMOVE + 'Paint a small cute frustrated pout: a short wobbly downturned mouth '
                   'line. Grumpy-cute, never sad. No nose.' + KEEP),
}
EXPRESSIONS = [s for s in STAGES if s.startswith(('eyes-', 'mouth-'))]
# How far a fur part is cut past its shape, over the ring the model repainted round it (which can come back white).
# Less where it would take a piece of the part beside it.
GROW = {'foot-front': 3, 'foot-back': 3, 'arm-far': 2, 'arm-near': 3, 'tail': 5}
FEATHER = {'foot-front': 2.5, 'foot-back': 2.5, 'arm-far': 2.5, 'arm-near': 3.5, 'tail': 3.5}
FUR = {'arm-near', 'arm-far', 'ear-l', 'ear-top', 'head', 'foot-front', 'foot-back', 'tail'}
BACK_TO_FRONT = ['body', 'tail', 'foot-back', 'foot-front', 'head', 'ear-l', 'ear-top', 'arm-far', 'arm-near',
                 'blush-l', 'blush-r', 'whisker-l', 'whisker-r', 'nose', 'mouth', 'brow-l', 'brow-r', 'eye-l', 'eye-r']


def shape_mask(names: list[str], grow: int = 0, feather: float = 0) -> np.ndarray:
    m = Image.new('L', (1536, 1024), 0)
    d = ImageDraw.Draw(m)
    for n in names:
        for s in SHAPES[n]:
            if isinstance(s, tuple):
                cx, cy, rx, ry = s
                d.ellipse((cx - rx - grow, cy - ry - grow, cx + rx + grow, cy + ry + grow), fill=255)
            else:
                d.polygon(s, fill=255)
    if grow and any(not isinstance(s, tuple) for n in names for s in SHAPES[n]):
        m = m.filter(ImageFilter.MaxFilter(2 * grow + 1))
    if feather:
        m = m.filter(ImageFilter.GaussianBlur(feather))
    return np.asarray(m).astype(np.float32) / 255


def image(name: str) -> np.ndarray:
    f = SRC / 'float.webp' if name == 'float' else STAGES_DIR / f'{name}.webp'
    return np.asarray(Image.open(f).convert('RGB')).astype(np.float32)


def run_stage(name: str) -> None:
    src, parts, prompt = STAGES[name]
    before = image(src)
    region = shape_mask(parts, grow=14)
    api_mask = Image.fromarray(np.dstack([np.full((1024, 1536, 3), 255), (1 - region) * 255]).astype(np.uint8))
    after = np.asarray(paint(prompt, SIZE, Image.fromarray(before.astype(np.uint8)), api_mask)).astype(np.float32)
    # Only the mask's inside is taken from the model, so nothing else in the picture drifts.
    keep = shape_mask(parts, grow=14, feather=4)[..., None]
    out = after * keep + before * (1 - keep)
    STAGES_DIR.mkdir(exist_ok=True)
    Image.fromarray(protect(name, out).astype(np.uint8)).save(STAGES_DIR / f'{name}.webp', quality=95)
    print('painted', name)


# Removals that keep the head: the model, repainting near the chin, drew a faint mouth back on the blank face.
KEEPS_FACE = ('no-arm-near', 'no-arms', 'no-ears')


def protect(name: str, out: np.ndarray) -> np.ndarray:
    """The blank face as the face stage painted it, wherever a later removal doesn't need it."""
    if name not in KEEPS_FACE:
        return out
    m = (shape_mask(['mouth-wide', 'eye-l', 'eye-r', 'nose', 'brow-l', 'brow-r'], grow=6, feather=3)
         * (1 - shape_mask(['arm-near', 'arm-far'], grow=14)))[..., None]
    return image('face') * m + out * (1 - m)


def figure(rgb: np.ndarray) -> np.ndarray:
    """Otty's outline, pulled in 2px like prepare.whole(): the model paints a pale haze round a figure."""
    a = matte(rgb, background(rgb, bottom=True))[1]
    return np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))
                      .filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255


def soft(x: np.ndarray) -> np.ndarray:
    return np.asarray(Image.fromarray(x.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32)


# Where features overlap, the earlier one keeps the pixels.
PRIORITY = ['eye-l', 'eye-r', 'nose', 'brow-l', 'brow-r', 'mouth', 'mouth-wide', 'blush-l', 'blush-r']


def own(part: str) -> np.ndarray:
    m = shape_mask([part], grow=10)
    if part in PRIORITY:
        for p in PRIORITY[:PRIORITY.index(part)]:
            if p != 'mouth' or part != 'mouth-wide':
                m = m * (1 - shape_mask([p]))
    return m


def heal_specular(before: np.ndarray, disc: np.ndarray) -> np.ndarray:
    """Smoothly replace only the bright white specular highlight inside an open eye with surrounding iris brown.
    Avoids blocky square patches and keeps the painted rim and soft warm lower-eye reflection intact."""
    lum = before.mean(axis=2)
    sat = before.max(axis=2) - before.min(axis=2)
    spec = disc & (lum > 175) & (sat < 45)
    if not spec.any():
        return before.copy()
    hole = np.asarray(Image.fromarray(spec.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(5))) > 0
    ring = disc & ~hole & (lum < 95)
    fill = np.median(before[ring], axis=0) if ring.any() else np.median(before[disc & ~hole], axis=0)
    cur = before.copy()
    cur[hole] = fill
    for _ in range(10):
        blurred = np.stack([
            np.asarray(Image.fromarray(cur[..., c].astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))).astype(np.float32)
            for c in range(3)
        ], axis=2)
        cur[hole] = blurred[hole]
    blend = np.asarray(Image.fromarray(hole.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255
    return cur * blend[..., None] + before * (1 - blend[..., None])


def strip_whiskers(a: np.ndarray, before: np.ndarray, after: np.ndarray) -> np.ndarray:
    """Remove thin dark whisker strokes from blush alpha so cheek glow scales cleanly without stretching stubs."""
    b, f = soft(before), soft(after)
    dark = np.clip((f.mean(axis=2) - b.mean(axis=2) - 10) / 20, 0, 1)
    whisk = np.asarray(Image.fromarray((dark * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
                       .filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255
    from scipy.ndimage import gaussian_filter
    valid = (1 - whisk) * (a > 0)
    num = gaussian_filter(a * valid, sigma=7.0)
    den = gaussian_filter(valid, sigma=7.0)
    smooth_a = np.where(den > 0.05, num / np.maximum(den, 1e-4), 0)
    return a * (1 - whisk) + smooth_a * whisk


def filled(m: np.ndarray) -> np.ndarray:
    """The mask with its holes filled: whatever the outside can't reach."""
    img = Image.fromarray(np.pad(m, 1).astype(np.uint8) * 255).copy()  # fromarray's buffer is read-only
    ImageDraw.floodfill(img, (0, 0), 128)
    return (np.asarray(img) != 128)[1:-1, 1:-1]


def largest(a: np.ndarray) -> np.ndarray:
    """Only the biggest piece of a feature: a model asked for a mouth sometimes adds a nose beside it."""
    img = Image.fromarray(((a > 0.3) * 255).astype(np.uint8)).copy()
    best, n = None, 0
    for y, x in zip(*np.nonzero(np.asarray(img) == 255)):
        if img.getpixel((int(x), int(y))) == 255:
            ImageDraw.floodfill(img, (int(x), int(y)), 100)
            blob = np.asarray(img) == 100
            if blob.sum() > n:
                best, n = blob, blob.sum()
            img.paste(0, mask=Image.fromarray((blob * 255).astype(np.uint8)))
    grown = Image.fromarray((best * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(2))
    return a * (np.asarray(grown).astype(np.float32) / 255)


def changed(before: np.ndarray, after: np.ndarray, part: str, open_eye: bool = False, wide: bool = False) -> tuple[np.ndarray, np.ndarray]:
    """A feature as what it adds to the blank face: darker for lines, eyes and the nose, pinker for blush. Both are
    measured after a small blur, because the repainted face's fur strokes differ a little everywhere."""
    b, f = soft(before), soft(after)
    if part.startswith('blush'):
        # Soft velvety cheek blush only: no hard cutout notch from eye-l (eye renders above blush),
        # and smooth out any whisker lines so scaling blush never stretches stubs.
        a = np.clip(((b[..., 0] - b[..., 1]) - (f[..., 0] - f[..., 1]) - 3) / 20, 0, 1) * shape_mask([part], grow=10)
        from scipy.ndimage import gaussian_filter
        a = gaussian_filter(a, sigma=3.5)
        core = a > 0.35
        color = before.copy()
        if core.any():
            peach = np.median(before[core & ((before[..., 0] - before[..., 1]) > 22)], axis=0)
            color = np.full_like(before, peach[None, None, :])
        a = np.clip((a - 0.08) / 0.92, 0, 1)
        return color, a
    elif part.startswith('brow'):  # light brown on brown fur: a gentler threshold
        a = np.clip((f.mean(axis=2) - b.mean(axis=2) - 15) / 30, 0, 1)
    elif wide:  # painted shut/happy eyes: capture delicate lash tips cleanly
        a = np.clip((f.mean(axis=2) - b.mean(axis=2) - 14) / 38, 0, 1)
    else:
        a = np.clip((f.mean(axis=2) - b.mean(axis=2) - 18) / 45, 0, 1)
    a = a * (shape_mask([f'{part}-wide']) if wide else own(part))
    if wide:
        a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))).astype(np.float32) / 255
    else:
        a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))
                       .filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255
    if part == 'nose':  # without the line down to the mouth, which every mouth layer brings itself
        body = Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(13))
        a = a * (np.asarray(body.filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255)
    color = before.copy()
    if open_eye:  # smooth eye disc without square patches or forehead fur: heal only the bright white specular dot
        # Dark iris vs cream face has >100 brightness drop; threshold 65 excludes forehead brown fur cleanly.
        raw_d = (f.mean(axis=2) - b.mean(axis=2) > 65) & (shape_mask([part], grow=4) > 0.5)
        disc = largest(filled(raw_d).astype(np.float32)) > 0.5
        a = np.asarray(Image.fromarray(disc.astype(np.uint8) * 255).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255
        color = heal_specular(before, disc)
    return color, a


def save(name: str, color: np.ndarray, alpha: np.ndarray, layout: dict) -> None:
    ys, xs = np.nonzero(alpha > 0.01)
    if not len(xs):
        print('empty', name)
        return
    box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    img = Image.fromarray(np.dstack([color, alpha * 255]).astype(np.uint8), 'RGBA').crop(box)
    img.save(OUT / f'{name}.png', optimize=True)
    layout[name] = {'x': box[0], 'y': box[1], 'w': box[2] - box[0], 'h': box[3] - box[1]}


def cut() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in [*OUT.glob('*.png'), *OUT.glob('*.webp')]:
        old.unlink()
    layout: dict = {}
    for name, (src, parts, _) in STAGES.items():
        if not (STAGES_DIR / f'{name}.webp').exists() or name in EXPRESSIONS:
            continue
        before, after = image(src), image(name)
        for part in parts:
            if part.startswith('whisker') or part in ('chin', 'upper-arm'):  # whiskers are springy strokes; the others fixes
                continue
            if part in FUR:
                a = shape_mask([part], grow=GROW.get(part, 12), feather=FEATHER.get(part, 5)) * figure(before)
                # Feather arm-near's shoulder edge slightly wider so it merges into body fur without a visible seam.
                if part == 'arm-near':
                    sh_x = np.linspace(0, 1536, 1536)[None, :]
                    sh_blend = np.clip((sh_x - 340) / 55, 0, 1)
                    a = a * np.where(sh_x < 400, sh_blend, 1.0)
                if part == 'arm-far':
                    # Smooth out stray pale cheek whisker lines baked onto the paw edge.
                    from scipy.ndimage import gaussian_filter
                    lum = before.mean(axis=2)
                    med = gaussian_filter(lum, sigma=2.5)
                    yy, xx = np.mgrid[:before.shape[0], :before.shape[1]]
                    # Left edge of arm-far paw in full-res float.webp coordinates (~x=660..720, y=420..475)
                    stray = (xx > 655) & (xx < 720) & (yy > 415) & (yy < 480) & ((lum - med) > 12) & (a > 0.35)
                    if stray.any():
                        sm = np.asarray(Image.fromarray((stray * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
                                        .filter(ImageFilter.GaussianBlur(1.0))).astype(np.float32) / 255
                        valid = (1 - sm) * (a > 0.3)
                        out_b = before.copy()
                        for c in range(3):
                            num = gaussian_filter(before[..., c] * valid, sigma=3.5)
                            den = gaussian_filter(valid, sigma=3.5)
                            bg = np.where(den > 0.01, num / np.maximum(den, 1e-4), before[..., c])
                            out_b[..., c] = before[..., c] * (1 - sm) + bg * sm
                        before = out_b
                save(part, before, a, layout)
            else:
                color, a = changed(before, after, part, open_eye=part.startswith('eye-'))
                save(part, color, largest(a) if part.startswith('brow') else a, layout)
    # Use clean body.webp (no sharp diagonal repaint seam from no-upper-arm.webp), healing the tiny vertical notch
    # left beside foot-back's ankle at full-res (x=1012..1060, y=424..462) using neighboring painted fur texture.
    if (STAGES_DIR / 'body.webp').exists():
        body = image('body')
        body_a = largest(figure(body))
        from scipy.ndimage import gaussian_filter
        yy, xx = np.mgrid[:1024, :1536]
        lum = body.mean(axis=2)
        top_lip = (xx >= 1012) & (xx <= 1060) & (yy >= 424) & (yy <= 444) & (lum > 152)
        body_a = np.where(top_lip, 0.0, body_a)
        notch = (xx >= 1018) & (xx <= 1038) & (yy >= 440) & (yy <= 462) & ((body_a < 0.98) | (lum > 152) | (lum < 90))
        w = gaussian_filter(notch.astype(float), sigma=1.3)
        shifted = np.roll(body, 14, axis=1)
        body = body * (1 - w[..., None]) + shifted * w[..., None]
        body_a = np.where((xx >= 1018) & (xx <= 1038) & (yy >= 440) & (yy <= 462), np.maximum(body_a, w), body_a)
        save('body', body, body_a, layout)  # without the model's faint smudges on the white
    for name in EXPRESSIONS:
        if (STAGES_DIR / f'{name}.webp').exists():
            src, parts, _ = STAGES[name]
            for part in parts:
                side = part.removeprefix('eye-')
                is_eye = part.startswith('eye-')
                color, a = changed(image(name), image(src), part, wide=is_eye)
                save(f'{name}-{side}' if is_eye else name, color, largest(a), layout)
    for f in sorted(SRC.glob('prop-*.webp')):  # props have no place on the body: each is cut to its own box
        piece(f, OUT, PROP_MAX)
    (OUT.parent / 'layout.json').write_text(json.dumps(layout, indent=1) + '\n')
    check(layout)


def check(layout: dict) -> None:
    """Stacks the layers back up, beside the original, to see the seams."""
    canvas = Image.new('RGBA', (1536, 1024), 'white')
    for n in BACK_TO_FRONT:
        if n in layout:
            canvas.alpha_composite(Image.open(OUT / f'{n}.png'), (layout[n]['x'], layout[n]['y']))
    both = Image.new('RGB', (1536, 2048), 'white')
    both.paste(Image.open(SRC / 'float.webp').convert('RGB'))
    both.paste(canvas.convert('RGB'), (0, 1024))
    both.save(OUT.parent / 'check.png')
    print('wrote', (OUT.parent / 'check.png').relative_to(ROOT))


def draw_shapes() -> None:
    img = Image.open(SRC / 'float.webp').convert('RGB')
    over = Image.new('RGBA', img.size)
    d = ImageDraw.Draw(over)
    for i, (n, shapes) in enumerate(SHAPES.items()):
        c = ((i * 97) % 255, (i * 57 + 80) % 255, (i * 151 + 40) % 255, 255)
        for s in shapes:
            if isinstance(s, tuple):
                cx, cy, rx, ry = s
                d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), outline=c, width=2)
                d.text((cx - rx, cy - ry - 11), n, fill=c)
            else:
                d.polygon(s, outline=c, width=2)
                d.text(s[0], n, fill=c)
    img.paste(over, mask=over)
    img.save(OUT.parent / 'shapes.png')
    print('wrote', (OUT.parent / 'shapes.png').relative_to(ROOT))


def main(args: list[str]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    if '--shapes' in args:
        return draw_shapes()
    names = [a for a in args if not a.startswith('--')] or list(STAGES)
    for name in names:  # in order: each removal paints from the stage before it
        if '--force' in args or not (STAGES_DIR / f'{name}.webp').exists():
            run_stage(name)
    cut()


if __name__ == '__main__':
    main(sys.argv[1:])
