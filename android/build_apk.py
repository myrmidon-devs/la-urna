#!/usr/bin/env python3
"""Genera la APK de La Urna sin el SDK de Android.

La app es una sola pantalla (un WebView) que abre dist/index.html desde dentro de la APK.
Escribe a mano los formatos necesarios: manifiesto binario, tabla de recursos, código DEX
y firma v2. Equivale a este MainActivity:

    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(FLAG_KEEP_SCREEN_ON);
        WebView w = new WebView(this);
        w.setBackgroundColor(0xff47102f);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        w.loadUrl("file:///android_asset/index.html");
        setContentView(w);
    }

Uso: python3 android/build_apk.py [clave.pem]   (requiere el paquete cryptography)
La clave se crea si no existe. Guárdala: las actualizaciones deben firmarse con la misma.
"""
import base64, datetime, hashlib, json, pathlib, struct, sys, zipfile, zlib

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.x509.oid import NameOID

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
PACKAGE, LABEL = 'com.laurna.juego', 'La Urna'
VERSION_CODE = 10  # sube uno en cada APK que se reparta
VERSION_NAME = json.loads((ROOT / 'package.json').read_text())['version'].removesuffix('.0')
MIN_SDK, TARGET_SDK = 24, 34
ICON_PATH = 'res/mipmap-xxxhdpi-v4/ic_launcher.png'
ICON_ID = 0x7F010000

u16 = lambda *v: struct.pack(f'<{len(v)}H', *v)
u32 = lambda *v: struct.pack(f'<{len(v)}I', *[x & 0xFFFFFFFF for x in v])
pad4 = lambda b: b + b'\0' * (-len(b) % 4)


# ---------- recursos y manifiesto (formato binario de Android) ----------

