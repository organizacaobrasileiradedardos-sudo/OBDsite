# Documentação do site da OBD

**Organização Brasileira de Dardos — obdardos.com.br**

Última revisão: 1º de janeiro de 2027.

Este documento descreve como o site funciona por dentro: quais telas existem, o que
cada uma faz, de onde vêm os números que elas mostram e quais regras de negócio estão
embutidas no código. Ele foi escrito para duas situações: consulta humana e uso como
base de conhecimento para o Claude.

---

## 1. Visão geral

O site é uma aplicação **Django 4.2** em Python, hospedada no **Railway**, com banco
**PostgreSQL**. Ele tem três finalidades:

1. **Vitrine pública** — notícias, eventos, documentos, rankings, hall dos campeões e
   perfis de jogadores, tudo acessível sem login.
2. **Área do jogador** — perfil, foto, histórico de torneios, senha.
3. **Área administrativa** — captura automática de estatísticas do N01 Darts,
   importação de planilhas de ranking, e gestão de ligas.

O ponto que mais distingue este site de um site institucional comum é que **os dados
esportivos não são digitados à mão**. Eles são raspados da plataforma N01 Darts por um
robô, ou importados de planilhas Excel. Boa parte da complexidade do sistema existe para
resolver um único problema difícil: *descobrir se o "Bruno Amaro" que apareceu no N01 é o
mesmo "Bruno Amaro" que já tem conta no site.* A seção 6 trata disso em detalhe.

### Tecnologias

| Camada | Escolha |
|---|---|
| Framework | Django 4.2.11, Python 3.9 |
| Banco | PostgreSQL (Railway) |
| Servidor | gunicorn |
| Arquivos estáticos | whitenoise (`CompressedManifestStaticFilesStorage`) |
| Imagens enviadas | Cloudinary |
| E-mail | Resend |
| Front-end | Bootstrap 5.3.3 + Bootstrap Icons 1.11.3, CSS próprio |
| Calendário | FullCalendar 5.11.3 |
| Raspagem | requests + BeautifulSoup |
| Planilhas | pandas + openpyxl |
| Analytics | Umami (auto-hospedado no Railway) |
| Monitoramento | Scout APM |

### Por que Cloudinary

O sistema de arquivos do Railway é **efêmero**: tudo que for gravado em disco desaparece
no próximo deploy. Por isso nenhuma imagem enviada por formulário pode ser guardada
localmente. Toda foto de notícia, de galeria e de perfil vai para o Cloudinary, e o banco
guarda apenas a referência. Isso não é uma preferência estética — é uma necessidade da
hospedagem.

---

## 2. Estrutura do projeto

```
obd/
├── settings.py, urls.py, wsgi.py      configuração e rotas raiz
├── core/                              o site público
│   ├── models.py                      Event, News, NewsImage, Document,
│   │                                  TournamentResult, PlayerTournamentStat
│   ├── views.py                       home, rankings públicos, notícias,
│   │                                  documentos, eventos, painel Liga Nacional
│   ├── obdlib/webscraping/n01.py      o robô de captura do N01
│   ├── management/commands/           tarefas de linha de comando (agendamento)
│   └── templates/                     os 34 templates do site inteiro
├── dashboards/
│   ├── administrators/                área do administrador
│   │   ├── views.py                   captura, importações, mesclagem
│   │   ├── leagues/                   League, OrderOfMeritEntry,
│   │   │                              NationalRankingEntry
│   │   ├── divisions/, champions/    o que sobrou do modelo antigo de liga
│   │   └── enviroments/
│   └── players/                       área do jogador
│       ├── views.py                   login, senha, painel
│       ├── profiles/                  Profile (`nakka`) e ApelidoN01
│       ├── stats/
│       └── treinos/                   Meus Treinos (SessaoTreino)
├── subscriptions/                     cadastro de novo usuário
└── updates/
```

**Todos os 34 templates ficam numa única pasta**, `obd/core/templates/`, mesmo os que
pertencem a outras áreas. Não há subpastas por app.

---

## 3. Mapa de telas

### 3.1 Área pública (sem login)

| URL | View | Template | O que faz |
|---|---|---|---|
| `/` | `core.views.index` | `index.html` | Home: banner (ver 5.17), estatísticas gerais, campeões da etapa, notícias e documentos recentes |
| `/obd/players/` | `public_players` | `user_public_players.html` | Lista de jogadores; o card inteiro é clicável e leva ao perfil |
| `/profile/public/<pin>/show/<nome>-<sobrenome>/` | `profiles.publicprofile` | `user_public_profile.html` | Perfil público do jogador |
| `/profile/claim/<pin>/` | `profiles.claim_account` | `claim_account.html` | "É você? Reivindique" — assume um cadastro provisório |
| `/dashboard/public/obd/merit/ranking/view` | `leagues.orderofmerit` | `user_public_order_of_merit.html` | Order of Merit (premiação em R$) |
| `/dashboard/public/obd/national/ranking/view` | `leagues.national_ranking` | `user_public_national_ranking.html` | Ranking Nacional (pontos) |
| `/obd/league/all/champions` | `champions.champions` | `user_public_all_champs.html` | Hall dos Campeões, separado por tipo de torneio (ver 5.7) |
| `/eventos/` | `events_list` | `events.html` | Calendário de eventos, com os cartões de "Inscrições abertas" no topo |
| `/eventos/<pk>/` | `inscricoes.detalhe_evento` | `evento_detalhe.html` | Página do evento: dados, inscrição e lista pública de inscritos (ver 5.16) |
| `/noticias/` | `news_list` | `news.html` | Lista de notícias |
| `/noticias/<pk>/` | `news_detail` | `news_detail.html` | Notícia completa com galeria |
| `/documentos/` | `documents_list` | `documents.html` | Regras, estatuto e outros PDFs |
| `/obd/` | `obd_organization` | `obd_organization.html` | Página institucional |
| `/subscribe/` | `subscriptions.subscribe` | `subscription.html` | Cadastro de novo usuário |

### 3.2 Restrito a quem tem login

| URL | View | Template | Observação |
|---|---|---|---|
| `/obd/leagues/` | `public_leagues` | `user_public_leagues.html` | **Painel da Liga Nacional.** Único item do menu público que exige login |

Quem não estiver logado é levado para a tela de login com a mensagem *"Página de acesso
exclusivo para usuários logados. Crie seu login ou faça o login"*. Ver seção 5.3.

### 3.3 Área do jogador

| URL | View | Template |
|---|---|---|
| `/dashboard/players/dashboard/player/login` | `loginuser` | `login.html` |
| `.../login/recovery/password` | `recoverypassword` | `login.html` |
| `.../login/recovery/password/confirm/<uidb64>/<token>` | `password_reset_confirm` | `password_reset_confirm.html` |
| `/dashboard/players/dashboard/player/` | `dashboard` | `dashuser.html` |
| `/dashboard/profiles/dashboard/player/profile/view/` | `profiles.config` | `profile_view.html` |
| `/dashboard/treinos/` | `treinos.meus_treinos` | `treinos.html` |
| `/dashboard/treinos/salvar/` | `treinos.salvar` | — (a tela grava cada mão por aqui) |
| `/dashboard/treinos/cancelar/` | `treinos.cancelar` | — (botão "Cancelar treino": apaga o treino em andamento) |
| `/inscricoes/minhas/` | `inscricoes.minhas_inscricoes` | `minhas_inscricoes.html` |
| `/inscricoes/evento/<pk>/inscrever/` | `inscricoes.inscrever` | — (botão "Inscrever-me") |
| `/inscricoes/evento/<pk>/cancelar/` | `inscricoes.cancelar` | — (botão "Cancelar") |

A área do jogador tem hoje apenas essas telas. Inscrição em liga, histórico de partidas e
geração de relatório saíram junto com o módulo legado (seção 8).

**Minhas Inscrições** (item do menu lateral) lista os torneios em que o jogador se inscreveu
pelo site, com a situação do pagamento, e deixa cancelar enquanto vale (ver 5.16).

**O login volta para a página de onde a pessoa veio.** Quem toca em "Entrar para me
inscrever" chega ao login com `?next=/eventos/<pk>/` e, depois de entrar, volta para o
torneio, em vez de cair no Dashboard. Só são aceitos endereços do próprio site: um `next`
apontando para fora é ignorado, porque viraria um redirecionamento aberto, recurso comum em
golpes de phishing.

**Meus Treinos** (item do menu lateral) é onde o atleta lança os próprios treinos. Há
três tipos de treino, *Fechamentos 121–130*, *100 Dardos* e *Volta ao Relógio*; as regras
estão nas seções 5.11, 5.12 e 5.14. A página abre numa **vitrine com um card por treino**,
cada um com uma imagem própria, uma linha sobre o treino e quantos treinos o atleta já fez.
O treino só abre ao tocar no card. Dentro dele há o botão "Todos os treinos", para voltar, e
as abas para trocar de treino direto. O endereço guarda o treino aberto (`#fechamentos`,
`#cem` ou `#relogio`), e sem nada no fim ele abre na vitrine. As imagens dos cards são desenhos em SVG feitos para o site,
em `core/templates/_treinos_capas.html`. Treino novo ganha card novo ali. Cada atleta só vê
e só grava os treinos dele: o dono da sessão vem sempre do login, nunca do que o navegador
manda.

**Cancelar treino:** o treino em andamento tem o botão *Cancelar treino*, ao lado do
*Desfazer*, que pede um segundo toque para confirmar. Vale no meio do treino ou logo depois
de tocar em *Novo treino*, antes do primeiro dardo. O treino é **apagado** do servidor
(`/dashboard/treinos/cancelar/`), como se nunca tivesse começado, e não entra no resumo, nos
gráficos nem no histórico. Treino concluído não tem o botão. No Fechamentos, só o treino mais
recente, ainda sem os 10 valores fechados, pode ser cancelado. Se havia um treino anterior
interrompido, ele volta a ser o treino em andamento, como era antes do *Novo treino*.

### 3.4 Área do administrador

| URL | View | Template | O que faz |
|---|---|---|---|
| `/dashboard/administrators/dashboard/admin/` | `dashboard` | `dashadmin.html` | Painel inicial |
| `.../admin/players/view` | `members` | `admin_user_list.html` | Lista de associados |
| `.../admin/scraping/` | `scraping_dashboard` | `scraping_dashboard.html` | **Captura de dados N01** |
| `.../admin/scraping/run/` | `run_capture` | — | Executa uma captura |
| `.../admin/scraping/prize/<id>/` | `update_tournament_prize` | — | Grava a premiação de torneio avulso |
| `.../admin/scraping/data/<id>/` | `update_tournament_date` | — | Corrige a data de realização |
| `.../admin/scraping/andamento/<id>/` | `update_tournament_progress` | — | Liga/desliga "em andamento" |
| `.../admin/scraping/tipo/<id>/` | `update_tournament_category` | — | Grava o tipo do torneio |
| `.../admin/scraping/excluir/<id>/` | `delete_tournament` | — | Apaga uma captura |
| `.../admin/order-of-merit/` | `order_of_merit_dashboard` | `order_of_merit_dashboard.html` | Importar Order of Merit |
| `.../admin/order-of-merit/import/` | `import_order_of_merit` | `import_review.html` | Tela de conferência |
| `.../admin/order-of-merit/import/confirmar/` | `confirm_order_of_merit` | — | Grava o que foi conferido |
| `.../admin/national-ranking/...` | idem | idem | Mesmo fluxo, para pontos |
| `.../admin/merge-players/` | `merge_players_dashboard` | `merge_players_dashboard.html` | Mesclar cadastros duplicados |
| `/inscricoes/painel/` | `inscricoes.painel` | `painel_inscricoes.html` | **Inscrições em Torneios**: torneios com inscrição e seus totais |
| `/inscricoes/painel/evento/<pk>/` | `inscricoes.painel_evento` | `painel_inscricoes_evento.html` | Inscritos de um torneio, pagamentos e lista para o N01 |
| `/inscricoes/painel/inscricao/<pk>/pago/` | `inscricoes.marcar_pago` | — | Marca ou desmarca "pago" |
| `/inscricoes/painel/inscricao/<pk>/remover/` | `inscricoes.remover` | — | Remove uma inscrição |

