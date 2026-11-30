"""Gera as imagens de prévia (Open Graph, 1200x630) usadas quando um link é colado no WhatsApp/Facebook.
Saída: public/og/BR.png e public/og/<UF>.png. Uso: python3 scripts/gerar-imagens-og.py [pasta_fontes]
Fonte: Inter (licença SIL OFL)."""
import json, math, sys
from PIL import Image, ImageDraw, ImageFont

FONTES = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/opentype/inter"
W, H, ESCALA = 1200, 630, 2  # desenha em 2x e reduz (bordas suaves)
ESCURO, MARCA, VIVA, CLARA, FUNDO = (11, 42, 55), (11, 143, 106), (18, 184, 134), (227, 246, 239), (244, 247, 248)

estados = json.load(open("public/data/estados.geojson", encoding="utf-8"))["features"]
PREP = json.load(open("src/data/preposicoes.json", encoding="utf-8"))
fonte = lambda peso, tam: ImageFont.truetype(f"{FONTES}/Inter-{peso}.otf", tam * ESCALA)

def merc(lon, lat):
    return math.radians(lon), math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

# Enquadramento do mapa na metade direita
xs, ys = [], []
for f in estados:
    for poli in (f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiPolygon" else [f["geometry"]["coordinates"]]):
        for lon, lat in poli[0]:
            x, y = merc(lon, lat); xs.append(x); ys.append(y)
caixa = (600 * ESCALA, 40 * ESCALA, 1160 * ESCALA, 590 * ESCALA)
esc = min((caixa[2] - caixa[0]) / (max(xs) - min(xs)), (caixa[3] - caixa[1]) / (max(ys) - min(ys)))
ox = caixa[0] + ((caixa[2] - caixa[0]) - (max(xs) - min(xs)) * esc) / 2
oy = caixa[1] + ((caixa[3] - caixa[1]) - (max(ys) - min(ys)) * esc) / 2
def tela(lon, lat):
    x, y = merc(lon, lat)
    return ox + (x - min(xs)) * esc, oy + (max(ys) - y) * esc

def poligonos(f):
    g = f["geometry"]
    for poli in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
        yield [tela(lon, lat) for lon, lat in poli[0]]

def pino(d, x, y, r):
    """Marca: quadrado arredondado escuro com pino verde e setas (mesmo desenho do favicon)."""
    s = r / 32
    d.rounded_rectangle((x, y, x + 64 * s, y + 64 * s), radius=16 * s, fill=ESCURO)
    pts = []
    for i in range(0, 361, 6):
        a = math.radians(i)
        pts.append((x + 32 * s + 15 * s * math.cos(a), y + 27 * s + 15 * s * math.sin(a)))
    d.polygon(pts, fill=VIVA)
    d.polygon([(x + 19 * s, y + 34 * s), (x + 45 * s, y + 34 * s), (x + 32 * s, y + 52 * s)], fill=VIVA)
    w = max(2, int(3 * s))
    d.line([(x + 25 * s, y + 24 * s), (x + 39 * s, y + 24 * s)], fill="white", width=w)
    d.line([(x + 35 * s, y + 20 * s), (x + 39 * s, y + 24 * s), (x + 35 * s, y + 28 * s)], fill="white", width=w, joint="curve")
    d.line([(x + 39 * s, y + 31 * s), (x + 25 * s, y + 31 * s)], fill="white", width=w)
    d.line([(x + 29 * s, y + 27 * s), (x + 25 * s, y + 31 * s), (x + 29 * s, y + 35 * s)], fill="white", width=w, joint="curve")

def quebrar(d, texto, f, largura):
    linhas, atual = [], ""
    for p in texto.split():
        teste = f"{atual} {p}".strip()
        if d.textlength(teste, font=f) <= largura or not atual:
            atual = teste
        else:
            linhas.append(atual); atual = p
    return linhas + [atual]

def gerar(sigla, nome):
    img = Image.new("RGB", (W * ESCALA, H * ESCALA), FUNDO)
    d = ImageDraw.Draw(img)
    # mapa
    for f in estados:
        sel = sigla == "BR" or f["properties"]["sigla"] == sigla
        cor = (VIVA if sigla == "BR" else MARCA) if sel else (214, 225, 229)
        for p in poligonos(f):
            d.polygon(p, fill=cor, outline=(255, 255, 255), width=2 * ESCALA)
    # coluna de texto
    E = ESCALA
    pino(d, 60 * E, 56 * E, 26 * E)
    d.text((132 * E, 66 * E), "Compra & Venda", font=fonte("SemiBold", 30), fill=ESCURO)
    d.text((132 * E + d.textlength("Compra & Venda ", font=fonte("SemiBold", 30)), 66 * E), "Brasil", font=fonte("ExtraBold", 30), fill=MARCA)
    y = 190 * E
    for linha in ["Grupos de", "compra e venda"]:
        d.text((60 * E, y), linha, font=fonte("ExtraBold", 58), fill=ESCURO); y += 68 * E
    local = "de todo o Brasil" if sigla == "BR" else f"{PREP[sigla]} {nome}"
    f_local = fonte("ExtraBold", 58 if len(local) <= 16 else 46 if len(local) <= 21 else 38)
    for linha in quebrar(d, local, f_local, 500 * E):
        d.text((60 * E, y), linha, font=f_local, fill=MARCA); y += int(f_local.size * 1.18)
    y += 18 * E
    d.text((60 * E, y), "Ache o grupo da sua cidade e", font=fonte("Medium", 26), fill=(91, 111, 122)); y += 36 * E
    d.text((60 * E, y), "divulgue seus produtos de graça.", font=fonte("Medium", 26), fill=(91, 111, 122))
    # selo inferior
    selo = "Toque e encontre sua cidade no mapa"
    fs = fonte("Bold", 22)
    lw = d.textlength(selo, font=fs)
    d.rounded_rectangle((60 * E, 540 * E, 60 * E + lw + 44 * E, 586 * E), radius=23 * E, fill=ESCURO)
    d.text((82 * E, 551 * E), selo, font=fs, fill="white")
    img = img.resize((W, H), Image.LANCZOS).quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    img.save(f"public/og/{sigla}.png", optimize=True)

gerar("BR", "Brasil")
for f in estados:
    gerar(f["properties"]["sigla"], f["properties"]["nome"])
print("ok", 1 + len(estados), "imagens")
