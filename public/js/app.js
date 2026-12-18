const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(value || 0));
let transactions = [];
let editingId = null;
let expenseChart, comparisonChart, monthlyChart;

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    window.location.replace("/auth.html");
    throw new Error("Please log in.");
  }
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}

function message(id, text, error = false) {
  $(id).textContent = text;
  $(id).className = `message ${error ? "error" : "success"}`;
}

function localISODate(date = new Date()) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function currentMonth() { return localISODate().slice(0, 7); }

async function loadUser() {
  const data = await api("/api/auth/me");
  $("welcome-user").textContent = `Welcome, ${data.user.name}`;
}

async function loadTransactions() {
  const data = await api("/api/transactions");
  transactions = data.transactions;
  render();
}

function filteredTransactions() {
  const type = $("filter-type").value;
  const category = $("filter-category").value;
  const start = $("start-date").value;
  const end = $("end-date").value;
  return transactions.filter(t =>
    (type === "all" || t.type === type) &&
    (category === "all" || t.category === category) &&
    (!start || t.date >= start) &&
    (!end || t.date <= end)
  );
}

function render() {
  const list = filteredTransactions();
  const income = transactions.filter(t => t.type === "income").reduce((sum, t) => sum + Number(t.amount), 0);
  const expenses = transactions.filter(t => t.type === "expense").reduce((sum, t) => sum + Number(t.amount), 0);
  $("total-income").textContent = money(income);
  $("total-expenses").textContent = money(expenses);
  $("total-balance").textContent = money(income - expenses);

  const tbody = $("transaction-list");
  tbody.replaceChildren();
  $("no-transactions").hidden = list.length !== 0;
  list.forEach(t => {
    const tr = document.createElement("tr");
    const values = [
      new Date(`${t.date}T00:00:00`).toLocaleDateString("en-IN"),
      t.description, t.category, t.type, money(t.amount)
    ];
    values.forEach((value, index) => {
      const td = document.createElement("td");
      td.textContent = value;
      if (index === 3) td.className = t.type;
      tr.appendChild(td);
    });
    const actions = document.createElement("td");
    const edit = document.createElement("button");
    edit.className = "small-button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => startEdit(t));
    const del = document.createElement("button");
    del.className = "small-button danger";
    del.textContent = "Delete";
    del.addEventListener("click", () => deleteTransaction(t.id));
    actions.append(edit, del);
    tr.appendChild(actions);
    tbody.appendChild(tr);
  });
  renderAnalytics();
  updateBudgetSummary();
}

function renderAnalytics() {
  const expenses = transactions.filter(t => t.type === "expense");
  const incomeTotal = transactions.filter(t => t.type === "income").reduce((s, t) => s + Number(t.amount), 0);
  const expenseTotal = expenses.reduce((s, t) => s + Number(t.amount), 0);
  const categories = {};
  expenses.forEach(t => categories[t.category] = (categories[t.category] || 0) + Number(t.amount));
  const sorted = Object.entries(categories).sort((a, b) => b[1] - a[1]);
  $("highest-category").textContent = sorted.length ? sorted[0][0] : "—";
  $("total-transactions").textContent = transactions.length;
  $("average-expense").textContent = money(expenses.length ? expenseTotal / expenses.length : 0);

  if (typeof Chart === "undefined") return;
  [expenseChart, comparisonChart, monthlyChart].forEach(chart => chart && chart.destroy());
  expenseChart = new Chart($("expense-chart"), {
    type: "doughnut",
    data: { labels: sorted.map(x => x[0]), datasets: [{ data: sorted.map(x => x[1]) }] },
    options: { responsive: true, plugins: { legend: { position: "bottom" } } }
  });
  comparisonChart = new Chart($("comparison-chart"), {
    type: "bar",
    data: { labels: ["Income", "Expenses"], datasets: [{ label: "Amount (₹)", data: [incomeTotal, expenseTotal] }] },
    options: { responsive: true, scales: { y: { beginAtZero: true } } }
  });
  const monthly = {};
  transactions.forEach(t => {
    const month = t.date.slice(0, 7);
    monthly[month] ||= { income: 0, expense: 0 };
    monthly[month][t.type] += Number(t.amount);
  });
  const months = Object.keys(monthly).sort();
  monthlyChart = new Chart($("monthly-chart"), {
    type: "line",
    data: { labels: months, datasets: [
      { label: "Income", data: months.map(m => monthly[m].income), tension: 0.25 },
      { label: "Expenses", data: months.map(m => monthly[m].expense), tension: 0.25 }
    ] },
    options: { responsive: true, scales: { y: { beginAtZero: true } } }
  });
}

