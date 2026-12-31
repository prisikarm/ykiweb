#!/usr/bin/env python3
"""Build the pages in the other languages (/ar/, /ru/, ...) from the English ones.

    python3 tools/build_languages.py              build every language; stops if a translation is missing
    python3 tools/build_languages.py --todo       add new English texts to i18n/<language>.json as "" and list them
    python3 tools/build_languages.py --only ru    build one language
    python3 tools/build_languages.py --check ru   check one language's translations without writing pages
    python3 tools/build_languages.py --course ../ykiapp   first copy the mock test's translations from the app's repository

The English is in index.html, mock-test.html and the tr("...")/trn(n, "...", "...") calls in assets/*.js.
The translations are in i18n/<language>.json: English text -> translation. Tags inside a text are numbered:
"Read the <1>guide</1><2/>"; a translation has the same ones. A text with {n} can have the plural forms the language
needs: {"one": ..., "few": ..., "many": ..., "other": ...}. Don't edit the built pages. Python only, no packages.
"""
import hashlib, html, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://ykitie.com/'
PAGES = ['index.html', 'mock-test.html']
SCRIPTS = ['app.js', 'mock.js', 'mock-widget.js']
NAMES = {'en': ('English', 'English'), 'ar': ('العربية', 'Arabic'), 'hi': ('हिंदी', 'Hindi'), 'fa': ('فارسی', 'Persian'),
         'ru': ('Русский', 'Russian'), 'es': ('Español', 'Spanish'), 'uk': ('Українська', 'Ukrainian')}
LANGS = [l for l in NAMES if l != 'en']
RTL = {'ar', 'fa'}
PLURALS = {'ar': {'zero', 'one', 'two', 'few', 'many', 'other'}, 'hi': {'one', 'other'}, 'fa': {'one', 'other'},
           'ru': {'one', 'few', 'many', 'other'}, 'uk': {'one', 'few', 'many', 'other'}, 'es': {'one', 'other'}}
# Fonts for letters that Inter doesn't have (the app uses the same Arabic one)
FONTS = {'ar': 'IBM+Plex+Sans+Arabic:wght@400;500;600;700', 'fa': 'IBM+Plex+Sans+Arabic:wght@400;500;600;700',
         'hi': 'Noto+Sans+Devanagari:wght@400;500;600;700;800'}
# The same in every language. (Texts with data-t are filled in by app.js, in the language being learned.)
SKIP_CLASS = {'num', 'lvl', 'wordmark', 'mini-cards'}

TOKEN = re.compile(r'<!--.*?-->|<(script|style)\b.*?</\1>|<[^>]+>|[^<]+', re.S)
VOID = {'br', 'img', 'input', 'meta', 'link', 'hr'}
ATTRS = re.compile(r'\b(aria-label|alt|placeholder|title)="([^"]*)"')
META = re.compile(r'(<meta (?:name="description"|property="og:title"|property="og:description") content=")([^"]*)(")')
LETTER = re.compile(r'[A-Za-z]{2}')


class Node:
    def __init__(self, tag, start, inner):
        self.tag, self.start, self.inner, self.end, self.kids = tag, start, inner, None, []


def parse(src):
    """A tree of elements and texts with their places in the source."""
    root = Node('', 0, 0)
    stack = [root]
    skip = None  # inside a generated block
    for m in TOKEN.finditer(src):
        t = m.group(0)
        g = re.match(r'<!-- (/?)lang:\w+ -->', t)
        if g:
            skip = None if g.group(1) else True
            continue
        if skip or t.startswith('<!') or m.group(1):
            continue
        if not t.startswith('<'):
            stack[-1].kids.append((m.start(), m.end()))
        elif t.startswith('</'):
            tag = t[2:-1].strip()
            assert stack[-1].tag == tag, f'line {src.count(chr(10), 0, m.start()) + 1}: </{tag}> closes <{stack[-1].tag}>'
            n = stack.pop()
            n.end = m.start()
        else:
            n = Node(re.match(r'<([\w-]+)', t).group(1), m.start(), m.end())
            n.open = t
            stack[-1].kids.append(n)
            if n.tag in VOID or t.endswith('/>'):
                n.end = m.end()
            else:
                stack.append(n)
    assert len(stack) == 1, stack[-1].open
    root.end = len(src)
    return root


