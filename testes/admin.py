# Teste ponta a ponta do painel admin com a API do GitHub SIMULADA (nada é gravado de verdade).
# Rode "npm run dev" e depois:  python3 testes/admin.py
import asyncio, base64, json, os, sys
from playwright.async_api import async_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5173/") + "admin.html"
OUT = "testes/capturas"
CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None
TOKEN = "github_pat_" + "A1b2C3d4E5" * 4
os.makedirs(OUT, exist_ok=True)

class GitHubFalso:
    def __init__(self):
        self.base = {"versao": 1, "atualizadoEm": "2026-11-20", "grupos": [
            {"id": "pr-curitiba-001", "nome": "Compra e Venda Curitiba", "municipioIbge": 4106902, "municipio": "Curitiba", "uf": "PR",
             "categoria": "compra-e-venda", "link": "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv", "cadastradoEm": "2026-11-20", "status": "ativo"}]}
        self.sha = "sha-1"; self.commits = []; self.forcar_conflito = False; self.runs = 0; self.auth = set()
    async def tratar(self, route):
        req = route.request; self.auth.add(req.headers.get("authorization", ""))
        if "/actions/runs" in req.url:
            self.runs += 1
            st = {"status": "completed", "conclusion": "success"} if self.runs > 4 else {"status": "in_progress", "conclusion": None}
            return await route.fulfill(json={"workflow_runs": [st]})
        if req.method == "GET":
            c = base64.b64encode(json.dumps(self.base, ensure_ascii=False).encode()).decode()
            return await route.fulfill(json={"content": c, "sha": self.sha})
        if req.method == "PUT":
            corpo = json.loads(req.post_data)
            if self.forcar_conflito or corpo["sha"] != self.sha:
                self.forcar_conflito = False
                return await route.fulfill(status=409, json={"message": "conflict"})
            self.base = json.loads(base64.b64decode(corpo["content"]).decode())
            self.commits.append(corpo["message"]); self.sha = f"sha-{len(self.commits) + 1}"
            return await route.fulfill(json={"content": {"sha": self.sha}})
        await route.fulfill(status=404, json={})

