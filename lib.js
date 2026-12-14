// Lógica pura (sin DOM ni base de datos): importes, fechas, CSV/JSON y totales.

export const CATEGORIES = [
  { name: 'Comida', emoji: '🍽️' },
  { name: 'Supermercado', emoji: '🛒' },
  { name: 'Transporte', emoji: '🚗' },
  { name: 'Casa', emoji: '🏠' },
  { name: 'Suscripciones', emoji: '🔁' },
  { name: 'Ocio', emoji: '🎉' },
  { name: 'Salud', emoji: '💊' },
  { name: 'Ropa', emoji: '👕' },
  { name: 'Agencia', emoji: '💼' },
  { name: 'Otros', emoji: '📦' },
];
export const INCOME_CATEGORIES = [
  { name: 'Sueldo', emoji: '💰' },
  { name: 'Agencia', emoji: '💼' },
  { name: 'Otros ingresos', emoji: '➕' },
];
export const METHODS = ['Tarjeta', 'Efectivo', 'Bizum', 'Transferencia'];
// Ámbito de un movimiento: 'personal' (por defecto) o 'business' (la agencia).
export const scopeOf = (e) => (e.scope === 'business' ? 'business' : 'personal');
export const scopeLabel = (scope) => (scope === 'business' ? 'Agencia' : scope === 'personal' ? 'Personal' : 'Todo');
/**
 * Movimientos de lo que se está viendo: '' todos, 'personal', 'business' o 'g:<id>' (un grupo).
 * Un movimiento de un grupo cuenta también en el ámbito del grupo (Personal o Agencia).
 */
export const inScope = (expenses, view) => {
  if (!view) return expenses;
  if (view.startsWith('g:')) { const id = view.slice(2); return expenses.filter((e) => e.group === id); }
  return expenses.filter((e) => scopeOf(e) === view);
};

/** Limpia la lista de grupos { id, name, emoji, scope }: un viaje, un proyecto... dentro de Personal o Agencia. */
export function normalizeGroups(raw) {
  const out = [];
  const seen = new Set();
  for (const g of Array.isArray(raw) ? raw : []) {
    const name = String((g && g.name) || '').trim().slice(0, 24);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({
      id: String(g.id || crypto.randomUUID()), name, scope: scopeOf(g),
      emoji: [...String(g.emoji || '').trim()].slice(0, 4).join('') || '📁',
    });
  }
  return out;
}

// ---------- Categorías (editables) ----------
// Fiado (dinero que prestas y te tienen que devolver) y Deudas (dinero que debes tú). Existen como gasto y como ingreso:
// Fiado + gasto = prestas; Fiado + ingreso = te lo devuelven; Deudas + ingreso = te prestan; Deudas + gasto = pagas.
// Se reconocen por "kind", así que se pueden renombrar, pero no quitar.
const DEBT_CATEGORIES = [
  { name: 'Fiado', emoji: '🤝', type: 'expense', kind: 'lent' },
  { name: 'Deudas', emoji: '💸', type: 'expense', kind: 'owed' },
  { name: 'Fiado', emoji: '🤝', type: 'income', kind: 'lent' },
  { name: 'Deudas', emoji: '💸', type: 'income', kind: 'owed' },
];
const DEFAULT_CATEGORIES = [
  ...CATEGORIES.map((c) => ({ ...c, type: 'expense' })),
  ...INCOME_CATEGORIES.map((c) => ({ ...c, type: 'income' })),
  ...DEBT_CATEGORIES,
];

/** Limpia una lista de categorías { name, emoji, type }. Garantiza al menos una de gasto y una de ingreso. */
export function normalizeCategories(raw) {
  const out = [];
  const seen = new Set();
  for (const c of Array.isArray(raw) ? raw : []) {
    const name = String((c && c.name) || '').trim().slice(0, 24);
    const type = c && c.type === 'income' ? 'income' : 'expense';
    if (!name || seen.has(type + '|' + name.toLowerCase())) continue;
    seen.add(type + '|' + name.toLowerCase());
    const cat = { name, emoji: [...String((c && c.emoji) || '').trim()].slice(0, 4).join('') || '📦', type };
    if ((c.kind === 'lent' || c.kind === 'owed') && !out.some((x) => x.type === type && x.kind === c.kind)) cat.kind = c.kind;
    out.push(cat);
  }
  for (const type of ['expense', 'income']) {
    if (!out.some((c) => c.type === type && !c.kind)) out.push(...DEFAULT_CATEGORIES.filter((c) => c.type === type && !c.kind));
  }
  // Listas guardadas antes de existir Fiado y Deudas: se añaden (o se marca la que ya se llamara así).
  for (const d of DEBT_CATEGORIES) {
    if (out.some((c) => c.type === d.type && c.kind === d.kind)) continue;
    const same = out.find((c) => c.type === d.type && !c.kind && c.name.toLowerCase() === d.name.toLowerCase());
    if (same) same.kind = d.kind; else out.push({ ...d });
  }
  return out;
}

