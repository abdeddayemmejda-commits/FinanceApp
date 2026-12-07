/* =====================================================
   script.js : calculs de l'application "Annuités"
   - Rien n'est pré-rempli : les champs et le tableau
     sont vides à l'ouverture.
   - Les résultats apparaissent au clic sur « Calculer ».
   ===================================================== */
const $ = id => document.getElementById(id);
const f  = x => x.toLocaleString('fr-FR', {minimumFractionDigits: 3, maximumFractionDigits: 3});
const pc = x => (x * 100).toLocaleString('fr-FR', {maximumFractionDigits: 4}) + ' %';
// Lit un champ numérique : NaN si le champ est vide
const val = id => { const v = $(id).value.trim().replace(',', '.'); return v === '' ? NaN : +v; };

let current = null;   // lignes du dernier tableau (pour l'export CSV)
let last = null;      // dernier résultat du solveur

/* ---------- Calcul ---------- */
function parseRates(s, n, per) {
  const out = [];
  for (const seg of s.split(/;/)) {
    const m = seg.trim().replace(',', '.').match(/^(-?[\d.]+)\s*(?:[x×*]\s*(\d+))?$/i);
    if (!m) throw 'Taux illisible. Exemple : 3 ou 8x4; 9x4; 10x4 (décimales avec un point).';
    const r = +m[1] / 100, c = m[2] ? +m[2] : n;
    for (let j = 0; j < c; j++) out.push(Math.pow(1 + r, per) - 1);
  }
  while (out.length < n) out.push(out[out.length - 1]);
  return out.slice(0, n);
}

function sched(C, mode, ri, n, par) {
  const rows = [], sh = p => mode === 'geo' ? Math.pow(1 + par, p - 1) : 1, dd = p => mode === 'ari' ? (p - 1) * par : 0;
  let v = 1, A = 0, D = 0, R = C;
  for (let p = 1; p <= n; p++) { v /= 1 + ri[p - 1]; A += sh(p) * v; D += dd(p) * v; }
  const a1 = (C - D) / A;
  for (let p = 1; p <= n; p++) {
    const a = a1 * sh(p) + dd(p), I = R * ri[p - 1], m = a - I;
    rows.push({p, R, I, m, a}); R -= m;
  }
  return rows;
}

function bisect(g, lo, hi) {
  let glo = g(lo);
  for (let j = 0; j < 200; j++) {
    const mid = (lo + hi) / 2, gm = g(mid);
    if ((gm < 0) === (glo < 0)) { lo = mid; glo = gm; } else hi = mid;
  }
  return (lo + hi) / 2;
}

