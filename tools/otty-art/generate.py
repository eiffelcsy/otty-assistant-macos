"""Paints new source art for Otty (tools/otty-art/source/) with OpenAI's image model, in the hand of the idle portrait (D-71).

Every request sends source/idle.webp as the style reference. Bust recipes keep its framing (1254px square,
white background, head centred), so prepare.py's crop, cut-out and blink work unchanged.
The key comes only from the Keychain:  security add-generic-password -s otty-art-openai -a "$USER" -w

Run:  .venv/bin/python tools/otty-art/generate.py thinking oops   (names from RECIPES; --force replaces a kept source,
--list shows them). Each try is also kept in tools/otty-art/tries/ (ignored by git) to compare before keeping.
"""
import base64
import io
import json
import subprocess
import sys
import urllib.request
import uuid
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'tools/otty-art/source'
TRIES = ROOT / 'tools/otty-art/tries'
MODEL = 'gpt-image-2'
SOURCE_SIZE = 1254  # the idle portrait's size, which prepare.py's CROP and EYES assume

STYLE = (
    'This is Otty, a baby otter mascot. Paint the SAME character in the SAME style as the reference: soft, dry-brush '
    'children\'s-book painting, visible fur strokes, warm brown fur with a cream face and chest, big glossy dark eyes '
    'with one white highlight, a dark brown nose, rosy cheeks, thin whiskers, rounded ears. Keep the same palette, '
    'proportions and line weight. No outlines, no text, no extra objects unless asked. '
)
BUST = (
    'Keep the exact framing of the reference: square, plain pure white background, head and shoulders, head centred '
    'at the same size and height, shoulders running off the bottom edge, nothing touching the top or sides. '
)

COVE = (
    'Paint Otty\'s home: a quiet lake cove, as a wide landscape in the SAME soft dry-brush children\'s-book style as '
    'the reference (visible brush strokes, soft edges, no outlines), but with no otter and no animals or people. '
    'A gentle storybook illustration, not a realistic painting: simple rounded shapes, soft muted warm colours that sit '
    'with the otter\'s browns and creams (sage and meadow greens, soft teal, warm cream light), low contrast, cosy. '
    'Composition, exactly: a perfectly straight, level horizon line across the whole picture at 37% of the height '
    'from the top. Above it, the sky, and low far hills along the horizon, with a gentle wooded hill rising on the left '
    'third and another on the right third, leaving a wide open gap in the centre where the sky meets the water. '
    'The sky is clear, with no clouds at all (clouds are separate pieces), and its top middle stays calm because text '
    'will sit there. '
    'Below the horizon, calm open water with the sky and hills softly reflected and a few soft ripples, getting deeper '
    'in colour towards the bottom, open right to the edges: no reeds, no lily pads, no stones, nothing in the '
    'foreground (those are separate pieces laid over it). Nothing crosses the horizon line. '
)
SAME_COVE = (
    'This is Otty\'s cove. Repaint this EXACT picture, keeping every shape, the horizon height, the hills, the open '
    'water and the brush style identical, with no clouds, reeds, lily pads or stones; change only the time of day, '
    'light and colour: '
)

SKY = (
    'This is Otty\'s cove. Paint ONLY the sky that continues directly ABOVE the top edge of this picture, as if the '
    'camera tilted up into the sky: no land, no hills, no trees, no water, no horizon, no sun, no moon, nothing but sky. '
    'The bottom edge of your picture must be exactly the colour of this picture\'s TOP edge (not its horizon), so the '
    'two join without a seam: no glow, no pale band and no warm light at the bottom, because the horizon is far below '
    'it. From the bottom edge the sky only gets a little deeper towards the top. The SAME soft dry-brush children\'s-book style and '
    'palette as this picture, visible soft brush strokes, low contrast, no outlines. Keep it calm: large, open, even '
    'areas, because panels of text will float over it; at most two or three small soft clouds, near the left and right '
    'edges only, none in the middle. Time: '
)
FLOAT = (
    'Paint Otty\'s whole body, floating on its back on calm water, the way real sea otters rest, seen from the side. '
    'Keep the SAME face, fur colours and soft dry-brush style as the reference portrait. Head on the left, raised '
    'a little and facing the viewer three-quarters so the face reads clearly; belly up; hind feet and the tip of the '
    'tail sticking up on the right. Show the whole otter with nothing cut off, centred, filling about 70% of the '
    'width, on a plain pure white background: no water, no ripples, no shadow, no other objects. '
)
SAME_FLOAT = (
    'This is Otty floating on its back. Repaint this EXACT picture, keeping the size, position, angle, body, head, '
    'fur and brush style identical, and a plain pure white background; change only: '
)