let categories = DEFAULT_CATEGORIES;
/** Cambia la lista de categorías en uso (null o vacío vuelve a las de fábrica). */
export function setCategories(list) {
  categories = list && list.length ? normalizeCategories(list) : DEFAULT_CATEGORIES;
}
export const getCategories = () => categories;
export const categoriesFor = (type) => categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense'));
export const emojiFor = (category) => (categories.find((c) => c.name === category) || { emoji: '📦' }).emoji;
const typeOf = (e) => (e.type === 'income' ? 'income' : 'expense');
/** 'lent' (fiado), 'owed' (deuda) o null según la categoría del movimiento. */
export const debtKind = (e) => (categories.find((c) => c.name === e.category && c.type === typeOf(e)) || {}).kind || null;
/** Nombre actual de la categoría de fiado o de deudas para un tipo de movimiento. */
export const debtCategory = (kind, type) => (categories.find((c) => c.kind === kind && c.type === type) || {}).name;

/** Limpia la lista de botones rápidos: { id, amount, category, method, note, type, scope }. */
export function normalizeFavorites(raw) {
  const out = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    if (!f || !Number.isInteger(f.amount) || f.amount <= 0) continue;
    const type = f.type === 'income' ? 'income' : 'expense';
    out.push({
      id: String(f.id || crypto.randomUUID()), amount: f.amount, type, scope: scopeOf(f),
      category: String(f.category || (type === 'income' ? 'Otros ingresos' : 'Otros')).trim(),
      method: String(f.method || METHODS[0]).trim() || METHODS[0],
      note: String(f.note || '').trim().slice(0, 120),
    });
  }
  return out;
}

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
export const formatCents = (cents) => eur.format(cents / 100);

/** "2,50", "2.50", "1.234,56", "3 €" -> céntimos (entero). Devuelve null si no es un importe válido > 0. */
export function parseAmount(text) {
  let s = String(text ?? '').replace(/[\s€]/g, '');
  if (!s) return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma > -1 && dot > -1) {
    // El último separador es el decimal; el otro es de miles.
    s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (comma > -1) {
    s = s.replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const cents = Math.round(parseFloat(s) * 100);
  return cents > 0 ? cents : null;
}

/** Céntimos -> "12,50" (para formularios y CSV). */
export const centsToInput = (cents) => (cents / 100).toFixed(2).replace('.', ',');

export function todayISO(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const isISODate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
}
export function dayLabel(iso, withYear = false) {
  const [y, m, d] = iso.split('-').map(Number);
  const opts = { weekday: 'long', day: 'numeric', month: 'short' };
  if (withYear) opts.year = 'numeric';
  return new Date(y, m - 1, d).toLocaleDateString('es-ES', opts);
}
export function shortMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
}

/** Resumen de un mes: movimientos ordenados, total de gastos, ingresos, balance y gastos por categoría. */
export function summarize(expenses, ym) {
  const items = expenses
    .filter((e) => e.date.startsWith(ym))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  let total = 0, income = 0;
  const map = new Map();
  for (const e of items) {
    if (e.type === 'income') { income += e.amount; continue; }
    total += e.amount;
    map.set(e.category, (map.get(e.category) || 0) + e.amount);
  }
  const byCategory = [...map].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  return { items, total, income, balance: income - total, byCategory };
}

/** Nivel de un presupuesto: 'over' desde el 100 %, 'warn' desde el 80 %, 'ok' por debajo. */
export const budgetLevel = (spent, budget) => (!budget ? null : spent >= budget ? 'over' : spent * 100 >= budget * 80 ? 'warn' : 'ok');