function compute() {
  const mode = $('mode').value, n = Math.round(val('n')), kq = $('kq').value;
  const per = isNaN(val('per')) ? 1 : val('per');
  if (!(n >= 1)) throw 'Saisissez le nombre d’annuités n (au moins 1).';
  if (!(per > 0)) throw 'Le nombre d’années entre deux versements doit être positif.';

  let par = val('par');
  if (mode !== 'anc') {
    if (isNaN(par)) throw mode === 'geo' ? 'Saisissez la majoration t des annuités.' : 'Saisissez la raison r.';
    if (mode === 'geo') par /= 100;
  }

  const searchRate = kq && $('sr').checked;
  if (!searchRate && $('rate').value.trim() === '') throw 'Saisissez le taux d’intérêt.';
  let ri = searchRate ? Array(n).fill(0) : parseRates($('rate').value, n, per);
  let C = val('cap'); const extra = [];
  const k = Math.round(val('kk')), kv = val('kv');

  if (kq) {
    if (!(k >= 1 && k <= n)) throw 'Le rang k doit être compris entre 1 et n.';
    if (isNaN(kv)) throw 'Saisissez la valeur de la donnée connue.';
    if (searchRate) {
      if (!(C > 0)) throw 'Pour chercher le taux, saisissez le capital.';
      const g = x => sched(C, mode, Array(n).fill(Math.pow(1 + x, per) - 1), n, par)[k - 1][kq] - kv;
      let lo = 1e-5, found = false;
      for (let j = 0; j < 500 && lo < 3; j++) {
        const hi = lo * 1.02;
        if (g(lo) * g(hi) <= 0) {
          const x = bisect(g, lo, hi);
          ri = Array(n).fill(Math.pow(1 + x, per) - 1);
          extra.push([pc(x), 'Taux annuel trouvé']); found = true; break;
        }
        lo = hi;
      }
      if (!found) throw 'Aucun taux ne correspond à ces données.';
    } else {
      const q0 = sched(0, mode, ri, n, par)[k - 1][kq], q1 = sched(1, mode, ri, n, par)[k - 1][kq];
      if (Math.abs(q1 - q0) < 1e-15) throw 'Cette donnée ne permet pas de retrouver le capital.';
      C = (kv - q0) / (q1 - q0);
    }
  }
  if (isNaN(C) || !(C > 0)) throw 'Saisissez un capital positif.';

  const rows = sched(C, mode, ri, n, par), a1 = rows[0].a, K = C / a1;
  const cst = ri.every(x => Math.abs(x - ri[0]) < 1e-12);
  const L = {
    anc: `Annuités constantes : C₀ = a·[1 − (1+i)⁻ⁿ] / i = ${f(K)}·a${cst ? '' : '  (taux variables : somme des valeurs actuelles)'}\nAmortissements : mₚ = (1+i)·mₚ₋₁ (taux constant)`,
    geo: `C₀ = a₁·(1+i)⁻¹·[((1+t)/(1+i))ⁿ − 1] / [((1+t)/(1+i)) − 1] = ${f(K)}·a₁\nAmortissements : mₚ₊₁ − (1+i)·mₚ = t·aₚ`,
    ari: `Annuités : aₚ = a₁ + (p−1)·r   avec r = ${f(par)}\nAmortissements : mₚ₊₁ − (1+i)·mₚ = r`
  };
  $('rel').textContent = `${L[mode]}\nPremière annuité : a₁ = ${f(a1)}\nRelation de base : Rₚ₊₁ = Rₚ − mₚ  et  aₚ = mₚ + Iₚ  (Iₚ = Rₚ·i)`;

  const x = bisect(x => rows.reduce((s, r) => s + r.a * Math.pow(1 + x, -r.p), 0) - C, -0.9, 10);
  extra.push([pc(Math.pow(1 + x, 1 / per) - 1), 'Taux effectif annuel']);

  const s = key => rows.reduce((t, r) => t + r[key], 0), aft = Math.round(val('aft'));
  const kp = [[f(C), 'Capital C₀'], [f(a1), 'Première annuité'], [f(rows[n - 1].a), 'Dernière annuité'],
              [f(s('I')), 'Total des intérêts'], [f(s('a')), 'Total payé'], ...extra];
  if (aft >= 0 && aft <= n) {
    const dn = rows.slice(0, aft).reduce((t, r) => t + r.m, 0);
    kp.push([f(dn), `Dette amortie après n°${aft}`], [f(C - dn), 'Dette non amortie']);
  }
  $('kpis').innerHTML = kp.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');

  const sel = new Set($('rows').value.split(/[ ,;]+/).map(Number).filter(Boolean));
  const shown = $('only').checked && sel.size ? rows.filter(r => sel.has(r.p)) : rows;
  $('tb').innerHTML = shown.map(r => `<tr class="${sel.has(r.p) ? 'sel' : ''}"><td>${r.p}</td><td>${f(r.R)}</td><td>${f(r.I)}</td><td>${f(r.m)}</td><td>${f(r.a)}</td></tr>`).join('');
  $('tf').innerHTML = `<tr><td>Total</td><td>${f(s('R'))}</td><td>${f(s('I'))}</td><td>${f(s('m'))}</td><td>${f(s('a'))}</td></tr>`;

  current = rows;
  $('results').classList.remove('hide');
  $('empty').classList.add('hide');
}

