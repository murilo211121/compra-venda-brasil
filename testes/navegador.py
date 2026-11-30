# Teste ponta a ponta. Rode "npm run dev" e depois:  python3 testes/navegador.py
# Requer: pip install playwright && playwright install chromium  (ou ajuste CHROME abaixo)
# Usa uma base de grupos FALSA injetada no navegador; o grupos.json real não é alterado.
import asyncio, json, os, sys
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173/"
OUT = "testes/capturas"
CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
os.makedirs(OUT, exist_ok=True)

def g(id, nome, cod, mun, uf, link, status="ativo", desc=None):
    d = {"id": id, "nome": nome, "municipioIbge": cod, "municipio": mun, "uf": uf, "categoria": "compra-e-venda",
         "link": link, "cadastradoEm": "2026-11-20", "status": status}
    if desc: d["descricao"] = desc
    return d

BASE_FALSA = {"versao": 1, "atualizadoEm": "2026-11-29", "grupos": [
    g("pr-curitiba-001", "Compra e Venda Curitiba", 4106902, "Curitiba", "PR", "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv", desc="Grupo geral <script>alert(1)</script>"),
    g("pr-curitiba-002", "Desapegos CWB", 4106902, "Curitiba", "PR", "https://chat.whatsapp.com/QwErTyUiOpAsDfGhJkLzXc"),
    g("pr-curitiba-003", "Link quebrado", 4106902, "Curitiba", "PR", "https://golpe.com/chat.whatsapp.com/x"),
    g("pr-curitiba-004", "Grupo inativo", 4106902, "Curitiba", "PR", "https://chat.whatsapp.com/ZzZzZzZzZzZzZzZzZzZzZz", status="inativo"),
    g("pr-toledo-001", "Toledo Vendas", 4127700, "Toledo", "PR", "https://chat.whatsapp.com/TtTtTtTtTtTtTtTtTtTtTt"),
    g("sc-joinville-001", "Joinville Compra e Venda", 4209102, "Joinville", "SC", "https://chat.whatsapp.com/JjJjJjJjJjJjJjJjJjJjJj"),
]}

async def pronto(page):
    await page.wait_for_function("() => !document.querySelector('.sobreposicao')", timeout=30000)
    await page.wait_for_function("() => window.__mapa && window.__mapa.getLayer('municipios-preenchimento')", timeout=30000)

async def sem_carregamento(page):
    await page.wait_for_function("() => !document.querySelector('.mapa__aviso')", timeout=20000)
    await page.wait_for_timeout(1300)

async def foto(page, nome):
    await page.screenshot(path=f"{OUT}/{nome}.png")

async def tocar(page, mobile, lng, lat):
    x, y = await page.evaluate(f"(() => {{ const p = window.__mapa.project([{lng},{lat}]); return [p.x, p.y]; }})()")
    if mobile: await page.touchscreen.tap(x, y)
    else: await page.mouse.click(x, y)

async def buscar(page, termo):
    await page.fill(".busca__campo", termo); await page.wait_for_timeout(250)
    itens = await page.locator(".busca__item .busca__nome").all_inner_texts()
    await page.press(".busca__campo", "Enter")
    return itens

titulo = lambda page: page.locator(".painel__titulo").inner_text()