O acesso a tudo aqui é controlado por dois decoradores empilhados:

```python
@login_required
@permission_required('profiles.has_admin_role', raise_exception=True)
```

`has_admin_role` é uma permissão personalizada declarada no `Meta` do modelo `Profile`.
Não basta ser `is_staff` do Django.

### 3.5 O que foi removido

Todo o modelo antigo de liga online foi retirado do código (seção 8). Saíram 13 telas,
duas camadas de views inteiras e as rotas correspondentes:

| Removido | O que era |
|---|---|
| `admin_adm_leagues.html`, `admin_players_leagues.html` | Gestão de ligas e jogadores da liga |
| `admin_ranking_show.html`, `user_ranking_show.html` | Ranking de uma divisão |
| `user_open_leagues.html` | Inscrição em liga |
| `user_result_submit.html` | Lançamento de resultado pelo jogador |
| `user_matches_show.html`, `user_all_games.html`, `user_audit_matches.html` | Minhas partidas e relatórios |
| `user_public_match_result.html` | Relatório de partida |
| `create_league.html`, `user_public_ranking_show.html`, `user_public_players_leagues.html` | Criar liga e páginas públicas de liga/divisão |
| `results/views.py`, `results/urls.py`, `results/forms.py` | Lançamento e validação de resultado |
| `fixtures/views.py`, `fixtures/urls.py`, `fixtures/forms.py` | Tabela de confrontos |
| `core/obdlib/fixturing.py` | Gerador de confrontos todos-contra-todos |
| `leagues/forms.py` | Formulário de criação de liga |
| `bkp_views_2.py`, `bkp__views__.py` | Cópias de segurança antigas |

De `leagues/views.py` sobraram **duas** funções: `orderofmerit` e `national_ranking`, os
dois rankings públicos. De `players/views.py` saíram inscrição, histórico e relatórios.

Saíram também os atalhos que apontavam para essas telas: três na barra lateral do jogador
(*Meus Torneios*, *Ver meu histórico*, *Gerar relatório*) e um na do administrador
(*Backup de Resultados*), além da fila de validação de partidas no painel do
administrador.

**Computação morta que saiu junto.** A tela inicial calculava, a cada carregamento,
agregados de partidas e resultados, contagens de fase de liga e um bloco inteiro de
estatísticas por torneio — **nada disso era exibido**. O template não usava nenhuma
dessas variáveis. O mesmo valia para uma consulta de partidas no perfil público.

## 4. Modelo de dados

### 4.1 Os modelos que importam hoje

**`TournamentResult`** — um torneio capturado do N01. **Atenção:** na Liga Nacional, cada
divisão é um `TournamentResult` separado. Uma etapa com 4 divisões gera 4 registros.

| Campo | Observação |
|---|---|
| `name` | Ex: `3ª ETAPA LIGA NACIONAL OBD 2026 - DIVISÃO A` |
| `source_url` | URL do N01 de onde veio |
| `date` | Data de realização. Nasce com o dia da primeira captura, corrige-se no painel, e recapturar não mexe nela (ver 7.1) |
| `created_at` | Primeira captura; nunca muda. É o que ordena as etapas da Liga Nacional |
| `prize_value` | Só para torneios avulsos (ver 5.2) |
| `in_progress` | Etapa ainda em disputa (ver 5.4) |
| `category` | Tipo do torneio, que define o bloco do Hall dos Campeões (ver 5.7) |

**`PlayerTournamentStat`** — a linha de um jogador num torneio: `rank`, partidas, legs,
médias, contagens de 100+/140+/170+/180, melhor leg, maior fechamento.
`tournament` é `CASCADE`; `player` é `SET_NULL`.

**`League`** — no uso atual, **uma etapa de ranking**, não uma liga. Cada linha de
cabeçalho de planilha importada vira uma `League`. Campo `scope` distingue Order of Merit
de Ranking Nacional. O campo `category` guarda o tipo de torneio e é o que manda no Hall
dos Campeões (ver 5.7).

**`OrderOfMeritEntry`** — valor em R$ de um jogador numa etapa.
`unique_together = ('player', 'league')`.

**`NationalRankingEntry`** — pontos de um jogador numa etapa. Mesma restrição.

**`Profile`** — extensão do `User` do Django. Campos importantes:

| Campo | Para que serve |
|---|---|
| `nakka` | **O apelido principal do jogador no N01.** A chave que liga a conta do site à identidade dele no N01. Obrigatório no formulário de perfil e validado como único. Apelidos adicionais ficam em `ApelidoN01` (ver 6.4) |
| `pin` | Identificador usado nas URLs públicas |
| `is_verified` | `False` = cadastro provisório criado por robô/importação, ainda não reivindicado |
| `photo` | Foto do jogador |

**`SessaoTreino`** (app `treinos`) — um treino de um jogador em Meus Treinos.

| Campo | Observação |
|---|---|
| `jogador` | `User` dono do treino (`CASCADE`) |
| `tipo` | `fechamentos` (Fechamentos 121–130), `cem` (100 Dardos) ou `relogio` (Volta ao Relógio). Tipo novo exige uma migração só para atualizar a lista de opções, sem mexer em dados |
| `codigo` | Número do treino mostrado na tela, no formato `20261207_153045` (data e hora em que começou). Único por jogador e tipo |
| `data` | Dia do treino |
| `dados` | O treino inteiro em JSON, no formato que a tela usa: tentativas, mãos em andamento e estouros (Fechamentos); número, vizinhos e a lista de dardos (100 Dardos); área e a lista de acertos e erros (Volta ao Relógio) |
| `origem` | `site` para os lançados aqui; `importado` para os que vieram de um arquivo de histórico (ver 5.13) |

O treino fica num campo JSON, e não espalhado em tabelas, porque a tela salva e recarrega
a sessão inteira a cada mão. Um tipo de treino novo também não precisa de tabela nova.

**`Event`** (app `core`) — um evento do calendário. Além de título, data, local, tipo e
flyer, guarda os dados da inscrição pelo site (ver 5.16):

| Campo | Observação |
|---|---|
| `inscricoes_pelo_site` | Liga o botão "Inscrever-me" na página do evento |
| `inicio_inscricao` | A partir de quando dá para se inscrever, em hora de Brasília. Vazio: abre assim que o evento é salvo com as inscrições ligadas. Tem que ser antes do prazo |
| `prazo_inscricao` | Até quando dá para se inscrever ou cancelar, em hora de Brasília. Vazio: até o início do evento (`event_date`) |
| `valor_inscricao` | Valor em R$, mostrado na página e no e-mail. Vazio: "valor a confirmar pela OBD" |
| `registration_link` | Link de inscrição **fora** do site (formulário, WhatsApp). Só aparece se as inscrições pelo site estiverem desligadas |

**`Inscricao`** (app `inscricoes`) — um jogador inscrito num evento.

| Campo | Observação |
|---|---|
| `evento` | `Event` (`PROTECT`: o admin não deixa apagar um evento que já tem inscritos) |
| `jogador` | `User` (`CASCADE`). Um jogador só tem uma inscrição por evento (restrição `uma_inscricao_por_jogador`) |
| `criada_em` | Quando se inscreveu |
| `pago`, `pago_em` | Marcados pelo administrador no painel; `pago_em` em hora de Brasília |

Quando o jogador cancela, a linha é apagada: só existe inscrição que vale.

**`BannerInicial`** (app `core`) — banner do topo da página inicial, com período no ar (ver
5.17). Campos: `titulo` (só para o admin), `video` (Cloudinary, `resource_type='video'`),
`imagem` (Cloudinary), `link`, `texto_alternativo`, `inicio`, `fim` (hora de Brasília) e
`ativo`. Precisa de vídeo ou imagem; com os dois, a imagem é a capa do vídeo.

**`News`, `NewsImage`, `Document`** — conteúdo editorial, alimentado pelo admin
do Django. `News` tem três campos de endereço que é fácil confundir — `image_url`,
`image_link` e `link` (ver 7.4).

### 4.2 Relações principais

```
User ──1:1── Profile  (nakka, pin, is_verified)
 │
 ├──1:N── PlayerTournamentStat ──N:1── TournamentResult
 ├──1:N── OrderOfMeritEntry     ──N:1── League
 ├──1:N── NationalRankingEntry  ──N:1── League
 ├──1:N── SessaoTreino           (Meus Treinos)
 └──1:N── Inscricao             ──N:1── Event (calendário)

News ──1:N── NewsImage
```

### 4.3 Cuidado: dois modelos chamados `Event`

Existem **dois** modelos com esse nome:

- `obd/core/models.py` → `Event` — **este é o usado**, alimenta o calendário
- `obd/dashboards/administrators/events/models.py` → `Event` — legado, não usado

Ao mexer em eventos, confirme que está no `core`.

---

## 5. Regras de negócio

Esta é a seção mais importante do documento. São as decisões que não dá para deduzir
lendo o código superficialmente.

### 5.1 Ranking Nacional: só os 8 melhores resultados

Um jogador que participa de mais de 8 etapas **da mesma temporada** não soma tudo. Apenas os
8 maiores resultados do ano entram no total; os demais aparecem na tabela riscados em cinza.
Cada temporada começa do zero (ver 5.15).

```python
counted_league_ids = {
    league_id for league_id, _ in sorted(
        values_by_league.items(), key=lambda item: item[1], reverse=True
    )[:NATIONAL_RANKING_BEST_OF]
}
```

**Desempate é alfabético.** Quando dois jogadores têm o mesmo total, a ordem é pelo nome:

```python
ranking.sort(key=lambda x: (-x['total'],
                            x['player'].first_name.lower(),
                            x['player'].last_name.lower()))
```

A colocação exibida respeita empates de verdade: 1º, 2º, 2º, 4º — não 1º, 2º, 3º, 4º.

### 5.2 Premiação distribuída: duas fontes que não podem se somar duas vezes

O número "Premiação Distribuída" da home vem de **duas** origens:

1. `OrderOfMeritEntry.value` — os valores da Liga Nacional, importados por planilha.
2. `TournamentResult.prize_value` — preenchido à mão no painel de captura, com **o que a
   planilha do Order of Merit não tem**:
   - num **torneio avulso**, toda a premiação paga (o Tour Online, por exemplo, que
     distribuiu R$ 400,00 por etapa e não tem Order of Merit);
   - numa **etapa da Liga Nacional**, só a premiação paga fora da planilha. Em 2026 foi a
     **Premiação de Performance**, de R$ 350,00 por etapa, que não entra no ranking do Order
     of Merit. O que está na planilha não vai aqui, senão conta duas vezes.

   Numa etapa com divisões (uma linha por divisão no painel), o valor vai em **uma linha só**.
   Diferente da data, a premiação não é copiada para as outras divisões, e o site soma todas.

```python
obd_numbers['prize_total'] = order_of_merit_prize_total + standalone_prize_total
```

**O número é do ano e zera na virada, à meia-noite de Brasília.** O rótulo na tela diz
"Premiação Distribuída em *ano*". As duas fontes são filtradas cada uma pela sua data:

- Order of Merit pela **data da etapa** (`League.start_date`), que vem da célula B2 da
  planilha e nunca muda.
