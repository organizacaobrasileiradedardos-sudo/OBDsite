/*
 * Meus Treinos — Volta ao Relógio (Around the Clock)
 *
 * Acertar do 1 ao 20, em ordem, e depois o bull, na área escolhida para o treino inteiro:
 *   S  só o simples do número   D  só o duplo   T  só o triplo
 * O 21º alvo é o bull: nos simples vale o bull de fora (25) ou o de dentro (50); nos
 * duplos e triplos só o bullseye (50), porque não existe triplo no bull.
 * Cada dardo é 1 (acertou o número da vez) ou 0 (errou). O número da vez é sempre
 * "acertos até agora + 1", então a sessão guarda só a sequência de dardos. Acertar todos
 * os alvos completa o treino. Mão = 3 dardos, só para mostrar o andamento.
 *
 * O bull entrou em 28/12/2026. Treinos começados antes não têm o campo `bull` e continuam
 * com 20 alvos: assim nenhum treino já concluído vira incompleto. O resumo e os gráficos
 * comparam só treinos com o bull, para não misturar voltas de tamanhos diferentes.
 *
 * A sessão é enviada ao servidor a cada dardo (views.salvar, tipo "relogio").
 */
(() => {
  const app = document.getElementById('tr-app');
  const bloco = document.getElementById('tr-rel');
  if (!app || !bloco) return;

  const NUMEROS = 20;
  const BULL = NUMEROS + 1;   // posição do bull na volta
  const totalAlvos = (s) => (s && s.bull ? BULL : NUMEROS);
  const MODOS = { S: { nome: 'Simples', curto: 'simples', pre: '' }, D: { nome: 'Duplos', curto: 'duplo', pre: 'D' }, T: { nome: 'Triplos', curto: 'triplo', pre: 'T' } };
  const URL_SALVAR = app.dataset.salvar;
  const CSRF = app.dataset.csrf;
  const $ = (s) => bloco.querySelector(s);
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const nf = (o) => new Intl.NumberFormat('pt-BR', o);
  const pct = (v) => (v == null || isNaN(v) ? '—' : nf({ style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v));
  const pct0 = (v) => nf({ style: 'percent', maximumFractionDigits: 0 }).format(v);
  const dec = (v, d = 1) => (v == null || isNaN(v) ? '—' : nf({ minimumFractionDigits: d, maximumFractionDigits: d }).format(v));
  const pad = (n) => String(n).padStart(2, '0');
  const dataBR = (s) => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
  const idDate = (id) => { const m = String(id).match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
  const idLabel = (id) => { const d = idDate(id); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}` : String(id); };
  const nowId = () => { const d = new Date(); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`; };
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const rotulo = (modo, n) => (n === BULL ? (modo === 'S' ? 'Bull' : 'Bullseye') : `${MODOS[modo].pre}${n}`);
  // Texto completo do bull, para quem não sabe o que vale.
  const rotuloLongo = (modo, n) => (n === BULL ? (modo === 'S' ? 'Bull (25 ou 50)' : 'Bullseye (50)') : rotulo(modo, n));
  let toastT;
  const toast = (m) => { const t = document.getElementById('tr-toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2400); };

  // Resumo de uma sessão: quantos dardos cada número levou e o andamento.
  function resumo(s) {
    const ds = s.dardos || [];
    const porNumero = [];   // porNumero[i] = dardos usados no número i+1 (o último pode estar em andamento)
    let usados = 0, acertos = 0;
    ds.forEach((d) => { usados++; if (d === 1) { porNumero.push(usados); usados = 0; acertos++; } });
    const completo = acertos >= totalAlvos(s);
    return { n: ds.length, acertos, completo, porNumero, emAndamento: completo ? 0 : usados, alvo: completo ? null : acertos + 1, taxa: ds.length ? acertos / ds.length : null };
  }

  // ---------- estado ----------
  let sessoes = [];
  try { sessoes = JSON.parse(document.getElementById('tr-dados-relogio').textContent) || []; } catch (e) { sessoes = []; }
  sessoes = sessoes.filter((s) => MODOS[s.modo]);
  sessoes.forEach((s) => { s.dardos = (s.dardos || []).map((d) => (d === 1 ? 1 : 0)); });
  sessoes.sort((a, b) => (a.id < b.id ? -1 : 1));
  const atual = () => { const s = sessoes[sessoes.length - 1]; return s && !resumo(s).completo ? s : null; };
  let modoSel = atual() ? atual().modo : 'S';
  // Área mostrada no resumo: acompanha a área escolhida para jogar, como no 100 Dardos.
  let modoResumo = modoSel;

  let pending = 0, falhou = false, chain = Promise.resolve();
  let cancArm = false, cancT;
  let terminouAgora = null;   // id do treino concluído nesta visita à página (para o Desfazer)   // botão Cancelar treino (primeiro toque arma, o segundo apaga)
  function save(t) {
    const body = JSON.stringify({ tipo: 'relogio', codigo: t.id, data: t.data, dados: { criadoEm: t.criadoEm, modo: t.modo, bull: !!t.bull, dardos: t.dardos } });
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
    $('#rel-salvo').textContent = pending ? 'Salvando…' : falhou ? '⚠ O último dardo não foi salvo.' : 'Um toque por dardo.';
  }

  // ---------- controles ----------
  function escolherModo(m) { modoSel = m; modoResumo = m; render(); }
  function renderModos() {
    $('#rel-modos').replaceChildren(...Object.entries(MODOS).map(([m, o]) => {
      const b = el('button', '', o.nome); b.type = 'button';
      b.setAttribute('aria-pressed', String(m === modoSel));
      b.addEventListener('click', () => escolherModo(m));
      return b;
    }));
  }

  let novoArm = false, novoT;
  $('#rel-novo').addEventListener('click', () => {
    const a = atual();
    if (a && a.dardos.length && !novoArm) {
      novoArm = true; $('#rel-novo').textContent = 'O treino atual não terminou. Começar outro?';
      clearTimeout(novoT); novoT = setTimeout(() => { novoArm = false; $('#rel-novo').textContent = 'Novo treino'; }, 4500);
      return;
    }
    novoArm = false; clearTimeout(novoT); $('#rel-novo').textContent = 'Novo treino';
    modoResumo = modoSel;
    // Treino aberto e ainda sem dardo: só troca a área, em vez de deixar um treino vazio.
    if (a && !a.dardos.length) { a.modo = modoSel; a.bull = true; save(a); render(); return; }
    const t = { id: nowId(), data: hoje(), criadoEm: new Date().toISOString(), modo: modoSel, bull: true, dardos: [] };
    if (sessoes.some((x) => x.id === t.id)) return;
    sessoes.push(t); save(t);
    toast(`Novo treino: Volta ao Relógio nos ${MODOS[modoSel].nome.toLowerCase()}`);
    render();
  });

  function marcar(acertou) {
    const t = atual();
    if (!t) { toast('Toque em Novo treino para começar.'); return; }
    const antes = resumo(t);
    t.dardos.push(acertou ? 1 : 0); save(t);
    const r = resumo(t);
    if (r.completo) { terminouAgora = t.id; toast(`Volta completa em ${r.n} dardos!`); }
    else if (acertou) { const k = r.porNumero[r.porNumero.length - 1]; toast(`${rotulo(t.modo, antes.alvo)} ${k === 1 ? 'de primeira' : `em ${k} dardos`}. Agora o ${rotulo(t.modo, r.alvo)}.`); }
    render();
  }
  $('#rel-acerto').addEventListener('click', () => marcar(true));
  $('#rel-erro').addEventListener('click', () => marcar(false));

  let desfArm = false, desfT;
  $('#rel-desf').addEventListener('click', () => {
    const t = atual() || sessoes[sessoes.length - 1];
    if (!t || !t.dardos.length) return;
    if (!desfArm) {
      desfArm = true; $('#rel-desf').textContent = 'Toque de novo para desfazer';
      clearTimeout(desfT); desfT = setTimeout(() => { desfArm = false; $('#rel-desf').textContent = 'Desfazer último dardo'; }, 3500);
      return;
    }
    desfArm = false; clearTimeout(desfT); $('#rel-desf').textContent = 'Desfazer último dardo';
    t.dardos.pop(); save(t); render();
  });

  // No computador: 1 acertou, 0 errou (as do teclado numérico lateral também valem).
  document.addEventListener('keydown', (e) => {
    if (bloco.hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.matches && e.target.matches('input, select, textarea')) return;
    const pos = /^(?:Digit|Numpad)(\d)$/.exec(e.code || '');
    const k = ['0', '1'].includes(e.key) ? e.key : pos ? pos[1] : null;
    if (k !== '0' && k !== '1') return;
    e.preventDefault();
    if (e.repeat) return;   // tecla segurada lançaria vários dardos
    marcar(k === '1');
  });

  // ---------- cancelar o treino em andamento ----------
  // Apaga o treino do servidor, como se nunca tivesse sido começado: não entra no resumo,
  // nos gráficos nem no histórico. Pede um segundo toque, como o Desfazer. Vai pela mesma
  // fila do salvar, para um dardo ainda a caminho não recriar o treino depois de apagado.
  const URL_CANCELAR = app.dataset.cancelar;
  $('#rel-cancelar').addEventListener('click', () => {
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
      body: JSON.stringify({ tipo: 'relogio', codigo: t.id }),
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
    // Sem treino em andamento o painel fica limpo, pronto para o próximo: o treino que
    // acabou continua no resumo e no histórico, e aqui só fica uma linha com o resultado.
    // (Até 29/12/2026 a grade seguia mostrando os dardos do último treino.)
    const ult = sessoes[sessoes.length - 1] || null;
    const show = t;
    const r = show ? resumo(show) : null;
    const ru = !t && ult && ult.dardos.length ? resumo(ult) : null;
    const modo = t ? t.modo : modoSel;
    $('#rel-tit').textContent = t ? `Treino nos ${MODOS[t.modo].nome.toLowerCase()}` : ult ? 'Nenhum treino em andamento' : 'Nenhum treino ainda';
    $('#rel-meta').textContent = t ? idLabel(t.id)
      : ru ? `Último treino: ${MODOS[ult.modo].nome.toLowerCase()}, ${idLabel(ult.id)}, ${ru.completo ? `concluído em ${ru.n} dardos` : `interrompido em ${ru.acertos}/${totalAlvos(ult)}`}. Escolha a área e toque em Novo treino.`
        : 'Escolha a área e toque em Novo treino.';
    const chip = $('#rel-chip');
    chip.textContent = !show ? '—' : r.completo ? `Concluído · ${r.n} dardos` : `Em andamento · ${r.acertos}/${totalAlvos(show)}`;
    chip.className = 'tr-chip' + (show ? (r.completo ? ' tr-ok' : ' tr-run') : '');
    $('#rel-alvo').textContent = t ? rotulo(t.modo, r.alvo) : r && r.completo ? '✓' : '—';
    $('#rel-dardos').textContent = r ? String(r.n) : '0';
    $('#rel-feitos').textContent = r ? String(r.acertos) : '0';
    $('#rel-feitos-s').textContent = `de ${show ? totalAlvos(show) : BULL}`;
    $('#rel-taxa').textContent = r && r.n ? pct0(r.taxa) : '—';
    $('#rel-dpn').textContent = r && r.acertos ? dec(r.porNumero.reduce((a, b) => a + b, 0) / r.acertos) : '—';

    // mão atual: os dardos desde o último múltiplo de 3
    const ds = t ? t.dardos : [];
    const ini = ds.length - (ds.length % 3);
    $('#rel-mao-lab').textContent = t ? `Mão ${Math.floor(ds.length / 3) + 1}` : 'Mão —';
    $('#rel-chips').replaceChildren(...Array.from({ length: 3 }, (_, i) => {
      const d = t ? ds[ini + i] : undefined;
      return el('span', 'tr-dchip' + (d === 1 ? ' T' : d === 0 ? ' F' : ''), d === 1 ? '✓' : d === 0 ? '✗' : '·');
    }));

    $('#rel-acerto-s').textContent = t ? `no ${rotuloLongo(t.modo, r.alvo)}` : MODOS[modo].curto;
    $('#rel-acerto').disabled = !t;
    $('#rel-erro').disabled = !t;
    // Com o painel limpo, o Desfazer só vale para o treino que acabou de terminar nesta visita
    // (último dardo marcado errado). Um treino de outro dia não reabre por engano.
    $('#rel-desf').disabled = t ? !t.dardos.length : !(ult && ult.id === terminouAgora && ult.dardos.length);
    const bc = $('#rel-cancelar');
    if (!t) cancArm = false;
    bc.hidden = !t;
    bc.textContent = cancArm ? 'Toque de novo para cancelar' : 'Cancelar treino';
    bc.classList.toggle('tr-cancelar-armado', cancArm);

    // grade 1–20 e o bull: dardos usados em cada alvo; o da vez fica destacado. Sem treino
    // aberto, a grade segue o último treino (com ou sem bull) ou, sem nenhum, a regra nova.
    const grade = t;
    const qtd = grade ? totalAlvos(grade) : BULL;
    $('#rel-grade').replaceChildren(...Array.from({ length: qtd }, (_, i) => {
      const n = i + 1;
      const feito = r && i < r.porNumero.length;
      const daVez = t && n === r.alvo;
      const c = el('div', 'tr-rel-casa' + (n === BULL ? ' tr-rel-bull' : '') + (feito ? ' tr-feito' : '') + (daVez ? ' tr-davez' : ''));
      c.append(el('span', 'tr-rel-casa-n', n === BULL ? rotuloLongo(modo, n) : rotulo(modo, n)), el('span', 'tr-rel-casa-d', feito ? String(r.porNumero[i]) : daVez && r.emAndamento ? `${r.emAndamento}…` : ''));
      c.title = feito ? `${rotulo(modo, n)}: ${r.porNumero[i]} dardo(s)` : daVez ? `${rotulo(modo, n)}: número da vez` : rotulo(modo, n);
      return c;
    }));
  }

  // ---------- resumo e histórico ----------
  const stModo = $('#rel-st-modo'), stPer = $('#rel-st-per');
  stModo.addEventListener('change', () => { modoResumo = stModo.value; renderResumo(); });
  stPer.addEventListener('change', () => renderResumo());
  function renderResumo() {
    stModo.value = modoResumo;
    const modo = modoResumo;
    let ss = sessoes.filter((s) => s.modo === modo && s.bull && resumo(s).completo);
    if (stPer.value === 't10') ss = ss.slice(-10);
    else if (+stPer.value > 0) { const d = new Date(); d.setDate(d.getDate() - +stPer.value); const lim = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; ss = ss.filter((s) => s.data >= lim); }
    const rs = ss.map((s) => ({ s, r: resumo(s) }));
    const totDardos = rs.reduce((a, x) => a + x.r.n, 0);
    $('#rs-media').textContent = rs.length ? dec(totDardos / rs.length) : '—';
    $('#rs-media-s').textContent = rs.length > 1 ? `último treino: ${rs[rs.length - 1].r.n}` : '';
    $('#rs-best').textContent = rs.length ? String(Math.min(...rs.map((x) => x.r.n))) : '—';
    $('#rs-taxa').textContent = totDardos ? pct(rs.length * BULL / totDardos) : '—';
    $('#rs-n').textContent = String(rs.length);

    const porNum = Array.from({ length: BULL }, (_, i) => {
      const v = rs.length ? rs.reduce((a, x) => a + x.r.porNumero[i], 0) / rs.length : 0;
      return { n: i + 1, lab: rotulo(modo, i + 1), v };
    });
    // Número que sempre saiu no primeiro dardo não é "difícil", nem no empate.
    const dificeis = porNum.filter((d) => d.v > 1).sort((a, b) => b.v - a.v).slice(0, 3);
    const ids = new Set(dificeis.map((d) => d.n));
    $('#rs-dificeis').textContent = !rs.length
      ? `Ainda não há treinos completos nos ${MODOS[modo].nome.toLowerCase()}.`
      : dificeis.length ? `Mais difíceis: ${dificeis.map((d) => `${d.lab} (${dec(d.v)} dardos)`).join(' · ')}.`
        : 'Todos os números saíram no primeiro dardo.';

    const G = window.TreinosGraficos;
    if (G) {
      const msg = `Ainda não há treinos completos nos ${MODOS[modo].nome.toLowerCase()} no período.`;
      G.linha($('#rs-g-evol'), rs.map((x) => ({ id: x.s.id, t: idDate(x.s.id), v: x.r.n, taxa: x.r.taxa })), {
        fmtY: (v) => dec(v, 0), vazio: msg, titulo: (d) => idLabel(d.id),
        linhas: (d) => [`${d.v} dardos`, `Acerto: ${pct(d.taxa)}`, `Média dos últimos 5: ${dec(d.mm)}`],
      });
      G.barras($('#rs-g-num'), rs.length ? porNum : [], {
        x: 'lab', y: 'v', fmtY: (v) => dec(v, 0), vazio: msg,
        cor: (d) => (ids.has(d.n) ? 'var(--tr-red)' : 'var(--tr-green)'),
        titulo: (d) => d.lab, linhas: (d) => [`${dec(d.v)} dardos em média`, `Acerto: ${pct(1 / d.v)}`],
      });
    }

    $('#rs-tab tbody').replaceChildren(...sessoes.filter((s) => s.dardos.length).slice().reverse().map((s) => {
      const r = resumo(s);
      const tr = document.createElement('tr');
      // [texto, valor para ordenar]; a data ordena pelo nº do treino, que inclui a hora
      [[dataBR(s.data), s.id], [MODOS[s.modo].nome + (s.bull ? '' : ' (sem bull)')], [`${r.acertos}/${totalAlvos(s)}`, r.acertos], [String(r.n), r.n], [pct0(r.taxa), r.taxa], [r.completo ? 'Concluído' : s === atual() ? 'Em andamento' : 'Interrompido']]
        .forEach(([v, k]) => { const td = el('td', '', v); if (k != null) td.dataset.v = String(k); tr.appendChild(td); });
      return tr;
    }));
    ordenarHist();
  }

  const ordenarHist = window.TreinosOrdenar(document.getElementById('rs-tab'), { col: 0, dir: -1 });

  function render() {
    if (bloco.hidden) return;
    renderModos(); renderLanc(); renderResumo();
  }
  window.treinosRedesenharRelogio = render;
  (window.treinosSessoes = window.treinosSessoes || {}).relogio = () => sessoes;

  let rzT, rzW = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth === rzW) return; rzW = window.innerWidth; clearTimeout(rzT); rzT = setTimeout(render, 200); });
  window.addEventListener('beforeunload', (e) => { if (pending) { e.preventDefault(); e.returnValue = ''; } });

  // A troca de tipo (em treinos-cem.js) roda antes deste arquivo carregar; se a página já
  // abriu neste treino, desenha agora.
  render();
})();
