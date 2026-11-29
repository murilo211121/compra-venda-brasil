# Teste ponta a ponta: rode "npm run dev" e depois "python3 testes/navegador.py". Requer: pip install playwright && playwright install chromium
# (ajuste executable_path abaixo ou remova-o para usar o Chromium do Playwright)
import asyncio, json, sys
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173/"
OUT = "testes/capturas"
async def foto(page, path):
    await page.evaluate("(()=>{const c=window.__mapa.getCanvas(); c.style.visibility='hidden'; c.getBoundingClientRect(); c.style.visibility='';})()")
    await page.wait_for_timeout(250)
    await page.screenshot(path=path)

async def esperar_pronto(page):
    await page.wait_for_function("() => !document.querySelector('.sobreposicao')", timeout=30000)
    await page.wait_for_function("() => window.__mapa && window.__mapa.getLayer('estados-preenchimento') && window.__mapa.loaded()", timeout=30000)
    await page.wait_for_timeout(600)

async def ponto_tela(page, lng, lat):
    return await page.evaluate(f"(() => {{ const p = window.__mapa.project([{lng},{lat}]); const r = window.__mapa.getCanvas().getBoundingClientRect(); return [p.x + r.left, p.y + r.top]; }})()")

async def rodar(p, nome, viewport, mobile):
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome",
        args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    ctx = await b.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    page = await ctx.new_page()
    erros = []
    page.on("pageerror", lambda e: erros.append(str(e)))
    page.on("console", lambda m: m.type == "error" and erros.append(m.text))
    await page.goto(URL)
    await esperar_pronto(page)
    await foto(page, f"{OUT}/{nome}-1-brasil.png")
    r = {}
    r["estados_renderizados"] = await page.evaluate("new Set(window.__mapa.queryRenderedFeatures({layers:['estados-preenchimento']}).map(f=>f.properties.sigla)).size")

    # 1) Clique no mapa sobre o Paraná (ponto interno do rótulo)
    x, y = await ponto_tela(page, -51.6, -24.6)
    if mobile: await page.touchscreen.tap(x, y)
    else: await page.mouse.click(x, y)
    await page.wait_for_timeout(1500)
    r["hash_apos_clique"] = await page.evaluate("location.hash")
    r["titulo_painel"] = await page.locator(".painel__titulo").inner_text()
    r["zoom_estado"] = round(await page.evaluate("window.__mapa.getZoom()"), 2)
    r["centro_estado"] = await page.evaluate("window.__mapa.getCenter().toArray().map(v=>+v.toFixed(2))")
    await foto(page, f"{OUT}/{nome}-2-parana.png")

    # 2) Botão "Ver Brasil"
    await page.click(".botao-brasil")
    await page.wait_for_timeout(1500)
    r["hash_apos_voltar"] = await page.evaluate("location.hash")
    r["zoom_brasil"] = round(await page.evaluate("window.__mapa.getZoom()"), 2)

    # 3) Busca sem acento: "sao paulo" -> SP ; sigla "ba"
    await page.fill(".busca__campo", "sao paulo")
    await page.wait_for_timeout(200)
    r["sugestoes_sao_paulo"] = await page.locator(".busca__item .busca__nome").all_inner_texts()
    await page.press(".busca__campo", "Enter")
    await page.wait_for_timeout(1500)
    r["hash_busca_sp"] = await page.evaluate("location.hash")
    await page.fill(".busca__campo", "ba")
    await page.wait_for_timeout(200)
    r["sugestoes_ba"] = await page.locator(".busca__item .busca__nome").all_inner_texts()
    await page.press(".busca__campo", "Enter")
    await page.wait_for_timeout(1500)
    r["hash_busca_ba"] = await page.evaluate("location.hash")
    await foto(page, f"{OUT}/{nome}-3-bahia.png")

    # 4) Voltar do navegador
    await page.go_back(); await page.wait_for_timeout(1500)
    r["hash_voltar_navegador"] = await page.evaluate("location.hash")
    r["titulo_apos_voltar_nav"] = await page.locator(".painel__titulo").inner_text()

    # 5) Link direto #/rs
    await page.goto(URL + "#/rs"); await esperar_pronto(page); await page.wait_for_timeout(1200)
    r["link_direto_rs"] = await page.locator(".painel__titulo").inner_text()

    # 6) Zoom pelo controle
    z0 = await page.evaluate("window.__mapa.getZoom()")
    await page.click(".maplibregl-ctrl-zoom-in"); await page.wait_for_timeout(700)
    r["zoom_in_ok"] = (await page.evaluate("window.__mapa.getZoom()")) > z0

    # 7) Chip de estado no painel (Brasil)
    await page.click(".botao-brasil"); await page.wait_for_timeout(1200)
    if mobile:
        await page.click(".painel__alca"); await page.wait_for_timeout(500)
        await foto(page, f"{OUT}/{nome}-4-painel-expandido.png")
    await page.click(".chip:has-text('AM')"); await page.wait_for_timeout(1500)
    r["chip_am"] = await page.locator(".painel__titulo").inner_text()

    # 8) Sobre
    await page.click(".botao-sobre"); await page.wait_for_timeout(300)
    r["sobre_aberto"] = await page.evaluate("document.querySelector('dialog.sobre').open")
    await foto(page, f"{OUT}/{nome}-5-sobre.png")
    await page.keyboard.press("Escape")

    r["erros_console"] = [e for e in erros if "openfreemap" not in e.lower() and "Failed to fetch" not in e and "ERR_" not in e]
    r["erros_rede_mapa_base(esperado_no_sandbox)"] = len(erros) - len(r["erros_console"])
    await b.close()
    return r

async def main():
    async with async_playwright() as p:
        out = {}
        out["desktop"] = await rodar(p, "desktop", {"width": 1366, "height": 800}, False)
        out["celular"] = await rodar(p, "celular", {"width": 390, "height": 844}, True)
        print(json.dumps(out, ensure_ascii=False, indent=1))
asyncio.run(main())