def string_pool(strings):
    offsets, data = [], b''
    for s in strings:
        offsets.append(len(data))
        raw = s.encode('utf-16-le')
        data += u16(len(raw) // 2) + raw + u16(0)
    data = pad4(data)
    start = 28 + 4 * len(strings)
    return u16(1, 28) + u32(start + len(data), len(strings), 0, 0, start, 0) + u32(*offsets) + data


ATTR = {'theme': 0x01010000, 'label': 0x01010001, 'icon': 0x01010002, 'name': 0x01010003,
        'exported': 0x01010010, 'configChanges': 0x0101001F, 'minSdkVersion': 0x0101020C,
        'versionCode': 0x0101021B, 'versionName': 0x0101021C, 'targetSdkVersion': 0x01010270}
NS = 'http://schemas.android.com/apk/res/android'
REF, STR, DEC, HEX, BOOL = 0x01, 0x03, 0x10, 0x11, 0x12
THEME_BLACK_NO_TITLE_BAR = 0x01030009
# Girar, cambiar de tamaño o de tema no debe reiniciar la pantalla a mitad de turno.
CONFIG_CHANGES = 0x0010 | 0x0020 | 0x0080 | 0x0100 | 0x0200 | 0x0400 | 0x0800 | 0x1000

MANIFEST = ('manifest', {'versionCode': (DEC, VERSION_CODE), 'versionName': (STR, VERSION_NAME), 'package': (STR, PACKAGE)}, [
    ('uses-sdk', {'minSdkVersion': (DEC, MIN_SDK), 'targetSdkVersion': (DEC, TARGET_SDK)}, []),
    ('uses-permission', {'name': (STR, 'android.permission.INTERNET')}, []),  # tipografías y partida en línea
    ('uses-permission', {'name': (STR, 'android.permission.VIBRATE')}, []),
    ('application', {'theme': (REF, THEME_BLACK_NO_TITLE_BAR), 'label': (STR, LABEL), 'icon': (REF, ICON_ID)}, [
        ('activity', {'name': (STR, PACKAGE + '.MainActivity'), 'exported': (BOOL, True), 'configChanges': (HEX, CONFIG_CHANGES)}, [
            ('intent-filter', {}, [
                ('action', {'name': (STR, 'android.intent.action.MAIN')}, []),
                ('category', {'name': (STR, 'android.intent.category.LAUNCHER')}, []),
            ])])])])


def binary_xml(root):
    names = list(ATTR)  # los atributos con identificador van primero en la tabla de textos
    strings = names[:]

    def sid(s):
        if s not in strings:
            strings.append(s)
        return strings.index(s)

    body = b''

    def node(kind, payload):
        return u16(kind, 16) + u32(16 + len(payload), 1, -1) + payload

    def walk(el):
        nonlocal body
        tag, attrs, children = el
        items = b''
        order = sorted(attrs, key=lambda k: ATTR.get(k, 1 << 40))
        for k in order:
            kind, v = attrs[k]
            raw = -1
            if kind == STR:
                raw = v = sid(v)
            elif kind == BOOL:
                v = 0xFFFFFFFF if v else 0
            items += u32(sid(NS) if k in ATTR else -1, sid(k), raw) + struct.pack('<HBBI', 8, 0, kind, v)
        body += node(0x0102, u32(-1, sid(tag)) + u16(20, 20, len(order), 0, 0, 0) + items)
        for c in children:
            walk(c)
        body += node(0x0103, u32(-1, sid(tag)))

    ns = u32(sid('android'), sid(NS))
    body += node(0x0100, ns)
    walk(root)
    body += node(0x0101, ns)
    ids = u16(0x0180, 8) + u32(8 + 4 * len(names), *ATTR.values())
    out = string_pool(strings) + ids + body
    return u16(0x0003, 8) + u32(8 + len(out)) + out


def resource_table():
    types, keys = string_pool(['mipmap']), string_pool(['ic_launcher'])
    spec = u16(0x0202, 16) + u32(20) + struct.pack('<BBHI', 1, 0, 0, 1) + u32(0x0100)  # varía con la densidad
    config = bytearray(64)
    struct.pack_into('<I', config, 0, 64)
    struct.pack_into('<H', config, 14, 640)  # xxxhdpi
    struct.pack_into('<H', config, 24, 4)
    entry = u16(8, 0) + u32(0) + struct.pack('<HBBI', 8, 0, STR, 0)
    head = 20 + len(config)
    typ = (u16(0x0201, head) + u32(head + 4 + len(entry)) + struct.pack('<BBHII', 1, 0, 0, 1, head + 4)
           + bytes(config) + u32(0) + entry)
    name = PACKAGE.encode('utf-16-le').ljust(256, b'\0')
    size = 288 + len(types) + len(keys) + len(spec) + len(typ)
    package = (u16(0x0200, 288) + u32(size, 0x7F) + name + u32(288, 1, 288 + len(types), 1, 0)
               + types + keys + spec + typ)
    out = u32(1) + string_pool([ICON_PATH]) + package
    return u16(0x0002, 12) + u32(8 + len(out)) + out


# ---------- código (DEX) ----------

def uleb(n):
    out = bytearray()
    while True:
        out.append((n & 0x7F) | (0x80 if n > 0x7F else 0))
        n >>= 7
        if not n:
            return bytes(out)


def build_dex():
    act, main = 'Landroid/app/Activity;', 'L' + PACKAGE.replace('.', '/') + '/MainActivity;'
    ctx, view, web = 'Landroid/content/Context;', 'Landroid/view/View;', 'Landroid/webkit/WebView;'
    sets, win, bundle, text = 'Landroid/webkit/WebSettings;', 'Landroid/view/Window;', 'Landroid/os/Bundle;', 'Ljava/lang/String;'
    url = 'file:///android_asset/index.html'
    M = {  # nombre corto: (clase, método, retorno, parámetros)
        'act.init': (act, '<init>', 'V', ()), 'act.create': (act, 'onCreate', 'V', (bundle,)),
        'act.window': (act, 'getWindow', win, ()), 'act.content': (act, 'setContentView', 'V', (view,)),
        'main.init': (main, '<init>', 'V', ()), 'main.create': (main, 'onCreate', 'V', (bundle,)),
        'win.flags': (win, 'addFlags', 'V', ('I',)), 'web.init': (web, '<init>', 'V', (ctx,)),
        'web.color': (web, 'setBackgroundColor', 'V', ('I',)), 'web.settings': (web, 'getSettings', sets, ()),
        'web.load': (web, 'loadUrl', 'V', (text,)), 'set.js': (sets, 'setJavaScriptEnabled', 'V', ('Z',)),
        'set.dom': (sets, 'setDomStorageEnabled', 'V', ('Z',)),
        'set.media': (sets, 'setMediaPlaybackRequiresUserGesture', 'V', ('Z',)),
        'set.zoom': (sets, 'setTextZoom', 'V', ('I',)),
    }
    short = lambda t: t if len(t) == 1 else 'L'
    protos = {(r, p) for _, _, r, p in M.values()}
    shorty = lambda r, p: short(r) + ''.join(map(short, p))
    type_names = {c for c, *_ in M.values()} | {r for r, _ in protos} | {t for _, p in protos for t in p}
    strings = sorted(type_names | {m[1] for m in M.values()} | {shorty(*p) for p in protos} | {url})
    S = {s: i for i, s in enumerate(strings)}
    types = sorted(type_names, key=S.get)
    T = {t: i for i, t in enumerate(types)}
    protos = sorted(protos, key=lambda p: (T[p[0]], [T[t] for t in p[1]]))
    P = {p: i for i, p in enumerate(protos)}
    methods = sorted(M.values(), key=lambda m: (T[m[0]], S[m[1]], P[(m[2], m[3])]))
    idx = {k: methods.index(m) for k, m in M.items()}

    VIRTUAL, SUPER, DIRECT = 0x6E, 0x6F, 0x70

    def invoke(op, name, *regs):
        nibbles = sum(r << (4 * i) for i, r in enumerate(regs))
        return u16(len(regs) << 12 | op, idx[name], nibbles)

    this, arg = 4, 5
    init = invoke(DIRECT, 'act.init', 0) + u16(0x0E)
    create = b''.join([
        invoke(SUPER, 'act.create', this, arg),
        invoke(VIRTUAL, 'act.window', this), u16(0x000C),            # v0 = ventana
        u16(0x0113, 0x80), invoke(VIRTUAL, 'win.flags', 0, 1),       # pantalla siempre encendida
        u16(0x0022, T[web]), invoke(DIRECT, 'web.init', 0, this),    # v0 = new WebView(this)
        u16(0x0114) + u32(0xFF47102F), invoke(VIRTUAL, 'web.color', 0, 1),
        invoke(VIRTUAL, 'web.settings', 0), u16(0x020C),             # v2 = ajustes
        u16(0x1112), invoke(VIRTUAL, 'set.js', 2, 1), invoke(VIRTUAL, 'set.dom', 2, 1),  # v1 = true
        u16(0x0312), invoke(VIRTUAL, 'set.media', 2, 3),             # v3 = false
        u16(0x0313, 100), invoke(VIRTUAL, 'set.zoom', 2, 3),
        u16(0x031A, S[url]), invoke(VIRTUAL, 'web.load', 0, 3),
        invoke(VIRTUAL, 'act.content', this, 0), u16(0x0E),
    ])
    code = lambda regs, ins, outs, insns: pad4(u16(regs, ins, outs, 0) + u32(0, len(insns) // 2) + insns)

    o_str = 0x70
    o_type = o_str + 4 * len(strings)
    o_proto = o_type + 4 * len(types)
    o_meth = o_proto + 12 * len(protos)
    o_class = o_meth + 8 * len(methods)
    o_data = o_class + 32
    data = b''
    here = lambda: o_data + len(data)

    lists = {}
    for _, p in protos:
        if p and p not in lists:
            data = pad4(data)
            lists[p] = here()
            data += u32(len(p)) + u16(*[T[t] for t in p])
    data = pad4(data)
    o_code = here()
    data += code(1, 1, 1, init)
    o_create = here()
    data += code(6, 2, 2, create)
    str_off = []
    for s in strings:
        str_off.append(here())
        data += uleb(len(s)) + s.encode() + b'\0'
    o_cdata = here()
    data += (uleb(0) + uleb(0) + uleb(1) + uleb(1) + uleb(idx['main.init']) + uleb(0x10001) + uleb(o_code)
             + uleb(idx['main.create']) + uleb(0x4) + uleb(o_create))
    data = pad4(data)
    o_map = here()
    first_list = min(lists.values())
    items = [(0x0000, 1, 0), (0x0001, len(strings), o_str), (0x0002, len(types), o_type), (0x0003, len(protos), o_proto),
             (0x0005, len(methods), o_meth), (0x0006, 1, o_class), (0x1001, len(lists), first_list), (0x2001, 2, o_code),
             (0x2002, len(strings), str_off[0]), (0x2000, 1, o_cdata), (0x1000, 1, o_map)]
    data += u32(len(items)) + b''.join(u16(t, 0) + u32(n, o) for t, n, o in items)

    ids = (u32(*str_off) + u32(*[S[t] for t in types])
           + b''.join(u32(S[shorty(r, p)], T[r], lists.get(p, 0)) for r, p in protos)
           + b''.join(u16(T[c], P[(r, p)]) + u32(S[n]) for c, n, r, p in methods)
           + u32(T[main], 1, T[act], 0, -1, 0, o_cdata, 0))
    size = 0x70 + len(ids) + len(data)
    tail = u32(size, 0x70, 0x12345678, 0, 0, o_map, len(strings), o_str, len(types), o_type, len(protos), o_proto,
               0, 0, len(methods), o_meth, 1, o_class, len(data), o_data) + ids + data
    signed = hashlib.sha1(tail).digest() + tail
    return b'dex\n035\0' + u32(zlib.adler32(signed)) + signed


# ---------- empaquetado y firma v2 ----------

def zip_files(path, files):
    with zipfile.ZipFile(path, 'w') as z:
        for name, content, store in files:
            info = zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED
            if store:  # Android exige que los archivos sin comprimir empiecen en múltiplo de 4
                info.extra = b'\0' * (-(z.fp.tell() + 30 + len(name)) % 4)
            z.writestr(info, content)


def load_key(path):
    if path.exists():
        pem = path.read_bytes()
        return serialization.load_pem_private_key(pem, None), x509.load_pem_x509_certificate(pem)
    key = rsa.generate_private_key(65537, 2048)
    who = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, LABEL)])
    start = datetime.datetime(2026, 1, 1)
    cert = (x509.CertificateBuilder().subject_name(who).issuer_name(who).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(start)
            .not_valid_after(start + datetime.timedelta(days=365 * 30)).sign(key, hashes.SHA256()))
    path.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                       serialization.NoEncryption()) + cert.public_bytes(serialization.Encoding.PEM))
    path.chmod(0o600)
    return key, cert


