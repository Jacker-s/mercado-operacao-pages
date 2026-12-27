import { state, operatorSales } from "../core/store.js";
import { fmt, h } from "../core/utils.js";
import { accountApi } from "../core/api.js";
import { icon } from "../core/icons.js";

export function renderOperators(container, ctx) {
  if (state.currentUser.role !== "admin") {
    container.innerHTML = `<div class="card empty-state"><strong>Acesso restrito</strong>Apenas administradores podem gerenciar operadores.</div>`;
    return;
  }

  const draw = () => {
    const rows = state.operators.filter((o) => o.role !== "admin");
    container.innerHTML = `
      <div class="dash-grid" style="grid-template-columns:1fr 1.6fr;align-items:start">
        <div class="card">
          <div class="card-head">
            <div>
              <h3>Novo Operador</h3>
              <p>Crie um acesso individual para o caixa</p>
            </div>
          </div>
          <form id="op-create-form">
            <div class="field">
              <label>Nome completo *</label>
              <input id="op-name" required placeholder="Ex.: Maria Silva" />
            </div>
            <div class="field">
              <label>Usuário de acesso *</label>
              <input id="op-user" required placeholder="Ex.: maria" />
            </div>
            <div class="field">
              <label>Senha (mín. 8 caracteres) *</label>
              <input id="op-pass" type="password" minlength="8" required placeholder="••••••••" />
            </div>
            <button type="submit" class="btn primary full" id="op-submit-btn">
              ${icon("plus", 16)} Criar Operador
            </button>
          </form>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <h3>Equipe Cadastrada</h3>
              <p>${rows.length} operador(es) ativo(s) ou suspenso(s)</p>
            </div>
            <button class="btn sm" id="op-refresh-btn">${icon("refresh", 14)} Atualizar</button>
          </div>
          ${
            rows.length
              ? `<div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Operador</th>
                        <th>Vendas</th>
                        <th>Total Vendido</th>
                        <th>Status</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${rows
                        .map((o) => {
                          const own = operatorSales(o.username);
                          const total = own.reduce(
                            (s, x) => s + (Number(x.total) || 0),
                            0,
                          );
                          return `
                            <tr>
                              <td>
                                <strong>${h(o.displayName)}</strong>
                                <span class="badge-sub">@${h(o.username)}</span>
                              </td>
                              <td class="mono">${own.length}</td>
                              <td class="mono"><strong>${fmt(total)}</strong></td>
                              <td><span class="pill ${o.active ? "pill-ok" : "pill-low"}">${o.active ? "Ativo" : "Suspenso"}</span></td>
                              <td>
                                <div class="toolbar-group" style="gap:6px">
                                  <button class="btn sm" data-op-reset="${h(o.username)}">Nova senha</button>
                                  <button class="btn sm ${o.active ? "danger" : "primary"}" data-op-toggle="${h(o.username)}" data-op-active="${o.active}">
                                    ${o.active ? "Suspender" : "Ativar"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          `;
                        })
                        .join("")}
                    </tbody>
                  </table>
                </div>`
              : `<div class="empty-state"><strong>Nenhum operador cadastrado</strong>Crie o primeiro acesso ao lado.</div>`
          }
        </div>
      </div>
    `;

    container.querySelector("#op-create-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = container.querySelector("#op-submit-btn");
      btn.disabled = true;
      try {
        await accountApi("/api/operators", {
          method: "POST",
          body: JSON.stringify({
            displayName: container.querySelector("#op-name").value.trim(),
            username: container
              .querySelector("#op-user")
              .value.trim()
              .toLowerCase(),
            password: container.querySelector("#op-pass").value,
          }),
        });
        ctx.toast("Operador criado com sucesso!");
        const data = await accountApi("/api/operators");
        state.operators = data.operators || [];
        draw();
      } catch (err) {
        ctx.toast(err.message);
      } finally {
        btn.disabled = false;
      }
    });

    container.querySelector("#op-refresh-btn")?.addEventListener("click", async () => {
      try {
        const data = await accountApi("/api/operators");
        state.operators = data.operators || [];
        draw();
        ctx.toast("Lista atualizada");
      } catch (err) {
        ctx.toast(err.message);
      }
    });

    container.querySelectorAll("[data-op-toggle]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const username = btn.dataset.opToggle;
        const active = btn.dataset.opActive === "true";
        if (!confirm(`${active ? "Suspender" : "Ativar"} o acesso de ${username}?`))
          return;
        try {
          await accountApi(`/api/operators/${encodeURIComponent(username)}`, {
            method: "PATCH",
            body: JSON.stringify({ active: !active }),
          });
          const data = await accountApi("/api/operators");
          state.operators = data.operators || [];
          draw();
          ctx.toast(active ? "Operador suspenso" : "Operador ativado");
        } catch (err) {
          ctx.toast(err.message);
        }
      });
    });

    container.querySelectorAll("[data-op-reset]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const username = btn.dataset.opReset;
        const password = prompt(
          `Nova senha para ${username} (mínimo 8 caracteres):`,
        );
        if (password === null) return;
        try {
          await accountApi(`/api/operators/${encodeURIComponent(username)}`, {
            method: "PATCH",
            body: JSON.stringify({ password }),
          });
          ctx.toast("Senha atualizada com sucesso");
        } catch (err) {
          ctx.toast(err.message);
        }
      });
    });
  };

  if (!state.operators.length) {
    accountApi("/api/operators")
      .then((d) => {
        state.operators = d.operators || [];
        draw();
      })
      .catch(() => draw());
  } else {
    draw();
  }
}
