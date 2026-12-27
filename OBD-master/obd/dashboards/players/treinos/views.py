import json
import re
from datetime import date

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_POST

from .models import SessaoTreino

# O número do treino é gerado pelo navegador no formato 20261207_153045.
CODIGO_VALIDO = re.compile(r'^\d{8}_\d{6}$')

# Um treino de fechamentos bem longo ocupa poucos kB; o limite só barra abuso.
TAMANHO_MAXIMO = 200_000

TIPOS_VALIDOS = {tipo for tipo, _ in SessaoTreino.TIPOS}


def _sessoes_do_jogador(user, tipo):
    """Sessões no formato que a tela usa: os campos de `dados` mais id, data e origem."""
    sessoes = []
    for s in SessaoTreino.objects.filter(jogador=user, tipo=tipo).order_by('codigo'):
        dados = s.dados if isinstance(s.dados, dict) else {}
        sessoes.append({**dados, 'id': s.codigo, 'data': s.data.isoformat(), 'origem': s.origem})
    return sessoes


@login_required
def meus_treinos(request):
    return render(request, 'treinos.html', {
        'sessoes_fechamentos': _sessoes_do_jogador(request.user, 'fechamentos'),
        'sessoes_cem': _sessoes_do_jogador(request.user, 'cem'),
        'sessoes_relogio': _sessoes_do_jogador(request.user, 'relogio'),
    })


def _erro(mensagem, status=400):
    return JsonResponse({'ok': False, 'erro': mensagem}, status=status)


@login_required
@require_POST
def salvar(request):
    """Grava (cria ou substitui) uma sessão de treino do jogador logado.

    A tela manda a sessão inteira a cada mão lançada. Só o próprio jogador grava as
    sessões dele: o dono vem sempre de `request.user`, nunca do que o navegador mandou.
    """
    if len(request.body) > TAMANHO_MAXIMO:
        return _erro('Treino grande demais para salvar.', 413)
    try:
        corpo = json.loads(request.body)
    except ValueError:
        return _erro('Dados em formato inválido.')
    if not isinstance(corpo, dict):
        return _erro('Dados em formato inválido.')

    tipo = corpo.get('tipo')
    codigo = corpo.get('codigo')
    dados = corpo.get('dados')
    if tipo not in TIPOS_VALIDOS:
        return _erro('Tipo de treino desconhecido.')
    if not isinstance(codigo, str) or not CODIGO_VALIDO.match(codigo):
        return _erro('Número de treino inválido.')
    if not isinstance(dados, dict):
        return _erro('Dados em formato inválido.')
    try:
        dia = date.fromisoformat(str(corpo.get('data', ''))[:10])
    except ValueError:
        return _erro('Data inválida.')

    SessaoTreino.objects.update_or_create(
        jogador=request.user, tipo=tipo, codigo=codigo,
        defaults={'data': dia, 'dados': dados},
    )
    return JsonResponse({'ok': True})


# ---------------------------------------------------------------------------
# Importação de histórico
# ---------------------------------------------------------------------------
# O atleta envia um arquivo .json com treinos feitos em outro lugar (o app de treino que
# o Guilherme usava no Claude, por exemplo). Formato:
#   {"formato": "obd-meus-treinos", "fechamentos": [...], "cem": [...], "relogio": [...]}
# Cada sessão tem os mesmos campos que a tela usa. Treino que já existe (mesmo número)
# é mantido como está: a importação nunca apaga nem substitui o que já foi lançado aqui.

TAMANHO_MAXIMO_IMPORTACAO = 5_000_000
CODIGOS_DARDO = {'T', 'D', 'S', 'L', 'LD', 'LT', 'R', 'RD', 'RT', 'F'}
# Volta ao Relógio: 1 a 20 em ordem, só no simples, só no duplo ou só no triplo. Cada dardo
# é 1 (acertou o número da vez) ou 0 (errou); 20 acertos completam o treino. O limite de
# dardos só barra arquivo malformado: no triplo, um treino longo passa de 300 dardos.
MODOS_RELOGIO = {'S', 'D', 'T'}
DARDOS_MAXIMOS_RELOGIO = 3000


