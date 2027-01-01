# OBDsite — instruções do projeto

Site da Organização Brasileira de Dardos (obdardos.com.br). Django 4.2 + PostgreSQL,
hospedado no Railway.

## Documentação

A documentação do site está em `OBD-master/documentacao/DOCUMENTACAO-OBDSITE.md`
(a versão em página é `documentacao-obdsite.html`, com o mesmo conteúdo).

**Sempre que uma alteração mudar algo descrito nessa documentação, atualize a
documentação no mesmo commit da alteração.** Não é preciso o usuário pedir.

Vale para: regra de negócio nova ou alterada, tela nova ou que mudou de endereço,
campo novo no banco, rotina operacional que passou a funcionar de outro jeito,
armadilha nova descoberta, e item da seção 10 (Pontos em aberto) que foi resolvido.

Não vale para: ajuste de cor, tamanho ou espaçamento, e correção de bug que não muda
a regra. Documentação que muda à toa perde a confiança de quem lê.

**Atualize também a data de revisão do cabeçalho**, em dois lugares: a linha
`Última revisão:` no `.md` e o campo `<b>Revisão</b>` no `.html`. Uma data velha faz o
leitor duvidar do resto do documento.

Ao atualizar, avise no fim da resposta qual seção foi mexida, porque o usuário mantém
uma cópia desse arquivo como conhecimento de um Projeto no Claude Desktop e precisa
subir a versão nova de lá.

## Comunicação

O usuário é Guilherme Altomar, administrador da OBD, e não é desenvolvedor.
Responda sempre em português. Explique o "porquê" das coisas, não só o "o quê".

## Deploy

Commit direto na `main` e `git push`. O Railway publica sozinho. O `Procfile` roda
`collectstatic` e `migrate` a cada deploy, então migrações sobem automaticamente.

## Ao remover código

Apagar uma consulta e esquecer a variável dela no dicionário de contexto derruba a página
com `NameError`, e nem o `manage.py check` nem a compilação dos templates pegam isso —
só quem abre a página. Já aconteceu: o perfil público ficou dando erro 500 depois de uma
limpeza.

Depois de remover qualquer código, rode `python3 ferramentas/nomes_indefinidos.py` na
pasta `OBD-master`. Ele aponta nomes que são usados mas ninguém define.

## Se o site sair do ar depois de um deploy

O redirecionamento de http para https depende do `SECURE_PROXY_SSL_HEADER`. Se o site
entrar em laço de redirecionamento, ponha **`SECURE_SSL_REDIRECT=False`** nas variáveis
do Railway e reinicie — desliga na hora, sem precisar de deploy.

## Consultas de manutenção no Railway

Rodam na aba **Console do serviço do site** (não do Postgres), com
**`/app/.venv/bin/python manage.py shell`**, com o caminho inteiro. O Python do container fica
numa pasta própria (`/app/.venv`) que o console não põe no PATH, então nem `python` nem
`python3` são encontrados. Já funcionou com `python3`, até o Railway mudar a montagem do
container; em novembro de 2026 parou. Se o caminho mudar de novo, descubra com
`ls -d /opt/venv/bin/python* /app/.venv/bin/python*`. É de lá que o
`postgres.railway.internal` do `DATABASE_URL` resolve.

Ao passar um bloco com laços para o usuário colar no console, embrulhe em
`exec('''...''')`. O console interativo exige linha em branco depois de cada bloco
indentado e quebra com um trecho colado de uma vez. Do computador do usuário, o
caminho é `railway connect Postgres`, que abre um túnel temporário; **nunca** religar o
acesso público do banco, que foi desligado de propósito.

## Armadilhas que já causaram problema

- **Toda tag de template tem que caber numa única linha.** Vale para `{% %}`, `{{ }}` e
  também para o comentário `{# #}`. O tokenizador do Django é compilado sem `re.DOTALL`:
  uma abertura que só fecha na linha seguinte deixa de ser tag, e o Django não avisa
  nada. Já aconteceu duas vezes — com 171 tags `{% %}` estragadas por um autoformatador
  de HTML (7 telas fora do ar), e com um comentário `{# #}` de três linhas escrito à mão,
  que apareceu como texto na notícia e, pior, teve o `<a>` e o `<img>` de dentro dele
  interpretados pelo navegador como etiquetas de verdade, deixando a imagem sem o link
  dela. Por isso: **não deixe autoformatador de HTML rodar nos templates**, e depois de
  mexer em qualquer template rode `python3 ferramentas/tags_quebradas.py` na pasta
  `OBD-master`.
- **`TournamentResult.date` é a data de realização e o robô nunca pode reescrevê-la numa
  recaptura.** Ela nasce com o dia da primeira captura e o administrador corrige no painel.
  Torneios anteriores a 12/12/2026 podem ainda ter o dia da última captura.
- **"Hoje" e "este ano" saem de `hoje_na_obd()`**, em `core/datas.py`. O servidor roda em
  UTC, e nele o dia vira às 21h de Brasília. **Hora digitada no admin** (prazo de inscrição,
  data de evento) fica gravada como se fosse UTC: compare com `agora_no_relogio_da_obd()`,
  nunca com `timezone.now()`, senão o prazo vence 3 horas antes. Os botões "Hoje" e "Agora"
  do admin também dão hora de Brasília, por causa de `obd/templates/admin/base_site.html`:
  não apague esse arquivo.
- **Nunca ponha um `Decimal` em `<input type="number">`.** Em pt-br ele sai como `400,00`, o
  navegador mostra o campo vazio, e salvar de novo apaga o valor.
- **Duas folhas de estilo se atropelam** (`dartboard-theme.css` clara e `style.css`
  escura), produzindo texto escuro sobre fundo escuro. Escope as regras de CSS
  (`.card .card-title`, nunca `.card-title` solto).
- **O fim de uma etapa da Liga Nacional não pode ser deduzido dos dados.** Uma etapa
  pode terminar com jogos pendentes. Quem encerra é o administrador, pelo campo
  `in_progress`.
- **O endereço do admin do Django vem da variável `ADMIN_URL`**, não é fixo. Nunca
  escreva `/admin/` à mão no código: o limite de tentativas acha a tela de entrada por
  `reverse('admin:login')`, e fixar o caminho faria o admin perder essa proteção em
  silêncio se o endereço mudasse.
- **`authenticate()` tem que receber o `request`.** Sem ele o Django dispara
  `user_login_failed` com `request=None`, e o limite de tentativas de login não conta a
  tentativa. Foi assim que a primeira versão dessa proteção não funcionou.
- **E-mail de usuário nunca copia a caixa da OBD.** Envie por
  `obd/core/emails.py`: `enviar_para_usuario` vai só para o destinatário (é por ali que
  passam o link de redefinição e a senha do cadastro), e `avisar_administracao` avisa a
  OBD com um texto próprio, sem nada que dê acesso a uma conta.
- **`DEFAULT_FROM_EMAIL` é o remetente, não a caixa da OBD.** É `noreply@obdardos.com.br`
  e não tem caixa postal. Avisos para a administração vão para `settings.EMAIL_AVISOS`.
  Mandar para o remetente faz a mensagem sumir sem erro e sem rastro — já aconteceu.
- **A mesma pessoa nunca disputa uma etapa com dois nomes diferentes.** Ela pode usar
  nomes diferentes em etapas diferentes, e por isso um jogador tem vários apelidos do
  N01 (`ApelidoN01`). Mas duas estatísticas do mesmo torneio para o mesmo jogador são
  sempre duplicidade, nunca resultado legítimo.