def units(src, node, out):
    """The texts to translate: the content of each element that has text of its own."""
    if node.tag:
        cls = set((re.search(r'class="([^"]*)"', node.open) or [None, ''])[1].split())
        if 'data-t=' in node.open or cls & SKIP_CLASS or node.tag != 'html' and ' lang="' in node.open or node.tag in ('svg', 'noscript') and not LETTER.search(re.sub('<[^>]*>', '', src[node.inner:node.end])):
            return
    own = [k for k in node.kids if isinstance(k, tuple) and src[k[0]:k[1]].strip()]
    if own and node.tag:
        text = src[node.inner:node.end]
        if LETTER.search(re.sub(r'<[^>]*>|&\w+;', '', text)):
            out.append((node.inner, node.end))
        return
    for k in node.kids:
        if isinstance(k, Node):
            units(src, k, out)


def number(text):
    """Text with its tags numbered, and the tags. An element that shows Finnish or an icon becomes one closed tag."""
    tags, out, stack, i = [], [], [], 0
    toks = [m for m in re.finditer(r'<[^>]+>|[^<]+', text)]
    j = 0
    while j < len(toks):
        t = toks[j].group(0)
        if not t.startswith('<'):
            out.append(t)
        elif t.startswith('</'):
            n = stack.pop()
            out.append(f'</{n}>')
            tags[n - 1] = (tags[n - 1][0], t)
        else:
            tag = re.match(r'<([\w-]+)', t).group(1)
            closed = tag in VOID or t.endswith('/>')
            if not closed and (tag == 'svg' or 'data-t=' in t or 'data-pace' in t or 'id="year"' in t):
                depth, k = 1, j
                while depth:
                    k += 1
                    x = toks[k].group(0)
                    if x.startswith(f'</{tag}>'): depth -= 1
                    elif re.match(rf'<{tag}\b', x) and not x.endswith('/>'): depth += 1
                tags.append((text[toks[j].start():toks[k].end()], None))
                out.append(f'<{len(tags)}/>')
                j = k + 1
                continue
            tags.append((t, None))
            if closed:
                out.append(f'<{len(tags)}/>')
            else:
                stack.append(len(tags))
                out.append(f'<{len(tags)}>')
        j += 1
    return re.sub(r'\s+', ' ', ''.join(out)).strip(), tags


def restore(text, tags):
    def tag(m):
        close, n, _ = m.groups()
        return tags[int(n) - 1][1 if close else 0]
    return re.sub(r'<(/?)(\d+)(/?)>', tag, text)


def page_texts(src):
    found = []
    units(src, parse(src), found)
    return found


JS = r'"((?:[^"\\]|\\.)*)"'
def script_texts():
    one, many = [], []
    for f in SCRIPTS:
        s = (ROOT / 'assets' / f).read_text()
        one += [json.loads(f'"{x}"') for x in re.findall(r'\btr\(' + JS, s)]
        # trn(n, "one", "many"): the number can hold brackets and commas, so only the two texts are looked for
        many += [json.loads(f'"{x[1]}"') for x in re.findall(r'\btrn\([^"]*?' + JS + ', ' + JS, s)]
        assert len(re.findall(r'\btrn\(', s)) == len(re.findall(r'\btrn\([^"]*?' + JS + ', ' + JS, s)), f'{f}: a trn() that this script cannot read'
    return list(dict.fromkeys(one)), list(dict.fromkeys(many))


def all_texts():
    """Every English text, in the order of the site."""
    out = {}
    for p in PAGES:
        src = (ROOT / p).read_text()
        out.setdefault(html.unescape(re.search(r'<title>(.*?)</title>', src).group(1)))
        for m in META.finditer(src): out.setdefault(m.group(2))
        for a, b in page_texts(src):
            out.setdefault(number(src[a:b])[0])
        clean = re.sub(r'<!-- lang:(\w+) -->.*?<!-- /lang:\1 -->|<script.*?</script>', '', src, flags=re.S)
        for m in ATTRS.finditer(clean):
            if LETTER.search(m.group(2)): out.setdefault(m.group(2))
    one, many = script_texts()
    for t in one + many: out.setdefault(t)
    return list(out), one, many


MARK = re.compile(r'<(/?)(\d+)(/?)>')
def problems(lang, words, texts, many):
    out = []
    for t in texts:
        v = words.get(t)
        if not v:
            out.append(f'missing: {t}')
            continue
        forms = v if isinstance(v, dict) else {'other': v}
        if isinstance(v, dict):
            if t not in many: out.append(f'plural forms where the page has none: {t}')
            if set(v) != PLURALS[lang]: out.append(f'forms must be {sorted(PLURALS[lang])}: {t}')
        for form, x in forms.items():
            if sorted(MARK.findall(t)) != sorted(MARK.findall(x)): out.append(f'other tags: {t} => {x}')
            if '{' in x or '{' in t:
                want, got = set(re.findall(r'\{\w+\}', t)), set(re.findall(r'\{\w+\}', x))
                if form in ('zero', 'one', 'two'): want, got = want - {'{n}'}, got - {'{n}'}
                if want != got: out.append(f'other {{variables}}: {t} => {x}')
            opened = []
            for close, n, single in MARK.findall(x):
                if single: continue
                if close:
                    if not opened or opened.pop() != n: out.append(f'tags crossed: {x}')
                else: opened.append(n)
            html_ok = re.findall(r'</?[a-z]+>', t)
            if sorted(html_ok) != sorted(re.findall(r'</?[a-z]+>', x)): out.append(f'other HTML: {t} => {x}')
            if '"' in x and '<' not in x and t in ATTR_TEXTS: out.append(f'straight quotes in an attribute: {x}')
    return out