def content_digest(*sections):
    chunks = [s[i:i + (1 << 20)] for s in sections for i in range(0, len(s), 1 << 20)]
    parts = b''.join(hashlib.sha256(b'\xa5' + u32(len(c)) + c).digest() for c in chunks)
    return hashlib.sha256(b'\x5a' + u32(len(chunks)) + parts).digest()


def sign_v2(raw, key, cert):
    end = raw.rindex(b'PK\5\6')
    cd = struct.unpack_from('<I', raw, end + 16)[0]
    entries, central, eocd = raw[:cd], raw[cd:end], raw[end:]
    lp = lambda b: u32(len(b)) + b
    alg = u32(0x0103)  # RSA PKCS#1 v1.5 con SHA-256
    der = serialization.Encoding.DER
    public = key.public_key().public_bytes(der, serialization.PublicFormat.SubjectPublicKeyInfo)
    data = lp(lp(alg + lp(content_digest(entries, central, eocd)))) + lp(lp(cert.public_bytes(der))) + lp(b'')
    signature = key.sign(data, padding.PKCS1v15(), hashes.SHA256())
    signer = lp(data) + lp(lp(alg + lp(signature))) + lp(public)
    value = u32(0x7109871A) + lp(lp(signer))
    pairs = struct.pack('<Q', len(value)) + value
    size = struct.pack('<Q', len(pairs) + 24)
    block = size + pairs + size + b'APK Sig Block 42'
    return entries + block + central + eocd[:16] + u32(cd + len(block)) + eocd[20:]