def _inteiro(valor, minimo, maximo):
    return isinstance(valor, int) and not isinstance(valor, bool) and minimo <= valor <= maximo


def _dados_validos(tipo, sessao):
    """Devolve o `dados` a gravar, ou None se a sessão não tiver o formato esperado."""
    if tipo == 'fechamentos':
        tentativas = sessao.get('tentativas')
        if not isinstance(tentativas, list) or len(tentativas) > 1000:
            return None
        for t in tentativas:
            if not isinstance(t, dict) or not _inteiro(t.get('valor'), 121, 130) \
                    or not _inteiro(t.get('maos'), 1, 5) or t.get('resultado') not in ('ok', 'x'):
                return None
        return {
            'criadoEm': sessao.get('criadoEm'),
            'tentativas': tentativas,
            'andamento': sessao.get('andamento') if isinstance(sessao.get('andamento'), dict) else {},
            'estouros': sessao.get('estouros') if isinstance(sessao.get('estouros'), dict) else {},
        }
    if tipo == 'relogio':
        dardos = sessao.get('dardos')
        if sessao.get('modo') not in MODOS_RELOGIO or not isinstance(dardos, list) \
                or len(dardos) > DARDOS_MAXIMOS_RELOGIO or any(d not in (0, 1) or isinstance(d, bool) for d in dardos) \
                or sum(dardos) > 20:
            return None
        return {'criadoEm': sessao.get('criadoEm'), 'modo': sessao['modo'], 'dardos': dardos}
    dardos = sessao.get('dardos')
    if not _inteiro(sessao.get('alvo'), 1, 20) or not isinstance(dardos, list) or len(dardos) > 100 \
            or any(d not in CODIGOS_DARDO for d in dardos):
        return None
    viz = sessao.get('viz')
    return {
        'criadoEm': sessao.get('criadoEm'),
        'alvo': sessao['alvo'],
        'viz': viz if isinstance(viz, dict) else None,
        'dardos': dardos,
    }


@login_required
@require_POST
def importar(request):
    """Importa um arquivo de histórico para a conta do jogador logado."""
    if len(request.body) > TAMANHO_MAXIMO_IMPORTACAO:
        return _erro('Arquivo grande demais.', 413)
    try:
        corpo = json.loads(request.body)
    except ValueError:
        return _erro('O arquivo não é um histórico de treinos válido.')
    if not isinstance(corpo, dict) or corpo.get('formato') != 'obd-meus-treinos':
        return _erro('O arquivo não é um histórico de treinos válido.')

    criados = existentes = invalidos = 0
    with transaction.atomic():
        for tipo in ('fechamentos', 'cem', 'relogio'):
            sessoes = corpo.get(tipo) or []
            if not isinstance(sessoes, list):
                return _erro('O arquivo não é um histórico de treinos válido.')
            for sessao in sessoes:
                if not isinstance(sessao, dict):
                    invalidos += 1
                    continue
                codigo = sessao.get('id')
                dados = _dados_validos(tipo, sessao)
                try:
                    dia = date.fromisoformat(str(sessao.get('data', ''))[:10])
                except ValueError:
                    dia = None
                if not isinstance(codigo, str) or not CODIGO_VALIDO.match(codigo) or dados is None or dia is None:
                    invalidos += 1
                    continue
                _, criado = SessaoTreino.objects.get_or_create(
                    jogador=request.user, tipo=tipo, codigo=codigo,
                    defaults={'data': dia, 'dados': dados, 'origem': 'importado'},
                )
                if criado:
                    criados += 1
                else:
                    existentes += 1
    return JsonResponse({'ok': True, 'criados': criados, 'existentes': existentes, 'invalidos': invalidos})
