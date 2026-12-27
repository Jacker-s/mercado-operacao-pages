import { state, productStock, customerDebt } from "../core/store.js";
import { downloadCSV, localDateKey } from "../core/utils.js";
import { icon } from "../core/icons.js";

export function renderReports(container, ctx) {
  const reports = [
    {
      id: "sales",
      title: "Relatório de Vendas",
      desc: "Todas as vendas com data, operador, itens, forma de pagamento e valor total.",
      count: `${state.sales.length} registro(s)`,
      run: () => {
        downloadCSV(`vendas-${localDateKey()}.csv`, [
          ["ID", "Data", "Operador", "Pagamento", "Cliente", "Total"],
          ...state.sales.map((s) => [
            s.id,
            new Date(s.date).toLocaleString("pt-BR"),
            s.operatorName || s.operatorUsername || "Admin",
            s.payment || "",
            s.customerName || "Consumidor",
            s.total,
          ]),
        ]);
      },
    },
    {
      id: "products",
      title: "Produtos & Estoque",
      desc: "Catálogo completo com SKU, categoria, custo, preço de venda e saldo atual.",
      count: `${state.products.length} item(ns)`,
      run: () => {
        downloadCSV(`produtos-estoque-${localDateKey()}.csv`, [
          ["SKU", "Produto", "Categoria", "Custo", "Venda", "Estoque", "Mínimo"],
          ...state.products.map((p) => [
            p.sku,
            p.name,
            p.cat || "",
            p.cost || 0,
            p.price || 0,
            productStock(p),
            p.min || 0,
          ]),
        ]);
      },
    },
    {
      id: "customers",
      title: "Clientes & Fiado",
      desc: "Lista de clientes com CPF, telefone e saldo devedor atualizado.",
      count: `${state.customers.length} cliente(s)`,
      run: () => {
        downloadCSV(`clientes-fiado-${localDateKey()}.csv`, [
          ["Nome", "CPF", "Telefone", "Saldo Fiado"],
          ...state.customers.map((c) => [
            c.name,
            c.cpf || "",
            c.phone || "",
            customerDebt(c),
          ]),
        ]);
      },
    },
    {
      id: "purchases",
      title: "Ordens de Compra",
      desc: "Histórico de pedidos a fornecedores, status de recebimento e valores.",
      count: `${state.purchases.length} pedido(s)`,
      run: () => {
        downloadCSV(`compras-${localDateKey()}.csv`, [
          ["Número", "Fornecedor", "Data", "Status", "Total"],
          ...state.purchases.map((p) => [
            p.number || "",
            p.supplier || "",
            p.createdAt || p.date || "",
            p.status || "pending",
            p.total || 0,
          ]),
        ]);
      },
    },
    {
      id: "expenses",
      title: "Despesas Operacionais",
      desc: "Todas as despesas lançadas no financeiro com categoria e meio de pagamento.",
      count: `${state.expenses.length} despesa(s)`,
      run: () => {
        downloadCSV(`despesas-${localDateKey()}.csv`, [
          ["Data", "Descrição", "Categoria", "Pagamento", "Valor"],
          ...state.expenses.map((e) => [
            e.date || "",
            e.description || "",
            e.category || "",
            e.payment || "",
            e.amount || 0,
          ]),
        ]);
      },
    },
  ];

  container.innerHTML = `
    <div class="reports-grid">
      ${reports
        .map(
          (r) => `
        <div class="card">
          <div class="card-head">
            <div>
              <h3>${r.title}</h3>
              <p>${r.count}</p>
            </div>
            <span class="kpi-icon">${icon("reports", 18)}</span>
          </div>
          <p style="color:var(--muted);font-size:13px;margin:0 0 18px">${r.desc}</p>
          <button class="btn primary full" data-rep="${r.id}">
            ${icon("download", 16)} Baixar CSV (Excel)
          </button>
        </div>
      `,
        )
        .join("")}
    </div>
  `;

  container.querySelectorAll("[data-rep]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rep = reports.find((r) => r.id === btn.dataset.rep);
      if (rep) {
        rep.run();
        ctx.toast(`${rep.title} exportado!`);
      }
    });
  });
}