/** Filas para pintar el desglose: categorías con gasto más las que tienen presupuesto aunque no tengan gasto. */
export function budgetRows(byCategory, budgets = {}) {
  const rows = byCategory.map((r) => ({ ...r }));
  for (const category of Object.keys(budgets)) {
    if (budgets[category] > 0 && !rows.some((r) => r.category === category)) rows.push({ category, amount: 0 });
  }
  return rows.map((r) => {
    const budget = budgets[r.category] > 0 ? budgets[r.category] : null;
    return { ...r, budget, pct: budget ? Math.round((r.amount / budget) * 100) : null, level: budgetLevel(r.amount, budget) };
  });
}

/** Limpia un mapa de presupuestos { categoría: céntimos }. */
export function normalizeBudgets(raw) {
  const out = {};
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) if (Number.isInteger(v) && v > 0) out[String(k)] = v;
  }
  return out;
}

// ---------- Etiquetas, búsqueda y series para gráficos ----------
/** Etiquetas de una nota: las palabras que empiezan por #. "cena #Viaje #lisboa" -> ['viaje', 'lisboa'] */
export function tagsOf(note) {
  const found = String(note || '').match(/#[\p{L}\p{N}_-]+/gu) || [];
  return [...new Set(found.map((t) => t.slice(1).toLowerCase()))];
}

const fold = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Filtra movimientos. Todos los criterios son opcionales:
 * { query, category, method, tag, ym }. La búsqueda ignora mayúsculas y acentos
 * y mira nota, categoría, método e importe ("12,50").
 */
export function filterExpenses(expenses, { query = '', category = '', method = '', tag = '', ym = '' } = {}) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return expenses.filter((e) => {
    if (ym && !e.date.startsWith(ym)) return false;
    if (category && e.category !== category) return false;
    if (method && e.method !== method) return false;
    if (tag && !tagsOf(e.note).includes(tag)) return false;
    if (!words.length) return true;
    const haystack = fold(`${e.note} ${e.category} ${e.method} ${centsToInput(e.amount)}`);
    return words.every((w) => haystack.includes(w));
  });
}

export const sortNewestFirst = (list) =>
  [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));

/** Gastos e ingresos de los últimos n meses hasta endYm (incluido). Con categoría, solo gastos de esa categoría. */
export function monthlySeries(expenses, endYm, n = 6, category = '') {
  const months = [];
  for (let i = n - 1; i >= 0; i--) months.push({ ym: shiftMonth(endYm, -i), expense: 0, income: 0 });
  const byYm = new Map(months.map((m) => [m.ym, m]));
  for (const e of expenses) {
    const m = byYm.get(e.date.slice(0, 7));
    if (!m) continue;
    if (e.type === 'income') { if (!category) m.income += e.amount; }
    else if (!category || e.category === category) m.expense += e.amount;
  }
  return months;
}

/** Tope "redondo" para el eje: 1, 2 o 5 por una potencia de 10 (en céntimos). */
export function niceMax(cents) {
  if (cents <= 1000) return 1000; // como mínimo, un eje de 10 €
  const pow = 10 ** Math.floor(Math.log10(cents));
  const lead = cents / pow;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * pow;
}

// ---------- Fiado y deudas ----------
/**
 * Saldo con cada persona a partir de los movimientos de Fiado y Deudas.
 * Dinero que sale hacia alguien (le prestas o le pagas) suma; dinero que entra (te devuelve o te presta) resta.
 * Saldo > 0: te debe. Saldo < 0: le debes. Devuelve { people: [{ person, balance, count }], theyOwe, iOwe }.
 */
export function debtBalances(expenses) {
  const map = new Map();
  for (const e of expenses) {
    if (!debtKind(e)) continue;
    const person = String(e.person || '').trim() || 'Sin nombre';
    const key = fold(person);
    if (!map.has(key)) map.set(key, { key, person, balance: 0, count: 0 });
    const row = map.get(key);
    row.balance += e.type === 'income' ? -e.amount : e.amount;
    row.count++;
  }
  const people = [...map.values()].filter((p) => p.balance !== 0)
    .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance) || a.person.localeCompare(b.person, 'es'));
  return {
    people,
    theyOwe: people.reduce((s, p) => s + Math.max(p.balance, 0), 0),
    iOwe: people.reduce((s, p) => s + Math.max(-p.balance, 0), 0),
  };
}
/** Clave de persona en Fiado y Deudas (sin mayúsculas ni tildes; sin nombre = «Sin nombre»). Es la misma que usa debtBalances. */
export const debtKey = (e) => fold(String(e.person || '').trim() || 'Sin nombre');
/** Movimientos de Fiado y Deudas de una persona, del más nuevo al más viejo. */
export const debtMovesOf = (expenses, key) => expenses.filter((e) => debtKind(e) && debtKey(e) === key)
  .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