PROP = (
    'Paint one small comic emotion symbol or tiny object for Otty, in the SAME soft dry-brush children\'s-book style as '
    'the reference: visible brush strokes, soft warm edges, no harsh outlines. No otter, no animals. The object alone, '
    'centred with plenty of space all round, nothing cut off, on a plain pure white background with no shadow: '
)

PIECE = (
    'Paint one object for Otty\'s lake cove, in the SAME soft dry-brush children\'s-book style as the reference: '
    'visible brush strokes, soft edges, no outlines, muted warm colours that sit with the otter\'s browns and creams. '
    'No otter, no animals. The object alone, whole and centred with space all round, nothing cut off, on a plain pure '
    'white background with no shadow, no ground and no water: '
)
LIGHT = (
    'Paint light on water for Otty\'s lake cove, in the SAME soft dry-brush style as the reference: visible brush '
    'strokes, soft feathered edges, gentle and storybook, never photographic. Paint it in pure white and light greys '
    'only, centred with plenty of space all round, on a plain, flat, pure black background, nothing else: '
)
CLOUD = (
    'Paint a single soft cloud for a storybook sky, in the SAME soft dry-brush style as the reference: visible brush '
    'strokes, soft feathered edges. Paint it in pure white and light greys only, centred with plenty of space all '
    'round, on a plain, flat, pure black background, nothing else: '
)