function startEdit(t) {
  editingId = t.id;
  $("type").value = t.type;
  $("description").value = t.description;
  $("amount").value = t.amount;
  $("category").value = t.category;
  $("date").value = t.date;
  $("form-heading").textContent = "Edit transaction";
  $("submit-button").textContent = "Save changes";
  $("cancel-edit").hidden = false;
  $("add-transaction").scrollIntoView({ behavior: "smooth" });
}

function resetTransactionForm() {
  editingId = null;
  $("transaction-form").reset();
  $("date").value = localISODate();
  $("form-heading").textContent = "Add transaction";
  $("submit-button").textContent = "Add transaction";
  $("cancel-edit").hidden = true;
}

$("transaction-form").addEventListener("submit", async event => {
  event.preventDefault();
  const body = {
    type: $("type").value,
    description: $("description").value.trim(),
    amount: $("amount").value,
    category: $("category").value,
    date: $("date").value
  };
  try {
    const editing = editingId;
    await api(editing ? `/api/transactions/${editing}` : "/api/transactions", {
      method: editing ? "PUT" : "POST",
      body: JSON.stringify(body)
    });
    message("form-message", editing ? "Transaction updated." : "Transaction added.");
    resetTransactionForm();
    await loadTransactions();
  } catch (error) { message("form-message", error.message, true); }
});

$("cancel-edit").addEventListener("click", resetTransactionForm);

async function deleteTransaction(id) {
  if (!confirm("Delete this transaction?")) return;
  try {
    await api(`/api/transactions/${id}`, { method: "DELETE" });
    await loadTransactions();
  } catch (error) { alert(error.message); }
}

["apply-filters", "filter-type", "filter-category"].forEach(id => $(id).addEventListener("click", render));
$("clear-filters").addEventListener("click", () => {
  $("filter-type").value = "all"; $("filter-category").value = "all";
  $("start-date").value = ""; $("end-date").value = ""; render();
});

$("export-csv").addEventListener("click", () => {
  const rows = [["Date", "Description", "Category", "Type", "Amount"], ...filteredTransactions().map(t => [t.date, t.description, t.category, t.type, t.amount])];
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = "expensemate-transactions.csv"; a.click();
  URL.revokeObjectURL(url);
});

async function loadBudget() {
  const month = $("budget-month").value;
  if (!month) return;
  try {
    const data = await api(`/api/budgets/${month}`);
    $("budget-limit").value = data.limit || "";
    updateBudgetSummary();
  } catch (error) { message("form-message", error.message, true); }
}

function updateBudgetSummary() {
  const month = $("budget-month").value;
  const limit = Number($("budget-limit").value || 0);
  const spent = transactions.filter(t => t.type === "expense" && t.date.startsWith(month)).reduce((s, t) => s + Number(t.amount), 0);
  const remaining = limit - spent;
  const percent = limit > 0 ? spent / limit * 100 : 0;
  $("budget-total").textContent = money(limit);
  $("budget-spent").textContent = money(spent);
  $("budget-remaining").textContent = money(remaining);
  $("budget-percentage").textContent = `${Math.round(percent)}%`;
  $("budget-progress").style.width = `${Math.min(percent, 100)}%`;
  $("budget-message").textContent = !limit ? "Set a monthly budget to track spending." : percent >= 100 ? "Budget exceeded. Review your spending." : percent >= 80 ? "You have used at least 80% of your budget." : "You're within your monthly budget.";
}

$("budget-month").addEventListener("change", loadBudget);
$("budget-limit").addEventListener("input", updateBudgetSummary);
$("save-budget").addEventListener("click", async () => {
  try {
    await api(`/api/budgets/${$("budget-month").value}`, { method: "PUT", body: JSON.stringify({ limit: $("budget-limit").value }) });
    updateBudgetSummary();
    message("form-message", "Monthly budget saved.");
  } catch (error) { message("form-message", error.message, true); }
});

$("logout-button").addEventListener("click", async () => {
  if (!confirm("Are you sure you want to log out?")) return;
  try { await api("/api/auth/logout", { method: "POST" }); window.location.replace("/auth.html"); }
  catch (error) { alert(error.message); }
});

async function init() {
  $("today-label").textContent = new Date().toLocaleDateString("en-IN", { dateStyle: "full" });
  $("date").value = localISODate();
  $("budget-month").value = currentMonth();
  await loadUser();
  await loadTransactions();
  await loadBudget();
}
init().catch(error => {
  if (error.message !== "Please log in.") console.error(error);
});