async def rodar(p, nome, viewport, mobile):
    b = await p.chromium.launch(executable_path=CHROME, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = await b.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
    page = await ctx.new_page()
    await page.route("**/data/grupos.json", lambda r: r.fulfill(json=BASE_FALSA))
    erros = []
    page.on("pageerror", lambda e: erros.append(str(e)))
    page.on("console", lambda m: m.type == "error" and erros.append(m.text))
    page.on("dialog", lambda d: erros.append("DIALOGO ABERTO: " + d.message))
    r = {}
    await page.goto(URL); await pronto(page); await page.wait_for_timeout(800)
    r["pontos_brasil"] = await page.evaluate("window.__mapa.getSource('cidades-com-grupos')._data.features?.length ?? window.__mapa.querySourceFeatures('cidades-com-grupos').length")
    r["numeros_brasil"] = await page.locator(".numeros dd").all_inner_texts()
    await foto(page, f"{nome}-1-brasil")

    # Estado pelo mapa -> municípios carregam
    await tocar(page, mobile, -51.6, -24.6); await sem_carregamento(page)
    r["estado"] = await titulo(page)
    r["municipios_desenhados"] = len(set(await page.evaluate("window.__mapa.queryRenderedFeatures({layers:['municipios-preenchimento']}).map(f=>f.properties.codigo)")))
    r["cidades_com_grupos_PR"] = await page.locator(".lista-cidades button span:first-child").all_inner_texts()
    await foto(page, f"{nome}-2-parana")

    # Cidade pelo mapa
    await tocar(page, mobile, -49.27, -25.43); await page.wait_for_timeout(1500)
    r["cidade"] = await titulo(page); r["hash_cidade"] = await page.evaluate("location.hash")
    r["grupos_listados"] = await page.locator(".grupo__nome").all_inner_texts()
    r["links"] = await page.evaluate("[...document.querySelectorAll('.botao-entrar')].map(a=>[a.href,a.target,a.rel].join(' | '))")
    r["descricao_como_texto"] = await page.locator(".grupo__descricao").first.inner_text()
    r["script_injetado_no_dom"] = await page.evaluate("!!document.querySelector('.grupo script')")
    await foto(page, f"{nome}-3-curitiba")

    # Cidade vizinha sem grupos (afasta o zoom para a vizinha aparecer na tela)
    await page.evaluate("window.__mapa.jumpTo({zoom: window.__mapa.getZoom() - 1.5})"); await page.wait_for_timeout(600)
    await tocar(page, mobile, -49.15, -25.55); await page.wait_for_timeout(1500)
    r["vizinha"] = await titulo(page)
    r["vazio"] = await page.locator(".vazio strong").inner_text()
    r["acoes_cidade_vazia"] = await page.locator(".painel__acoes .acao").all_inner_texts()

    # Voltar para o estado pelo painel
    await page.click(".trilha button >> nth=1"); await page.wait_for_timeout(1200)
    r["voltar_para"] = await titulo(page)

    # Busca de cidade em outro estado
    r["sugestoes_joinville"] = await buscar(page, "joinville"); await sem_carregamento(page)
    r["joinville"] = await titulo(page); r["hash_joinville"] = await page.evaluate("location.hash")

    # Busca com UF e sem acento
    r["sugestoes_sjp"] = await buscar(page, "sao jose dos pinhais"); await sem_carregamento(page)
    r["sjp"] = await titulo(page)
    r["sugestoes_toledo"] = await buscar(page, "toledo")
    await page.wait_for_timeout(500)
    r["sugestoes_sao_paulo"] = (await buscar(page, "sao paulo"))[:3]; await sem_carregamento(page)
    r["sao_paulo_escolhido"] = await titulo(page)

    # Nome antigo e cidade sem demarcação
    r["sugestoes_augusto_severo"] = await buscar(page, "augusto severo"); await sem_carregamento(page)
    r["campo_grande_rn"] = await titulo(page)
    await buscar(page, "boa esperanca do norte"); await sem_carregamento(page)
    r["sem_poligono"] = await titulo(page)
    r["ponto_sem_poligono"] = await page.evaluate("window.__mapa.querySourceFeatures('cidade-sem-limite').length")

    # Link direto só com código -> completa com o nome
    await page.goto(URL + "#/sc/4209102"); await pronto(page); await sem_carregamento(page)
    r["link_direto"] = await titulo(page); r["hash_completado"] = await page.evaluate("location.hash")

    # Clique em outro estado (apagado) enquanto está num estado
    await page.click(".trilha button >> nth=1"); await sem_carregamento(page)
    await tocar(page, mobile, -50.6, -25.75); await sem_carregamento(page)
    r["troca_estado_pelo_mapa"] = await titulo(page)

    # Clique no ponto de cidade com grupos na visão Brasil
    await page.click(".trilha button >> nth=0"); await page.wait_for_timeout(1500)
    await tocar(page, mobile, -48.85, -26.30); await sem_carregamento(page)
    r["clique_ponto_brasil"] = await titulo(page)

    # Estado grande (MG): tempo de carga
    t = await page.evaluate("""async () => { const t0 = performance.now(); location.hash = '#/mg';
        await new Promise(r => { const f = () => document.querySelector('.mapa__aviso') ? setTimeout(f, 50) : r(); setTimeout(f, 100); });
        return Math.round(performance.now() - t0) }""")
    r["mg_ms"] = t
    if mobile:
        await page.goto(URL + "#/pr/4106902"); await pronto(page); await sem_carregamento(page)
        await page.click(".painel__alca"); await page.wait_for_timeout(500)
        await foto(page, f"{nome}-4-curitiba-painel")
    r["erros_console"] = [e for e in erros if "openfreemap" not in e.lower() and "Failed to fetch" not in e and "ERR_" not in e]
    await b.close()
    return r

async def main():
    async with async_playwright() as p:
        out = {"desktop": await rodar(p, "desktop", {"width": 1366, "height": 800}, False),
               "celular": await rodar(p, "celular", {"width": 390, "height": 844}, True)}
        print(json.dumps(out, ensure_ascii=False, indent=1))
asyncio.run(main())
