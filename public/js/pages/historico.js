// Histórico de lançamentos: quem lançou, alterou ou apagou cada placar, com data e hora.
import { S, api } from "../ctx.js";
import { esc, seg, bindSeg, norm, toast } from "../ui.js";
import * as C from "../core.js";

const ACOES = {
  lancamento: { label: "Lançamento", cls: "ok", icon: "✅" },
  alteracao: { label: "Alteração", cls: "warn", icon: "✏️" },
  exclusao: { label: "Placar apagado", cls: "err", icon: "🗑" },
  restauracao: { label: "Importação/backup", cls: "info", icon: "♻" },
  anterior: { label: "Anterior ao histórico", cls: "muted", icon: "🕘" },
};
const FILTRO_ACAO = [["todas", "Todas"], ["lancamento", "Lançamentos"], ["alteracao", "Alterações"], ["exclusao", "Apagados"]];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mesLabel = (m) => { const [y, mo] = m.split("-"); return `${MESES[+mo - 1]} de ${y}`; };
const dataHora = (s) => { if (!s) return ["", ""]; const [d, h = ""] = s.split(" "); const [y, mo, da] = d.split("-"); return [`${da}/${mo}/${y}`, h.slice(0, 8)]; };

function placar(sc) {
  if (!sc) return "—";
  let s = `${sc.hs} x ${sc.as}`;
  if (sc.hp !== null && sc.hp !== undefined) s += ` (${sc.hp}-${sc.ap} pên.)`;
  return s;
}

