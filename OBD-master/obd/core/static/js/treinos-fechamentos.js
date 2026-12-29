/*
 * Meus Treinos — Fechamentos 121–130
 *
 * Para cada valor de 121 a 130 o jogador tem até 5 mãos (3 dardos cada) para zerar.
 * Zerou: tentativa fechada (✅). Cinco mãos sem zerar: tentativa perdida (❌) e a linha
 * volta para uma nova tentativa. Estouro (passar do que resta ou deixar 1) vale 0.
 *
 * A sessão inteira fica num objeto e é enviada ao servidor a cada mão lançada
 * (views.salvar). As sessões já gravadas chegam na página pelo json_script
 * "tr-dados-fechamentos".
 */
(() => {
  const app = document.getElementById('tr-app');
  if (!app) return;

  const VALORES = [121, 122, 123, 124, 125, 126, 127, 128, 129, 130];
  const MAX_MAOS = 5;
  // Celular/tablet: usa o teclado próprio da tela, porque o teclado numérico do iPhone
  // não tem botão de confirmar perto dos números.
  const TOQUE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const URL_SALVAR = app.dataset.salvar;
  const CSRF = app.dataset.csrf;

  const $ = (s) => app.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const nf = (o) => new Intl.NumberFormat('pt-BR', o);
  const pct = (v) => (v == null || isNaN(v) ? '—' : nf({ style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v));
  const int = (v) => (v == null ? '—' : nf({}).format(v));
  const pad = (n) => String(n).padStart(2, '0');
  const dataBR = (s) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const idDate = (id) => { const m = String(id).match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
  const idLabel = (id) => { const d = idDate(id); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : String(id); };
  const nowId = () => { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  let toastT;
  function toast(msg) { const t = $('#tr-toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600); }

  // ---------- estado ----------
  let treinos = [];
  try { treinos = JSON.parse(document.getElementById('tr-dados-fechamentos').textContent) || []; } catch (e) { treinos = []; }
  treinos.forEach((t) => { t.tentativas = t.tentativas || []; t.andamento = t.andamento || {}; t.estouros = t.estouros || {}; });
  treinos.sort((a, b) => (a.id < b.id ? -1 : 1));
  let selId = treinos.length ? treinos[treinos.length - 1].id : null;
  let pending = 0, falhou = false, chain = Promise.resolve();
  let cancArm = false, cancT;   // botão Cancelar treino (primeiro toque arma, o segundo apaga)
  let kSel = null, kBuf = '';
  const kp = $('#tr-kp');
  const kpAlvo = kp.querySelector('#tr-kp-alvo'), kpVal = kp.querySelector('#tr-kp-val');

  const latest = () => treinos[treinos.length - 1] || null;
  const isLatest = (t) => t && latest() && t.id === latest().id;
  const atual = () => treinos.find((x) => x.id === selId) || null;

  // ---------- gravação no servidor (uma de cada vez, na ordem em que aconteceram) ----------
  function save(t) {
    const body = JSON.stringify({ tipo: 'fechamentos', codigo: t.id, data: t.data, dados: { criadoEm: t.criadoEm, tentativas: t.tentativas, andamento: t.andamento, estouros: t.estouros } });
    pending++; savedLine();
    chain = chain.then(() => fetch(URL_SALVAR, {
      method: 'POST', credentials: 'same-origin', redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
      body,
    })).then((r) => {
      pending--;
      if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) { falhou = true; toast('Sua sessão expirou. Entre de novo no site para continuar salvando.'); }
      else if (!r.ok) { falhou = true; toast('Não consegui salvar agora. Lance de novo daqui a pouco.'); }
      else falhou = false;
      savedLine();
    }, () => { pending--; falhou = true; savedLine(); toast('Sem conexão. A última mão não foi salva.'); });
  }
  function savedLine() { $('#tr-salvo').textContent = pending ? 'Salvando…' : falhou ? '⚠ A última alteração não foi salva.' : 'Tudo salvo.'; }

  // ---------- regras de uma linha ----------
  function restos(valor, maos) {
    const out = []; let r = valor;
    for (let i = 0; i < MAX_MAOS; i++) { const p = maos[i]; if (p == null) { out.push(null); continue; } r -= p; out.push(r); }
    return out;
  }
  const tentDoValor = (t, v) => t.tentativas.filter((a) => a.valor === v);
  const fechouValor = (t, v) => t.tentativas.find((a) => a.valor === v && a.resultado === 'ok') || null;
  const fechados = (t) => VALORES.filter((v) => fechouValor(t, v)).length;
  function primeiraVazia(t, v) { const m = t.andamento[String(v)] || []; for (let i = 0; i < MAX_MAOS; i++) if (m[i] == null) return i; return 0; }

  function lancar(t, v, idx, raw) {
    const txt = String(raw).trim();
    let n = null;
    if (txt !== '') {
      if (!/^\d{1,3}$/.test(txt) || +txt > 180) { toast('Digite um número de 0 a 180.'); renderSheet(); return; }
      n = +txt;
    }
    const key = String(v);
    const maos = (t.andamento[key] || [null, null, null, null, null]).slice();
    const est = (t.estouros[key] || []).filter((i) => i !== idx);
    let estourou = false;
    if (n != null) {
      const antes = v - maos.slice(0, idx).reduce((s, x) => s + (x || 0), 0);
      const depois = antes - n;
      if (depois < 0 || depois === 1) { estourou = true; n = 0; est.push(idx); est.sort(); }
    }
    if (maos[idx] === n && !estourou) { if (TOQUE) focar(v, Math.min(idx + 1, MAX_MAOS - 1)); return; }
    maos[idx] = n;
    if (est.length) t.estouros[key] = est; else delete t.estouros[key];
    const r = restos(v, maos);
    const zero = r.findIndex((x) => x === 0);
    const preenchidas = maos.filter((x) => x != null).length;
    const encerra = () => { const e = t.estouros[key] || []; delete t.estouros[key]; delete t.andamento[key]; return e; };
    if (zero >= 0 && maos.slice(0, zero + 1).every((x) => x != null)) {
      const e = encerra();
      t.tentativas.push({ valor: v, maos: zero + 1, resultado: 'ok', pts: maos.slice(0, zero + 1), estouros: e.filter((i) => i <= zero), em: new Date().toISOString() });
      const n2 = tentDoValor(t, v).length;
      toast(`✅ ${v} fechado em ${zero + 1} ${zero === 0 ? 'mão' : 'mãos'}` + (n2 > 1 ? ` (tentativa ${n2})` : ''));
      save(t); renderAll(); focarProximo(v);
      return;
    }
    if (preenchidas >= MAX_MAOS) {
      const e = encerra();
      t.tentativas.push({ valor: v, maos: MAX_MAOS, resultado: 'x', pts: maos.slice(), estouros: e, em: new Date().toISOString() });
      toast(`${estourou ? 'Estourou na última mão. ' : ''}❌ ${v} não fechou. Vamos de novo: tentativa ${tentDoValor(t, v).length + 1}.`);
      save(t); renderAll(); focar(v, 0);
      return;
    }
    if (preenchidas === 0) delete t.andamento[key]; else t.andamento[key] = maos;
    save(t); renderSheet();
    if (estourou) { toast(`💥 Estourou! A mão ${idx + 1} vale 0. Continue na mão ${idx + 2}.`); focar(v, idx + 1); }
    else if (n != null && idx < MAX_MAOS - 1 && (TOQUE || !document.activeElement || document.activeElement === document.body)) focar(v, idx + 1);
  }
  function focar(v, i) {
    if (TOQUE) {
      kSel = { v: +v, i: +i }; kBuf = ''; renderSheet();
      if (!kp.hidden) { const r = kp.getBoundingClientRect(); if (r.bottom > window.innerHeight - 70 || r.top < 0) kp.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      return;
    }
    const inp = app.querySelector(`input[data-v="${v}"][data-i="${i}"]`); if (inp && !inp.disabled) inp.focus();
  }
  function focarProximo(v) {
    const t = atual(); if (!t) return;
    const prox = VALORES.find((x) => x > v && !fechouValor(t, x)) ?? VALORES.find((x) => !fechouValor(t, x));
    if (prox != null) focar(prox, primeiraVazia(t, prox));
  }

  // ---------- tela: treino ----------
  function renderSelect() {
    const s = $('#tr-sel');
    if (!treinos.length) { s.replaceChildren(new Option('Nenhum treino ainda', '')); return; }
    s.replaceChildren(...[...treinos].reverse().map((t) => new Option(`${idLabel(t.id)} · Nº ${t.id} · ${fechados(t)}/10`, t.id)));
    s.value = selId;
  }
  function renderSheet() {
    const t = atual();
    const sheet = $('#tr-sheet');
    const editavel = !!(t && isLatest(t));
    if (!t) {
      $('#tr-titulo').textContent = 'Nenhum treino';
      $('#tr-meta').textContent = 'Toque em Novo treino para começar.';
      $('#tr-chip').textContent = '—'; $('#tr-chip').className = 'tr-chip';
      kp.hidden = true;
      sheet.replaceChildren(el('div', 'tr-empty', 'Ainda não há treinos. Toque em Novo treino para começar o primeiro.'));
      $('#tr-desfazer').disabled = true;
      $('#tr-cancelar').hidden = true; cancArm = false;
      return;
    }
    const f = fechados(t);
    $('#tr-titulo').textContent = `Treino nº ${t.id}`;
    $('#tr-meta').textContent = `${idLabel(t.id)} · ${t.tentativas.length} tentativas` + (t.origem && t.origem !== 'site' ? ' · importado' : '');
    const chip = $('#tr-chip');
    chip.textContent = f === 10 ? 'Concluído · 10/10' : `${isLatest(t) ? 'Em andamento' : 'Incompleto'} · ${f}/10`;
    chip.className = 'tr-chip ' + (f === 10 ? 'tr-ok' : 'tr-run');
    $('#tr-ajuda').hidden = !editavel;
    $('#tr-desfazer').disabled = !(editavel && t.tentativas.length);
    if (!editavel) desfazerArmado = false;
    $('#tr-desfazer').textContent = desfazerArmado ? 'Toque de novo para desfazer' : 'Desfazer última tentativa';
    // Cancelar só vale para o treino em andamento: o mais recente, ainda sem os 10 fechados.
    const cancelavel = editavel && f < 10;
    if (!cancelavel) cancArm = false;
    const bc = $('#tr-cancelar');
    bc.hidden = !cancelavel;
    bc.textContent = cancArm ? 'Toque de novo para cancelar' : 'Cancelar treino';
    bc.classList.toggle('tr-cancelar-armado', cancArm);

    const proxV = VALORES.find((v) => !fechouValor(t, v));
    if (TOQUE) {
      const livre = (v, i) => { if (fechouValor(t, v)) return false; const m = t.andamento[String(v)] || []; return i === 0 || m[i - 1] != null || m[i] != null; };
      if (!editavel) kSel = null;
      else if (!kSel || !livre(kSel.v, kSel.i)) { kSel = proxV != null ? { v: proxV, i: primeiraVazia(t, proxV) } : null; kBuf = ''; }
    }
    const ativo = document.activeElement;
    const keepFocus = !TOQUE && ativo && ativo.dataset && ativo.dataset.v ? { v: ativo.dataset.v, i: ativo.dataset.i } : null;

    const rows = VALORES.map((v) => {
      const ok = fechouValor(t, v);
      const tent = tentDoValor(t, v).length;
      const row = el('div', 'tr-linha' + (ok ? ' tr-done' : '') + (editavel && v === proxV ? ' tr-next' : ''));
      const alvo = el('div', 'tr-alvo');
      alvo.append(el('span', 'tr-n', String(v)), el('span', 'tr-t', ok ? `${tent} ${tent === 1 ? 'tentativa' : 'tentativas'}` : tent ? `tentativa ${tent + 1}` : (editavel ? 'tentativa 1' : 'sem lançamento')));
      row.appendChild(alvo);
      let maos, est;
      if (ok) { maos = ok.pts ? ok.pts.concat(Array(MAX_MAOS).fill(null)).slice(0, MAX_MAOS) : null; est = ok.estouros || []; }
      else { maos = t.andamento[String(v)] || [null, null, null, null, null]; est = t.estouros[String(v)] || []; }
      if (ok && !maos) {
        row.appendChild(el('div', 'tr-nodetail', `Fechou em ${ok.maos} ${ok.maos === 1 ? 'mão' : 'mãos'} (sem o detalhe das mãos)`));
      } else {
        const r = restos(v, maos);
        for (let i = 0; i < MAX_MAOS; i++) {
          const h = el('div', 'tr-hand');
          const rest = el('div', 'tr-rest');
          const isBust = est.includes(i);
          const bloqueado = !editavel || !!ok || (i > 0 && maos[i - 1] == null && maos[i] == null);
          let campo;
          if (TOQUE) {
            campo = document.createElement('button');
            campo.type = 'button'; campo.className = 'tr-slot';
            const sel = !!(kSel && kSel.v === v && kSel.i === i);
            if (sel) campo.classList.add('tr-sel');
            campo.textContent = sel && kBuf ? kBuf : (maos[i] == null ? '' : String(maos[i]));
            campo.addEventListener('click', () => { kSel = { v, i }; kBuf = ''; renderSheet(); });
          } else {
            campo = document.createElement('input');
            campo.type = 'text'; campo.inputMode = 'numeric'; campo.autocomplete = 'off'; campo.maxLength = 3;
            campo.dataset.v = v; campo.dataset.i = i;
            campo.value = maos[i] == null ? '' : String(maos[i]);
            campo.addEventListener('change', () => { const cur = atual(); if (cur) lancar(cur, v, i, campo.value); });
            campo.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campo.blur(); } });
          }
          campo.setAttribute('aria-label', `${v}, mão ${i + 1}`);
          campo.disabled = bloqueado;
          if (isBust) campo.classList.add('tr-bust');
          if (r[i] != null) {
            rest.append(el('span', 'tr-big', String(r[i])), el('span', 'tr-lbl', r[i] === 0 ? 'fechou' : isBust ? 'estourou' : 'resta'));
            if (r[i] === 0) rest.classList.add('tr-zero');
            if (isBust) rest.classList.add('tr-estourou');
          }
          h.append(campo, rest);
          row.appendChild(h);
        }
      }
      row.appendChild(el('div', 'tr-res', ok ? '✅' : ''));
      if (TOQUE && kSel && kSel.v === v) {
        kpAlvo.textContent = `${v} · mão ${kSel.i + 1}`;
        kpVal.textContent = kBuf || '—';
        kp.hidden = false;
        return [row, kp];
      }
      return [row];
    }).flat();
    if (!TOQUE || !kSel) kp.hidden = true;
    sheet.replaceChildren(...rows);
    if (keepFocus) focar(keepFocus.v, keepFocus.i);
  }

  // teclado próprio (celular): o número só é gravado no OK
  kp.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !kSel) return;
    const k = b.dataset.k;
    if (k === 'ok') {
      if (!kBuf) { toast('Digite os pontos da mão antes do OK.'); return; }
      const { v, i } = kSel, val = kBuf; kBuf = '';
      const cur = atual(); if (cur) lancar(cur, v, i, val);
      return;
    }
    if (k === 'del') kBuf = kBuf.slice(0, -1);
    else if (kBuf.length < 3) kBuf = (kBuf === '0' ? '' : kBuf) + k;
    kpVal.textContent = kBuf || '—';
    const s2 = app.querySelector('.tr-slot.tr-sel'); if (s2) s2.textContent = kBuf;
  });

  let desfazerArmado = false, desfazerT;
  $('#tr-desfazer').addEventListener('click', () => {
    const t = atual(); if (!t || !t.tentativas.length) return;
    if (!desfazerArmado) { desfazerArmado = true; renderSheet(); clearTimeout(desfazerT); desfazerT = setTimeout(() => { desfazerArmado = false; renderSheet(); }, 4000); return; }
    desfazerArmado = false; clearTimeout(desfazerT);
    const a = t.tentativas.pop();
    const k = String(a.valor);
    if (a.pts && a.pts.length > 1) {
      const m = a.pts.slice(0, a.pts.length - 1); while (m.length < MAX_MAOS) m.push(null); t.andamento[k] = m;
      const e = (a.estouros || []).filter((i) => i < a.pts.length - 1); if (e.length) t.estouros[k] = e; else delete t.estouros[k];
    } else { delete t.andamento[k]; delete t.estouros[k]; }
    toast(`Desfeita a última tentativa do ${a.valor}. Lance a última mão de novo.`);
    save(t); renderAll(); focar(a.valor, primeiraVazia(t, a.valor));
  });

  let novoArmado = false, novoT;
  $('#tr-novo').addEventListener('click', () => {
    const l = latest();
    if (l && fechados(l) < 10 && !novoArmado) {
      novoArmado = true; $('#tr-novo').textContent = 'O atual não terminou. Começar outro?';
      clearTimeout(novoT); novoT = setTimeout(() => { novoArmado = false; $('#tr-novo').textContent = 'Novo treino'; }, 4500);
      return;
    }
    novoArmado = false; clearTimeout(novoT); $('#tr-novo').textContent = 'Novo treino';
    const t = { id: nowId(), data: hoje(), criadoEm: new Date().toISOString(), origem: 'site', tentativas: [], andamento: {}, estouros: {} };
    if (treinos.some((x) => x.id === t.id)) return;
    treinos.push(t); selId = t.id; save(t);
    toast(`Novo treino iniciado: ${t.id}`);
    renderAll(); focar(121, 0);
  });
  // Apaga o treino do servidor, como se nunca tivesse sido começado. Vai pela mesma fila do
  // salvar, para uma mão ainda a caminho não recriar o treino depois de apagado.
  const URL_CANCELAR = app.dataset.cancelar;
  $('#tr-cancelar').addEventListener('click', () => {
    const t = atual();
    if (!t || !isLatest(t)) return;
    if (!cancArm) { cancArm = true; clearTimeout(cancT); cancT = setTimeout(() => { cancArm = false; renderSheet(); }, 4000); renderSheet(); return; }
    cancArm = false; clearTimeout(cancT);
    treinos = treinos.filter((x) => x !== t);
    selId = latest() ? latest().id : null; kSel = null; kp.hidden = true;
    pending++; savedLine();
    chain = chain.then(() => fetch(URL_CANCELAR, {
      method: 'POST', credentials: 'same-origin', redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
      body: JSON.stringify({ tipo: 'fechamentos', codigo: t.id }),
    })).then((r) => {
      pending--; savedLine();
      if (!r.ok) toast('Não consegui cancelar no servidor. Se recarregar a página, o treino pode voltar.');
    }, () => { pending--; savedLine(); toast('Sem conexão. Se recarregar a página, o treino cancelado pode voltar.'); });
    toast('Treino cancelado. Ele não conta nas suas estatísticas.');
    renderAll();
  });
  $('#tr-sel').addEventListener('change', (e) => { selId = e.target.value; kSel = null; renderAll(); });

  // ---------- tela: registro ----------
  function linhas() {
    const out = [];
    treinos.forEach((t, ti) => t.tentativas.forEach((a, ai) => out.push({ ord: ti * 1000 + ai, data: t.data, treino: t.id, valor: a.valor, maos: a.maos, resultado: a.resultado, pts: a.pts, estouros: a.estouros || [] })));
    return out;
  }
  let sortKey = 'ord', sortDir = -1;
  app.querySelectorAll('#tr-reg-tab th button').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort; if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === 'ord' ? -1 : 1; } renderRegistro();
  }));
  $('#tr-reg-busca').addEventListener('input', () => renderRegistro());
  $('#tr-reg-res').addEventListener('change', () => renderRegistro());
  function renderRegistro() {
    const all = linhas();
    const q = $('#tr-reg-busca').value.trim().toLowerCase(), rf = $('#tr-reg-res').value;
    const rows = all.filter((r) => (!rf || r.resultado === rf) && (!q || [dataBR(r.data), r.valor, r.treino].join(' ').toLowerCase().includes(q)));
    rows.sort((a, b) => { const ka = a[sortKey], kb = b[sortKey]; return (ka < kb ? -1 : ka > kb ? 1 : a.ord - b.ord) * sortDir; });
    app.querySelectorAll('#tr-reg-tab th').forEach((th) => {
      const b = th.querySelector('button[data-sort]');
      const ativo = !!b && b.dataset.sort === sortKey;
      th.setAttribute('aria-sort', ativo ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
      if (b) { let s = b.querySelector('.tr-seta'); if (!s) { s = document.createElement('span'); s.className = 'tr-seta'; s.setAttribute('aria-hidden', 'true'); b.append(s); } s.textContent = ativo ? (sortDir > 0 ? ' ▲' : ' ▼') : ''; }
    });
    $('#tr-reg-cont').textContent = all.length ? `Mostrando ${int(rows.length)} de ${int(all.length)} tentativas. Toque no título de uma coluna para ordenar.` : 'Nenhuma tentativa lançada ainda.';
    $('#tr-reg-tab tbody').replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      const pts = r.pts ? r.pts.map((p, i) => (r.estouros.includes(i) ? `${p} (estourou)` : String(p))).join(' · ') : '—';
      tr.append(el('td', '', dataBR(r.data)), el('td', '', String(r.valor)), el('td', '', String(r.maos)), el('td', 'tr-pts', pts), el('td', 'tr-c', r.resultado === 'ok' ? '✅' : '❌'), el('td', '', r.treino));
      return tr;
    }));
  }

  // ---------- estatísticas ----------
  const G = window.TreinosGraficos;
  const pct0 = (v) => nf({ style: 'percent', maximumFractionDigits: 0 }).format(v);
  const dec = (v, d = 2) => (v == null || isNaN(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
  const media = (lista, f) => (lista.length ? lista.reduce((s, x) => s + f(x), 0) / lista.length : null);
  $('#tr-st-per').addEventListener('change', () => renderStats());
  function periodo() {
    const p = $('#tr-st-per').value;
    let ts = treinos.filter((t) => t.tentativas.length);
    if (p === 't10') ts = ts.slice(-10);
    else if (+p > 0) { const d = new Date(); d.setDate(d.getDate() - +p); const lim = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; ts = ts.filter((t) => t.data >= lim); }
    return ts;
  }
  function calc(ts) {
    const tent = ts.flatMap((t) => t.tentativas);
    const ok = tent.filter((a) => a.resultado === 'ok');
    const porValor = VALORES.map((v) => {
      const a = tent.filter((x) => x.valor === v), o = a.filter((x) => x.resultado === 'ok');
      return { valor: v, tentativas: a.length, fechamentos: o.length, pct: a.length ? o.length / a.length : null, media: media(o, (x) => x.maos) };
    });
    const porTreino = ts.map((t) => { const o = t.tentativas.filter((x) => x.resultado === 'ok').length; return { id: t.id, tentativas: t.tentativas.length, fechamentos: o, taxa: t.tentativas.length ? o / t.tentativas.length : null }; });
    const dist = [1, 2, 3, 4, 5].map((m) => ({ maos: m, n: ok.filter((x) => x.maos === m).length }));
    return { tent, ok, porValor, porTreino, dist, taxa: tent.length ? ok.length / tent.length : null, media: media(ok, (x) => x.maos), desde: ts.length ? ts[0].data : null };
  }
  function renderStats() {
    const ts = periodo(), c = calc(ts), ger = calc(treinos.filter((t) => t.tentativas.length));
    const p = $('#tr-st-per').value;
    $('#fs-taxa').textContent = pct(c.taxa);
    const s = $('#fs-taxa-s');
    if (p !== '0' && c.taxa != null && ger.taxa != null) {
      const dif = c.taxa - ger.taxa;
      s.textContent = `${dif >= 0 ? '+' : '−'}${dec(Math.abs(dif) * 100, 1)} p.p. vs. geral`;
      s.style.color = dif >= 0 ? 'var(--tr-green)' : 'var(--tr-red)';
    } else { s.textContent = ''; s.style.color = ''; }
    $('#fs-tent').textContent = int(c.tent.length);
    $('#fs-fech').textContent = int(c.ok.length);
    $('#fs-trei').textContent = int(ts.length);
    $('#fs-maos').textContent = dec(c.media);
    $('#fs-desde').textContent = c.desde ? dataBR(c.desde) : '—';
    const val = c.porValor.filter((d) => d.tentativas);
    const top3 = [...val].sort((a, b) => a.pct - b.pct || a.valor - b.valor).slice(0, 3).map((d) => d.valor);
    $('#fs-top3').textContent = top3.length ? ` (${top3.join(', ')})` : '';
    if (!G) return;
    const msg = 'Sem tentativas neste período.';
    G.barras($('#fs-g-pct'), val, { x: 'valor', y: 'pct', yMax: 1, fmtY: pct0, ref: c.taxa, vazio: msg, cor: (d) => (top3.includes(d.valor) ? 'var(--tr-red)' : 'var(--tr-green)'), titulo: (d) => `Valor ${d.valor}`, linhas: (d) => [`Fechamento: ${pct(d.pct)}`, `${d.fechamentos} de ${d.tentativas} tentativas`] });
    G.linha($('#fs-g-evol'), c.porTreino.filter((d) => d.taxa != null).map((d) => ({ ...d, t: idDate(d.id), v: d.taxa })), { dominio: [0, 1], fmtY: pct0, vazio: msg, titulo: (d) => idLabel(d.id), linhas: (d) => [`Taxa: ${pct(d.v)} (${d.fechamentos} de ${d.tentativas})`, `Média dos últimos 5: ${pct(d.mm)}`] });
    G.barras($('#fs-g-maos'), val.filter((d) => d.media != null), { x: 'valor', y: 'media', yMax: 5, fmtY: (v) => dec(v, 0), vazio: msg, titulo: (d) => `Valor ${d.valor}`, linhas: (d) => [`Média: ${dec(d.media)} mãos`] });
    G.barras($('#fs-g-tent'), c.porTreino, { x: 'id', y: 'tentativas', fmtY: int, vazio: msg, larguraRotulo: 52, fmtX: (id) => { const d = idDate(id); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}` : id; }, titulo: (d) => idLabel(d.id), linhas: (d) => [`${d.tentativas} tentativas`, `${d.fechamentos} fechamentos`] });
    const tot = c.dist.reduce((a, d) => a + d.n, 0) || 1;
    G.barras($('#fs-g-dist'), c.ok.length ? c.dist : [], { x: 'maos', y: 'n', fmtY: int, vazio: msg, fmtX: (m) => `${m} ${m === 1 ? 'mão' : 'mãos'}`, titulo: (d) => `${d.maos} ${d.maos === 1 ? 'mão' : 'mãos'}`, linhas: (d) => [`${int(d.n)} fechamentos (${pct(d.n / tot)})`] });
    $('#fs-tab tbody').replaceChildren(...[...val].sort((a, b) => b.pct - a.pct || a.valor - b.valor).map((d) => {
      const tr = document.createElement('tr');
      tr.append(el('td', '', String(d.valor)), el('td', '', int(d.tentativas)), el('td', '', int(d.fechamentos)), el('td', '', pct(d.pct)), el('td', '', dec(d.media)));
      return tr;
    }));
  }

  // ---------- resumo do topo ----------
  function renderLede() {
    const ts = treinos.filter((t) => t.tentativas.length);
    const lede = $('#tr-lede');
    if (!ts.length) { lede.textContent = 'Nenhum treino lançado ainda. Toque em Novo treino para começar.'; return; }
    const taxa = (lista) => { const a = lista.flatMap((t) => t.tentativas); return a.length ? a.filter((x) => x.resultado === 'ok').length / a.length : null; };
    const g = taxa(ts), u = taxa(ts.slice(-5));
    const b = (t) => el('b', '', t);
    lede.replaceChildren('Nos últimos 5 treinos você fechou ', b(pct(u)), ' das tentativas, ', u >= g ? 'acima' : 'abaixo', ' da sua média geral de ', b(pct(g)), '.');
  }

  // ---------- abas ----------
  let aba = 'treino';
  app.querySelectorAll('.tr-tab').forEach((b) => b.addEventListener('click', () => { aba = b.dataset.tab; renderAll(); }));
  function renderAll() {
    app.querySelectorAll('.tr-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === aba)));
    $('#tr-treino').hidden = aba !== 'treino';
    $('#tr-registro').hidden = aba !== 'registro';
    $('#tr-estat').hidden = aba !== 'estatisticas';
    renderLede();
    if (aba === 'treino') { renderSelect(); renderSheet(); }
    if (aba === 'registro') renderRegistro();
    if (aba === 'estatisticas') renderStats();
  }
  // A vitrine de Meus Treinos lê daqui as sessões atuais, inclusive as feitas nesta visita.
  (window.treinosSessoes = window.treinosSessoes || {}).fechamentos = () => treinos;
  window.treinosRedesenharFechamentos = () => { if (aba === 'estatisticas' && !$('#tr-fech').hidden) renderStats(); };
  let rzT, rzW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth === rzW) return; rzW = window.innerWidth; clearTimeout(rzT); rzT = setTimeout(() => { if (aba === 'estatisticas') renderStats(); }, 200); });

  // Avisa antes de fechar a página com algo ainda sendo enviado.
  window.addEventListener('beforeunload', (e) => { if (pending) { e.preventDefault(); e.returnValue = ''; } });

  renderAll();
  savedLine();
  if (!treinos.length) $('#tr-salvo').textContent = '';
})();