def web_page():
    """La página, con la tipografía de títulos dentro para que se vea bien sin conexión."""
    html = (ROOT / 'dist/index.html').read_text('utf8')
    font = base64.b64encode((HERE / 'ArchivoBlack-Regular.ttf').read_bytes()).decode()
    face = f'@font-face{{font-family:"Archivo Black";src:url(data:font/ttf;base64,{font})}}\n'
    html = html.replace('<style>', '<style>\n' + face, 1)
    # Que la hoja de Google Fonts no retrase el arranque sin cobertura.
    online = '<link rel="stylesheet" href="https://fonts.googleapis.com'
    assert online in html
    return html.replace(online, '<link media="print" onload="this.media=\'all\'" rel="stylesheet" href="https://fonts.googleapis.com')


def main():
    key, cert = load_key(pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / 'clave.pem')
    out = ROOT / 'dist/LaUrna.apk'
    zip_files(out, [
        ('AndroidManifest.xml', binary_xml(MANIFEST), False),
        ('classes.dex', build_dex(), False),
        ('resources.arsc', resource_table(), True),
        (ICON_PATH, (HERE / 'icono.png').read_bytes(), True),
        ('assets/index.html', web_page().encode(), False),
    ])
    out.write_bytes(sign_v2(out.read_bytes(), key, cert))
    print(f'{out.relative_to(ROOT)} · {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