/**
 * Movimiento que cambia el saldo con una persona. balance > 0: te debe; balance < 0: le debes.
 * change es lo que se suma al saldo, en céntimos: +X = te debe X más (o le debes X menos); −X = al revés.
 * Si ya había saldo, se queda en su categoría (Fiado si te debe, Deudas si le debes); si era 0, manda el signo del cambio.
 * Devuelve null si no hay cambio.
 */
export function debtMove(balance, change) {
  if (!Number.isInteger(change) || change === 0) return null;
  const kind = (balance || change) > 0 ? 'lent' : 'owed';
  const type = change > 0 ? 'expense' : 'income';
  return { kind, type, amount: Math.abs(change), category: debtCategory(kind, type) };
}
/** Nombres de persona ya usados en Fiado y Deudas (para sugerirlos al escribir). */
export const debtPeople = (expenses) => [...new Map(expenses.filter((e) => e.person).map((e) => [fold(e.person), e.person])).values()]
  .sort((a, b) => a.localeCompare(b, 'es'));

// ---------- Movimientos automáticos (Atajos de iPhone, Apple Pay) y reglas de comercio ----------
// Un movimiento automático llega con auto = 'pending'. La app le pone categoría con las reglas y lo deja en
// 'rule' (una regla ha acertado) o 'review' (ninguna regla: queda en «Otros» para que lo revises).
const DEFAULT_RULES = [
  ['mercadona', 'Supermercado'], ['carrefour', 'Supermercado'], ['lidl', 'Supermercado'], ['aldi', 'Supermercado'],
  ['alcampo', 'Supermercado'], ['consum', 'Supermercado'], ['eroski', 'Supermercado'], ['supermercado', 'Supermercado'],
  ['repsol', 'Transporte'], ['cepsa', 'Transporte'], ['moeve', 'Transporte'], ['shell', 'Transporte'], ['gasolinera', 'Transporte'],
  ['uber', 'Transporte'], ['cabify', 'Transporte'], ['bolt', 'Transporte'], ['renfe', 'Transporte'], ['parking', 'Transporte'], ['taxi', 'Transporte'],
  ['netflix', 'Suscripciones'], ['spotify', 'Suscripciones'], ['hbo', 'Suscripciones'], ['disney', 'Suscripciones'], ['apple.com', 'Suscripciones'],
  ['farmacia', 'Salud'], ['dentista', 'Salud'], ['clinica', 'Salud'],
  ['zara', 'Ropa'], ['pull&bear', 'Ropa'], ['bershka', 'Ropa'], ['primark', 'Ropa'], ['h&m', 'Ropa'],
  ['mcdonald', 'Comida'], ['burger', 'Comida'], ['kfc', 'Comida'], ['glovo', 'Comida'], ['just eat', 'Comida'], ['restaurante', 'Comida'],
  ['cafe', 'Comida'], ['bar ', 'Comida'], ['pizz', 'Comida'], ['kebab', 'Comida'],
  ['cine', 'Ocio'], ['ikea', 'Casa'], ['leroy', 'Casa'],
].map(([match, category]) => ({ match, category }));

