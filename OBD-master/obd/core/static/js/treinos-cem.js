/*
 * Meus Treinos — 100 Dardos
 *
 * Cem dardos num número só. Cada dardo é um toque num botão e vira um código:
 *   T, D, S   triplo, duplo ou simples no número escolhido (a "seção")
 *   LT, LD, L triplo, duplo ou simples no vizinho da esquerda
 *   RT, RD, R o mesmo no vizinho da direita
 *   F         fora (qualquer outro lugar), vale 0
 * Mão = 3 dardos; 100 dardos dão 33 mãos e mais 1 dardo.
 *
 * Também cuida da escolha do tipo de treino no topo da página (Fechamentos / 100 Dardos).
 * A sessão é enviada ao servidor a cada dardo (views.salvar, tipo "cem").
 */
(() => {
  const app = document.getElementById('tr-app');
  if (!app) return;

  // ---------- escolha do tipo de treino ----------
  // A página abre na vitrine de cards ("inicio"); cada card abre o bloco do seu treino. O
  // endereço ganha #fechamentos, #cem ou #relogio para a página reabrir no mesmo treino.
  // Até 27/12/2026 a página abria direto em Fechamentos, que ficava sem # no endereço.
  const TITULOS = { inicio: 'Meus Treinos', fechamentos: 'Fechamentos 121–130', cem: '100 Dardos', relogio: 'Volta ao Relógio' };
  const BLOCOS = { inicio: 'tr-inicio', fechamentos: 'tr-fech', cem: 'tr-cem', relogio: 'tr-rel' };
  function mostrarTipo(tipo, rolar) {
    if (!TITULOS[tipo]) tipo = 'inicio';
    const noInicio = tipo === 'inicio';
    app.querySelectorAll('.tr-tipo').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tipo === tipo)));
    Object.entries(BLOCOS).forEach(([t, id]) => { const b = document.getElementById(id); if (b) b.hidden = t !== tipo; });
    document.getElementById('tr-tipos').hidden = noInicio;
    document.getElementById('tr-volta').hidden = noInicio;
    document.querySelector('#tr-app .tr-eyebrow').textContent = noInicio ? 'Área do jogador' : 'Meus Treinos';
    document.getElementById('tr-h1').textContent = TITULOS[tipo];
    if (noInicio) metasDosCards();
    else if (tipo === 'cem') render();
    else if (tipo === 'relogio') { if (window.treinosRedesenharRelogio) window.treinosRedesenharRelogio(); }
    else if (window.treinosRedesenharFechamentos) window.treinosRedesenharFechamentos();
    try { history.replaceState(null, '', noInicio ? location.pathname + location.search : '#' + tipo); } catch (e) { /* sem histórico, tudo bem */ }
    if (rolar) app.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  app.querySelectorAll('.tr-tipo').forEach((b) => b.addEventListener('click', () => mostrarTipo(b.dataset.tipo)));
  app.querySelectorAll('[data-abrir]').forEach((b) => b.addEventListener('click', () => mostrarTipo(b.dataset.abrir, true)));
  document.getElementById('tr-voltar').addEventListener('click', () => mostrarTipo('inicio', true));

  // Linha de baixo de cada card: quantos treinos o atleta já fez e quando foi o último.
  // Lê os mesmos dados que cada treino recebe da página, sem pedir nada ao servidor.
  function metasDosCards() {
    const fontes = { ...(window.treinosSessoes || {}), cem: () => sessoes };
    const usado = {
      fechamentos: (s) => (s.tentativas || []).length > 0 || Object.keys(s.andamento || {}).length > 0,
      cem: (s) => (s.dardos || []).length > 0,
      relogio: (s) => (s.dardos || []).length > 0,
    };
    Object.keys(usado).forEach((tipo) => {
      const alvo = app.querySelector(`[data-meta="${tipo}"]`);
      if (!alvo || !fontes[tipo]) return;
      const ss = fontes[tipo]().filter(usado[tipo]);
      if (!ss.length) { alvo.textContent = 'Nenhum treino ainda'; return; }
      const ult = ss.map((s) => String(s.data || '')).sort().pop();
      const [y, m, d] = ult.slice(0, 10).split('-');
      alvo.textContent = `${ss.length} ${ss.length === 1 ? 'treino' : 'treinos'} · último em ${d}/${m}/${y}`;
    });
  }

  // ---------- utilidades ----------
  const ORDEM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const FAVORITOS = [20, 19, 16];
  const TOTAL = 100;
  const URL_SALVAR = app.dataset.salvar;
  const CSRF = app.dataset.csrf;
  const $ = (s) => app.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const nf = (o) => new Intl.NumberFormat('pt-BR', o);
  const pct = (v) => (v == null || isNaN(v) ? '—' : nf({ style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v));
  const pct0 = (v) => nf({ style: 'percent', maximumFractionDigits: 0 }).format(v);
  const dec = (v, d = 1) => (v == null || isNaN(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
  const int = (v) => (v == null ? '—' : nf({}).format(v));
  const pad = (n) => String(n).padStart(2, '0');
  const dataBR = (s) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const idDate = (id) => { const m = String(id).match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
  const idLabel = (id) => { const d = idDate(id); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : String(id); };
  const nowId = () => { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  let toastT;
  const toast = (m) => { const t = $('#tr-toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2400); };

  // Vizinhos na ordem em que aparecem para quem olha o alvo. Na metade de baixo do alvo
  // o sentido horário anda para a esquerda, por isso a troca.
  function vizinhos(n) {
    const i = ORDEM.indexOf(n);
    const hor = ORDEM[(i + 1) % 20], anti = ORDEM[(i + 19) % 20];
    const baixo = i * 18 > 90 && i * 18 < 270;
    return baixo ? { L: hor, R: anti } : { L: anti, R: hor };
  }
  function pontos(c, n, viz) {
    if (c === 'T') return 3 * n;
    if (c === 'D') return 2 * n;
    if (c === 'S') return n;
    if (c && (c[0] === 'L' || c[0] === 'R')) { const b = c[0] === 'L' ? viz.L : viz.R; return c[1] === 'T' ? 3 * b : c[1] === 'D' ? 2 * b : b; }
    return 0;
  }
  function resumo(t) {
    const viz = t.viz || vizinhos(t.alvo);
    const ds = t.dardos || [];
    const cnt = { T: 0, D: 0, S: 0, L: 0, LD: 0, LT: 0, R: 0, RD: 0, RT: 0, F: 0 };
    let pts = 0;
    ds.forEach((c) => { cnt[c] = (cnt[c] || 0) + 1; pts += pontos(c, t.alvo, viz); });
    cnt.Lall = cnt.L + cnt.LD + cnt.LT; cnt.Rall = cnt.R + cnt.RD + cnt.RT;
    const maos = [];
    for (let i = 0; i < ds.length; i += 3) { const m = ds.slice(i, i + 3); maos.push({ pts: m.reduce((s, c) => s + pontos(c, t.alvo, viz), 0), t: m.filter((c) => c === 'T').length, n: m.length }); }
    const sec = cnt.T + cnt.D + cnt.S;
    return { n: ds.length, cnt, pts, sec, media: ds.length ? (pts / ds.length) * 3 : null, maos, viz };
  }

  // ---------- estado ----------
  let sessoes = [];
  try { sessoes = JSON.parse(document.getElementById('tr-dados-cem').textContent) || []; } catch (e) { sessoes = []; }
  sessoes.forEach((s) => { s.dardos = s.dardos || []; s.alvo = +s.alvo || 20; });
  sessoes.sort((a, b) => (a.id < b.id ? -1 : 1));
  const atual = () => { const s = sessoes[sessoes.length - 1]; return s && s.dardos.length < TOTAL ? s : null; };
  let alvoSel = atual() ? atual().alvo : 20;
  // Número mostrado no resumo e nos gráficos. Acompanha o número escolhido para jogar; o
  // filtro do resumo ainda deixa olhar outro número sem mudar o treino.
  let alvoResumo = alvoSel;
  function escolherAlvo(n) { alvoSel = n; alvoResumo = n; render(); }

  let pending = 0, falhou = false, chain = Promise.resolve();
  let cancArm = false, cancT;   // botão Cancelar treino (primeiro toque arma, o segundo apaga)
  function save(t) {
    const body = JSON.stringify({ tipo: 'cem', codigo: t.id, data: t.data, dados: { criadoEm: t.criadoEm, alvo: t.alvo, viz: t.viz, dardos: t.dardos } });
    pending++; linhaSalvo();
    chain = chain.then(() => fetch(URL_SALVAR, {
      method: 'POST', credentials: 'same-origin', redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
      body,
    })).then((r) => {
      pending--;
      if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) { falhou = true; toast('Sua sessão expirou. Entre de novo no site para continuar salvando.'); }
      else if (!r.ok) { falhou = true; toast('Não consegui salvar agora. Tente o próximo dardo daqui a pouco.'); }
      else falhou = false;
      linhaSalvo();
    }, () => { pending--; falhou = true; linhaSalvo(); toast('Sem conexão. O último dardo não foi salvo.'); });
  }
  function linhaSalvo() {
    $('#cem-salvo').textContent = pending ? 'Salvando…' : falhou ? '⚠ O último dardo não foi salvo.' : 'Um toque por dardo. Os botões vermelhos marcam o dardo que caiu no vizinho.';
  }

  // ---------- controles ----------
  const outro = $('#cem-outro');
  outro.replaceChildren(new Option('Outro…', ''), ...ORDEM.slice().sort((a, b) => a - b).filter((n) => !FAVORITOS.includes(n)).map((n) => new Option(String(n), n)));
  outro.addEventListener('change', () => { if (outro.value) escolherAlvo(+outro.value); });
  function renderAlvos() {
    $('#cem-alvos').replaceChildren(...FAVORITOS.map((n) => {
      const b = el('button', '', String(n)); b.type = 'button';
      b.setAttribute('aria-pressed', String(n === alvoSel));
      b.addEventListener('click', () => { outro.value = ''; escolherAlvo(n); });
      return b;
    }));
    outro.value = FAVORITOS.includes(alvoSel) ? '' : String(alvoSel);
  }

  let novoArm = false, novoT;
  $('#cem-novo').addEventListener('click', () => {
    const a = atual();
    if (a && a.dardos.length && !novoArm) {
      novoArm = true; $('#cem-novo').textContent = `O treino no ${a.alvo} não terminou. Começar outro?`;
      clearTimeout(novoT); novoT = setTimeout(() => { novoArm = false; $('#cem-novo').textContent = 'Novo treino'; }, 4500);
      return;
    }
    novoArm = false; clearTimeout(novoT); $('#cem-novo').textContent = 'Novo treino';
    if (a && !a.dardos.length) { a.alvo = alvoSel; a.viz = vizinhos(alvoSel); alvoResumo = alvoSel; save(a); render(); return; }
    const t = { id: nowId(), data: hoje(), criadoEm: new Date().toISOString(), alvo: alvoSel, viz: vizinhos(alvoSel), dardos: [] };
    if (sessoes.some((x) => x.id === t.id)) return;
    sessoes.push(t); save(t);
    alvoResumo = alvoSel;
    toast(`Novo treino de 100 dardos no ${alvoSel}`);
    render();
  });

  function marcar(c) {
    const t = atual();
    if (!t) { toast('Toque em Novo treino para começar.'); return; }
    t.dardos.push(c); save(t);
    const r = resumo(t);
    if (r.n === TOTAL) toast(`Treino concluído! Média de 3 dardos: ${dec(r.media)}`);
    else if (r.n % 3 === 0) toast(`Mão ${r.maos.length}: ${r.maos[r.maos.length - 1].pts} pontos`);
    render();
  }

  let desfArm = false, desfT;
  $('#cem-desf').addEventListener('click', () => {
    const t = atual() || sessoes[sessoes.length - 1];
    if (!t || !t.dardos.length) return;
    if (!desfArm) {
      desfArm = true; $('#cem-desf').textContent = 'Toque de novo para desfazer';
      clearTimeout(desfT); desfT = setTimeout(() => { desfArm = false; $('#cem-desf').textContent = 'Desfazer último dardo'; }, 3500);
      return;
    }
    desfArm = false; clearTimeout(desfT); $('#cem-desf').textContent = 'Desfazer último dardo';
    t.dardos.pop(); save(t); render();
  });

  // No computador também dá para lançar pelo teclado. As teclas 1 a 9 seguem a ordem dos
  // botões na tela (número, primeiro vizinho, segundo vizinho; triplo, duplo e simples em
  // cada um) e o 0 é Fora, como em outros sites de treino. Valem as do teclado numérico
  // lateral também. As letras antigas continuam valendo para quem já se acostumou.
  const TECLAS = { '1': 'T', '2': 'D', '3': 'S', '4': 'LT', '5': 'LD', '6': 'L', '7': 'RT', '8': 'RD', '9': 'R', '0': 'F' };
  const TECLA_DO_CODIGO = Object.fromEntries(Object.entries(TECLAS).map(([k, c]) => [c, k]));
  const LETRAS = { t: 'T', d: 'D', s: 'S', a: 'L', f: 'R', x: 'F' };
  document.addEventListener('keydown', (e) => {
    if (document.getElementById('tr-cem').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches && e.target.matches('input, select, textarea')) return;
    // Pela posição da tecla (e.code), o teclado numérico lateral vale mesmo com o Num Lock
    // desligado, quando o 3 dele vira "Page Down".
    const pos = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '');
    const c = TECLAS[e.key] || (pos && TECLAS[pos[1]]) || LETRAS[e.key.toLowerCase()];
    if (!c) return;
    e.preventDefault();
    // Tecla segurada repete sozinha e lançaria vários dardos de uma vez.
    if (e.repeat) return;
    marcar(c);
  });

  // ---------- cancelar o treino em andamento ----------
  // Apaga o treino do servidor, como se nunca tivesse sido começado: não entra no resumo,
  // nos gráficos nem no histórico. Pede um segundo toque, como o Desfazer. Vai pela mesma
  // fila do salvar, para um dardo ainda a caminho não recriar o treino depois de apagado.
  const URL_CANCELAR = app.dataset.cancelar;
  $('#cem-cancelar').addEventListener('click', () => {
    const t = atual();
    if (!t) return;
    if (!cancArm) {
      cancArm = true; clearTimeout(cancT);
      cancT = setTimeout(() => { cancArm = false; render(); }, 4000);
      render(); return;
    }
    cancArm = false; clearTimeout(cancT);
    sessoes = sessoes.filter((x) => x !== t);
    pending++; linhaSalvo();
    chain = chain.then(() => fetch(URL_CANCELAR, {
      method: 'POST', credentials: 'same-origin', redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': CSRF },
      body: JSON.stringify({ tipo: 'cem', codigo: t.id }),
    })).then((r) => {
      pending--; linhaSalvo();
      if (!r.ok) toast('Não consegui cancelar no servidor. Se recarregar a página, o treino pode voltar.');
    }, () => { pending--; linhaSalvo(); toast('Sem conexão. Se recarregar a página, o treino cancelado pode voltar.'); });
    toast('Treino cancelado. Ele não conta nas suas estatísticas.');
    render();
  });

  // ---------- lançamento ----------
  function renderLanc() {
    const t = atual();
    const show = t || sessoes[sessoes.length - 1] || null;
    const alvo = t ? t.alvo : alvoSel;
    const viz = t ? (t.viz || vizinhos(t.alvo)) : vizinhos(alvoSel);
    const r = show ? resumo(show) : null;
    $('#cem-tit').textContent = t ? `Treino no ${t.alvo}` : show ? `Último treino: no ${show.alvo}` : 'Nenhum treino ainda';
    $('#cem-meta').textContent = show ? idLabel(show.id) : 'Escolha o número e toque em Novo treino.';
    const chip = $('#cem-chip');
    chip.textContent = !show ? '—' : r.n >= TOTAL ? 'Concluído · 100/100' : `Em andamento · ${r.n}/100`;
    chip.className = 'tr-chip' + (show ? (r.n >= TOTAL ? ' tr-ok' : ' tr-run') : '');
    $('#cem-dardos').textContent = r ? String(r.n) : '0';
    $('#cem-sec').textContent = r ? String(r.sec) : '0';
    $('#cem-sec-s').textContent = r && r.n ? `${pct(r.sec / r.n)} dos dardos` : '';
    $('#cem-media').textContent = r && r.n ? dec(r.media) : '—';
    $('#cem-pts').textContent = r ? int(r.pts) : '0';
    $('#cem-tds').textContent = r && r.n ? `T ${r.cnt.T} · D ${r.cnt.D} · S ${r.cnt.S}` : '';

    // mão atual
    const ds = t ? t.dardos : [];
    const ini = ds.length - (ds.length % 3);
    const mao = t ? ds.slice(ini) : [];
    const ultima = ini + 3 > TOTAL;
    $('#cem-mao-lab').textContent = t ? `Mão ${Math.floor(ds.length / 3) + 1} de 34${ultima ? ' · último dardo' : ''}` : 'Mão —';
    const nome = (c) => {
      if (c === 'T') return `T${alvo}`;
      if (c === 'D') return `D${alvo}`;
      if (c === 'S') return String(alvo);
      if (c[0] === 'L' || c[0] === 'R') { const b = c[0] === 'L' ? viz.L : viz.R; return (c[1] === 'T' ? 'T' : c[1] === 'D' ? 'D' : '') + b; }
      return 'Fora';
    };
    const classe = (c) => (c === 'T' || c === 'D' || c === 'S' || c === 'F' ? c : 'V');
    $('#cem-chips').replaceChildren(...Array.from({ length: ultima ? 1 : 3 }, (_, i) => { const c = mao[i]; return el('span', 'tr-dchip' + (c ? ' ' + classe(c) : ''), c ? nome(c) : '·'); }));
    $('#cem-mao-pts').textContent = mao.length ? `${mao.reduce((s, c) => s + pontos(c, alvo, viz), 0)} pts` : '';

    // botões: alvo, vizinho da esquerda, vizinho da direita, fora
    const bt = [
      ['sep', `No ${alvo}`], ['T', `T${alvo}`, 'triplo', 'bT'], ['D', `D${alvo}`, 'duplo', 'bD'], ['S', String(alvo), 'simples', 'bS'],
      ['sep', `Vizinho ${viz.L}`], ['LT', `T${viz.L}`, 'triplo', 'bV'], ['LD', `D${viz.L}`, 'duplo', 'bV'], ['L', String(viz.L), 'simples', 'bV'],
      ['sep', `Vizinho ${viz.R}`], ['RT', `T${viz.R}`, 'triplo', 'bV'], ['RD', `D${viz.R}`, 'duplo', 'bV'], ['R', String(viz.R), 'simples', 'bV'],
      ['F', 'Fora', 'qualquer outro lugar · 0 ponto', 'bF'],
    ];
    $('#cem-botoes').replaceChildren(...bt.map(([c, lab, sub, cls]) => {
      if (c === 'sep') return el('div', 'tr-sep', lab);
      const b = el('button', cls); b.type = 'button';
      b.append(lab, el('small', '', sub));
      const k = el('kbd', 'tr-tecla', TECLA_DO_CODIGO[c]); k.setAttribute('aria-hidden', 'true'); b.append(k);
      b.setAttribute('aria-keyshortcuts', TECLA_DO_CODIGO[c]);
      b.dataset.tecla = `Tecla ${TECLA_DO_CODIGO[c]}`;   // balão ao passar o mouse (treinos.css)
      b.disabled = !t;
      b.addEventListener('click', () => marcar(c));
      return b;
    }));
    $('#cem-desf').disabled = !(show && show.dardos.length);
    const bc = $('#cem-cancelar');
    if (!t) cancArm = false;
    bc.hidden = !t;
    bc.textContent = cancArm ? 'Toque de novo para cancelar' : 'Cancelar treino';
    bc.classList.toggle('tr-cancelar-armado', cancArm);

    // grade com os pontos de cada mão
    const maos = r ? r.maos : [];
    $('#cem-maos').replaceChildren(...maos.map((m, i) => {
      const s = el('span', (m.pts >= 100 || m.t >= 2 ? 'tr-hi' : '') + (t && i === maos.length - 1 && m.n < 3 ? ' tr-cur' : ''), String(m.pts));
      s.title = `Mão ${i + 1}: ${m.pts} pontos, ${m.t} triplo(s)`;
      return s;
    }));
  }

  // ---------- resumo por número e histórico ----------
  const stAlvo = $('#cem-st-alvo'), stPer = $('#cem-st-per');
  stAlvo.addEventListener('change', () => { alvoResumo = +stAlvo.value; renderResumo(); });
  stPer.addEventListener('change', () => renderResumo());
  function renderResumo() {
    const usados = [...new Set(sessoes.filter((s) => s.dardos.length).map((s) => s.alvo))].sort((a, b) => a - b);
    // O número escolhido entra na lista mesmo sem treino nele, para o resumo mostrar que ainda
    // não há treinos ali em vez de continuar exibindo outro número.
    const opcoes = [...new Set([...usados, alvoResumo])].sort((a, b) => a - b);
    stAlvo.replaceChildren(...opcoes.map((n) => new Option(`No ${n}`, n)));
    stAlvo.value = String(alvoResumo);
    const alvo = +stAlvo.value;
    let ss = sessoes.filter((s) => s.alvo === alvo && s.dardos.length >= TOTAL);
    if (stPer.value === 't10') ss = ss.slice(-10);
    else if (+stPer.value > 0) { const d = new Date(); d.setDate(d.getDate() - +stPer.value); const lim = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; ss = ss.filter((s) => s.data >= lim); }
    const tot = { n: 0, pts: 0, T: 0, D: 0, S: 0, L: 0, LD: 0, LT: 0, R: 0, RD: 0, RT: 0, Lall: 0, Rall: 0, F: 0 };
    let best = 0, ult = null;
    const tpm = [0, 0, 0, 0], evol = [];
    ss.forEach((s) => {
      const r = resumo(s);
      r.maos.forEach((m) => { if (m.n === 3) tpm[m.t]++; });
      evol.push({ id: s.id, t: idDate(s.id), v: r.media, sec: r.sec / r.n });
      Object.keys(tot).forEach((k) => { tot[k] += k === 'n' ? r.n : k === 'pts' ? r.pts : (r.cnt[k] || 0); });
      r.maos.forEach((m) => { if (m.n === 3) best = Math.max(best, m.pts); });
      ult = r.media;
    });
    $('#cs-media').textContent = tot.n ? dec(tot.pts / tot.n * 3) : '—';
    $('#cs-media-s').textContent = ss.length > 1 && ult != null ? `último treino: ${dec(ult)}` : '';
    $('#cs-sec').textContent = tot.n ? pct((tot.T + tot.D + tot.S) / tot.n) : '—';
    $('#cs-t').textContent = tot.n ? pct(tot.T / tot.n) : '—';
    $('#cs-d').textContent = tot.n ? pct(tot.D / tot.n) : '—';
    $('#cs-best').textContent = best ? String(best) : '—';
    $('#cs-n').textContent = String(ss.length);
    const viz = vizinhos(alvo);
    $('#cs-viz').textContent = tot.n
      ? `Erros para o ${viz.L}: ${pct(tot.Lall / tot.n)} (T ${tot.LT} · D ${tot.LD} · S ${tot.L}) · para o ${viz.R}: ${pct(tot.Rall / tot.n)} (T ${tot.RT} · D ${tot.RD} · S ${tot.R}) · fora: ${pct(tot.F / tot.n)}.`
      : 'Ainda não há treinos completos neste número.';

    const G = window.TreinosGraficos;
    if (G) {
      const msg = 'Ainda não há treinos completos neste número no período.';
      G.linha($('#cs-g-evol'), evol, { fmtY: (v) => dec(v, 0), vazio: msg, titulo: (d) => idLabel(d.id), linhas: (d) => [`Média 3 dardos: ${dec(d.v)}`, `Na seção: ${pct(d.sec)}`, `Média dos últimos 5: ${dec(d.mm)}`] });
      const dist = tot.n ? [['T', `T${alvo}`], ['D', `D${alvo}`], ['S', String(alvo)], ['Lall', String(viz.L)], ['Rall', String(viz.R)], ['F', 'Fora']].map(([k, lab]) => ({ k, lab, v: tot[k] / tot.n, n: tot[k] })) : [];
      G.barras($('#cs-g-dist'), dist, { x: 'lab', y: 'v', fmtY: pct0, vazio: msg, cor: (d) => (['T', 'D', 'S'].includes(d.k) ? 'var(--tr-green)' : 'var(--tr-red)'), titulo: (d) => d.lab, linhas: (d) => [`${int(d.n)} dardos (${pct(d.v)})`] });
      const totM = tpm.reduce((a, b) => a + b, 0);
      G.barras($('#cs-g-tpm'), totM ? tpm.map((n, i) => ({ lab: `${i} ${i === 1 ? 'triplo' : 'triplos'}`, v: n / totM, n })) : [], { x: 'lab', y: 'v', fmtY: pct0, vazio: msg, titulo: (d) => d.lab, linhas: (d) => [`${int(d.n)} mãos (${pct(d.v)})`] });
    }

    $('#cs-tab tbody').replaceChildren(...sessoes.filter((s) => s.dardos.length).slice().reverse().map((s) => {
      const r = resumo(s);
      const tr = document.createElement('tr');
      // [texto, valor para ordenar]; a data ordena pelo nº do treino, que inclui a hora
      [[dataBR(s.data), s.id], [s.alvo], [r.n], [`${r.sec} (${pct0(r.sec / r.n)})`, r.sec], [r.cnt.T], [r.cnt.D], [r.cnt.S], [r.cnt.Lall + r.cnt.Rall], [r.cnt.F], [dec(r.media), r.media], [int(r.pts), r.pts]]
        .forEach(([v, k]) => { const td = el('td', '', String(v)); td.dataset.v = String(k != null ? k : v); tr.appendChild(td); });
      return tr;
    }));
    ordenarHist();
  }

  const ordenarHist = window.TreinosOrdenar(document.getElementById('cs-tab'), { col: 0, dir: -1 });

  function render() {
    if (document.getElementById('tr-cem').hidden) return;
    renderAlvos(); renderLanc(); renderResumo();
  }

  let rzT, rzW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth === rzW) return; rzW = window.innerWidth; clearTimeout(rzT); rzT = setTimeout(render, 200); });

  window.addEventListener('beforeunload', (e) => { if (pending) { e.preventDefault(); e.returnValue = ''; } });

  mostrarTipo(location.hash.slice(1));
  // treinos-relogio.js carrega depois deste arquivo; quando a página termina de carregar,
  // os números dos cards são refeitos com todos os treinos.
  window.addEventListener('DOMContentLoaded', () => { if (!document.getElementById('tr-inicio').hidden) metasDosCards(); });
})();