function run() {
  $('err').textContent = '';
  try { compute(); }
  catch (e) {
    hideResults();
    $('err').textContent = typeof e === 'string' ? e : 'Données invalides, vérifiez les champs.';
  }
}
function hideResults() {
  current = null;
  $('results').classList.add('hide');
  $('empty').classList.remove('hide');
}

/* ---------- Solveur : deux produits d'amortissements ---------- */
function solve() {
  const r = ['r1', 'r2', 'r3', 'r4', 'sn'].map(id => Math.round(val(id))), P1 = val('p1'), P2 = val('p2'), n = r[4];
  const d = r[2] + r[3] - r[0] - r[1];
  last = null;
  if (r.some(isNaN) || !(P1 > 0 && P2 > 0 && n >= 1)) { $('sol').textContent = 'Renseignez tous les champs de l’outil (rangs, produits, nombre d’annuités).'; return; }
  if (d === 0) { $('sol').textContent = 'Les deux sommes de rangs doivent être différentes.'; return; }
  const u = Math.pow(P2 / P1, 1 / d), i = u - 1, m1 = Math.sqrt(P1 / Math.pow(u, r[0] + r[1] - 2));
  const C = m1 * (Math.pow(u, n) - 1) / i, a = m1 * Math.pow(u, n);
  const ir = Math.round(i * 10000) / 100, u2 = 1 + ir / 100;
  const m1b = Math.sqrt(P1 / Math.pow(u2, r[0] + r[1] - 2)), Cb = m1b * (Math.pow(u2, n) - 1) / (u2 - 1);
  last = {rate: ir, cap: Math.ceil(Cb), n};
  $('sol').textContent = `(1+i)^${d} = P₂/P₁ = ${(P2 / P1).toFixed(4)}  →  i = ${pc(i)} ≈ ${ir} %\nm₁ = √(P₁ / (1+i)^${r[0] + r[1] - 2}) = ${f(m1)}\nAnnuité : a = m₁(1+i)ⁿ = ${f(a)}\nCapital : C₀ = m₁·[(1+i)ⁿ − 1]/i = ${f(C)}  (avec i arrondi : ${f(Cb)} → ${last.cap.toLocaleString('fr-FR')})`;
}

/* ---------- Interface ---------- */
function ui() {
  const m = $('mode').value, known = $('kq').value !== '';
  $('parw').classList.toggle('hide', m === 'anc');
  $('parl').textContent = m === 'geo' ? 'Majoration t des annuités (%)' : 'Raison r (montant)';
  document.querySelectorAll('.kn').forEach(e => e.classList.toggle('hide', !known));
}
function reset() {
  document.querySelectorAll('#loan input, #solver input').forEach(e => e.type === 'checkbox' ? e.checked = false : e.value = '');
  $('mode').value = 'anc'; $('kq').value = '';
  $('err').textContent = ''; $('sol').textContent = ''; last = null;
  ui(); hideResults();
}
function exportCsv() {
  if (!current) return;
  const num = v => v.toFixed(3).replace('.', ',');
  const lines = ['p;Rp;Ip;mp;ap', ...current.map(r => [r.p, num(r.R), num(r.I), num(r.m), num(r.a)].join(';'))];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], {type: 'text/csv;charset=utf-8'}));
  a.download = 'tableau-amortissement.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('mode').addEventListener('change', ui);
$('kq').addEventListener('change', ui);
$('go').addEventListener('click', run);
$('reset').addEventListener('click', reset);
$('csv').addEventListener('click', exportCsv);
$('print').addEventListener('click', () => window.print());
$('solve').addEventListener('click', solve);
$('push').addEventListener('click', () => {
  solve();
  if (!last) return;
  document.querySelectorAll('#loan input').forEach(e => e.type === 'checkbox' ? e.checked = false : e.value = '');
  $('mode').value = 'anc'; $('kq').value = ''; ui();
  $('rate').value = last.rate; $('n').value = last.n; $('cap').value = last.cap;
  run();
});
ui();   // au chargement : aucun calcul, tout est vide