- Premiação avulsa pela **data de realização** (`TournamentResult.date`). Até 12/12/2026
  era pela data da primeira captura, porque `date` mudava a cada recaptura; hoje não muda
  mais (ver 9.11). Um torneio jogado em 31/12 e capturado em 1º/1 conta no ano certo,
  desde que a data seja corrigida no painel.

Até 11/11/2026 o número misturava os dois recortes — o Order of Merit de todos os anos com
a premiação avulsa só do ano — e não era nem anual nem acumulado. A OBD decidiu que ele é
anual.

Conferência de 2026, em 12/12/2026: Liga Nacional R$ 2.719,99 (Order of Merit) +
R$ 1.050,00 (Premiação de Performance), Tour Online R$ 1.600,01, Campeonato Brasileiro
R$ 1.700,00 e Grand Prix R$ 930,00 (calculado pela diferença), total de **R$ 8.000,00**.

> **O ano é contado no horário de Brasília, não no do servidor.** O servidor roda em UTC
> (`TIME_ZONE = 'UTC'`), e pelo relógio dele o ano vira às **21h de 31 de dezembro** em
> Brasília. `hoje_na_obd()`, em `core/datas.py`, converte para `America/Sao_Paulo` antes de
> pegar o dia. O fuso vem do `pytz`, que traz a própria tabela e não depende do container.
> O "Torneios Realizados em *ano*" usa o mesmo ano, então também vira à meia-noite daqui.

**Regra operacional:** nunca preencha `prize_value` numa etapa da Liga Nacional. O valor
dela já entra pelo Order of Merit, e preencher os dois conta em dobro. O próprio campo
avisa isso no `help_text`.

### 5.3 Painel da Liga Nacional

A tela `/obd/leagues/` mostra, por divisão: jogos realizados, 180's, maior fechamento,
melhor leg, e um banner de jogos pendentes.

**Qual etapa aparece**, em ordem de prioridade:

1. A etapa pedida na URL (`?etapa=...`, vinda do combobox);
2. senão, a etapa **em andamento**, se houver;
3. senão, a **última concluída**.

**Ordenação por `created_at`, não por `date`.** `created_at` é `auto_now_add` e nunca muda;
`date` é a data de realização, que o administrador pode corrigir à mão.

**Jogos pendentes** são calculados assumindo turno único, todos contra todos:

```python
possible = entrants * (entrants - 1) // 2
played   = sum(s.matches_played for s in stats) // 2   # cada jogo conta 2x
pending  = max(possible - played, 0)
```

> **Regra de negócio importante:** o número de jogos pendentes **não** indica que a etapa
> acabou. Uma etapa da Liga Nacional pode ser encerrada mesmo com jogos pendentes. Foi
> justamente por isso que o campo `in_progress` foi criado — o fim de uma etapa é uma
> decisão do administrador, não algo dedutível dos dados.

### 5.4 O sinalizador `in_progress`

Enquanto uma etapa está marcada como em andamento:

- o campeão **não** é registrado no Hall dos Campeões (o rank 1 é só o líder do momento);
- a etapa **não** aparece nos campeões da tela inicial;
- ela **não** conta em "Torneios Realizados no ano";
- ela aparece no painel da Liga Nacional e é ela que o agendamento recaptura.

Quando o administrador desmarca, o campeão é registrado **naquele momento**, a partir dos
dados já gravados — não é preciso recapturar:

```python
if was_in_progress:
    champion = register_champion_from_tournament(tournament)
```

E o caminho inverso também limpa: **marcar uma etapa como em andamento apaga o campeão
que estivesse registrado para ela**. Isso importa porque o registro do campeão é feito
com `get_or_create` e, antes, nada o apagava — bastava a etapa ter sido capturada uma vez
sem a marcação para o campeão ficar no Hall para sempre, mesmo depois de a etapa voltar a
ficar em disputa.

Como reforço, o Hall dos Campeões também **exclui da tela** os campeões de qualquer etapa
que esteja em andamento, mesmo que o registro ainda exista no banco.

### 5.5 Eventos em andamento no calendário

Um evento que começou no passado e ainda não terminou é um evento **futuro**, não passado.
A lógica considera `end_date` quando ele existe:

```python
still_upcoming = Q(end_date__isnull=False, end_date__gte=now) | Q(end_date__isnull=True, event_date__gte=now)
already_past   = Q(end_date__isnull=False, end_date__lt=now)  | Q(end_date__isnull=True, event_date__lt=now)
```

Cada evento recebe uma cor distinta de uma paleta fixa (`EVENT_COLOR_PALETTE`), para que
dois eventos no mesmo dia sejam distinguíveis. Não há ícones no calendário.

### 5.6 O campo "Ativo" das notícias

`News.is_active = False` **esconde a notícia do site** sem apagá-la. Serve para dois
propósitos: tirar algo do ar preservando o registro, e escrever um **rascunho** antes de
publicar.

Uma notícia inativa não aparece na tela inicial nem na lista de notícias, e a página dela
devolve "não encontrada" para o público.

**Mas o administrador consegue abri-la**, para conferir como ficou antes de publicar. A
página mostra uma tarja amarela avisando que é rascunho, para não haver confusão com uma
notícia no ar. Sem isso, o único jeito de conferir seria ativar, olhar e desativar — e
nesse intervalo a notícia ficaria visível para todo mundo.

O caminho: no admin do Django, ao editar a notícia, use o botão **"Ver no site"** no
canto superior direito. Ele aparece porque o modelo define `get_absolute_url`.

### 5.7 Categorias do Hall dos Campeões

O Hall dos Campeões separa os títulos em quatro categorias, cada uma expandindo ao ser
clicada. **A página abre com todas fechadas** — a contagem no cabeçalho já diz o que existe
dentro de cada uma, e quem escolhe o que abrir é o usuário. As categorias são, nesta ordem:

- **Campeonato Brasileiro OBD**
- **Liga Nacional OBD**
- **Tour OBD**
- **Circuito Nacional OBD**

O Campeonato Brasileiro vem primeiro por ser o torneio mais importante do ano.

**O tipo é um campo de verdade no banco, e mora em dois lugares.** `TournamentResult.category`
é onde o administrador escolhe, na coluna *Tipo de Torneio* do painel de captura.
`League.category` é o que o Hall dos Campeões realmente lê, porque `Champion` aponta para
`League` e não para o torneio.

Ao salvar o tipo no painel de captura, o valor é repassado para a liga de mesmo nome. E
quando um campeão é registrado, a liga nasce já com o tipo do torneio.

O palpite pelo nome existe, mas só como **valor inicial**: quando um torneio é capturado
pela primeira vez, e na migração que preencheu os torneios que já existiam. Depois disso,
quem manda é o campo.

| Categoria | Cor | Ícone | Palpite inicial quando o nome contém |
|---|---|---|---|
| Campeonato Brasileiro OBD | preto | medalha | `campeonato brasileiro` |
| Liga Nacional OBD | dourado | troféu | `liga nacional` |
| Tour OBD | verde | globo | a palavra `tour` isolada |
| Circuito Nacional OBD | vermelho | alfinete de mapa | `circuito nacional` |
| Outros Torneios | cinza | estrela | nenhum dos anteriores |

Cada categoria tem uma cor, usada no cabeçalho do bloco, no ícone, na contagem, na tarja
do ano e no cabeçalho de cada card de campeão. São as **cinco variantes de
`.card-header-dartboard` que o tema do site define** — nenhuma cor foi inventada: a
variante cinza, acrescentada junto com o Campeonato Brasileiro, usa dois tons de cinza que
já estavam na paleta. A troca é feita por variáveis CSS (`--cat-cor`, `--cat-fundo`), então
as regras de estilo são as mesmas para todas as categorias; só os valores mudam.

O preto é o cabeçalho mais forte do tema, e por isso ficou com o Campeonato Brasileiro.
"Outros Torneios", que antes usava o preto, passou para o cinza — mais discreto, condizente
com o papel dele de recolher o que não é competição da OBD.

O palpite ignora maiúsculas e acentos, e testa `campeonato brasileiro`, `liga nacional` e
`circuito nacional` **antes** de `tour`, por serem mais específicas. Uma recaptura **não**
mexe no tipo — se mexesse, apagaria a correção feita à mão.

> **A última categoria, "Outros Torneios",** recolhe o que não é nenhuma das quatro — Opens,
> torneios avulsos, comemorativos — para que nenhum campeão desapareça da tela. Ela só
> aparece quando tem alguém dentro. As quatro categorias da OBD aparecem sempre, mesmo
> vazias, para a tela ter estrutura previsível.

Tudo isso está definido num lugar só, `obd/core/tournament_categories.py`: os nomes das
categorias, as cores, os ícones, os padrões do palpite e a ordem de exibição. Acrescentar
uma categoria nova é acrescentar uma entrada nesse dicionário e gerar a migração do novo
valor de `choices`.

> **Armadilha ao criar categoria: o identificador tem que caber no campo.** O slug vai para
> `TournamentResult.category` e `League.category`, que são `CharField`. Enquanto o limite
> era `max_length=20`, `campeonato-brasileiro` (21 caracteres) seria **truncado em
> silêncio** — e um valor truncado não casa com nenhuma categoria, então os campeões
> cairiam em "Outros". O limite foi para 40 quando essa categoria foi criada. Se um dia
> precisar de um slug mais longo, aumente o campo junto.

### 5.8 Por que o tipo mora na liga, e não só no torneio

Esta é a parte que já deu problema na prática, e vale entender.

**O robô reescreve o nome do torneio a cada captura.** Se o organizador muda o título no
N01, `TournamentResult.name` muda junto — mas a liga continua com o nome antigo, porque
ela foi criada lá atrás. Aconteceu com o Open São Roque:

```
liga    : 'Open São Roque (SP) 2026'
torneio : 'Open São Roque 2026 - OBD 21.02.2026'
```

Enquanto o Hall procurava o tipo pelo nome do torneio, esse campeão ficava órfão e caía em
"Outros Torneios", **mesmo com o tipo certo gravado no torneio**. Nenhuma tolerância a
maiúsculas ou acentos resolveria: não são grafias diferentes, são nomes diferentes.

Guardando o tipo na própria liga, a classificação passa a não depender de nome nenhum.
Uma vez gravada, ela sobrevive a qualquer renomeação futura.

**Quando o nome da liga já divergiu**, o repasse do painel de captura não encontra a liga.
Nesse caso o site avisa na tela, e a correção é feita uma vez em `/admin/` → **Ligas**, no
campo *Tipo de Torneio*, editável direto na listagem.

Dentro de cada categoria, os títulos continuam agrupados por ano, do mais recente para o
mais antigo, e o filtro de temporada no topo da página vale para todas elas ao mesmo
tempo.

**A grade muda conforme a categoria ter divisões ou não.** Na Liga Nacional cada etapa tem
quatro divisões, cada uma com seu campeão: ali os cards ficam **4 por linha** e a linha é
quebrada a cada etapa, de modo que uma etapa nunca divide a linha com outra. Nas demais
categorias, onde cada torneio tem um campeão só, a grade é de 3 por linha, sem quebras.

Isso não depende de a etapa ter sempre quatro divisões. Os campeões são agrupados por
etapa — o nome do torneio sem o sufixo `- DIVISÃO X`, via `chave_do_evento` — e a categoria
adota o formato de etapa quando **alguma** delas tem mais de um campeão. Uma etapa com três
ou cinco divisões continua ocupando a sua própria linha.

**A contagem no cabeçalho de cada categoria diz "N títulos em M torneios", e os dois
números são diferentes de propósito.** Na Liga Nacional cada divisão tem seu próprio
campeão, então uma etapa com quatro divisões rende quatro títulos num único torneio.

