/*
 * Meus Treinos — desenho dos gráficos (usa d3, carregado antes deste arquivo).
 *
 * window.TreinosGraficos.barras(caixa, linhas, opcoes)  gráfico de barras verticais
 * window.TreinosGraficos.linha(caixa, pontos, opcoes)   evolução treino a treino, com a
 *                                                       média dos últimos 5 por cima
 *
 * Os gráficos medem a largura da caixa na hora de desenhar. Caixa escondida (largura 0)
 * não é desenhada; quem chama redesenha quando ela aparece ou a janela muda de tamanho.
 */
(() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  function vazio(caixa, texto) { caixa.replaceChildren(el('div', 'tr-empty', texto)); }

  // Dica que aparece ao passar o mouse (ou tocar) numa barra ou num ponto.
  function dica(caixa) {
    let t = caixa.querySelector('.tr-dica');
    if (!t) { t = el('div', 'tr-dica'); t.hidden = true; caixa.appendChild(t); }
    return {
      mostrar(x, y, titulo, linhas) {
        t.replaceChildren(el('div', 'tr-dica-h', titulo), ...linhas.map((l) => el('div', '', l)));
        t.hidden = false;
        const largura = caixa.clientWidth;
        let esq = x + 12; if (esq + t.offsetWidth > largura) esq = x - t.offsetWidth - 12; if (esq < 0) esq = 0;
        let topo = y - t.offsetHeight - 8; if (topo < 0) topo = y + 12;
        t.style.left = esq + 'px'; t.style.top = topo + 'px';
      },
      esconder() { t.hidden = true; },
    };
  }

  // Largura do maior texto, para a margem do eixo caber exatamente.
  function medir(svg, textos) {
    const g = svg.append('g').attr('class', 'tr-eixo');
    let w = 0;
    textos.forEach((s) => { w = Math.max(w, g.append('text').text(s).node().getComputedTextLength() || s.length * 7); });
    g.remove();
    return w;
  }

  function barras(caixa, linhas, o) {
    if (!window.d3) { vazio(caixa, 'Não foi possível carregar os gráficos.'); return; }
    const W = caixa.clientWidth; if (!W) return;
    if (!linhas.length) { vazio(caixa, o.vazio || 'Sem dados no período.'); return; }
    const H = o.altura || 230, topo = 10, base = 26;
    caixa.replaceChildren();
    const svg = d3.select(caixa).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    const maximo = o.yMax ?? ((d3.max(linhas, (d) => d[o.y]) || 1) * 1.08);
    const y = d3.scaleLinear([0, maximo], [H - base, topo]).nice();
    const marcas = y.ticks(4);
    const esq = medir(svg, marcas.map(o.fmtY)) + 10;
    const fx = o.fmtX || ((v) => String(v));
    const x = d3.scaleBand(linhas.map((d) => d[o.x]), [esq, W - 2]).padding(0.28);
    const g = svg.append('g');
    g.selectAll('line.grade').data(marcas).join('line').attr('x1', esq).attr('x2', W - 2).attr('y1', (t) => y(t)).attr('y2', (t) => y(t))
      .style('stroke', (t) => (t === 0 ? 'var(--tr-muted)' : 'var(--tr-grid)'));
    g.selectAll('text.ey').data(marcas).join('text').attr('class', 'tr-eixo').attr('x', esq - 8).attr('y', (t) => y(t)).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.fmtY);
    // rótulos de baixo: pula alguns quando não cabem todos
    const larguraRotulo = Math.max(o.larguraRotulo || 0, medir(svg, linhas.map((d) => fx(d[o.x]))) + 10);
    const passo = Math.max(1, Math.ceil(linhas.length / Math.max(1, Math.floor((W - esq) / larguraRotulo))));
    g.selectAll('text.ex').data(linhas.filter((d, i) => i % passo === 0)).join('text').attr('class', 'tr-eixo')
      .attr('x', (d) => x(d[o.x]) + x.bandwidth() / 2).attr('y', H - base + 17).attr('text-anchor', 'middle').text((d) => fx(d[o.x]));
    const lb = Math.min(36, x.bandwidth()), dc = dica(caixa);
    g.selectAll('rect').data(linhas).join('rect')
      .attr('x', (d) => x(d[o.x]) + (x.bandwidth() - lb) / 2).attr('width', lb)
      .attr('y', (d) => y(d[o.y] || 0)).attr('height', (d) => Math.max(0, y(0) - y(d[o.y] || 0)))
      .attr('rx', Math.min(4, lb / 2)).style('fill', o.cor || 'var(--tr-green)')
      .on('mousemove', function (ev, d) { d3.select(this).attr('opacity', 0.8); const [px, py] = d3.pointer(ev, caixa); dc.mostrar(px, py, o.titulo(d), o.linhas(d)); })
      .on('mouseleave', function () { d3.select(this).attr('opacity', 1); dc.esconder(); });
    if (o.ref != null) {
      g.append('line').attr('x1', esq).attr('x2', W - 2).attr('y1', y(o.ref)).attr('y2', y(o.ref))
        .style('stroke', 'var(--tr-ink)').attr('stroke-width', 1.5).attr('stroke-dasharray', '4 4');
    }
  }

  // pontos: [{t: Date, v: número, ...}]; a média dos últimos 5 é calculada aqui.
  function linha(caixa, pontos, o) {
    if (!window.d3) { vazio(caixa, 'Não foi possível carregar os gráficos.'); return; }
    const W = caixa.clientWidth; if (!W) return;
    if (!pontos.length) { vazio(caixa, o.vazio || 'Sem treinos no período.'); return; }
    const H = o.altura || 250, topo = 12, base = 26;
    caixa.replaceChildren();
    const pts = pontos.map((d, i) => ({ ...d, mm: d3.mean(pontos.slice(Math.max(0, i - 4), i + 1), (r) => r.v) }));
    const svg = d3.select(caixa).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    const dom = o.dominio || [Math.max(0, d3.min(pts, (d) => d.v) - 10), d3.max(pts, (d) => d.v) + 10];
    const y = d3.scaleLinear(dom, [H - base, topo]).nice();
    const marcas = y.ticks(5);
    const esq = medir(svg, marcas.map(o.fmtY)) + 10;
    let ext = d3.extent(pts, (d) => d.t);
    if (+ext[0] === +ext[1]) ext = [new Date(+ext[0] - 864e5), new Date(+ext[1] + 864e5)];
    const x = d3.scaleTime(ext, [esq + 8, W - 10]);
    const g = svg.append('g');
    const dd = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    g.selectAll('line.grade').data(marcas).join('line').attr('x1', esq).attr('x2', W - 2).attr('y1', y).attr('y2', y).style('stroke', 'var(--tr-grid)');
    g.selectAll('text.ey').data(marcas).join('text').attr('class', 'tr-eixo').attr('x', esq - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(o.fmtY);
    g.selectAll('text.ex').data(x.ticks(Math.max(2, Math.floor((W - esq) / 80)))).join('text').attr('class', 'tr-eixo').attr('x', x).attr('y', H - base + 17).attr('text-anchor', 'middle').text(dd);
    g.append('path').datum(pts).attr('fill', 'none').style('stroke', 'var(--tr-green)').attr('stroke-opacity', 0.5).attr('stroke-width', 1.5)
      .attr('stroke-linejoin', 'round').attr('d', d3.line((d) => x(d.t), (d) => y(d.v)));
    g.selectAll('circle.p').data(pts).join('circle').attr('cx', (d) => x(d.t)).attr('cy', (d) => y(d.v)).attr('r', 3.5).style('fill', 'var(--tr-green)');
    g.append('path').datum(pts).attr('fill', 'none').style('stroke', 'var(--tr-ink)').attr('stroke-width', 2.5)
      .attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round').attr('d', d3.line((d) => x(d.t), (d) => y(d.mm)));
    const ult = pts[pts.length - 1];
    g.append('circle').attr('cx', x(ult.t)).attr('cy', y(ult.mm)).attr('r', 4).style('fill', 'var(--tr-ink)');
    const destaque = g.append('circle').attr('r', 6).attr('fill', 'none').style('stroke', 'var(--tr-green)').attr('stroke-width', 2).attr('opacity', 0);
    const dc = dica(caixa), busca = d3.Delaunay.from(pts, (d) => x(d.t), (d) => y(d.v));
    svg.append('rect').attr('x', esq).attr('y', 0).attr('width', W - esq).attr('height', H).attr('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [px, py] = d3.pointer(ev, svg.node());
        const d = pts[busca.find(px, py)];
        destaque.attr('cx', x(d.t)).attr('cy', y(d.v)).attr('opacity', 1);
        const [cx, cy] = d3.pointer(ev, caixa);
        dc.mostrar(cx, cy, o.titulo(d), o.linhas(d));
      })
      .on('mouseleave', () => { destaque.attr('opacity', 0); dc.esconder(); });
  }

  window.TreinosGraficos = { barras, linha };
})();