# name: (prompt, size, reference). Bust expressions keep the reference's face; only what the expression needs changes.
# The cove's other times of day are repainted from the kept day picture, so all four share one composition.
RECIPES: dict[str, tuple[str, str] | tuple[str, str, str]] = {
    'thinking': (BUST + 'Expression: thinking. Eyes looking up and to one side, mouth a small closed line, one small '
                 'paw raised to touch its chin.', '1024x1024'),
    'oops': (BUST + 'Expression: a gentle, sheepish "oops". Eyebrows raised and tilted, a small wobbly smile, one small '
             'paw resting on its cheek, kept well inside the picture, away from the edges. Apologetic but sweet, '
             'never sad or scared.', '1024x1024'),
    'listening': (BUST + 'Expression: listening closely to a sound. No paws visible. Head turned a little to one side, '
                  'both ears perked up, eyes wide and glancing towards the sound, mouth a small closed smile.', '1024x1024'),
    'wink': (BUST + 'Expression: a playful wink. Its right eye closed in a happy curve, left eye open as in the '
             'reference, a bigger smile.', '1024x1024'),
    'cheer': (BUST + 'Expression: delighted. Both eyes closed in happy upward curves, mouth open in a big smile, both '
              'small paws raised beside its face in a little cheer.', '1024x1024'),
    'tilt': (BUST + 'Expression: curious. Head tilted about 15 degrees to one side, eyes open and wondering, mouth a '
             'small "o".', '1024x1024'),
    'sleepy': (BUST + 'Expression: dozing off, peaceful and content. Both eyes gently closed as soft downward curves, '
               'a tiny relaxed smile, head drooping slightly. Calm, never grumpy.', '1024x1024'),
    'mouth-open': (BUST + 'Expression: eager to eat. Eyes bright, mouth wide open as if about to take a bite, tongue '
                   'just visible.', '1024x1024'),
    'munch': (BUST + 'Expression: munching happily. Eyes closed in happy curves, cheeks puffed full, mouth closed and '
              'chewing.', '1024x1024'),
    'catch': (BUST + 'Pose: ready to catch. Both small paws raised in front of its chest, palms up and open, eyes '
              'wide and excited, smiling.', '1024x1024'),
    'cove-day': (COVE + 'Time: a clear bright afternoon. Soft blue sky fading to pale near the horizon, a small white '
                 'sun high on the right, fresh greens on the hills, teal water with white glints.', '1536x1024'),
    # How the kept cove-day lost its reeds, lily pads and clouds; the result was kept as cove-day.
    'cove-day-clear': ('This is Otty\'s cove. Repaint this EXACT picture, keeping the sky colours, sun, hills, '
                       'horizon height, water, reflections and brush style identical, but remove every cloud, every '
                       'reed and every lily pad: clear sky where the clouds were, and open water continuing to the '
                       'edges and corners where the reeds and pads were. No otter, no animals, no people.', '1536x1024',
                       'cove-day.webp'),
    'cove-dawn': (SAME_COVE + 'dawn. Lavender-blue sky fading to peach and rose at the horizon, a low pale sun just above '
                  'the horizon a little right of centre, soft mist along the hills, hills in hazy violet-grey, water '
                  'pink near the horizon and slate blue below, with a soft sun path.', '1536x1024', 'cove-day.webp'),
    'cove-golden': (SAME_COVE + 'golden hour before sunset. Warm amber and apricot sky, a big low golden sun just above '
                    'the horizon in the centre gap, hills in warm umber, water glowing gold near the horizon with a '
                    'bright sun path, deepening to brown-plum below.', '1536x1024', 'cove-day.webp'),
    'cove-night': (SAME_COVE + 'a calm night. Deep navy sky with small soft stars, a pale moon high on the right with a '
                   'gentle glow, hills as dark blue silhouettes, water dark blue-black with a soft silver moon path. '
                   'Calm and cosy, not scary.', '1536x1024', 'cove-day.webp'),
    # The sky above the cove (Spec 08, Part 9): where the camera tilts to for every screen but Home and the empty chat.
    'sky-day': (SKY + 'a clear bright afternoon: soft clear blue, a little deeper blue towards the top.', '1536x1024',
                'cove-day.webp'),
    'sky-dawn': (SKY + 'dawn: lavender-blue at the bottom, deepening to soft periwinkle towards the top, with a faint '
                 'warm peach blush along the bottom edge.', '1536x1024', 'cove-dawn.webp'),
    'sky-golden': (SKY + 'golden hour: warm apricot at the bottom, deepening through dusty rose to a soft muted violet '
                   'towards the top.', '1536x1024', 'cove-golden.webp'),
    'sky-night': (SKY + 'a calm night: deep navy, a little deeper towards the top, with small soft stars scattered '
                  'thinly and evenly, no moon. Calm and cosy, not scary.', '1536x1024', 'cove-night.webp'),
    'float': (FLOAT + 'Pose: relaxed and happy, eyes open with the same smile as the reference, both small front paws '
              'resting together on its chest.', '1536x1024'),
    'float-paddle': (SAME_FLOAT + 'the two raised hind feet, mid-paddle: both still sticking up above the belly, '
                     'but tipped a little towards the head, and the tail tip flicked up. Exactly two hind feet and '
                     'two front paws, nothing below the body. Same smile.', '1536x1024', 'float.webp'),
    'float-pebble': (SAME_FLOAT + 'holding a small smooth piece of soft teal frosted sea glass on its chest with both '
                     'front paws, looking at it with delight.', '1536x1024', 'float.webp'),
    'float-doze': (SAME_FLOAT + 'dozing: eyes gently closed as soft downward curves, a tiny content smile, front paws '
                   'folded on its chest.', '1536x1024', 'float.webp'),
    # Paddling as a kick cycle: float, paddle, float, paddle-2 (Spec 13, working).
    'float-paddle-2': (SAME_FLOAT + 'the two raised hind feet, mid-paddle the other way: both still sticking up above '
                       'the belly, but pushed back a little towards the tail and spread apart, and the tail tip dipped '
                       'down. Exactly two hind feet and two front paws, nothing below the body. Same smile.',
                       '1536x1024', 'float.webp'),
    # Woken from a doze by a hover (Spec 13, startled).
    'float-startled': (SAME_FLOAT + 'just woken, happily surprised: keep the EXACT same eyes as the reference (same '
                       'size, shape, glossy dark colour and single white highlight, just open a touch wider), small '
                       'raised eyebrows, and a little open happy smile, as if saying "oh, hi!" with delight. Both front '
                       'paws lifted a little off the chest. Pleased and cheerful, not startled or scared.',
                       '1536x1024', 'float.webp'),
    # D-37 in the pool: something to eat is over Otty, then the bite (Spec 13's feeding state).
    'float-mouth': (SAME_FLOAT + 'hungry and eager: the head tipped up a little towards the top of the picture, mouth '
                    'open WIDE in a round, happy "aah" as if about to catch a treat, eyes bright and wide, both front '
                    'paws reaching up off the chest.', '1536x1024', 'float.webp'),
    'float-munch': (SAME_FLOAT + 'munching happily: mouth closed on a bite, cheeks puffed round and full, eyes squeezed '
                    'shut in delight as upward curves, both front paws held up to the mouth.', '1536x1024', 'float.webp'),
    # Foreground pieces, laid over the cove and moved on their own (D-71 step 4).
    'reeds-tall': (PIECE + 'A tall clump of lake reeds and cattails, about ten slender blades and three brown cattail '
                   'heads, growing from one base, leaning gently to the right. Sage and olive greens.', '1024x1536'),
    'reeds-low': (PIECE + 'A low, wide clump of short lake reeds and grasses, about fifteen blades of different '
                  'heights, a little wider than tall. Sage and olive greens with a few straw-coloured tips.',
                  '1536x1024'),
    'stones': (PIECE + 'A small heap of smooth, rounded shore stones in warm greys and sandy browns, five or six '
               'stones of different sizes, with a short piece of pale, sun-bleached driftwood lying across the front, '
               'and a little moss on the biggest stone. Seen from slightly above, as if at the water\'s edge.',
               '1536x1024'),
    'lilypad': (PIECE + 'One round lily pad with a small notch, lying flat on water, seen from a low angle so it '
                'looks like a wide flattened oval. Soft sage green with lighter veins. No water drawn.', '1536x1024'),
    'lilypad-flower': (PIECE + 'Two overlapping lily pads lying flat, seen from a low angle as wide flattened ovals, '
                       'with one soft pink water-lily flower open on the bigger pad. Sage greens. No water drawn.',
                       '1536x1024'),
    # D-83: Otty in the water. Light pieces, white on black like the clouds, laid over the water with `screen`.
    'waterline': (LIGHT + 'the soft line of light where calm water meets a floating animal\'s body, seen from the side: '
                  'one long, thin, gently wavy horizontal band of foam and sparkle, a little broken in two or three '
                  'places, brightest in the middle third and fading away at both ends, with a few tiny foam dabs just '
                  'below it. Much wider than tall.', '1536x1024'),
    'ripple': (LIGHT + 'one set of three soft concentric ripple rings spreading on calm water, seen from a low angle so '
               'each ring is a very wide, flat ellipse about six times wider than tall. The rings are thin, uneven and '
               'a little broken, like real ripples painted with a dry brush, the inner ring brightest and the outer '
               'one faintest. The centre is empty.', '1536x1024'),
    # D-84: a cove with life. Small visitors, rare and brief, cut out like the other pieces.
    # D-94 Show me: Otty's paw points at the control to press, over any app, so it must read on white, black and photos.
    'paw': ('Paint ONLY one of Otty\'s small front paws, on its own, no otter body, no arm beyond a short '
            'furry wrist: a soft, round baby-otter forepaw seen from the palm side, reaching up and to the LEFT as if '
            'about to tap something with its fingertips, the wrist at the bottom right. Five short rounded fingers '
            'close together, soft dark brown pads (toe beans) on each finger and one bigger palm pad, warm brown fur '
            'on the back and wrist, a slightly damp sheen as if it just came out of water, two or three tiny water '
            'droplets on the fur. Whole and centred with plenty of space all round, nothing cut off, on a plain pure '
            'white background, no shadow, no water drawn.', '1024x1024'),
    'ripple-round': (LIGHT + 'one set of three soft concentric ripple rings spreading on calm water, seen from '
                     'directly ABOVE, so every ring is a near-perfect circle. The rings are thin, uneven and a little '
                     'broken, like real ripples painted with a dry brush, the inner ring brightest and the outer one '
                     'faintest, with generous even spacing. The centre is empty. Nothing else.', '1024x1024'),
    'dragonfly': (PIECE + 'A small dragonfly seen from above at a slight angle, wings spread flat, four long pale '
                  'translucent wings with soft veins, a slender soft-teal body with a few warm amber marks.',
                  '1024x1024'),
    'leaf': (PIECE + 'A single small willow leaf, soft butter-yellow with a hint of green, lying flat as if floating '
             'on water, seen from a low angle so it looks like a narrow flattened shape. No water drawn.', '1024x1024'),
    'birds': (PIECE + 'Three small birds flying together far away, seen from below against the sky: simple soft '
              'dark-grey brush shapes with gently curved wings, one slightly ahead and higher, like a quiet '
              'storybook sky. No sky drawn.', '1536x1024'),
    'cloud-wide': (CLOUD + 'One long, low, wispy cloud, much wider than tall.', '1536x1024'),
    'cloud-puff': (CLOUD + 'One soft, rounded, puffy cloud, a little wider than tall.', '1536x1024'),
    # D-95 props: emotes over the head (manpu) and things Otty holds.
    'prop-heart': (PROP + 'one small plump heart, soft rosy pink with a lighter highlight.', '1024x1024'),
    'prop-sparkle': (PROP + 'one small four-pointed sparkle star, soft warm cream-yellow with a gentle glow.',
                     '1024x1024'),
    'prop-lightbulb': (PROP + 'one small old-fashioned round lightbulb, switched on and glowing a warm soft yellow, '
                       'with a little brass screw base and a few short soft light rays around it.', '1024x1024'),
    'prop-tornado': (PROP + 'one small cute grumpy storm: a little swirling grey-blue whirlwind funnel spinning under a '
                     'small round dark cloud, with a tiny zigzag of lightning. Cute and soft, never scary.',
                     '1024x1024'),
    'prop-sweat': (PROP + 'one single drop of sweat like in a comic, a soft light-blue teardrop shape with a white '
                   'highlight.', '1024x1024'),
    'prop-note': (PROP + 'one small musical eighth note, soft warm dark brown.', '1024x1024'),
    'prop-question': (PROP + 'one small, soft, curly question mark shape, painted with a dry brush in warm dark '
                      'brown.', '1024x1024'),
    # Painted like the clouds, white on black, so its brightness is its opacity.
    'prop-steam': ('Paint only a soft, curling wisp of rising steam, in the SAME soft dry-brush style as the reference: '
                   'visible brush strokes, soft feathered edges, taller than wide. Pure white and light greys only, '
                   'centred with plenty of space all round, on a plain, flat, pure black background, nothing else.',
                   '1024x1024'),
    'prop-petal': (PROP + 'one single soft pink flower petal, gently curled, for confetti.', '1024x1024'),
    'prop-splash': (PROP + 'a small splash of a few clear water droplets flying up and out, soft teal and white.',
                    '1024x1024'),
    'prop-clam': (PROP + 'one small closed clam shell, ridged, in soft creamy beige and warm grey, seen from the side.',
                  '1024x1024'),
    'prop-clam-open': (PROP + 'one small clam shell cracked open into its two halves, soft creamy beige and warm grey '
                       'outside, pearly pale pink inside, with a small soft treat inside.', '1024x1024'),
    'prop-stone': (PROP + 'one small smooth flat round stone, warm grey, the kind an otter uses to crack shells.',
                   '1024x1024'),
    'prop-cup': (PROP + 'one tiny round clay teacup with no handle, warm cream glaze, with a little warm tea inside.',
                 '1024x1024'),
    'prop-seaglass': (PROP + 'one small smooth piece of soft teal frosted sea glass.', '1024x1024'),
}