Esse número também **não bate** com "Torneios Realizados" da tela inicial, e não deveria:
a home conta eventos distintos do ano corrente com as divisões agrupadas (ver 5.2 e o
`_tournament_event_key`), enquanto o Hall conta títulos de todos os anos. São medidas
diferentes da mesma realidade.

### 5.9 Classificados para o Grand Prix

A tela do **Order of Merit** destaca em verde os **16 primeiros colocados da temporada**, que
são os convocados para o Grand Prix OBD, e desenha uma **linha de corte** logo depois do último
classificado. O número de vagas está em `VAGAS_GRAND_PRIX`, em `leagues/views.py` —
mudou o regulamento, muda ali.

**Todas as linhas classificadas recebem o mesmo verde, inclusive as três primeiras.** O
Order of Merit não tinha troféus nem cores de medalha para o pódio: eles existiam e foram
retirados, porque nesta tela o que interessa é quem disputa o Grand Prix, e um destaque
competindo com o outro só confunde a leitura.

A classificação segue a **ordem exibida na tela**, e não a colocação com empates. O
motivo é que o Grand Prix tem um número fixo de vagas — "16 vagas" são 16 pessoas — e a
tabela do Order of Merit numera as linhas em sequência (1, 2, 3, 4…), então o destaque
acompanha exatamente o que o leitor vê.

> **Ponto de atenção:** quando dois jogadores têm o mesmo total, a ordem entre eles é
> alfabética, que é o critério de desempate da ordenação. Se o empate cair bem na 16ª
> posição, a última vaga acaba decidida pelo alfabeto — o que provavelmente não é o que o
> regulamento pretende. Vale conferir com a diretoria se acontecer.

A linha de corte só aparece quando existe alguém depois dela: com 16 jogadores ou menos,
todos estão classificados e a linha não é desenhada.

### 5.10 O que os números da tela inicial realmente contam

Os rótulos da tela inicial são curtos, e por isso ambíguos. Esta seção existe porque
"Melhores Médias" pode ser lido de três jeitos diferentes, e só um está certo. Por isso, desde
11/11/2026, o título do quadro diz "Melhores Médias (em torneios)".

**A origem é sempre a mesma:** `PlayerTournamentStat`, que tem **uma linha por jogador por
torneio**, com os números que o N01 entrega já consolidados do torneio inteiro. O site
**não tem dados de partida individual** — `Fixture` e `Result` saíram do banco junto com o
modelo antigo de liga (seção 8). Nenhum número da tela inicial é por partida, e nenhum
pode ser, com os dados de hoje.

#### Os três quadros de líderes

Todos mostram **os 5 primeiros** e consideram só linhas vinculadas a um cadastro
(`player__isnull=False`) — uma estatística que não foi ligada a ninguém fica de fora.
**Nenhum dos três filtra por ano:** valem para todos os torneios já capturados.

| Quadro | O que é | Como é calculado |
|---|---|---|
| **Melhores Médias (em torneios)** | A melhor média de 3 dardos que o jogador fez **num torneio** | `Max(average_3_dart)` por jogador |
| **Melhores Fechadas** | O maior fechamento do jogador | `Max(high_finish)` por jogador |
| **180s** | O total de 180s do jogador, somando todos os torneios | `Sum(count_180)` por jogador |

> **"Melhor média" é a média de um torneio, não de uma partida nem da carreira.** Cada
> jogador aparece uma única vez, com o seu melhor torneio — é um recorde pessoal, não uma
> média de carreira. E como não há filtro de ano, um recorde de 2025 continua no quadro em
> 2026.

#### O bloco "OBD em Números *ano*"

O título traz o ano corrente, e só o número de jogadores não zera na virada. Aqui convivem recortes diferentes no mesmo bloco, e é o que mais engana:

| Número | Recorte real | O rótulo combina? |
|---|---|---|
| Torneios Realizados em *ano* | Ano corrente (horário de Brasília), por `date`, só com `in_progress=False` | sim |
| Jogadores Cadastrados | Todos, de todos os tempos | sim, não cita ano |
| Partidas Disputadas em *ano* | Ano corrente (horário de Brasília), pela data de realização do torneio (soma de `matches_played` dividida por 2, porque cada jogo conta nas duas pontas). Até 01/01/2027 somava todos os anos | sim |
| 180s em *ano* | Ano corrente (horário de Brasília), pela data de realização do torneio, inclusive etapa em andamento. Até 14/12/2026 somava todos os anos com o rótulo "180s no ano" | sim |
| Premiação Distribuída em *ano* | Ano corrente (horário de Brasília): Order of Merit pela data da etapa + `prize_value` pela data de realização (ver 5.2) | sim |

> **Os quatro números do ano dependem da data de realização estar certa.** Ela nasce com o dia
> da captura, e um torneio de dezembro capturado em janeiro conta no ano errado até alguém
> corrigir a data no painel (ver 7.1).

#### O card do campeão, e a armadilha de contar duas vezes

**`matches_played` e `legs_played` são gravados por jogador.** Os dois jogadores de uma
partida registram aquela mesma partida e aquelas mesmas legs, então **somar tudo dá o dobro
do que aconteceu em quadra**. Quem quiser o número real divide por 2.

O site erra isso com facilidade porque a soma crua parece certa. O card do campeão mostrou
**288 partidas** num Campeonato Brasileiro de 144, e **1140 legs** onde foram 570, até ser
corrigido em novembro de 2026. O painel da Liga Nacional e o bloco "OBD em Números" já
dividiam; o card era o único lugar que não.

> **Ao corrigir uma contagem dessas, cuidado com o que depende dela.** A média geral do card
> é ponderada pelas legs: `Σ(média × legs) / Σ(legs)`. A duplicação estava nos dois lados da
> divisão e **se cancelava sozinha** — a média sempre esteve certa. Dividir o denominador por
> 2 junto com o resto dobraria a média. Por isso a média usa a soma por jogador, e só os
> números exibidos usam a metade.

O que **não** duplica, e por isso é somado direto: 100+, 140+, 170+, 180s e
`count_100_plus_finish`, porque cada jogador conta só os arremessos dele. `matches_won` e
`legs_won` também não duplicam — toda partida e toda leg têm um só vencedor, o que os torna
a forma mais rápida de conferir se uma contagem está dobrada.

### 5.11 Meus Treinos: Fechamentos 121–130

O atleta tenta zerar cada valor de 121 a 130, um por vez, com até **5 mãos** de 3 dardos.

- **Fechou:** a mão deixou o restante em zero. A tentativa é registrada como ✅, com o
  número de mãos usadas, e a tela passa para o próximo valor.
- **Não fechou:** cinco mãos sem zerar. A tentativa é registrada como ❌ e a linha volta
  vazia para uma nova tentativa do mesmo valor. É a regra da antiga planilha do Guilherme.
- **Estouro:** a mão que passa do que restava **ou deixa 1** vale 0, porque com saída em
  duplo não existe fechar 1. O restante continua o da mão anterior e o jogo segue para a
  próxima mão.
- **Treino concluído:** os 10 valores fechados. Só o treino mais recente pode ser lançado;
  os anteriores ficam para consulta.

A tela grava a sessão inteira no servidor a cada mão lançada, uma gravação de cada vez e na
ordem em que aconteceram. Se a conexão cair ou o login expirar, ela avisa que a última mão
não foi salva.

No celular a tela usa um teclado próprio, que aparece logo abaixo da linha que está sendo
lançada, e só grava o número no **OK**. O teclado numérico do iPhone não tem botão de
confirmar perto dos números, e um teclado preso ao rodapé da tela ficava encoberto pela
barra do Safari.

A aba **Estatísticas** mostra, para o período escolhido (desde o início, 90 ou 30 dias,
ou os últimos 10 treinos): a taxa de fechamento, a % de fechamento de cada valor com os
3 mais difíceis em vermelho, a evolução treino a treino com a média dos últimos 5, a
média de mãos para fechar cada valor, as tentativas por treino e com quantas mãos o
atleta costuma fechar. Os gráficos são desenhados no navegador com a biblioteca d3,
carregada do jsDelivr, como o Bootstrap.

### 5.12 Meus Treinos: 100 Dardos

Cem dardos num número só, normalmente 20, 19 ou 16 (outros podem ser escolhidos). Cada
dardo é um toque num botão:

| Botão | Pontos | Conta como "na seção"? |
|---|---|---|
| Triplo, duplo ou simples **no número** | 3×, 2× ou 1× o número | Sim |
| Triplo, duplo ou simples **num vizinho** | 3×, 2× ou 1× o vizinho | Não |
| **Fora** (qualquer outro lugar) | 0 | Não |

Os vizinhos são os dois números ao lado no alvo: 5 e 1 para o 20, 7 e 3 para o 19, 8 e 7
para o 16. Eles aparecem na ordem em que se vê o alvo, por isso a tela troca a ordem
para os números da metade de baixo.

A cada 3 dardos fecha uma mão; 100 dardos são 33 mãos e mais 1 dardo. A tela mostra os
dardos na seção, a **média de 3 dardos** (pontos ÷ dardos × 3, inclusive os pontos dos
vizinhos) e os pontos de cada mão. O resumo por número só soma treinos completos, de 100
dardos, e separa para qual vizinho o atleta erra mais.

No computador dá para lançar pelo teclado, com as teclas de cima ou com o teclado numérico
lateral. As teclas seguem a ordem dos botões na tela, e cada botão mostra a sua no canto
(no celular, não):

| Tecla | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 0 |
|---|---|---|---|---|---|---|---|---|---|---|
| No 16 | T16 | D16 | 16 | T8 | D8 | 8 | T7 | D7 | 7 | Fora |

Ou seja: 1 a 3 no número, 4 a 6 no primeiro vizinho que aparece na tela, 7 a 9 no
segundo, 0 para fora. Segurar a tecla lança um dardo só. As letras da primeira versão (T,
D e S no número, A e F para o simples dos vizinhos, X para fora) continuam valendo.

Abaixo do resumo ficam três gráficos do número escolhido: a evolução da média de 3
dardos treino a treino (com a média dos últimos 5), onde caem os dardos (triplo, duplo e
simples no número, cada vizinho e fora) e quantas mãos tiveram 0, 1, 2 ou 3 triplos.

**O resumo e os gráficos acompanham o número escolhido para jogar.** Ao tocar num número,
escolher outro em "Outro…" ou começar um treino novo, eles passam a mostrar aquele número,
mesmo que ainda não haja treino completo nele. Ao abrir a página com um treino em
andamento, mostram o número desse treino. O filtro do resumo continua lá para consultar
outro número sem mudar o treino. Até 17/12/2026 o resumo ficava no número que estivesse
no filtro, e o atleta jogava no 19 olhando as estatísticas do 20.

### 5.13 Meus Treinos: treinos importados (importação removida)

Até 27/12/2026 havia um quadro **Importar histórico de treinos**, que trazia um arquivo
`.json` com treinos feitos fora do site. Ele serviu para trazer o histórico do app de treino
que o Guilherme usava no Claude antes do site e, com isso feito, **foi retirado**, junto com
o endereço `/dashboard/treinos/importar/` e o código que lia o arquivo.

Os treinos que já tinham sido importados continuam na conta. Eles têm `origem = importado` e
aparecem na tela como "importado". Os que vieram da antiga planilha não têm os pontos mão a
mão, porque a planilha não guardava esse detalhe, e a tela mostra "Fechou em N mãos". Por
isso o campo `origem` continua no banco.

**O arquivo de histórico nunca foi para o repositório.** O GitHub do site é público, e o
histórico é dado pessoal do atleta.

### 5.14 Meus Treinos: Volta ao Relógio

