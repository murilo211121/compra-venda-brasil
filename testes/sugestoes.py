# Teste do formulário de sugestões (envio ao Google SIMULADO). Rode "npm run dev" antes.
import asyncio, json, urllib.parse
from playwright.async_api import async_playwright
envios=[]
async def rodar(p, mobile):
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    ctx = await b.new_context(viewport={"width":390,"height":844} if mobile else {"width":1366,"height":800}, is_mobile=mobile, has_touch=mobile)
    page = await ctx.new_page()
    falhar = {"v": False}
    async def google(route):
        if falhar["v"]: return await route.abort()
        envios.append(dict(urllib.parse.parse_qsl(route.request.post_data or "")))
        await route.fulfill(status=200, body="ok")
    await page.route("https://docs.google.com/**", google)
    erros=[]; page.on("pageerror", lambda e: erros.append(str(e)))
    r={}
    await page.goto("http://localhost:5173/#/sc/4212650")
    await page.wait_for_selector(".painel__acoes .acao", timeout=30000)
    r["botoes"] = await page.locator(".painel__acoes .acao").all_inner_texts()
    # 1) Pedido sem comentário -> erro
    await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
    await page.wait_for_timeout(400)
    await page.screenshot(path=f"testes/capturas/{'celular' if mobile else 'desktop'}-6-pedido.png")
    await page.click("dialog.sugestao button[type=submit]")
    r["erro_sem_comentario"] = await page.locator(".campo__erro").first.inner_text()
    # 2) Pedido válido (espera > 3s desde abrir)
    await page.fill("dialog.sugestao textarea", "Moro no <b>Centro</b> e quero um grupo de desapegos")
    await page.fill("dialog.sugestao input[placeholder^='WhatsApp']", "41 99999-0000")
    await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    r["ok_pedido"] = await page.locator(".sugestao__ok h2").inner_text()
    await page.screenshot(path=f"testes/capturas/{'celular' if mobile else 'desktop'}-7-enviado.png")
    await page.click(".sugestao__ok .botao"); await page.wait_for_timeout(300)
    r["dialogo_fechou"] = await page.evaluate("!document.querySelector('dialog.sugestao[open]')")
    # 3) Indicação com link inválido -> erro; depois válido (com ?mode=)
    await page.click(".painel__acoes .acao--secundaria"); await page.wait_for_selector("dialog.sugestao[open]")
    r["tipo_pre_selecionado"] = await page.locator(".sugestao__tipos label.is-ativo strong").inner_text()
    await page.fill("dialog.sugestao input[type=url]", "https://wa.me/5541999")
    await page.click("dialog.sugestao button[type=submit]")
    r["erro_link"] = await page.locator(".campo__erro").first.inner_text()
    await page.fill("dialog.sugestao input[type=url]", "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv?mode=ems_copy_t")
    await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    await page.click(".sugestao__ok .botao")
    # 4) Robô: armadilha preenchida -> finge sucesso, não envia
    n = len(envios)
    await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
    await page.fill("dialog.sugestao textarea", "spam spam")
    await page.evaluate("(()=>{const i=document.querySelector('.armadilha input'); const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; s.call(i,'bot'); i.dispatchEvent(new Event('input',{bubbles:true}))})()")
    await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    r["robo_bloqueado"] = len(envios) == n
    await page.click(".sugestao__ok .botao")
    # 5) Envio rápido demais (<3s) -> não envia
    await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
    await page.fill("dialog.sugestao textarea", "rapido demais")
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    r["rapido_bloqueado"] = len(envios) == n
    await page.click(".sugestao__ok .botao")
    # 6) Falha de rede -> mensagem com plano B
    falhar["v"] = True
    await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
    await page.fill("dialog.sugestao textarea", "teste falha")
    await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_timeout(800)
    r["falha_rede"] = await page.locator("dialog.sugestao .campo__erro").last.inner_text()
    r["plano_b_href"] = (await page.locator("dialog.sugestao .campo__erro a").get_attribute("href"))[:90]
    await page.keyboard.press("Escape"); falhar["v"] = False
    # 7) Limite: 5 por hora (já houve 2 envios reais neste navegador)
    for i in range(4):
        await page.click(".painel__acoes .acao--principal"); await page.wait_for_selector("dialog.sugestao[open]")
        await page.fill("dialog.sugestao textarea", f"envio extra {i}")
        await page.wait_for_timeout(3100)
        await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_timeout(600)
        txt = await page.locator("dialog.sugestao").inner_text()
        if "várias sugestões" in txt:
            r["limite_ativado_no_envio"] = i + 3; await page.keyboard.press("Escape"); break
        await page.click(".sugestao__ok .botao")
    # 8) Denúncia de um grupo (cidade com grupo)
    await page.route("**/data/grupos.json", lambda r: r.fulfill(json={"versao":1,"atualizadoEm":"2026-11-29","grupos":[{"id":"sc-pescaria-brava-001","nome":"Vendas Pescaria","municipioIbge":4212650,"municipio":"Pescaria Brava","uf":"SC","categoria":"compra-e-venda","link":"https://chat.whatsapp.com/PpPpPpPpPpPpPpPpPpPpPp","cadastradoEm":"2026-11-29","status":"ativo","origem":"visitante"}]}))
    await page.evaluate("localStorage.clear()")
    await page.goto("http://localhost:5173/?denuncia=1#/sc/4212650"); await page.wait_for_selector(".grupo__denunciar", timeout=30000)
    await page.click(".grupo__denunciar"); await page.wait_for_selector("dialog.sugestao[open]")
    r["denuncia_titulo"] = await page.locator("dialog.sugestao h2").inner_text()
    await page.click("dialog.sugestao button[type=submit]")
    r["denuncia_sem_motivo"] = await page.locator("dialog.sugestao .campo__erro").first.inner_text()
    await page.click("dialog .motivos button:has-text('Golpe ou spam')"); await page.wait_for_timeout(3100)
    await page.click("dialog.sugestao button[type=submit]"); await page.wait_for_selector(".sugestao__ok")
    r["denuncia_ok"] = await page.locator(".sugestao__ok h2").inner_text()
    r["denuncia_enviada"] = envios[-1]
    r["erros"] = erros
    await b.close(); return r
async def main():
    async with async_playwright() as p:
        d = await rodar(p, False); c = await rodar(p, True)
        print(json.dumps({"desktop": d, "celular": c, "primeiros_envios": envios[:2]}, ensure_ascii=False, indent=1))
asyncio.run(main())
