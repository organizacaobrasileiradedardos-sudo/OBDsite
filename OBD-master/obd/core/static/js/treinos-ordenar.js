/*
 * Meus Treinos — ordenar as tabelas de histórico pelo título da coluna.
 *
 *   const ordenar = TreinosOrdenar(tabela, { col: 0, dir: -1 });
 *   ...depois de preencher o tbody: ordenar();
 *
 * Um toque no título ordena por aquela coluna; outro toque inverte. A coluna Data começa
 * do mais recente; as outras, do menor para o maior. A seta ▲▼ mostra a ordem atual.
 * Cada célula pode trazer em data-v o valor usado na ordenação (número, ou o nº do treino
 * na coluna Data, que inclui a hora); sem ele vale o texto da célula.
 */
window.TreinosOrdenar = function (tabela, padrao) {
  const estado = { col: padrao.col, dir: padrao.dir };
  const ths = Array.from(tabela.tHead.rows[0].cells);
  const comecaDecrescente = (i) => i === padrao.col;   // a coluna de data começa do mais recente

  ths.forEach((th, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.append(th.textContent, Object.assign(document.createElement('span'), { className: 'tr-seta', ariaHidden: 'true' }));
    th.replaceChildren(b);
    b.addEventListener('click', () => {
      if (estado.col === i) estado.dir = -estado.dir;
      else { estado.col = i; estado.dir = comecaDecrescente(i) ? -1 : 1; }
      aplicar();
    });
  });

  const chave = (tr) => {
    const c = tr.cells[estado.col];
    if (!c) return '';
    const v = c.dataset.v != null ? c.dataset.v : c.textContent.trim();
    return v !== '' && !isNaN(v) ? +v : v.toLowerCase();
  };

  function aplicar() {
    const tb = tabela.tBodies[0];
    const linhas = Array.from(tb.rows);
    linhas.forEach((tr, i) => { if (tr.dataset.i == null) tr.dataset.i = i; });   // empate: ordem em que vieram
    linhas.sort((a, b) => {
      const ka = chave(a), kb = chave(b);
      const r = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb), 'pt-BR');
      return r * estado.dir || a.dataset.i - b.dataset.i;
    });
    tb.append(...linhas);
    ths.forEach((th, i) => {
      const ativo = i === estado.col;
      th.setAttribute('aria-sort', ativo ? (estado.dir > 0 ? 'ascending' : 'descending') : 'none');
      th.querySelector('.tr-seta').textContent = ativo ? (estado.dir > 0 ? ' ▲' : ' ▼') : '';
    });
  }
  return aplicar;
};