export function create() {
  let el, data = null, month = C.now().slice(0, 7), loading = false;
  let fTid = "todos", fUser = "todos", fAcao = "todas", q = "";

  async function load(m = month) {
    loading = true;
    try { data = await api(`/history?m=${encodeURIComponent(m)}`); month = data.month; }
    catch (e) { toast(e.message, "err"); data = data || { months: [], since: null, month: m, entries: [] }; }
    loading = false;
    render();
  }

  /** Placares que já existiam antes do histórico começar (ex.: importados do sistema desktop). */
  function anteriores() {
    const since = data.since;
    const out = [];
    for (const m of S.db.s.matches) {
      if (!m.played || m.is_bye || !m.played_at) continue;
      if (!m.played_at.startsWith(month) || (since && m.played_at >= since)) continue;
      const t = S.db.tournament(m.tournament_id);
      out.push({
        id: "old-" + m.id, at: m.played_at.length === 16 ? m.played_at + ":00" : m.played_at, action: "anterior",
        user: m.played_by || "", user_name: m.played_by ? "" : "Sem registro", origin: m.played_by ? "" : "Importado / antes do histórico",
        tournament_id: m.tournament_id, tournament_name: t?.name || "", match_id: m.id,
        phase: (m.day ? `Dia ${m.day} · ` : "") + (m.round_name || "") + (m.group_name ? ` · Grupo ${m.group_name}` : ""),
        home: m.home_id ? S.db.teamName(m.home_id) : "", away: m.away_id ? S.db.teamName(m.away_id) : "",
        before: null, after: { hs: m.home_score, as: m.away_score, hp: m.home_pen, ap: m.away_pen },
      });
    }
    return out;
  }

  function rows() {
    const all = [...data.entries, ...anteriores()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const terms = norm(q).split(/\s+/).filter(Boolean);
    return all.filter((e) => {
      if (fTid !== "todos" && String(e.tournament_id) !== fTid) return false;
      if (fUser !== "todos" && e.user !== fUser) return false;
      if (fAcao !== "todas" && e.action !== fAcao) return false;
      if (!terms.length) return true;
      const s = norm([e.user, e.user_name, e.tournament_name, e.phase, e.home, e.away, dataHora(e.at).join(" "), ACOES[e.action]?.label].join(" "));
      return terms.every((w) => s.includes(w));
    });
  }

  function exportCsv(list) {
    const head = ["Data", "Hora", "Usuário", "Nome", "Ação", "Campeonato", "Fase", "Mandante", "Visitante", "Placar anterior", "Placar novo", "Origem"];
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = list.map((e) => { const [d, h] = dataHora(e.at); return [d, h, e.user, e.user_name, ACOES[e.action]?.label, e.tournament_name, e.phase, e.home, e.away, placar(e.before), placar(e.after), e.note || e.origin].map(cell).join(";"); });
    const blob = new Blob(["﻿" + [head.map(cell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `historico-lancamentos-${month}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function render() {
    if (!data) { el.innerHTML = `<div class="page-head"><h1>Histórico de lançamentos</h1></div><p class="muted">Carregando…</p>`; if (!loading) load(); return; }
    const oldMonths = S.db.s.matches.filter((m) => m.played && m.played_at).map((m) => m.played_at.slice(0, 7));
    const months = [...new Set([...data.months, ...oldMonths, C.now().slice(0, 7), month])].sort().reverse();
    const list = rows();
    const base = [...data.entries, ...anteriores()];
    const users = [...new Map(base.filter((e) => e.user).map((e) => [e.user, e.user_name || e.user])).entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
    const tours = S.db.tournaments();
    const cont = (a) => data.entries.filter((e) => e.action === a).length;
    const kpi = (icon, lbl, val, color) => `<div class="kpi"><div class="lbl"><span>${icon}</span>${esc(lbl)}</div><div class="val" style="color:${color}">${val}</div></div>`;
    const ultimo = data.entries.filter((e) => e.action !== "restauracao").sort((a, b) => (a.at < b.at ? 1 : -1))[0];

    el.innerHTML = `
      <div class="page-head"><div class="grow"><h1>Histórico de lançamentos</h1>
        <div class="sub">Cada placar lançado, alterado ou apagado fica registrado com data, hora e usuário. Este registro não pode ser editado.</div></div>
        <button class="btn" id="h-reload">↻ Atualizar</button><button class="btn" id="h-csv">⬇ Exportar planilha (CSV)</button></div>
      <div class="toolbar">
        <span class="muted">Mês:</span><select id="h-month" style="width:auto">${months.map((m) => `<option value="${m}" ${m === month ? "selected" : ""}>${esc(mesLabel(m))}</option>`).join("")}</select>
        <span class="muted">Campeonato:</span><select id="h-tid" style="width:auto;max-width:260px"><option value="todos">Todos</option>${tours.map((t) => `<option value="${t.id}" ${String(t.id) === fTid ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
        <span class="muted">Usuário:</span><select id="h-user" style="width:auto"><option value="todos">Todos</option>${users.map(([u, n]) => `<option value="${esc(u)}" ${u === fUser ? "selected" : ""}>${esc(n)}${n !== u ? ` (${esc(u)})` : ""}</option>`).join("")}</select>
        ${seg("h-acao", FILTRO_ACAO, fAcao)}
      </div>
      <div class="kpis">
        ${kpi("✅", "Lançamentos no mês", cont("lancamento"), "var(--accent)")}
        ${kpi("✏️", "Alterações pelo admin", cont("alteracao"), "var(--gold)")}
        ${kpi("🗑", "Placares apagados", cont("exclusao"), "var(--red)")}
        <div class="kpi"><div class="lbl"><span>🕒</span>Último registro</div><div class="val sm">${ultimo ? esc(ultimo.user_name || ultimo.user) : "-"}</div><div class="subv">${ultimo ? esc(dataHora(ultimo.at).join(" às ")) : ""}</div></div>
      </div>
      <div class="card">
        <input id="h-q" type="search" placeholder="🔎 Buscar por equipe, usuário, campeonato, fase ou data (ex.: 05/12)" value="${esc(q)}" style="margin-bottom:8px">
        <div class="muted small" style="margin-bottom:6px">${list.length} registro(s) em ${esc(mesLabel(month))}</div>
        <div class="tbl-wrap free"><table class="tbl hist"><thead><tr><th>Data</th><th>Hora</th><th>Usuário</th><th>Ação</th><th>Campeonato</th><th>Jogo</th><th class="c">Placar</th><th>Onde</th></tr></thead><tbody>
          ${list.map((e) => {
            const [d, h] = dataHora(e.at), a = ACOES[e.action] || { label: e.action, cls: "", icon: "" };
            const jogo = e.action === "restauracao" ? `<span class="muted">${esc(e.note || "")}</span>`
              : `<div class="b">${esc(e.home)} <span class="muted">x</span> ${esc(e.away)}</div><div class="muted small">${esc(e.phase)}</div>`;
            const pl = e.action === "alteracao" ? `<span class="muted strike">${esc(placar(e.before))}</span> → <b>${esc(placar(e.after))}</b>`
              : e.action === "exclusao" ? `<span class="strike">${esc(placar(e.before))}</span>`
              : e.action === "restauracao" ? "" : `<b>${esc(placar(e.after))}</b>`;
            return `<tr class="h-${a.cls}"><td class="nowrap">${esc(d)}</td><td class="nowrap">${esc(h)}</td>
              <td>${e.user ? `<div class="b">${esc(e.user_name || e.user)}</div><div class="muted small">${esc(e.user)}</div>` : `<span class="muted">${esc(e.user_name || "—")}</span>`}</td>
              <td class="nowrap"><span class="tag tag-${a.cls}">${a.icon} ${esc(a.label)}</span></td>
              <td>${esc(e.tournament_name || "—")}</td><td>${jogo}</td><td class="c nowrap">${pl}</td><td class="small muted">${esc(e.origin || "")}</td></tr>`;
          }).join("")}
        </tbody></table>${list.length ? "" : `<p class="muted" style="padding:12px">Nenhum registro${q || fTid !== "todos" || fUser !== "todos" || fAcao !== "todas" ? " com esses filtros" : " neste mês"}.</p>`}</div>
        ${data.since ? `<p class="muted small" style="margin-top:8px">Histórico ativo desde ${esc(dataHora(data.since).join(" às "))}. Placares anteriores (como os importados do sistema desktop) aparecem como “Anterior ao histórico”.</p>` : ""}
      </div>`;

    el.querySelector("#h-reload").addEventListener("click", () => load());
    el.querySelector("#h-csv").addEventListener("click", () => exportCsv(list));
    el.querySelector("#h-month").addEventListener("change", (e) => load(e.target.value));
    el.querySelector("#h-tid").addEventListener("change", (e) => { fTid = e.target.value; render(); });
    el.querySelector("#h-user").addEventListener("change", (e) => { fUser = e.target.value; render(); });
    bindSeg(el, "h-acao", (v) => { fAcao = v; render(); });
    const qi = el.querySelector("#h-q");
    qi.addEventListener("input", () => {
      q = qi.value;
      const pos = qi.selectionStart;
      render();
      const n = el.querySelector("#h-q"); n.focus(); n.setSelectionRange(pos, pos);
    });
  }

  return {
    mount(e) { el = e; data = null; render(); },
    // quando os dados mudam (alguém lançou um placar), recarrega o mês aberto
    refresh() { if (data && !loading) load(month); },
  };
}
