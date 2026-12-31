"""The pictures a browser or an app shows for the site:

  public/assets/images/share/<page>.jpg   the card under a shared link (WhatsApp, Facebook, ...), 1200 x 630
  favicon.ico, public/assets/icons/       the icon in the browser tab and on a phone's home screen

    python serve.py                      # in another window
    python tools/share/make.py           # everything; "cards" or "icons": only these

Needs Pillow, Node.js and playwright. The photographs are kept in SHARE_WORK (default: tools/share/work, not in git);
"again" composes the cards from them without photographing the models once more.
The pages name the card in their <head> (og:image); that address must be complete, with https:// and the domain.
"""
import os
import re
import subprocess
import sys

from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..', '..')
WORK = os.environ.get('SHARE_WORK', os.path.join(HERE, 'work'))
CARDS = os.path.join(ROOT, 'public', 'assets', 'images', 'share')
ICONS = os.path.join(ROOT, 'public', 'assets', 'icons')
W, H = 1200, 630
MOST = 290_000  # bytes: WhatsApp leaves out pictures that are too large

# logo on the card: file, width, left, top. A small preview keeps only the middle square (x 285 to 915), so a logo lies
# completely inside of it or completely outside.
LOGO = {
    'mountain-courtyard': (os.path.join(ROOT, 'Logo', 'mountain_courtyard_logo_white.png'), 312, 444, 20),
    'good-hope-flats': (os.path.join(ROOT, 'Good Hope', 'logo', 'PNG', 'good-hope-logo-original-for-dark-backgrounds.png'), 214, 34, 26),
}


def card(name):
    im = Image.open(os.path.join(WORK, name + '.png')).convert('RGB').resize((W, H), Image.LANCZOS)
    file, width, left, top = LOGO[name]
    logo = Image.open(file).convert('RGBA')
    logo = logo.crop(logo.getbbox())
    logo = logo.resize((width, round(width * logo.height / logo.width)), Image.LANCZOS)
    # a soft shade behind the logo, so that it can be read on leaves and clouds
    shade = Image.new('L', (W, H), 0)
    shade.paste(255, (left, top, left + logo.width, top + logo.height))
    shade = shade.filter(ImageFilter.GaussianBlur(70)).point(lambda v: min(255, v * 1.15) * .62)
    im.paste(Image.new('RGB', (W, H), (8, 20, 18)), (0, 0), shade)
    im.paste(logo, (left, top), logo)
    out = os.path.join(CARDS, name + '.jpg')
    for quality in range(90, 60, -2):
        im.save(out, quality=quality, optimize=True, progressive=True, subsampling=0 if quality > 84 else 2)
        if os.path.getsize(out) <= MOST:
            break
    print(f'{name}.jpg', f'{os.path.getsize(out) / 1000:.0f} KB, quality {quality}')


def icon(bold, scale, corner):
    """The building of the Quwwat Group logo on its navy; the smaller the icon, the bolder the lines."""
    d = re.search(r'<path d="([^"]+)"', open(os.path.join(ROOT, 'Logo', 'quwwat_group_logo_white.svg')).read()).group(1)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="{corner}" fill="#0A1F38"/>'
            f'<g transform="translate(262 256) scale({scale}) translate(-2001 -449)"><path fill="#fff" stroke="#fff" stroke-width="{bold}" '
            f'stroke-linejoin="round" d="{d}"/></g></svg>\n')


def write(path, text):
    with open(path, 'w') as f:
        f.write(text)


def main():
    what = [a for a in sys.argv[1:] if a in ('cards', 'icons')] or ['cards', 'icons']
    for d in (WORK, CARDS, ICONS):
        os.makedirs(d, exist_ok=True)
    if 'icons' in what:
        for size, shape in ((16, (60, .54, 96)), (32, (44, .54, 96)), (48, (30, .54, 96)), (180, (16, .5, 0))):  # phones round the corners themselves
            write(os.path.join(WORK, f'icon-{size}.svg'), icon(*shape))
    shots = [w for w in what if w == 'icons' or 'again' not in sys.argv]
    if shots:
        subprocess.run(['node', os.path.join(HERE, 'photograph.cjs'), WORK, *shots], check=True)
    if 'icons' in what:
        write(os.path.join(ICONS, 'icon.svg'), icon(44, .54, 96))
        small = [Image.open(os.path.join(WORK, f'icon-{n}.png')).convert('RGBA') for n in (16, 32, 48)]
        small[2].save(os.path.join(ROOT, 'favicon.ico'), sizes=[i.size for i in small], append_images=small[:2])
        Image.open(os.path.join(WORK, 'icon-180.png')).convert('RGB').save(os.path.join(ICONS, 'apple-touch-icon.png'), optimize=True)
        print('icons')
    if 'cards' in what:
        for name in LOGO:
            card(name)


if __name__ == '__main__':
    main()