/** Limpia la lista de reglas { match, category }: «si el comercio contiene match, va a category». */
export function normalizeRules(raw) {
  const out = [];
  const seen = new Set();
  for (const r of Array.isArray(raw) ? raw : []) {
    const match = fold((r && r.match) || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    const category = String((r && r.category) || '').trim();
    if (match.length < 2 || !category || seen.has(match)) continue;
    seen.add(match);
    out.push({ match, category });
  }
  return out;
}

/** Categoría de gasto para un comercio: primero tus reglas (la más larga que encaje), luego las de fábrica. '' si ninguna. */
export function categorize(text, rules = []) {
  const hay = fold(text) + ' ';
  const valid = new Set(categoriesFor('expense').filter((c) => !c.kind).map((c) => c.name));
  const pick = (list) => [...list].filter((r) => valid.has(r.category) && hay.includes(r.match)).sort((a, b) => b.match.length - a.match.length)[0];
  const hit = hay.trim() ? pick(rules) || pick(DEFAULT_RULES) : null;
  return hit ? hit.category : '';
}

/** Si el movimiento está pendiente de categorizar, devuelve la versión ya categorizada; si no, null. */
export function applyAuto(expense, rules = [], now = new Date().toISOString()) {
  if (expense.auto !== 'pending' || expense.deleted) return null;
  const given = categoriesFor(expense.type).some((c) => c.name === expense.category) && !['Otros', 'Otros ingresos'].includes(expense.category);
  const category = given || expense.type === 'income' ? '' : categorize(expense.merchant || expense.note, rules);
  // La fecha de cambio tiene que ser posterior a la de la fila que llegó (aunque el reloj del servidor vaya adelantado),
  // o la versión sin categorizar volvería a ganar al sincronizar.
  const updatedAt = new Date(Math.max(Date.parse(now) || 0, (Date.parse(expense.updatedAt) || 0) + 1)).toISOString();
  return { ...expense, category: category || expense.category, auto: given || category ? 'rule' : 'review', updatedAt };
}

/**
 * Alta rápida por dirección web: ?importe=12,50&comercio=Mercadona (opcionales: categoria, metodo, nota, tipo=ingreso).
 * Devuelve los datos del movimiento (pendiente de categorizar) o null si la dirección no trae importe.
 */
export function quickFromParams(params, today = todayISO()) {
  const get = (...names) => { for (const n of names) { const v = params.get(n); if (v && v.trim()) return v.trim(); } return ''; };
  const amount = get('importe', 'amount');
  if (!amount) return null;
  const merchant = get('comercio', 'merchant').slice(0, 60);
  return {
    amount, date: today, type: /^(ingreso|income)$/i.test(get('tipo', 'type')) ? 'income' : 'expense',
    category: get('categoria', 'category'), method: get('metodo', 'method'), note: get('nota', 'note') || merchant,
    merchant: merchant || undefined, auto: 'pending',
  };
}

// ---------- Objetivos de ahorro ----------
/** Limpia la lista de objetivos { id, name, emoji, target, saved, deadline? } (importes en céntimos). */
export function normalizeGoals(raw) {
  const out = [];
  for (const g of Array.isArray(raw) ? raw : []) {
    const name = String((g && g.name) || '').trim().slice(0, 40);
    if (!name || !Number.isInteger(g.target) || g.target <= 0) continue;
    const goal = {
      id: String(g.id || crypto.randomUUID()), name, target: g.target,
      saved: Number.isInteger(g.saved) && g.saved > 0 ? g.saved : 0,
      emoji: [...String(g.emoji || '').trim()].slice(0, 4).join('') || '🎯',
    };
    if (isISODate(g.deadline)) goal.deadline = g.deadline;
    out.push(goal);
  }
  return out;
}

/** Cifras de un objetivo: porcentaje, lo que falta y, si tiene fecha, cuánto apartar al mes (contando el mes en curso). */
export function goalProgress(goal, today = todayISO()) {
  const left = Math.max(goal.target - goal.saved, 0);
  const pct = Math.floor((goal.saved * 100) / goal.target);
  const done = left === 0;
  let months = null, perMonth = null, late = false;
  if (goal.deadline && !done) {
    const [y1, m1] = today.slice(0, 7).split('-').map(Number);
    const [y2, m2] = goal.deadline.slice(0, 7).split('-').map(Number);
    months = (y2 - y1) * 12 + (m2 - m1) + 1;
    if (goal.deadline < today || months < 1) late = true;
    else perMonth = Math.ceil(left / months);
  }
  return { pct, left, done, months, perMonth, late };
}

// ---------- Comparativa con el mes anterior ----------
/**
 * Gasto por categoría de un mes frente al anterior. Con uptoDay, solo cuenta del día 1 a ese día en los dos meses
 * (sirve para comparar el mes en curso de forma justa). Devuelve { prevYm, rows, total, income }.
 */
export function compareMonths(expenses, ym, uptoDay = null) {
  const prevYm = shiftMonth(ym, -1);
  const inRange = (e, month) => e.date.startsWith(month) && (!uptoDay || Number(e.date.slice(8)) <= uptoDay);
  const map = new Map();
  const total = { current: 0, previous: 0 }, income = { current: 0, previous: 0 };
  for (const e of expenses) {
    const which = inRange(e, ym) ? 'current' : inRange(e, prevYm) ? 'previous' : null;
    if (!which) continue;
    if (e.type === 'income') { income[which] += e.amount; continue; }
    total[which] += e.amount;
    if (!map.has(e.category)) map.set(e.category, { category: e.category, current: 0, previous: 0 });
    map.get(e.category)[which] += e.amount;
  }
  const withDiff = (r) => ({ ...r, diff: r.current - r.previous, pct: r.previous ? Math.round(((r.current - r.previous) * 100) / r.previous) : null });
  const rows = [...map.values()].map(withDiff)
    .sort((a, b) => Math.max(b.current, b.previous) - Math.max(a.current, a.previous) || a.category.localeCompare(b.category, 'es'));
  return { prevYm, rows, total: withDiff(total), income: withDiff(income) };
}

// ---------- Recurrentes ----------
const isYM = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** Cada cuántos meses se repite un recurrente: 1 (mensual), 3 (trimestral), 6 (semestral) o 12 (anual). */
export const EVERY = [1, 3, 6, 12];
export const everyLabel = (n) => ({ 1: 'cada mes', 3: 'cada 3 meses', 6: 'cada 6 meses', 12: 'cada año' })[n] || 'cada mes';

/** Valida un recurrente: { id, amount, category, method, note, type, day, every, lastGenerated, group? }. */
export function normalizeRecurring(raw) {
  const amount = typeof raw.amount === 'number' && Number.isInteger(raw.amount) ? raw.amount : parseAmount(raw.amount);
  if (!amount || amount <= 0) throw new Error('Importe no válido');
  const day = Number(raw.day);
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error('Día no válido');
  if (!isYM(raw.lastGenerated)) throw new Error('Mes no válido');
  const type = raw.type === 'income' ? 'income' : 'expense';
  const every = EVERY.includes(Number(raw.every)) ? Number(raw.every) : 1;
  const rec = {
    id: raw.id || crypto.randomUUID(),
    updatedAt: raw.updatedAt || new Date().toISOString(),
    amount, day, every, type, scope: scopeOf(raw), lastGenerated: raw.lastGenerated,
    category: String(raw.category || (type === 'income' ? 'Otros ingresos' : 'Otros')).trim(),
    method: String(raw.method || METHODS[0]).trim() || METHODS[0],
    note: String(raw.note || '').trim().slice(0, 120),
  };
  if (raw.group) rec.group = String(raw.group);
  return rec;
}

/** Fecha del próximo cargo de un recurrente (el mes siguiente al último generado, según su periodicidad). */
export function nextRecurringDate(rec) {
  const ym = shiftMonth(rec.lastGenerated, rec.every || 1);
  return `${ym}-${String(Math.min(rec.day, daysInMonth(ym))).padStart(2, '0')}`;
}

/** Datos de un recurrente a partir de la fecha de su próximo cargo: el día y el "último mes generado" que toca. */
export function recurringFromNextDate(date, every = 1) {
  if (!isISODate(date)) throw new Error('Fecha no válida');
  return { day: Number(date.slice(8)), lastGenerated: shiftMonth(date.slice(0, 7), -(EVERY.includes(Number(every)) ? Number(every) : 1)) };
}

const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };

