# Teste dos botões de compartilhar. Rode "npm run dev" e "npm run build" antes (confere as páginas geradas em dist/c).
import asyncio, json, os, re, urllib.parse
from playwright.async_api import async_playwright
URL = "http://localhost:5173/"
CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
SITE = "https://murilo211121.github.io/compra-venda-brasil/"
GRUPOS = {"versao": 1, "atualizadoEm": "2026-11-29", "grupos": [
  {"id": "pr-curitiba-001", "nome": "A", "municipioIbge": 4106902, "municipio": "Curitiba", "uf": "PR", "categoria": "compra-e-venda", "link": "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv", "cadastradoEm": "2026-11-20", "status": "ativo"},
  {"id": "pr-curitiba-002", "nome": "B", "municipioIbge": 4106902, "municipio": "Curitiba", "uf": "PR", "categoria": "compra-e-venda", "link": "https://chat.whatsapp.com/QwErTyUiOpAsDfGhJkLzXc", "cadastradoEm": "2026-11-20", "status": "ativo"}]}
CAPTURA = """window.__compartilhado = []; window.open = (u) => { window.__compartilhado.push(u); return null; };"""
CAPTURA_CEL = CAPTURA + """navigator.share = async (d) => { window.__compartilhado.push('share:' + d.text); };"""

def pagina_existe(url):
    assert url.startswith(SITE), url
    caminho = url[len(SITE):]
    return os.path.exists(os.path.join("dist", caminho, "index.html")) if caminho else True

async def ultimo(page):
    v = (await page.evaluate("window.__compartilhado"))[-1]
    texto = v[6:] if v.startswith("share:") else urllib.parse.parse_qs(urllib.parse.urlparse(v).query)["text"][0]
    link = re.search(r"https://\S+", texto).group(0)
    return {"via": "menu do celular" if v.startswith("share:") else v.split("?")[0], "texto": texto, "pagina_existe": pagina_existe(link)}

async def rodar(p, mobile):
    b = await p.chromium.launch(executable_path=CHROME, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = await b.new_context(viewport={"width": 390, "height": 844} if mobile else {"width": 1366, "height": 800}, is_mobile=mobile, has_touch=mobile)
    await ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=URL.rstrip("/"))
    await ctx.add_init_script(CAPTURA_CEL if mobile else CAPTURA)
    page = await ctx.new_page()
    await page.route("**/data/grupos.json", lambda r: r.fulfill(json=GRUPOS))
    await page.route("https://docs.google.com/**", lambda r: r.fulfill(status=200, body="ok"))
    erros = []; page.on("pageerror", lambda e: erros.append(str(e)))
    r = {}
    async def abrir(hash_):
        await page.goto(URL + hash_); await page.wait_for_selector(".compartilhar", timeout=30000); await page.wait_for_timeout(500)
    await abrir("")
    r["brasil_rotulo"] = await page.locator(".painel__acoes .acao--whats").get_attribute("aria-label")
    await page.click(".painel__acoes .acao--whats"); r["brasil"] = await ultimo(page)
    await abrir("#/ba")
    r["estado_rotulo"] = await page.locator(".painel__acoes .acao--whats").get_attribute("aria-label")
    await page.click(".painel__acoes .acao--whats"); r["estado"] = await ultimo(page)
    await abrir("#/sp"); r["estado_sp_rotulo"] = await page.locator(".painel__acoes .acao--whats").get_attribute("aria-label")
    await abrir("#/pr/4106902")
    r["cidade_com_grupos_rotulo"] = await page.locator(".painel__corpo .compartilhar__principal").inner_text()
    await page.click(".painel__corpo .compartilhar__principal"); r["cidade_com_grupos"] = await ultimo(page)
    await page.click(".painel__corpo .compartilhar__copiar"); await page.wait_for_timeout(300)
    r["copiar_botao"] = await page.locator(".painel__corpo .compartilhar__copiar").inner_text()
    r["copiar_conteudo"] = await page.evaluate("navigator.clipboard.readText()")
    await abrir("#/al/2705903")  # Olho d'Água das Flores: nome com apóstrofo e acento
    r["cidade_sem_grupos_chamada"] = await page.locator(".vazio--campanha strong").inner_text()
    if mobile:
        await page.click(".painel__alca"); await page.wait_for_timeout(500)
    r["cidade_sem_grupos_rotulo"] = await page.locator(".compartilhar--destaque .compartilhar__principal").inner_text()
    await page.click(".compartilhar--destaque .compartilhar__principal"); r["cidade_sem_grupos"] = await ultimo(page)
    # Pós-sugestão
    await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
    await page.fill("dialog.sugestao textarea", "Quero um grupo de desapegos"); await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    await page.screenshot(path=f"testes/capturas/{'celular' if mobile else 'desktop'}-8-pos-sugestao.png")
    await page.click(".sugestao__ok .compartilhar__principal"); r["pos_sugestao"] = await ultimo(page)
    await page.click(".sugestao__voltar"); await page.wait_for_timeout(300)
    await page.screenshot(path=f"testes/capturas/{'celular' if mobile else 'desktop'}-9-cidade-sem-grupos.png")
    r["erros"] = erros
    await b.close(); return r

async def main():
    async with async_playwright() as p:
        print(json.dumps({"desktop": await rodar(p, False), "celular": await rodar(p, True)}, ensure_ascii=False, indent=1))
asyncio.run(main())