O atleta acerta do **1 ao 20, em ordem, e fecha no bull**, com quantos dardos precisar. Antes de começar ele
escolhe a área que vale para o treino inteiro:

| Área | Vale como acerto |
|---|---|
| **Simples** | Só o simples do número da vez. No bull, vale o de fora (25) ou o de dentro (50) |
| **Duplos** | Só o duplo do número da vez. No bull, só o bullseye (50) |
| **Triplos** | Só o triplo do número da vez. No bull, só o bullseye (50), porque não existe triplo no bull |

Qualquer outro lugar é erro, inclusive outra área do número certo (no treino de duplos, o
simples do 7 é erro). Cada dardo é um toque em **Acertou** ou **Errou**. O acerto passa para o
próximo número, mesmo no meio da mão. O treino termina no acerto do bull, o 21º alvo. O
resultado é o **número de dardos usados**, e quanto menos, melhor: 21 é o mínimo possível.

**O bull entrou em 28/12/2026.** Os treinos começados antes não têm o bull: continuam com 20
alvos e não viram incompletos. No histórico eles aparecem como "(sem bull)". O resumo e os
gráficos comparam só treinos com o bull, para não misturar voltas de tamanhos diferentes.

A tela mostra o número da vez em destaque, os dardos usados, quantos números já foram, a %
de acerto e a média de dardos por número. Embaixo, uma grade de 1 a 20, mais o bull numa linha
inteira, com quantos dardos cada alvo levou. A mão de 3 dardos aparece só para acompanhar, porque não muda a regra.
**Quando o treino termina, o painel fica limpo**, pronto para o próximo, e só uma linha
lembra o resultado ("Último treino: simples, …, concluído em 23 dardos"). O treino continua
no resumo e no histórico. O *Desfazer* ainda reabre o treino que acabou de terminar, para
corrigir o último dardo, mas só na mesma visita à página: um treino de outro dia não reabre
por engano. Até 29/12/2026 a grade seguia mostrando os dardos do último treino.
No computador, a tecla **1** é Acertou e a **0** é Errou, também pelo teclado numérico lateral.

O resumo e os gráficos são **separados por área**, porque 30 dardos é ótimo nos triplos e
fraco nos simples. Eles acompanham a área escolhida para jogar, como no 100 Dardos, e há um
filtro para olhar outra. Só contam treinos completos. O resumo mostra a média de dardos, o
melhor treino, a % de acerto e os 3 números mais difíceis. Os gráficos mostram a evolução
treino a treino, com a média dos últimos 5, e a média de dardos em cada número. O histórico
lista todos os treinos. Quem começa um treino novo com outro pela metade deixa o antigo
como "Interrompido".

A sessão guarda a área, a marca `bull: true` (treinos com o bull) e a sequência de dardos
(`1` acertou, `0` errou). O número da vez
não é gravado: é sempre "acertos até agora + 1".

### 5.15 Temporadas do Order of Merit e do Ranking Nacional

As duas telas são **da temporada**: cada ano começa do zero. A etapa pertence ao ano da
**data da etapa** (`League.start_date`, que vem da célula B2 da planilha). Até 27/12/2026 as
duas telas somavam etapas de todos os anos, e a 1ª etapa de 2027 teria se somado ao total
de 2026, mexendo também nos classificados para o Grand Prix.

- **Seletor de temporada.** No topo de cada tela há um botão por ano que tem etapa
  importada. O endereço ganha `?ano=2026`, então dá para mandar o link de uma temporada.
  Ano sem etapa é ignorado e a tela mostra a temporada padrão.
- **Temporada padrão:** o ano mais recente com etapa, sem passar do ano corrente (horário
  de Brasília). Em janeiro, antes da 1ª etapa do ano, a tela **continua mostrando o ano
  anterior**, em vez de aparecer vazia. Ela passa para o ano novo sozinha quando a 1ª etapa
  dele é importada.
- **Planilha com a data errada na célula B2 cai na temporada errada.** Uma etapa de
  fevereiro de 2027 com a data de 2026 entra no ranking de 2026.

O código está em `_temporada()`, em `leagues/views.py`. A "Premiação Distribuída" da página
inicial já era do ano e usa o mesmo critério de data (ver 5.2).

**Registro em PDF.** Ao fim de cada temporada, a OBD guarda em *Documentos* um PDF do Order
of Merit, do Ranking Nacional e das estatísticas por jogador daquele ano.

### 5.16 Inscrições em torneios pelo site

O torneio é um evento do calendário (`core.Event`); a inscrição se pendura nele. Assim o
nome do torneio é digitado uma vez só, no calendário, com antecedência.

**Regras combinadas com a administração (28/12/2026):**

- **Só quem tem cadastro se inscreve.** Quem não entrou no site vê "Entrar para me
  inscrever" e volta para o torneio depois do login (ver 3.3).
- **Não há limite de inscritos** nem lista de espera.
- **Pagamento por Pix, fora do site.** A chave é sempre a da OBD, o CNPJ
  `61645623000106`, em `settings.PIX_OBD`. Ela pode ser trocada pela variável `PIX_OBD`
  no Railway, sem deploy. O site não cobra nada sozinho: o administrador confere o Pix e
  marca "pago" no painel.
- **E-mail só para o jogador**, pelo `enviar_para_usuario` (ver 9.6), com o torneio, o valor,
  a chave Pix e o aviso de que a inscrição só fica confirmada depois do pagamento. A OBD não
  recebe cópia. Se o jogador não tiver e-mail, ou o envio falhar, a inscrição vale do mesmo
  jeito, e a página mostra os dados do Pix e avisa que o e-mail não saiu.
- **O próprio jogador cancela**, pela página do evento ou por *Minhas Inscrições*, até o fim
  do prazo, **desde que o pagamento ainda não tenha sido marcado**. Depois de pago há dinheiro
  envolvido, e o cancelamento passa pela OBD, que pode remover a inscrição no painel.
- **A lista de inscritos é pública**, na página do evento: só os nomes, em ordem alfabética,
  sem a situação do pagamento.
- **Divisões e categorias** são definidas depois, fora da inscrição.

**Como abrir as inscrições de um torneio:** no admin do Django, em *Eventos*, edite (ou crie)
o evento, marque *Aceita inscrições pelo site* e preencha o valor e, se quiser, o prazo.
O evento passa a aparecer em "Inscrições abertas", no topo do calendário. Ao tocar no
evento dentro do calendário, aparece o botão que leva à página dele.

**Abrir as inscrições numa data marcada:** preencha também *Início das inscrições*. Até
essa hora, a página do evento mostra "Inscrições abrem em…", com o prazo e o valor, mas sem o
botão de inscrição, e o evento não entra em "Inscrições abertas". No painel aparece a
etiqueta "abrem em". Na hora marcada o botão aparece sozinho, sem ninguém mexer em nada.

**O painel** (*Inscrições em Torneios*, no menu do administrador) mostra cada torneio com
inscritos, pagos e pendentes. Na tela de um torneio:
- um clique marca ou desmarca "pago";
- o topo mostra o valor recebido e o que falta receber;
- o botão **Copiar lista** copia os nomes em ordem alfabética, um por linha, para montar o
  torneio no N01. Sai o apelido do N01 quando o jogador tem um no perfil, senão o nome do
  cadastro, e a lista inclui quem ainda não pagou.

**O início e o prazo são em hora de Brasília.** O servidor roda com `TIME_ZONE = 'UTC'`, e o admin grava
a hora exatamente como foi digitada: "23:59" vira 23:59 UTC, embora quem digitou quisesse
dizer 23:59 de Brasília. Comparar o prazo com o relógio real do servidor fecharia as inscrições
3 horas antes da hora (e as abriria 3 horas antes também). A comparação usa `agora_no_relogio_da_obd()`, em `core/datas.py`,
que devolve a hora de Brasília no mesmo formato em que as datas estão gravadas. Os botões
"Hoje" e "Agora" do admin também preenchem a hora de Brasília (ver 9.14).

O código está em `obd/dashboards/players/inscricoes/`.

### 5.17 Banner da página inicial

O banner do topo da página inicial pode ser trocado pelo admin do Django, em **Banners da
página inicial**, sem deploy. Cada banner tem um vídeo (mp4) ou uma imagem, e as datas em que
**entra** e **sai do ar**. Fora do período de todos os banners, volta sozinho o banner fixo
da OBD (`static/media/logos/grok-new-banner-obd-menor.png`).

- **Vídeo** toca sozinho, **sem som** e em repetição. Navegador de celular só toca vídeo
  automaticamente se ele estiver mudo, por isso não há som. A capa, mostrada enquanto o
  vídeo carrega, é a imagem enviada junto ou, sem ela, o primeiro quadro do vídeo, que o
  Cloudinary gera sozinho.
- O banner aparece **inteiro, na proporção do arquivo**, sem corte. O banner fixo da OBD é
  bem mais largo do que alto (1200×389); um vídeo 16:9 ocupa mais altura na página.
- **Dois banners no ar ao mesmo tempo:** vale o que começou por último.
- **Tirar do ar antes da hora:** desmarque *Ativo*. O banner fica guardado para reusar.
- **Início e fim são em hora de Brasília**, digitados como no relógio. A comparação usa
  `agora_no_relogio_da_obd()`, pelo mesmo motivo do prazo das inscrições (ver 5.16).
- Os arquivos vão para a pasta `banners` do Cloudinary, a mesma conta dos flyers.

O primeiro banner foi o de Feliz Ano Novo de 2027, no ar de 01/01 a 15/01/2027.

---

## 6. Identidade do jogador — o problema central

O mesmo ser humano pode aparecer de três formas:

- como **conta do site**, criada por ele mesmo no cadastro;
- como **nome no N01**, que ele digitou na plataforma de dardos;
- como **nome numa planilha** de ranking, digitado por um organizador.

Esses três nomes raramente batem. "Douglas Giordani" no N01 pode ser "Douglas Gurgel" no
site. Se o sistema errar, cria uma conta duplicada e o jogador perde o histórico.

### 6.1 A chave correta: `Profile.nakka`

O campo `nakka` guarda o apelido do jogador no N01. É **obrigatório** no formulário de
perfil e validado como único. É por ele que a busca começa:

```python
def get_or_create_player(name: str, pin: str) -> User:
    nakka = name.strip()
    if nakka:
        registered = Profile.objects.filter(nakka__iexact=nakka).first()
        if registered:
            return registered.user
    ...
```

Antes dessa correção, a busca era por `username == nome_sem_espaços`, o que falhava
sempre que o apelido do N01 não era igual ao nome de usuário. Foi a causa das
duplicidades de Bruno Amaro, Douglas Giordani e Joubert Kozak.

### 6.2 Classificação na importação de planilhas

Ao importar, cada nome é classificado em uma de cinco situações:

| Situação | Significado | Vai para |
|---|---|---|
| `nakka` | Achou pelo apelido do N01 | Reconhecidos |
| `username` | Achou pelo nome de usuário exato | Reconhecidos |
| `palpite` | Achou um parecido, começando igual | **Conferir** |
| `ambiguo` | Achou vários parecidos | **Conferir** |
| `novo` | Não achou ninguém | **Conferir** |

**A sigla do estado é ignorada na busca.** As planilhas trazem o estado colado no nome do
jogador, em formatos que variam de linha para linha: `ILEO – PR`, `JAMES MELO -SC`,
`PEDRO TINOCO RJ`, `FULANO (SP)`. Sem tratar isso, nenhum desses nomes casaria com o
cadastro existente, todos cairiam na conferência com *"criar cadastro novo"*
pré-selecionado, e um clique distraído criaria uma leva de duplicados de uma vez.