ATTR_TEXTS = set()


def url(lang, page):
    name = '' if page == 'index.html' else page
    return SITE + ('' if lang == 'en' else f'{lang}/') + name


def blocks(src, lang, page):
    """Fills in the generated parts: links to the other languages for search engines, the menu and the language list."""
    up = '' if lang == 'en' else '../'
    def href(l):
        name = '' if page == 'index.html' else page
        return (up + ('' if l == 'en' else f'{l}/') + name) or './'
    globe = ('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/>'
             '<path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/></svg>')
    def link(l, extra=''):
        here = ' aria-current="page"' if l == lang else ''
        return f'<a href="{href(l)}" hreflang="{l}" lang="{l}" dir="{"rtl" if l in RTL else "ltr"}" data-track="site-lang-{l}"{here}>{NAMES[l][0]}{extra}</a>'
    parts = {
        'alternates': '\n' + ''.join(f'  <link rel="alternate" hreflang="{l}" href="{url(l, page)}">\n' for l in NAMES)
                      + f'  <link rel="alternate" hreflang="x-default" href="{url("en", page)}">\n  ',
        'menu': f'<details class="lang-menu"><summary aria-label="{NAMES[lang][0]}">{globe}<span>{NAMES[lang][0]}</span></summary><ul>'
                + ''.join(f'<li>{link(l)}</li>' for l in NAMES) + '</ul></details>',
        'chips': '\n' + ''.join(f'      <li>{link(l)}</li>\n' for l in NAMES) + '      ',
    }
    for k, v in parts.items():
        src = re.sub(rf'(<!-- lang:{k} -->).*?(<!-- /lang:{k} -->)', lambda m: m.group(1) + v + m.group(2), src, flags=re.S)
    return src


def guide_jsonld(src):
    """The same questions and answers as in the page's YKI guide, for search engines."""
    guide = src[src.index('id="yki-guide"'):src.index('id="pricing"')]
    items = re.findall(r'<summary>(.*?)</summary>\s*<div class="guide-answer">(.*?)</div>\s*</details>', guide, flags=re.S)
    assert len(items) == guide.count('<details')
    strip = lambda t: re.sub(r'\s(target|rel)="[^"]*"', '', t)
    data = {'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
        {'@type': 'Question', 'name': html.unescape(q), 'acceptedAnswer': {'@type': 'Answer', 'text': strip(a)}} for q, a in items]}
    return json.dumps(data, ensure_ascii=False, indent=2)


def right_to_left(text):
    """Keeps prices, "3 / 8" and "A2.2 · 46" in order between Arabic letters, with invisible marks."""
    text = re.sub(r'€\d+(?:[.,]\d+)?|(?<=>)\d+ / \d+(?=<)', lambda m: f'\u2066{m.group(0)}\u2069', text)
    return re.sub(r'(?<=[A-Za-z0-9]) · (?=\d)', '\u200f · ', text)


