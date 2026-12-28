import json
import re
from datetime import date

from django.contrib.auth.decorators import login_required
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


@login_required
@require_POST
def cancelar(request):
    """Apaga uma sessão de treino do jogador logado (botão "Cancelar treino").

    A tela só oferece o botão para o treino em andamento. Como no salvar, o dono vem de
    `request.user`: ninguém apaga treino de outro jogador. Apagar o que já não existe
    responde ok, porque o resultado que a tela quer (o treino sumir) já está garantido.
    """
    try:
        corpo = json.loads(request.body)
    except ValueError:
        return _erro('Dados em formato inválido.')
    if not isinstance(corpo, dict):
        return _erro('Dados em formato inválido.')
    tipo = corpo.get('tipo')
    codigo = corpo.get('codigo')
    if tipo not in TIPOS_VALIDOS:
        return _erro('Tipo de treino desconhecido.')
    if not isinstance(codigo, str) or not CODIGO_VALIDO.match(codigo):
        return _erro('Número de treino inválido.')
    SessaoTreino.objects.filter(jogador=request.user, tipo=tipo, codigo=codigo).delete()
    return JsonResponse({'ok': True})
