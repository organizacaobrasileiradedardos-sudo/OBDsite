/*
 * Meus Treinos — importar um arquivo de histórico (.json) para a conta do jogador.
 * O servidor só cria treinos que ainda não existem; depois a página recarrega.
 */
(() => {
  const app = document.getElementById('tr-app');
  if (!app) return;
  const arq = document.getElementById('tr-imp-arq');
  const btn = document.getElementById('tr-imp-btn');
  const res = document.getElementById('tr-imp-res');
  if (!arq || !btn) return;
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  btn.addEventListener('click', async () => {
    const f = arq.files && arq.files[0];
    if (!f) { res.textContent = 'Escolha o arquivo do histórico primeiro.'; return; }
    btn.disabled = true;
    res.textContent = 'Importando…';
    try {
      const texto = await f.text();
      const r = await fetch(app.dataset.importar, {
        method: 'POST', credentials: 'same-origin', redirect: 'manual',
        headers: { 'Content-Type': 'application/json', 'X-CSRFToken': app.dataset.csrf },
        body: texto,
      });
      if (r.type === 'opaqueredirect' || r.status === 403) { res.textContent = 'Sua sessão expirou. Entre de novo no site e tente outra vez.'; btn.disabled = false; return; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { res.textContent = j.erro || 'Não consegui importar esse arquivo.'; btn.disabled = false; return; }
      const partes = [`${plural(j.criados, 'treino importado', 'treinos importados')}`];
      if (j.existentes) partes.push(`${plural(j.existentes, 'já estava', 'já estavam')} aqui`);
      if (j.invalidos) partes.push(`${plural(j.invalidos, 'ignorado', 'ignorados')} por formato inválido`);
      res.textContent = `Pronto: ${partes.join(', ')}. Atualizando a página…`;
      setTimeout(() => location.reload(), 2000);
    } catch (e) {
      res.textContent = 'Não consegui ler o arquivo ou faltou conexão. Tente de novo.';
      btn.disabled = false;
    }
  });
})();