A busca tenta **primeiro o nome como veio** e só depois sem a sigla — nessa ordem não se
perde um cadastro cujo apelido tenha mesmo o estado dentro.

> **A sigla só é reconhecida quando vem separada**, precedida de espaço ou de um traço.
> Sem essa exigência, `JOSE` viraria `JO`, porque termina em `SE`, a sigla de Sergipe. O
> mesmo valeria para qualquer nome terminado em duas letras que por acaso formem uma
> sigla — `MOISES`, `ANDRES`, `ROSE`.

### 6.3 Cadastro provisório e reivindicação

Quando o sistema cria uma conta sozinho, ela nasce com `is_verified = False`. Nas
tabelas públicas ela aparece com o selo amarelo **"Não Verificado"** e o link
**"(é você? reivindique)"**, que leva a `claim_account`. Ali o jogador assume o cadastro,
e se ele já tiver outra conta os dados são mesclados.

### 6.4 Um jogador, vários apelidos

`Profile.nakka` guarda **um** apelido, mas a mesma pessoa pode aparecer no N01 com nomes
diferentes em etapas diferentes — foi o caso de "bruno amaro" e "the taurus". Por isso
existe o modelo **`ApelidoN01`**, que liga ao perfil quantos nomes alternativos forem
necessários.

As duas buscas que identificam um jogador — a do robô de captura e a da importação de
planilha — usam a função `jogador_por_apelido_n01`, que procura no apelido principal e
depois nos alternativos.

> **Regra de negócio:** a mesma pessoa **nunca** disputa uma etapa com dois nomes
> diferentes. O que acontece é ela usar nomes diferentes em etapas diferentes. É essa
> distinção que autoriza o sistema a tratar duas estatísticas do mesmo torneio para o
> mesmo jogador como duplicidade.

### 6.5 Mesclagem manual

`merge_player_accounts(source_user, target_user)` migra estatísticas, entradas de ranking
e títulos de uma conta para outra e apaga a de origem. Registros que já existirem no
destino são descartados em vez de duplicados. Disponível em *Mesclar Cadastros* no painel
do administrador, e também no fluxo de reivindicação de cadastro.

**Antes de apagar a origem, os apelidos dela são herdados pelo destino.** Isso é o que
torna a mesclagem definitiva. Sem esse passo ela se desfazia sozinha: apagar a conta
apagava o perfil por cascata, o apelido sumia, e na captura seguinte o robô não
reconhecia mais aquele nome e recriava o cadastro. São herdados o `nakka`, o `nickname` e
o nome completo da conta absorvida — os três lugares onde pode estar o nome que o N01
exibe — **mais as linhas de `ApelidoN01` que a origem já tinha**, que mudam de dono em
vez de serem copiadas (ver 9.12).

**As inscrições em torneios também mudam de dono.** Sem isso, apagar a origem levaria
junto, por cascata, as inscrições dela, inclusive as já pagas. Se os dois cadastros se
inscreveram no mesmo torneio, fica uma inscrição só, marcada como paga se qualquer uma das
duas estava paga.

**A mesclagem é feita em bloco:** ou todos os passos acontecem, ou nenhum acontece. São
muitos passos seguidos e o último apaga o cadastro de origem; uma falha no meio deixaria
metade do histórico de um jogador num cadastro e metade no outro, sem aviso e sem como
desfazer à mão. Se algo der errado, a tela de *Mesclar Cadastros* mostra o motivo técnico
e informa que nada foi alterado, em vez de exibir a página de erro do servidor.

Contas provisórias criadas pelo robô **já nascem com o `nakka` preenchido**. Antes ele
ficava vazio, e a conta nascia sem o campo que a tornaria reconhecível.

---

## 7. Rotinas operacionais

### 7.1 Capturar um torneio do N01

1. *Captura de Torneios* no menu do administrador.
2. Cole a URL do torneio no N01.
3. Marque **"Etapa em andamento"** se a etapa ainda está em disputa.
4. *Capturar Dados*.
5. Confira a **Data de realização** na lista e corrija, se o torneio não foi hoje.
6. Preencha **Premiação (R$)**: num torneio avulso, toda a premiação paga; numa etapa da
   Liga Nacional, só o que não está na planilha do Order of Merit (ver 5.2).

**Data de realização.** O N01 não informa o dia do jogo, então o torneio nasce com a data da
captura. Salvar a data no painel corrige os dois lugares onde ela mora: o torneio (tela
inicial, perfil dos jogadores e números do ano) e a liga (Hall dos Campeões). Numa etapa com
divisões, corrigir uma corrige todas. Datas futuras são recusadas. **Recapturar não mexe na
data.**

**Premiação.** O campo aceita `1700`, `1.700`, `1.700,00` e `1700,00`, e mostra o valor
gravado. Salvar o campo vazio apaga a premiação. Até 12/12/2026 ele era um campo numérico, que
só aceita ponto decimal: aparecia vazio com o valor gravado, e `1.700` virava R$ 1,70.

O robô identifica o torneio pelo **`id=` da URL**, não pelo texto da URL inteira. O N01
serve o mesmo torneio em endereços diferentes (`comp.php` e `t_stats.html`); colar
qualquer um deles atualiza o mesmo registro, em vez de criar uma duplicata.

Se a captura falhar com erro de endereço ou de certificado, não é o site: é o N01 que mudou
o endereço da API dele. Ver 9.13.

Para apagar uma captura, use o botão de lixeira no histórico. As estatísticas dos
jogadores saem junto (`on_delete=CASCADE`).

### 7.2 Atualização automática durante a etapa

O comando `python manage.py scrape_liga` recaptura **apenas as divisões da etapa em
andamento**, usando as URLs já guardadas. Ele é executado por um serviço de cron separado
no Railway. Há também um botão *"Atualizar agora"* no painel da Liga Nacional, visível só
para administradores.

Nas recapturas, o construtor do robô recebe `in_progress=None`, que significa *"não mexa
no status"*. Uma recaptura nunca encerra nem reabre uma etapa por conta própria.

### 7.3 Importar planilha de ranking

Formato esperado:

- Célula **B1**: nome da etapa
- Célula **B2**: data (DD/MM/AAAA)
- Linha 4 em diante: cabeçalho e dados, com colunas de posição, jogador e valor/pontos

O fluxo tem **dois passos**:

1. **Conferência** — a planilha é lida e cada jogador classificado. *Nada é gravado
   neste passo.* A tela mostra dois blocos: reconhecidos com certeza, e os que precisam
   da sua conferência. Para cada duvidoso você escolhe: criar cadastro novo, ignorar, ou
   vincular a um jogador existente. Marcando *"gravar apelido"*, o nome da planilha é
   gravado como `nakka` do jogador e nas próximas importações ele é reconhecido sozinho.
2. **Confirmar e gravar** — grava exatamente o que foi revisado.

A etapa é localizada por `League.objects.get_or_create(name=etapa_name)`, **comparando o
nome exato**. Um acento ou espaço diferente cria uma segunda etapa e os pontos passam a
contar duas vezes. Confira a célula B1 antes de confirmar.

Como as entradas usam `update_or_create(player, league)`, reimportar a mesma planilha com
o mesmo nome de etapa é inofensivo: reescreve as mesmas linhas com os mesmos valores.

### 7.4 Publicar uma notícia

Pelo admin do Django, modelo *Notícias*. Campos: título, resumo, conteúdo completo,
imagem (upload direto, vai para o Cloudinary), link externo opcional, fonte, data e
destaque. Imagens adicionais entram como `NewsImage`. Desmarcar *Ativo* tira do ar sem
apagar — e serve para escrever rascunhos, que só o administrador enxerga (ver 5.6).

**Clicar na imagem principal abre a foto inteira num popup.** Vale sem configurar nada, nos
dois lugares onde a imagem principal aparece: o card de destaque na lista de notícias e a
página da notícia. Isso importa porque nas duas telas a imagem é exibida recortada
(`object-fit: cover`) — parte da foto não está visível, e o popup é o que mostra o resto.

O popup fica em `_foto_ampliada.html`, incluído uma vez por tela. Para tornar uma foto
ampliável, a etiqueta de link em volta dela recebe o atributo `data-foto` com o endereço da
imagem grande.

> **Nada depende do JavaScript.** O endereço do link é a própria foto, não `#`. Se o
> Bootstrap não carregar, um clique abre a foto numa aba — e Ctrl+clique abre em aba nova
> como em qualquer link do site. O popup é um acréscimo, não um pré-requisito.

**O campo *Link da Imagem Principal* (`News.image_link`) é uma exceção a essa regra:**
preenchido, o clique vai para aquele endereço em vez de abrir a foto. Serve para uma arte
que precisa levar a algum lugar, como um flyer de inscrição. Vazio — o caso normal — o
clique abre a foto.

São **três** campos de endereço na mesma tela, e confundi-los é fácil:

| Campo | O que é |
|---|---|
| `image_url` | **Onde a foto está.** Alternativa ao upload, quando a imagem já mora em outro servidor |
| `image_link` | **Exceção:** desvia o clique na foto para outro endereço, em vez de abrir a foto. Normalmente fica vazio |
| `link` | Fonte externa da notícia. Preenchido, o botão *"Ler Notícia Completa"* aponta para lá em vez da página da notícia no site |

**O conteúdo tem editor visual**, com botões de negrito, itálico, sublinhado, listas e
link. É o Quill, carregado do CDN e aplicado à caixa de texto por
`core/admin_noticia_editor.js`. Colar do Word preserva negrito e itálico.

O campo no banco continua sendo o mesmo `TextField`: a caixa de texto original é
escondida, e o conteúdo formatado é escrito nela ao salvar. **Se o CDN estiver fora do
ar, a caixa de texto simples reaparece** e a edição continua possível, só sem a barra.

> **Armadilha, que já custou uma notícia:** ao abrir no editor uma notícia escrita antes
> dele, o texto puro precisa ser convertido em parágrafos **antes** de entrar no editor.
> Jogar o texto direto destrói as quebras de linha, porque o HTML colapsa quebras em
> espaços — a notícia inteira vira um bloco único, e é essa versão achatada que fica
> gravada no salvamento seguinte. A conversão está em `prepararParaOEditor`, e
> `ferramentas/teste_editor_noticia.js` cobre os casos.

Na exibição, o filtro `conteudo_de_noticia` trata os dois tipos de conteúdo: o que vem do
editor é HTML e vai como está; o das notícias escritas antes do editor é texto puro, e
recebe o tratamento antigo, que transforma quebras de linha em parágrafos. Sem essa
distinção, as notícias antigas virariam um bloco único de texto.

**Nos dois casos, um endereço digitado solto vira link clicável.** Isso exigiu cuidado:
aplicar a conversão ao HTML inteiro linkaria também o endereço que está *dentro* do
`href` de um link já existente, gerando etiquetas aninhadas. Por isso
`_transformar_enderecos_em_links` converte só os pedaços de texto, e nunca dentro de uma
etiqueta nem entre a abertura e o fechamento de um link.

> **Por que o HTML da notícia é exibido sem escapar:** notícia só é escrita por quem tem
> acesso ao admin do Django. Não há caminho pelo qual um visitante escreva ali. Texto
> puro continua sendo escapado normalmente — um `<` digitado numa notícia antiga aparece
> como `<`, e não vira etiqueta.

### 7.5 Deploy

Commit direto na `main` e `git push`. O Railway detecta e publica. O `Procfile` roda:

```
python manage.py collectstatic --noinput && python manage.py migrate && gunicorn obd.wsgi
```

Ou seja, **as migrações rodam sozinhas a cada deploy**.

---

## 8. O modelo antigo de liga online (removido)