/**
 * Movimientos recurrentes que tocan hasta hoy y aún no se han generado.
 * El id de cada movimiento es "<id del recurrente>-<mes>", así nunca se duplica.
 * Devuelve { expenses, recurring } con los recurrentes ya actualizados.
 */
export function dueRecurring(recurring, today = todayISO(), existingIds = new Set()) {
  const expenses = [];
  const updated = recurring.map((rec) => {
    if (rec.deleted) return rec;
    let last = rec.lastGenerated;
    for (let i = 0; i < 240; i++) {
      const ym = shiftMonth(last, rec.every || 1);
      const date = `${ym}-${String(Math.min(rec.day, daysInMonth(ym))).padStart(2, '0')}`;
      if (date > today) break;
      const id = `${rec.id}-${ym}`;
      // La fecha de alta es fija (el día que toca): así dos dispositivos generan exactamente lo mismo
      // y un borrado o una edición posterior siempre gana al sincronizar.
      const stamp = `${date}T00:00:00.000Z`;
      if (!existingIds.has(id)) {
        expenses.push(normalizeExpense({
          id, amount: rec.amount, category: rec.category, method: rec.method,
          note: rec.note, type: rec.type, scope: rec.scope, group: rec.group, date, recurringId: rec.id, createdAt: stamp, updatedAt: stamp,
        }));
      }
      last = ym;
    }
    return last === rec.lastGenerated ? rec : { ...rec, lastGenerated: last };
  });
  return { expenses, recurring: updated };
}

