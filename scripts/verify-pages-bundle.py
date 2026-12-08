"""Verify that the public Pages entry points are the local Vite build."""
from hashlib import sha256
from html.parser import HTMLParser
from pathlib import Path
import sys
from urllib.parse import urlsplit, urljoin
from urllib.request import urlopen


class EntryPoints(HTMLParser):
    def __init__(self):
        super().__init__()
        self.modules = []
        self.styles = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('type') == 'module' and attrs.get('src'):
            src = urlsplit(attrs['src'])
            if src.query or src.fragment:
                raise ValueError('Published module must keep its built URL for imports: ' + attrs['src'])
            self.modules.append(src.path.removeprefix('./'))
        if tag == 'link' and 'stylesheet' in attrs.get('rel', '').split():
            href = urlsplit(attrs.get('href', ''))
            if not href.scheme and not href.netloc and href.path.removeprefix('./').startswith('assets/'):
                self.styles.append(href.path.removeprefix('./'))


def entries(data):
    parser = EntryPoints()
    parser.feed(data.decode('utf-8'))
    return parser.modules, parser.styles


def verify(dist, target):
    expected = entries((dist / 'index.html').read_bytes())
    modules, styles = expected
    paths = modules + styles
    if not modules or not styles or any(not p.startswith('assets/') or '..' in p.split('/') for p in paths):
        raise ValueError('The build must have bundled, local JS and CSS entry points')
    def read(path):
        if target.startswith('https://'):
            with urlopen(urljoin(target.rstrip('/') + '/', path), timeout=30) as response:
                return response.read()
        return (Path(target) / path).read_bytes()
    if entries(read('index.html')) != expected:
        raise ValueError('Published HTML differs from the built module or stylesheet entry points')
    for path in paths:
        if sha256(read(path)).digest() != sha256((dist / path).read_bytes()).digest():
            raise ValueError('Published bundle contents differ: ' + path)
    print('Verified the published JavaScript and CSS entry points and their contents.')


if __name__ == '__main__':
    verify(Path(sys.argv[1]), sys.argv[2])