def translate_page(src, lang, page, words, version):
    # Texts, from the end so that the places stay right
    for a, b in reversed(page_texts(src)):
        text, tags = number(src[a:b])
        src = src[:a] + restore(words[text], tags) + src[b:]
    held = []
    def hold(m):
        held.append(m.group(0))
        return f'\0{len(held) - 1}\0'
    src = re.sub(r'<!-- lang:(\w+) -->.*?<!-- /lang:\1 -->|<script.*?</script>', hold, src, flags=re.S)
    src = ATTRS.sub(lambda m: f'{m.group(1)}="{words.get(m.group(2), m.group(2))}"', src)
    src = META.sub(lambda m: m.group(1) + words[m.group(2)] + m.group(3), src)
    # 2,500 stands alone in one place; written as in the other texts of the language
    src = src.replace('<b>2,500</b>', '<b>' + re.match(r'[^<]+', words['2,500<1>words by B1</1>']).group(0) + '</b>')
    src = re.sub(r'\0(\d+)\0', lambda m: held[int(m.group(1))], src)

    src = src.replace('<html lang="en">', f'<html lang="{lang}"{" dir=\"rtl\"" if lang in RTL else ""}>')
    src = re.sub(r'(rel="canonical" href=|property="og:url" content=)"[^"]*"', lambda m: f'{m.group(1)}"{url(lang, page)}"', src)
    # Shared files are one folder up. The legal pages are only in English.
    src = re.sub(r'(href|src)="(assets/|privacy\.html|terms\.html)', r'\1="../\2', src)
    src = re.sub(r'(<a href="\.\./(?:privacy|terms)\.html[^"]*")', r'\1 hreflang="en"', src)
    if lang in FONTS:
        src = src.replace('css2?family=', f'css2?family={FONTS[lang]}&family=', 1)
    src = src.replace('<script src="../assets/i18n.js', f'<script src="strings.js?v={version}"></script>\n<script src="../assets/i18n.js', 1)
    if 'id="yki-faq-jsonld"' in src:
        data = guide_jsonld(src)
        src = re.sub(r'(<script type="application/ld\+json" id="yki-faq-jsonld">).*?(</script>)', lambda m: f'{m.group(1)}\n{data}\n  {m.group(2)}', src, flags=re.S)
    if lang in RTL:
        head, body = src.split('<body', 1)
        src = head + '<body' + right_to_left(body)
    note = f'<!-- Built by tools/build_languages.py from {page} and i18n/{lang}.json: edit those, not this file. -->\n'
    return blocks(src.replace('<!doctype html>\n', '<!doctype html>\n' + note, 1), lang, page)


def copy_course(app):
    """The mock test's questions, tasks, checklists and model answers, as translated for the app."""
    def walk(n, english, out):
        if isinstance(n, str):
            if english: out.append(n)
        elif isinstance(n, list):
            for x in n: walk(x, english, out)
        elif isinstance(n, dict):
            for k, v in n.items(): walk(v, k == 'en' or k.endswith('_en') or k == 'checklist', out)
    for track in ('fi', 'sv'):
        out = []
        walk(json.loads((ROOT / f'mock/{track}.json').read_text()), False, out)
        for l in LANGS:
            folder, words = app / f'content/{track}/{l}', {}
            for f in sorted(folder.glob('*.json'), key=lambda f: f.name == 'mocks.json'):  # a text used in a lesson too can be in that week's file
                words.update(json.loads(f.read_text()))
            titles = {'Mock YKI 1'}  # not shown on the page
            missing = [t for t in out if t not in words and t not in titles]
            assert not missing, f'{track} {l}: {missing}'
            f = ROOT / f'mock/{l}/{track}.json'
            f.parent.mkdir(exist_ok=True)
            f.write_text(json.dumps({t: words[t] for t in dict.fromkeys(out) if t in words}, ensure_ascii=False, separators=(',', ':')) + '\n')


def load(lang):
    f = ROOT / f'i18n/{lang}.json'
    return json.loads(f.read_text()) if f.exists() else {}


def main(args):
    texts, one, many = all_texts()
    for p in PAGES:
        ATTR_TEXTS.update(m.group(2) for m in ATTRS.finditer((ROOT / p).read_text()))
        ATTR_TEXTS.update(m.group(2) for m in META.finditer((ROOT / p).read_text()))
    if args[:1] == ['--todo']:
        for l in LANGS:
            words = load(l)
            new = [t for t in texts if not words.get(t)]
            (ROOT / f'i18n/{l}.json').write_text(json.dumps({t: words.get(t, '') for t in texts}, ensure_ascii=False, indent=1) + '\n')
            print(l, len(new), 'to translate')
        return
    if args[:1] == ['--check']:
        bad = problems(args[1], load(args[1]), texts, many)
        print('\n'.join(bad) or 'all right')
        sys.exit(bool(bad))
    if args[:1] == ['--course']:
        copy_course(Path(args[1]))
    langs = LANGS
    if args[:1] == ['--only']:
        langs = [args[1]]
    elif args and args[0] != '--course':
        sys.exit(__doc__)
    bad = [f'{l}: {x}' for l in langs for x in problems(l, load(l), texts, many)]
    if bad:
        sys.exit('\n'.join(bad))
    for p in PAGES:
        f = ROOT / p
        f.write_text(blocks(f.read_text(), 'en', p))
    for l in langs:
        words = load(l)
        (ROOT / l).mkdir(exist_ok=True)
        strings = 'window.YKITIE_STRINGS = ' + json.dumps({t: words[t] for t in one + many}, ensure_ascii=False, indent=0) + ';\n'
        (ROOT / l / 'strings.js').write_text(strings)
        version = hashlib.sha256(strings.encode()).hexdigest()[:10]
        for p in PAGES:
            (ROOT / l / p).write_text(translate_page((ROOT / p).read_text(), l, p, words, version))
        print(l, 'done')


if __name__ == '__main__':
    main(sys.argv[1:])
