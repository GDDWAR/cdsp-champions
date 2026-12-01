// Testa a aba Histórico de lançamentos (rodar depois do e2e.mjs, no mesmo servidor).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)(process.env.PW || "playwright");
const BASE = process.env.BASE || "http://localhost:8888", OUT = process.env.OUT || "/tmp/claude-0/shots";
let fails = 0; const check = (c, m) => { console.log((c ? "  ok  " : "  FALHOU ") + m); if (!c) fails++; };
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(BASE); await p.fill("input[name=username]", "admin"); await p.fill("input[name=password]", "admin123"); await p.click("button[type=submit]"); await p.waitForSelector("#nav");
const api = (path, method = "GET", body) => p.evaluate(async ([path, method, body]) => { const r = await fetch("/api" + path, { method, headers: { "x-cdsp": "1", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => null) }; }, [path, method, body]);
// apaga um placar para gerar "exclusão"
const st = (await api("/state")).data.state;
const alvo = st.matches.find((m) => m.played && m.played_by === "admin" && m.stage !== "mata");
await api("/op", "POST", { op: "clearResult", args: { id: alvo.id } });
const h = (await api("/history")).data;
const acts = h.entries.map((e) => e.action);
check(acts.includes("lancamento") && acts.includes("alteracao") && acts.includes("exclusao"), "API registra lançamento, alteração e exclusão: " + [...new Set(acts)].join(","));
const alt = h.entries.find((e) => e.action === "alteracao");
check(alt && alt.before && alt.after && alt.user === "admin", `alteração guarda antes/depois: ${JSON.stringify(alt?.before)} → ${JSON.stringify(alt?.after)}`);
const lm = h.entries.find((e) => e.user === "mateus");
check(lm && lm.origin === "Lançamentos/Placares" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(lm.at), "lançamento do usuário com data/hora e origem: " + lm?.at);
await p.click('button[data-page="historico"]');
await p.waitForSelector(".tbl.hist tbody tr");
const n = await p.$$eval(".tbl.hist tbody tr", (r) => r.length);
check(n >= h.entries.length, `tabela mostra ${n} registros`);
await p.screenshot({ path: `${OUT}/i-historico.png` });
await p.selectOption("#h-user", "mateus"); await p.waitForTimeout(200);
const nu = await p.$$eval(".tbl.hist tbody tr", (r) => r.length);
check(nu >= 1 && nu < n, `filtro por usuário (${nu})`);
await p.selectOption("#h-user", "todos");
await p.click('[data-seg="h-acao"] [data-v="alteracao"]'); await p.waitForTimeout(200);
check((await p.$$eval(".tbl.hist tbody tr", (r) => r.length)) === h.entries.filter((e) => e.action === "alteracao").length, "filtro por ação");
await p.click('[data-seg="h-acao"] [data-v="todas"]');
await p.fill("#h-q", "mateus"); await p.waitForTimeout(200);
check((await p.$$eval(".tbl.hist tbody tr", (r) => r.length)) >= 1, "busca por texto");
const [dl] = await Promise.all([p.waitForEvent("download"), p.click("#h-csv")]);
await dl.saveAs(`${OUT}/historico.csv`);
check(dl.suggestedFilename().startsWith("historico-lancamentos-"), "exportação CSV: " + dl.suggestedFilename());
// importação do desktop: placares antigos aparecem como "anterior ao histórico"
if (process.argv[2]) {
  await p.fill("#h-q", "");
  await p.click('button[data-page="dados"]');
  await p.setInputFiles("#f-db", process.argv[2]);
  await p.waitForSelector(".modal .btn.danger"); await p.click(".modal .btn.danger");
  await p.waitForFunction(() => /importados/.test(document.querySelector("#toasts")?.textContent || ""), null, { timeout: 30000 });
  const h2 = (await api("/history")).data;
  check(h2.entries.some((e) => e.action === "restauracao"), "importação registrada no histórico");
  await p.click('button[data-page="historico"]'); await p.waitForTimeout(500);
  const months = await p.$$eval("#h-month option", (o) => o.map((x) => x.value));
  let antes = 0;
  for (const m of months) { await p.selectOption("#h-month", m); await p.waitForTimeout(400); antes += await p.$$eval(".tbl.hist tbody tr.h-muted", (r) => r.length); }
  check(antes > 0, `placares importados aparecem como "Anterior ao histórico" (${antes})`);
  await p.selectOption("#h-month", months[0]); await p.waitForTimeout(400);
}
const m = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
await m.goto(BASE); await m.fill("input[name=username]", "admin"); await m.fill("input[name=password]", "admin123"); await m.click("button[type=submit]"); await m.waitForSelector("#nav");
await m.evaluate(() => document.querySelector('button[data-page="historico"]').click()); await m.waitForSelector(".tbl.hist");
check(!(await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), "celular sem rolagem lateral da página");
await m.screenshot({ path: `${OUT}/i-historico-celular.png` });
console.log("erros:", errs.length ? errs : "nenhum"); await b.close();
console.log(fails ? `${fails} FALHA(S)` : "TUDO OK"); process.exit(fails || errs.length ? 1 : 0);