O site nasceu com um sistema completo de liga online: `League` com fases, `Division`,
`Fixture` (confrontos), `Result`, inscrição de jogadores, lançamento de resultado pelo
próprio usuário, validação pelo administrador, playoffs e finais.

**Esse fluxo foi aposentado.** Uma verificação no banco encontrou 18 divisões e **zero**
confrontos: ninguém usava havia muito tempo. Todo o código de tela foi removido
(seção 3.5).

### O que saiu do banco

Conferidas as contagens em produção — `Fixture`, `Result` e `Merit` estavam com **zero
registros** —, os três modelos foram removidos e suas tabelas apagadas por migração. Os
registros no admin do Django saíram junto.

`Validation` era um caso à parte: o app **nunca esteve no `INSTALLED_APPS`** e não tinha
migração nenhuma, então a tabela `players_validation` jamais chegou a existir. Consultá-la
dava erro de tabela inexistente. O app inteiro foi apagado, sem precisar de migração.

Depois que as migrações de exclusão rodaram em produção, os três apps (`fixtures`,
`results`, `merits`) foram removidos por inteiro — pastas, migrações e as linhas do
`INSTALLED_APPS`. Nenhuma migração de app que ficou dependia deles, então o grafo de
migrações continua íntegro.

Dois modelos desse conjunto **continuam em uso ativo** e não podem ser removidos:

- **`League`** foi reaproveitado: hoje representa uma *etapa de ranking* importada por
  planilha, e é a ela que `Champion` e as entradas de Order of Merit e Ranking Nacional
  apontam.
- **`Division`** é destino de uma chave estrangeira obrigatória em `Champion`, e toda
  captura de torneio cria uma divisão "Principal" (`get_or_create_league`).

Por isso o nome `League` no código significa duas coisas diferentes conforme o contexto —
a armadilha que sobrou dessa história.

## 9. Convenções e armadilhas conhecidas

### 9.1 Duas folhas de estilo que se atropelam

- `dartboard-theme.css` — visual claro, cards brancos, títulos escuros
- `style.css` — tema escuro, `--card-bg: #1e293b`

Quando as duas se aplicam ao mesmo elemento, o resultado é **texto escuro sobre fundo
escuro**, praticamente invisível. Isso já apareceu em vários lugares. Ao corrigir,
**escopar a regra**: `.card .card-title`, não `.card-title` solto — um `<h2 class="card-title">`
fora de qualquer card ficaria branco sobre fundo claro.

### 9.2 Versões de Bootstrap (unificadas)

As três bases usam **Bootstrap 5.3.3 e Bootstrap Icons 1.11.3**. Antes, `baseuser.html`
e `baseadmin.html` estavam no 5.0.0-beta2, e componentes mais novos se comportavam de
forma diferente nas telas internas.

**Ao trocar a versão, o `integrity` tem que ser trocado junto.** Ele é a impressão
digital do arquivo: com o hash da versão antiga, o navegador **recusa o arquivo** e a
tela fica sem estilo nenhum. É a forma mais fácil de quebrar tudo numa atualização
dessas. Os hashes das três bases são idênticos de propósito — se um dia divergirem, é
sinal de que alguém atualizou uma base e esqueceu as outras.

*Sintoma da versão antiga, que já apareceu aqui:* um ícone que não existe naquela versão
renderiza um `<i>` vazio, e o botão aparece sem nada dentro — parecendo um problema de
cor.

### 9.3 O tokenizador de templates do Django não aceita quebra de linha dentro de tag

A expressão que o Django usa é compilada **sem** `re.DOTALL`:

```python
tag_re = ({%.*?%}|{{.*?}}|{#.*?#})
```

Consequência: `{% if algo %}` quebrado em duas linhas **não é reconhecido como tag** — ele
vira texto literal na página, ou derruba o template com erro 500. Um "Format Document"
do editor já inseriu quebras em 171 tags e derrubou 7 telas.

**Nunca deixe um autoformatador de HTML rodar solto nos templates.**

**A regra vale igualmente para o comentário `{# #}`**, e aí o estrago é mais sorrateiro,
porque nada quebra: o comentário de três linhas simplesmente aparece como texto na
página. Aconteceu na imagem da notícia. O comentário explicava a lógica e, para isso,
citava `<a>` e `<img>` — e como o texto foi para a página, **o navegador interpretou
essas duas citações como etiquetas de verdade**. O `<a>` solto, sem destino, atropelou o
link que devia envolver a imagem, e a imagem deixou de ser clicável. Ou seja: o sintoma
apareceu longe da causa, e o teste que eu tinha feito passou, porque ele conferia se a
etiqueta do link existia — e ela existia.

`ferramentas/tags_quebradas.py` varre todos os templates e aponta qualquer `{%`, `{{` ou
`{#` que abre numa linha e fecha em outra. **Rode depois de mexer em template.** Ele foi
validado contra a versão defeituosa: pega os três tipos de quebra.

> **Ao escrever comentário em template, não cite etiquetas HTML dentro dele.** Se o
> comentário vazar, a citação vira marcação de verdade. Descreva em palavras — "a
> abertura do link é condicional" em vez de "a tag `<a>` é condicional".

### 9.4 `config()` e `os.getenv()` misturados

`settings.py` usa os dois. `config()` (python-decouple) **quebra a inicialização** se a
variável não existir e não tiver default; `os.getenv()` devolve `None` silenciosamente.
Ao rodar o projeto fora do Railway é preciso fornecer todas as variáveis exigidas por
`config()`.

### 9.5 Localização de números em campos ocultos

Com `pt-br`, um `Decimal` renderizado em HTML vira `500,00`. Ao voltar pelo formulário,
`Decimal('500,00')` levanta exceção. Em campos ocultos use `{% load l10n %}` e o filtro
`|unlocalize`.

### 9.6 E-mail nunca copia a caixa da OBD

Havia dois atalhos de envio iguais, um em `subscriptions/views.py` e outro em
`players/views.py`, e os dois punham a caixa da OBD como destinatária junto com o
usuário:

```python
"to": [from_, to]
```

O efeito era grave: **o link de redefinição de senha e a senha escolhida no cadastro iam
parar na caixa da OBD.** Qualquer pessoa com acesso a ela entraria na conta de qualquer
jogador.

Hoje o envio passa por `obd/core/emails.py`, com duas funções de propósito separado:

| Função | Para quem vai | O que pode conter |
|---|---|---|
| `enviar_para_usuario` | só o destinatário | é por aqui que passam o link e a senha |
| `avisar_administracao` | só a caixa da OBD | corpo escrito à mão, **nunca** senha nem link |

A administração continua sabendo dos pedidos de recuperação de senha e dos novos
cadastros — mas por um aviso próprio, que não serve para entrar em conta nenhuma.

**Ao criar um e-mail novo, não acrescente a caixa da OBD à lista de destinatários de
`enviar_para_usuario`.** Se a administração precisar saber, use a segunda função.

### Para onde vão os avisos

`avisar_administracao` envia para **`settings.EMAIL_AVISOS`**, definido pela variável de
ambiente de mesmo nome e, sem ela, pelo endereço do `ADMINS` no `settings.py`.

> **Não confunda com o `DEFAULT_FROM_EMAIL`, que é o remetente.** Essa confusão já
> custou caro: a primeira versão da função mandava os avisos para o próprio
> `DEFAULT_FROM_EMAIL`, que é `noreply@obdardos.com.br` — um endereço sem caixa postal.
> Os avisos saíam e se perdiam, sem erro e sem rastro.

### Nenhum envio derruba a página

`_enviar` captura qualquer exceção, registra no log e devolve `None`. Isso importa no
cadastro: a conta é criada **antes** do envio, então uma falha ali mostrava erro 500 para
quem tinha acabado de se cadastrar com sucesso — a pessoa achava que não tinha dado
certo, tentava de novo e recebia "usuário já existe".

As funções também **devolvem a resposta do Resend**. A primeira versão descartava o
retorno, e por isso um diagnóstico de "os avisos não chegam" ficou cego: sem exceção e
sem resposta, não havia como saber se o Resend tinha aceitado a mensagem.

O e-mail de boas-vindas **não repete mais a senha** escolhida no cadastro. Ele passou a
dizer que a senha é a que a pessoa acabou de escolher e a apontar o "Esqueci minha
senha" para quem esquecer. Repetir a senha por e-mail deixava uma cópia dela em texto
puro na caixa do associado para sempre — e contradizia o próprio texto da mensagem, que
diz que a OBD não guarda a senha.

### 9.7 Limite de tentativas de entrada

Sem limite, descobrir uma senha fraca é só questão de insistir. Hoje o site conta as
tentativas que falham e passa a recusá-las:

| Limite | Valor | Para que serve |
|---|---|---|
| Por nome de usuário | 5 falhas em 15 min | protege a conta de quem insiste numa senha só |
| Por endereço de origem | 20 falhas em 15 min | protege contra quem varre muitas contas de uma vez |

A janela é **deslizante**: o bloqueio se desfaz sozinho depois de 15 minutos sem
tentativa. Entrar com sucesso zera as falhas daquele nome de usuário, mas **não** as do
endereço — um acerto não deve limpar o rastro de quem estava varrendo várias contas.

**Vale para as duas telas de entrada**, a dos jogadores e a do `/admin/`, sem precisar
mexer em nenhuma das duas. O truque é o sinal `user_login_failed`, que o Django dispara
sempre que `authenticate()` falha; o middleware `LimiteDeTentativasDeLogin` é quem
recusa a tentativa antes de a senha ser verificada.

> **Cuidado ao mexer:** o sinal só chega com informação útil se `authenticate()` receber
> o `request`. O formulário de login dos jogadores passa a receber o request por isso.
> Um `authenticate()` sem request dispara o sinal com `request=None`, e a tentativa não
> é contada — foi assim que a primeira versão desta proteção não funcionou.

Só as tentativas feitas **nos endereços de login** são contadas. Errar a senha na tela de
"Atualizar Login", que também chama `authenticate`, não tranca ninguém para fora.

A contagem fica no banco (`TentativaDeLogin`), e não em memória, porque o Railway roda
vários processos do gunicorn — um contador em memória seria por processo, e cada um
deixaria passar o limite inteiro.

**Se você se trancar para fora do `/admin/`:** espere 15 minutos sem tentar. Se precisar
destravar na hora, apague as linhas de `TentativaDeLogin` pelo console do Railway.

### 9.8 Endereço do admin do Django

O admin do Django não fica mais no `/admin/` fixo: o endereço vem da variável de
ambiente **`ADMIN_URL`**, configurada no Railway. Sem a variável, continua valendo
`admin/`, então nada quebra se ela faltar.

O valor é normalizado em `settings.py`: barras e espaços sobrando são removidos, e um
valor vazio cai no padrão. Não há como digitar algo que monte o admin na raiz do site.

**Isso não deixa o admin mais forte — só o tira da mira.** Robôs varrem a internet
pedindo `/admin/` o dia inteiro; com outro endereço eles recebem 404 e vão embora. Quem
descobrir o endereço volta à estaca zero. A proteção de verdade é o limite de tentativas
(9.7) e uma senha boa.

> **A variável mora no Railway, não no código, de propósito.** Se o endereço estivesse
> escrito no `urls.py`, iria para o repositório junto com o código — e um repositório
> público publicaria o "segredo".

**Atenção ao mexer:** nada no código pode escrever o endereço do admin à mão. O limite de
tentativas descobre a tela de entrada do admin por `reverse('admin:login')`, em
`caminho_do_admin_login()`. Se alguém voltar a fixar `/admin/login/` em algum lugar,
trocar o `ADMIN_URL` fará o admin **perder o limite de tentativas sem nenhum aviso** —
o site ficaria menos seguro do que antes da mudança.

