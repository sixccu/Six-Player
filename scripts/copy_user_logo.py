from pathlib import Path
from PIL import Image

source = Path('/home/ubuntu/upload/2323.webp')
project = Path('/home/ubuntu/one-music-player')
image = Image.open(source).convert('RGBA')
for name in ('icon.png', 'splash-icon.png', 'favicon.png', 'android-icon-foreground.png'):
    image.save(project / 'assets' / 'images' / name, format='PNG')