/** Valida y normaliza un gasto que viene de un formulario o de una importación. Lanza Error si no vale. */
export function normalizeExpense(raw) {
  const amount = typeof raw.amount === 'number' && Number.isInteger(raw.amount) ? raw.amount : parseAmount(raw.amount);
  if (!amount || amount <= 0) throw new Error('Importe no válido');
  if (!isISODate(raw.date)) throw new Error('Fecha no válida');
  const now = new Date().toISOString();
  const type = raw.type === 'income' ? 'income' : 'expense';
  const fallback = type === 'income' ? 'Otros ingresos' : 'Otros';
  const expense = {
    id: raw.id || crypto.randomUUID(),
    type,
    scope: scopeOf(raw),
    amount,
    category: String(raw.category || fallback).trim() || fallback,
    date: raw.date,
    method: String(raw.method || METHODS[0]).trim() || METHODS[0],
    note: String(raw.note || '').trim().slice(0, 120),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
  if (raw.recurringId) expense.recurringId = String(raw.recurringId);
  if (raw.group) expense.group = String(raw.group);
  const person = String(raw.person || '').trim().slice(0, 40);
  if (person) expense.person = person;
  const merchant = String(raw.merchant || '').trim().slice(0, 60);
  if (merchant) expense.merchant = merchant;
  if (['pending', 'rule', 'review'].includes(raw.auto)) expense.auto = raw.auto;
  return expense;
}

// ---------- CSV (separador ";" y coma decimal: abre bien en Excel en español) ----------
const CSV_HEAD = ['id', 'fecha', 'tipo', 'ambito', 'importe', 'categoria', 'metodo', 'nota', 'persona'];
const csvCell = (v) => (/[";\n\r,]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function toCSV(expenses) {
  const rows = expenses.map((e) => [e.id, e.date, e.type === 'income' ? 'ingreso' : 'gasto', scopeOf(e) === 'business' ? 'agencia' : 'personal', centsToInput(e.amount), e.category, e.method, e.note, e.person || ''].map((v) => csvCell(String(v))).join(';'));
  return '﻿' + [CSV_HEAD.join(';'), ...rows].join('\r\n') + '\r\n';
}

function parseCSVRows(text, sep) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/** Devuelve { expenses, errors } a partir de un CSV con cabecera (fecha e importe obligatorios). */
export function fromCSV(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const sep = firstLine.includes(';') ? ';' : ',';
  const rows = parseCSVRows(text, sep);
  if (rows.length < 1) return { expenses: [], errors: ['El archivo está vacío'] };
  const head = rows[0].map((h) => h.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  const col = (...names) => head.findIndex((h) => names.includes(h));
  const idx = {
    id: col('id'), date: col('fecha', 'date'), amount: col('importe', 'amount', 'cantidad'),
    category: col('categoria', 'category'), method: col('metodo', 'method'), note: col('nota', 'note', 'concepto'),
    type: col('tipo', 'type'), scope: col('ambito', 'scope'), person: col('persona', 'person'),
  };
  if (idx.date < 0 || idx.amount < 0) return { expenses: [], errors: ['Faltan las columnas "fecha" e "importe"'] };
  const expenses = [], errors = [];
  rows.slice(1).forEach((r, i) => {
    const get = (k) => (idx[k] >= 0 ? (r[idx[k]] || '').trim() : '');
    try {
      const type = /^(ingreso|income)$/i.test(get('type')) ? 'income' : 'expense';
      const scope = /^(agencia|business|negocio)$/i.test(get('scope')) ? 'business' : 'personal';
      expenses.push(normalizeExpense({ id: get('id'), date: get('date'), amount: get('amount'), category: get('category'), method: get('method'), note: get('note'), person: get('person'), type, scope }));
    } catch (err) { errors.push(`Fila ${i + 2}: ${err.message}`); }
  });
  return { expenses, errors };
}

// ---------- JSON (copia completa: movimientos, presupuestos, recurrentes, objetivos y ajustes) ----------
export const toJSON = (expenses, budgets = {}, recurring = [], extra = {}) =>
  JSON.stringify({
    app: 'gastos', version: 3, exportedAt: new Date().toISOString(),
    expenses: expenses.map(clean), budgets, recurring: recurring.map(clean),
    favorites: extra.favorites || [], categories: extra.categories || null, groups: extra.groups || [],
    goals: extra.goals || [], rules: extra.rules || [],
  }, null, 2);

export function fromJSON(text) {
  const empty = { expenses: [], budgets: {}, recurring: [] };
  let data;
  try { data = JSON.parse(text); } catch { return { ...empty, errors: ['El archivo no es un JSON válido'] }; }
  const list = Array.isArray(data) ? data : data && Array.isArray(data.expenses) ? data.expenses : null;
  if (!list) return { ...empty, errors: ['El JSON no contiene una lista de gastos'] };
  const expenses = [], recurring = [], errors = [];
  list.forEach((raw, i) => {
    try { expenses.push(normalizeExpense(raw || {})); } catch (err) { errors.push(`Gasto ${i + 1}: ${err.message}`); }
  });
  (Array.isArray(data.recurring) ? data.recurring : []).forEach((raw, i) => {
    try { recurring.push(normalizeRecurring(raw || {})); } catch (err) { errors.push(`Recurrente ${i + 1}: ${err.message}`); }
  });
  return {
    expenses, budgets: normalizeBudgets(data.budgets), recurring, errors,
    favorites: normalizeFavorites(data.favorites),
    categories: Array.isArray(data.categories) && data.categories.length ? normalizeCategories(data.categories) : null,
    groups: normalizeGroups(data.groups),
    goals: normalizeGoals(data.goals),
    rules: normalizeRules(data.rules),
  };
}

// ---------- Sincronización ----------
// Cada cosa sincronizable viaja como una fila { id, data, updatedAt, deleted }.
// Ids: el del movimiento tal cual, "rec:<id>" para recurrentes y "meta:<clave>" para presupuestos,
// botones rápidos (favorites), categorías, grupos, objetivos de ahorro (goals) y reglas de comercio (rules).
// Regla de conflicto: gana la versión con "updatedAt" más reciente.

/** Quita los campos internos que no deben salir del dispositivo. */
export function clean(record) {
  const { dirty, ...rest } = record;
  return rest;
}

export const isDirty = (record) => record.dirty !== false;

export function toRow(id, record) {
  return record.deleted
    ? { id, data: '{}', updatedAt: record.updatedAt, deleted: true }
    : { id, data: JSON.stringify(clean(record)), updatedAt: record.updatedAt, deleted: false };
}

/** ¿La fila remota debe sustituir a lo que hay en local? */
export const remoteWins = (row, local) => !local || String(row.updatedAt) > String(local.updatedAt || '');

/**
 * Convierte una fila remota en el registro local que hay que guardar (o null si la fila no es válida).
 * kind: 'expense' | 'recurring' | 'budgets'.
 */
export function fromRow(row) {
  if (!row || typeof row.id !== 'string' || typeof row.updatedAt !== 'string') return null;
  const metaKey = row.id.startsWith('meta:') ? row.id.slice(5) : '';
  const kind = metaKey === 'budgets' ? 'budgets' : ['favorites', 'categories', 'groups', 'goals', 'rules'].includes(metaKey) ? 'meta'
    : metaKey ? null : row.id.startsWith('rec:') ? 'recurring' : 'expense';
  if (!kind) return null;
  if (kind === 'meta') {
    if (row.deleted) return null;
    try {
      const data = JSON.parse(row.data);
      const value = metaKey === 'favorites' ? normalizeFavorites(data.value) : metaKey === 'groups' ? normalizeGroups(data.value)
        : metaKey === 'goals' ? normalizeGoals(data.value) : metaKey === 'rules' ? normalizeRules(data.value) : normalizeCategories(data.value);
      return { kind, record: { key: metaKey, value, updatedAt: row.updatedAt, dirty: false } };
    } catch { return null; }
  }
  const localId = kind === 'recurring' ? row.id.slice(4) : row.id;
  if (row.deleted) return { kind, record: { id: localId, deleted: true, updatedAt: row.updatedAt, dirty: false } };
  let data;
  try { data = JSON.parse(row.data); } catch { return null; }
  try {
    if (kind === 'budgets') return { kind, record: { value: normalizeBudgets(data.value), updatedAt: row.updatedAt, dirty: false } };
    const record = kind === 'recurring' ? normalizeRecurring({ ...data, id: localId }) : normalizeExpense({ ...data, id: localId });
    return { kind, record: { ...record, updatedAt: row.updatedAt, dirty: false } };
  } catch { return null; }
}