Não confunda com o **painel da OBD** (`/dashboard/administrators/...`), que é outra coisa
e não mudou de lugar.

### 9.9 Segurança do tráfego (HTTPS)

Todas as opções abaixo valem **só fora do `DEBUG`**: em desenvolvimento o site roda em
http, e ligá-las localmente impediria de entrar.

| Opção | O que faz |
|---|---|
| `SECURE_PROXY_SSL_HEADER` | ensina o Django a reconhecer o protocolo original atrás do proxy |
| `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE` | os cookies deixam de trafegar em http |
| `SECURE_SSL_REDIRECT` | redireciona http para https |
| `SECURE_CONTENT_TYPE_NOSNIFF` | o navegador não adivinha o tipo de um arquivo |
| `SECURE_REFERRER_POLICY` | não repassa o endereço da página ao sair do site |
| `SECURE_HSTS_SECONDS` | o navegador passa a recusar http neste domínio por conta própria |

**O `SECURE_PROXY_SSL_HEADER` corrigiu um problema que já existia.** Atrás do proxy do
Railway o Django recebe o pedido em http e concluía que a conexão não era segura — então
`request.build_absolute_uri()` montava endereços **`http://`**, inclusive o link de
recuperação de senha e o QR code do perfil.

> **`SECURE_SSL_REDIRECT` depende do cabeçalho acima.** Sem ele o Django acha que todo
> pedido é http e redireciona em círculo, derrubando o site. Por isso existe a variável
> de ambiente de mesmo nome: pôr `SECURE_SSL_REDIRECT=False` no Railway e reiniciar
> desliga o redirecionamento **sem precisar de deploy**. É a válvula de escape.

**HSTS é a única opção daqui difícil de desfazer:** o navegador guarda a instrução pelo
prazo informado, e desligar no servidor não apaga o que já foi guardado. Por isso começou
em **1 hora**, que é o padrão escrito no código. Em 11/11/2026, depois de dois meses sem
problema, subiu para **um ano** (`31536000`) pela variável `SECURE_HSTS_SECONDS` do
Railway, sem mexer no código: a variável, quando existe, vale mais que o padrão. Para
mudar o prazo de novo, é só alterar a variável. `INCLUDE_SUBDOMAINS` e `PRELOAD` ficam
desligados de propósito — valeriam para todos os subdomínios e, no caso do preload, para
listas embutidas nos navegadores, e desfazer leva meses.

**`X_FRAME_OPTIONS` fica em `SAMEORIGIN`, não em `DENY`.** O `check --deploy` do Django
reclama disso, mas a tela de Documentos abre PDFs num iframe, e `DENY` quebraria o
visualizador se o arquivo vier do próprio domínio.

O `python manage.py check --deploy` é o audit do próprio Django para isso. Hoje ele
aponta quatro avisos, e três são escolhas deliberadas: HSTS sem subdomínios, HSTS sem
preload e o `X_FRAME_OPTIONS`.

### 9.10 O banco não fica exposto à internet

O site conversa com o PostgreSQL pela **rede interna** do Railway: o `DATABASE_URL` do
serviço aponta para `postgres.railway.internal`. Não sai para a internet, não gera custo
de tráfego, e não depende de o banco ter endereço público.

Em setembro de 2026 descobriu-se que o Postgres do site **estava com acesso público
ligado** (`interchange.proxy.rlwy.net:24341`), sem que nada usasse. Foi desligado. A
única proteção daquela porta era a senha do banco, e do outro lado dela estão os
cadastros, e-mails e histórico de todos os jogadores.

> **A armadilha:** a variável `DATABASE_PUBLIC_URL` **existe em todo serviço Postgres do
> Railway**, esteja o acesso público ligado ou não. Ver a variável na lista não significa
> nada. Duas formas de saber de verdade:
>
> - **Settings → Networking**: se aparecer o botão *"Add Public Access"*, está desligado;
>   se aparecer um domínio com uma lixeira ao lado, está ligado.
> - **O valor da variável**: com o acesso desligado, o endereço fica vazio
>   (`...@:/railway`), porque não há domínio nem porta para preencher.

**Para alcançar o banco do seu computador**, não religue o acesso público: use
`railway connect Postgres`, que abre um túnel criptografado temporário.

As consultas de manutenção rodam na aba **Console do serviço do site** (não do Postgres),
com o caminho inteiro do Python:

```
/app/.venv/bin/python manage.py shell
```

O Python do container fica numa pasta própria, `/app/.venv`, que o console não põe no
PATH. Por isso `python` e `python3` respondem "não encontrado". Até novembro de 2026
`python3` funcionava; parou quando o Railway mudou a montagem do container. Se mudar de
novo, `ls -d /opt/venv/bin/python* /app/.venv/bin/python*` mostra onde ele está. É de lá
que `postgres.railway.internal` resolve.

### 9.11 Datas: `date` versus `created_at`

- **`date`** é a data de realização. Nasce com o dia da primeira captura e só muda quando o
  administrador a corrige no painel de captura (ver 7.1).
- **`created_at`** é o momento da primeira captura. Nunca muda.

Até 12/12/2026, `date` era reescrito com "hoje" a cada recaptura, e nenhuma data de torneio
era confiável. **Os torneios capturados antes disso podem ainda mostrar o dia da última
captura**, até a data ser corrigida no painel.

Consequência para a Liga Nacional: uma etapa capturada ainda em andamento guarda o dia da
primeira captura. Ao encerrá-la, confira a data.

### 9.12 `ApelidoN01.apelido` é único, e a origem só é apagada no fim

Ao mesclar dois cadastros, os apelidos da conta absorvida passam para a conta que fica.
A primeira versão dessa herança **criava linhas novas** no destino. Funcionava enquanto a
conta absorvida não tivesse apelidos alternativos próprios — mas se ela já tivesse (por
ter sido destino de uma mesclagem anterior, ou por edição no admin), a linha nova
repetia um `apelido` que ainda existia, porque a conta de origem só é apagada no último
passo. O campo é `unique=True`: o banco recusava, e a tela devolvia **erro 500**.

A verificação `apelido_n01_em_uso(nome, ignorar_profile=origem)` não pegava o caso de
propósito — ela ignora justamente as linhas da origem, que é o que se quer para os nomes
que ainda não têm linha.

**A regra agora:** linha de `ApelidoN01` que já existe **muda de dono** (`profile` passa
a apontar para o destino). Só os nomes que ainda não têm linha — `nakka`, `nickname` e o
nome completo — é que são criados.

### 9.13 O N01 muda o endereço da API, e já quebrou a captura duas vezes

O robô de captura não lê a página do torneio: ele chama duas rotas da API do N01
(`n01_tournament.php`, para os dados do torneio e a lista de inscritos, e
`n01_stats_t.php`, para as estatísticas). **O endereço dessas rotas não é fixo, e o N01
já o mudou duas vezes.**

Em novembro de 2026 a captura parou com esta mensagem:

```
hostname 'tk2-228-23746.vs.sakura.ne.jp' doesn't match 'lb2.n01darts.com'
```

Duas mudanças aconteceram ao mesmo tempo, e cada uma sozinha já teria quebrado:

1. **O endereço saiu do HTML.** Antes a página do torneio trazia cada rota escrita por
   extenso (`phpTournament: "//..."`), e o robô achava isso com uma expressão regular. Hoje
   não traz mais nada disso — mudou para `n01_v2/js/n01_data.js`.
2. **O formato virou base + concatenação.** O arquivo declara uma pasta única e monta as
   rotas em cima dela:

   ```js
   me.phpSite = '//lbc.n01darts.com/n01/tournament/';
   me.phpTournament = me.phpSite + 'n01_tournament.php';
   me.phpTournamentStats = me.phpSite + 'n01_stats_t.php';
   ```

Com a busca falhando, o robô caía no endereço de reserva — que era o **host cru do
servidor** do N01. Esse host continua existindo, mas o N01 pôs um balanceador na frente, e
agora ele serve um certificado com outro nome. Daí o erro de SSL, que não diz nada a quem
está no painel de captura.

**Como ficou:** `base_da_api()` descobre a pasta a partir da página, tentando três
formatos — a rota escrita no HTML (o formato antigo), a base declarada no HTML, e a base
declarada no `n01_data.js` que a página carrega (a situação atual). Só se os três falharem
é que o valor de reserva entra.

> **Duas lições para a próxima vez.** Primeira: o valor de reserva precisa ser um endereço
> **que funcione**, e o nome público (`lbc.n01darts.com`) é mais estável que o host do
> servidor, porque tem certificado próprio. Segunda: a mensagem de erro da captura precisa
> dizer **qual endereço foi usado** — é isso que transforma um rastro de SSL ilegível numa
> pista de uma linha.

Se a captura voltar a falhar com erro de endereço ou de certificado, o diagnóstico é curto:
baixe a página do torneio, procure o `src` do `n01_data.js`, baixe esse arquivo e veja o
que `phpSite` diz hoje.

### 9.14 Os botões "Hoje" e "Agora" do admin preenchiam a hora do servidor

Todo o site lê as horas digitadas no admin como hora de Brasília (ver 5.16). Mas os atalhos
"Hoje" e "Agora", ao lado dos campos de data e hora, preenchiam a hora do **servidor**, que
roda em UTC, 3 horas à frente. Um banner salvo com "Agora" às 10h50 ficava gravado para as
13h50 e só entrava no ar 3 horas depois, e o "Hoje" depois das 21h preenchia o dia seguinte.
Aconteceu com o primeiro banner, em 01/01/2027.

Corrigido em `obd/templates/admin/base_site.html`, que substitui a tela base do admin (a
pasta `obd/templates` está em `TEMPLATES['DIRS']`, na frente dos templates dos apps). Ele
troca o `data-admin-utc-offset` do `<body>`, de onde o JavaScript do Django tira o fuso do
servidor, pelo fuso de Brasília. Com isso os atalhos preenchem a hora de Brasília e some o
aviso "Você está 3 horas atrás do horário do servidor". Horas salvas com os atalhos antes
dessa correção estão 3 horas à frente.

---

## 10. Pontos de atenção em aberto

Levantados ao longo do desenvolvimento e ainda não resolvidos:

1. **`stats.0010` não roda em SQLite** — ela usa `DROP COLUMN IF EXISTS`, sintaxe do
   PostgreSQL. Em produção já foi aplicada; o efeito é só atrapalhar quem quiser subir
   uma cópia local do banco em SQLite para testes.

O `SECRET_KEY` de produção foi conferido em 16/09/2026 e está forte: 50 caracteres ou
mais, variados, e não é o placeholder do Django. Vale reconferir se um dia ele for
trocado — ele assina os cookies de sessão e os links de recuperação de senha, e um valor
fraco permitiria forjar sessão.

---

## 11. Glossário

| Termo | Significado |
|---|---|
| **N01 / Nakka** | Plataforma online onde as partidas de dardos são jogadas e as estatísticas geradas |
| **nakka** (campo) | O apelido do jogador no N01, guardado no perfil. A chave de ligação entre o site e o N01 |
| **Etapa** | Uma rodada da Liga Nacional ou do circuito. No banco, uma `League` |
| **Divisão** | Subdivisão de uma etapa (A, B, C, D). Cada uma é um `TournamentResult` |
| **Order of Merit** | Ranking por premiação recebida em R$ |
| **Ranking Nacional** | Ranking por pontos, considerando os 8 melhores resultados |
| **Leg** | Uma partida individual dentro de um set |
| **180** | Pontuação máxima com três dardos |
| **Fechamento (checkout)** | Pontuação com que o jogador encerrou o leg |
| **PIN** | Identificador do jogador usado nas URLs públicas |
| **Cadastro provisório** | Conta criada automaticamente, com `is_verified = False` |