def key() -> str:
    run = subprocess.run(['security', 'find-generic-password', '-s', 'otty-art-openai', '-w'],
                         capture_output=True, text=True)
    if run.returncode:
        sys.exit('No key in the Keychain: security add-generic-password -s otty-art-openai -a "$USER" -w')
    return run.stdout.strip()


def multipart(fields: dict[str, str], files: dict[str, tuple[str, bytes, str]]) -> tuple[bytes, str]:
    b = uuid.uuid4().hex
    out = io.BytesIO()
    for k, v in fields.items():
        out.write(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    for k, (fname, data, ctype) in files.items():
        out.write(f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="{fname}"\r\n'
                  f'Content-Type: {ctype}\r\n\r\n'.encode() + data + b'\r\n')
    out.write(f'--{b}--\r\n'.encode())
    return out.getvalue(), f'multipart/form-data; boundary={b}'


def png(img: Image.Image) -> bytes:
    out = io.BytesIO()
    img.save(out, 'PNG')
    return out.getvalue()


def paint(prompt: str, size: str, reference: str | Image.Image = 'idle.webp',
          mask: Image.Image | None = None) -> Image.Image:
    """`mask` (rig.py): an RGBA picture the reference's size, transparent where the model may repaint."""
    ref = reference if isinstance(reference, Image.Image) else Image.open(SRC / reference)
    files = {'image[]': ('idle.png', png(ref.convert('RGB')), 'image/png')}
    if mask:
        files['mask'] = ('mask.png', png(mask), 'image/png')
    body, ctype = multipart({'model': MODEL, 'prompt': STYLE + prompt, 'size': size, 'quality': 'high', 'n': '1'},
                            files)
    req = urllib.request.Request('https://api.openai.com/v1/images/edits', body,
                                 {'Authorization': f'Bearer {key()}', 'Content-Type': ctype})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f'OpenAI said {e.code}: {e.read().decode()[:500]}')
    return Image.open(io.BytesIO(base64.b64decode(data['data'][0]['b64_json']))).convert('RGB')


def main(args: list[str]) -> None:
    force = '--force' in args
    names = [a for a in args if not a.startswith('--')]
    if '--list' in args or not names:
        print('\n'.join(RECIPES))
        return
    TRIES.mkdir(exist_ok=True)
    for name in names:
        if name not in RECIPES:
            sys.exit(f'No recipe called {name}')
        out = SRC / f'{name}.webp'
        if out.exists() and not force:
            print(f'{out.name} is kept already; --force to replace it')
            continue
        img = paint(*RECIPES[name])
        if img.size == (1024, 1024):
            img = img.resize((SOURCE_SIZE, SOURCE_SIZE), Image.LANCZOS)
        n = 1 + max([int(t.stem[len(name) + 1:]) for t in TRIES.glob(f'{name}-*.webp')
                     if t.stem[len(name) + 1:].isdigit()], default=0)
        img.save(TRIES / f'{name}-{n}.webp', quality=95)
        print('painted', (TRIES / f'{name}-{n}.webp').relative_to(ROOT))


if __name__ == '__main__':
    main(sys.argv[1:])