async def rodar(p, nome, viewport, mobile):
    gh = GitHubFalso()
    b = await p.chromium.launch(executable_path=CHROME, args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = await b.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile)
    page = await ctx.new_page()
    await page.route("https://api.github.com/**", gh.tratar)
    erros = []
    page.on("pageerror", lambda e: erros.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "409" not in m.text and erros.append(m.text))
    page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
    r = {}
    aviso = lambda: page.locator(".adm-aviso").first.inner_text()

    # 1) Configuração no primeiro acesso
    await page.goto(URL)
    r["tela_inicial"] = await page.locator(".adm-cartao h1").inner_text()
    await page.fill("input[placeholder^='github_pat']", "senha123")
    await page.locator("input[type=password]").nth(0).fill("admin"); await page.locator("input[type=password]").nth(1).fill("admin")
    await page.click("button.botao")
    r["erro_chave_invalida"] = await page.locator(".adm-erro").inner_text()
    await page.fill("input[placeholder^='github_pat']", TOKEN)
    await page.click("button.botao"); await page.wait_for_selector(".adm-topo", timeout=15000)
    r["cofre_sem_token_em_claro"] = await page.evaluate(f"!localStorage.getItem('cvb:admin:cofre').includes('{TOKEN[:20]}')")
    await page.wait_for_selector(".adm-numeros"); await page.screenshot(path=f"{OUT}/{nome}-admin-1-inicio.png")
    r["numeros"] = await page.locator(".adm-numeros dd").all_inner_texts()

    # 2) Pesquisar cidade e adicionar grupo
    await page.fill(".adm-busca input", "capitao de campos")
    await page.click(".adm-busca__lista button >> nth=0")
    r["cidade"] = await page.locator(".painel__titulo").inner_text()
    await page.click("text=+ Adicionar grupo")
    await page.fill("dialog input >> nth=0", "Compra e Venda <b>Capitão</b>")
    await page.fill("dialog input[inputmode=url]", "https://wa.me/5586999")
    await page.click("dialog button.botao")
    r["erro_link"] = await page.locator("dialog .campo__erro").inner_text()
    await page.fill("dialog input[inputmode=url]", "chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv")
    await page.click("dialog button.botao")
    r["erro_duplicado"] = await page.locator("dialog .campo__erro").inner_text()
    await page.fill("dialog input[inputmode=url]", "https://chat.whatsapp.com/CcCcCcCcCcCcCcCcCcCcCc?mode=ems_copy_t")
    await page.select_option("dialog select", "desapegos")
    await page.fill("dialog textarea", "Grupo da cidade")
    await page.screenshot(path=f"{OUT}/{nome}-admin-2-editor.png")
    await page.click("dialog button.botao"); await page.wait_for_selector(".adm-aviso--ok")
    r["aviso_add"] = await aviso()
    novo = [g for g in gh.base["grupos"] if g["municipioIbge"] == 2202406][0]
    r["gravado_add"] = {k: novo.get(k) for k in ("id", "nome", "link", "categoria", "descricao", "uf", "status")}
    r["selo"] = await page.locator(".adm-selo").inner_text()
    await page.screenshot(path=f"{OUT}/{nome}-admin-3-cidade.png")

    # 3) Editar
    await page.click(".adm-acoes button:has-text('Editar')")
    await page.fill("dialog input >> nth=0", "Compra e Venda Capitão de Campos")
    await page.click("dialog button.botao"); await page.wait_for_timeout(500)
    r["gravado_edit"] = [g["nome"] for g in gh.base["grupos"] if g["municipioIbge"] == 2202406]
    # 4) Desativar / ativar
    await page.click(".adm-acoes button:has-text('Desativar')"); await page.wait_for_timeout(500)
    r["status_desativado"] = [g["status"] for g in gh.base["grupos"] if g["municipioIbge"] == 2202406]
    await page.click(".adm-acoes button:has-text('Ativar')"); await page.wait_for_timeout(500)
    # 5) Conflito (alguém alterou em outro lugar)
    gh.forcar_conflito = True
    await page.click(".adm-acoes button:has-text('Desativar')"); await page.wait_for_timeout(800)
    r["conflito"] = await aviso()
    # 6) Excluir
    await page.click(".adm-acoes button:has-text('Excluir')")
    await page.click(".adm-confirmar button:has-text('Excluir')"); await page.wait_for_timeout(600)
    r["apos_excluir"] = [g["nome"] for g in gh.base["grupos"]]
    r["bloqueados_apos_excluir"] = [b["link"] for b in gh.base.get("bloqueados", [])]
    # Tela de bloqueados e desbloquear
    await page.click(".adm-marca"); await page.wait_for_timeout(300)
    await page.click(".adm-sinc button"); await page.wait_for_selector("text=Links bloqueados")
    await page.click(".adm-acoes button:has-text('Desbloquear')"); await page.wait_for_timeout(600)
    r["bloqueados_apos_desbloquear"] = gh.base.get("bloqueados", [])
    r["commits"] = gh.commits
    # 7) Todos os grupos
    await page.click(".adm-marca"); await page.click("text=Ver todos os grupos")
    await page.fill(".adm-filtro", "curitiba"); r["filtro_todos"] = await page.locator(".adm-tabela strong").all_inner_texts()
    # 8) Recarregar mantém sessão
    await page.reload(); await page.wait_for_selector(".adm-topo"); r["sessao_mantida"] = True
    # 9) Sair e entrar
    await page.click(".adm-icone"); await page.click("text=Sair")
    r["tela_login"] = await page.locator(".adm-cartao h1").inner_text()
    await page.fill("input[autocomplete=username]", "admin"); await page.fill("input[type=password]", "errada")
    await page.click("button.botao"); r["senha_errada"] = await page.locator(".adm-erro").inner_text()
    await page.fill("input[type=password]", "admin"); await page.click("button.botao"); await page.wait_for_selector(".adm-topo")
    # 10) Trocar usuário e senha
    await page.click(".adm-icone"); await page.click("text=Trocar usuário e senha")
    await page.fill("dialog input >> nth=0", "murilo"); await page.fill("dialog input[type=password] >> nth=0", "SenhaForte#2026"); await page.fill("dialog input[type=password] >> nth=1", "SenhaForte#2026")
    await page.click("dialog button.botao"); await page.wait_for_timeout(1500)
    await page.click(".adm-icone"); await page.click("text=Sair")
    await page.fill("input[autocomplete=username]", "admin"); await page.fill("input[type=password]", "admin"); await page.click("button.botao")
    r["senha_antiga_recusada"] = await page.locator(".adm-erro").inner_text()
    await page.fill("input[autocomplete=username]", "murilo"); await page.fill("input[type=password]", "SenhaForte#2026"); await page.click("button.botao")
    await page.wait_for_selector(".adm-topo"); r["senha_nova_ok"] = True
    r["chave_enviada_ao_github"] = gh.auth == {f"Bearer {TOKEN}"}
    r["erros"] = erros
    await b.close(); return r

async def main():
    async with async_playwright() as p:
        out = {"desktop": await rodar(p, "desktop", {"width": 1366, "height": 800}, False),
               "celular": await rodar(p, "celular", {"width": 390, "height": 844}, True)}
        print(json.dumps(out, ensure_ascii=False, indent=1))
asyncio.run(main())
