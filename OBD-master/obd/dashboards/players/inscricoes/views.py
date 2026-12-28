"""Inscrições em torneios pelo site (seção 5.16 da documentação).

Regras combinadas com a administração da OBD:
- só quem tem cadastro se inscreve;
- não há limite de inscritos;
- o pagamento é por Pix, fora do site, e o administrador marca quem pagou;
- o jogador pode cancelar até o prazo, desde que o pagamento ainda não tenha sido
  marcado (depois disso há dinheiro envolvido, e o cancelamento passa pela OBD);
- a lista de inscritos é pública;
- divisões e categorias são definidas depois, fora da inscrição.
"""
from django.conf import settings
from django.contrib import messages
from django.contrib.auth.decorators import login_required, permission_required
from django.db import IntegrityError
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from obd.core.datas import agora_no_relogio_da_obd
from obd.core.emails import enviar_para_usuario
from obd.core.models import Event

from .models import Inscricao, nome_do_jogador

PERMISSAO_ADMIN = 'profiles.has_admin_role'


def _pix():
    return {'pix_chave': settings.PIX_OBD, 'pix_favorecido': settings.PIX_FAVORECIDO}


def lista_publica(evento):
    """Nomes dos inscritos em ordem alfabética, para a página do evento."""
    return sorted((nome_do_jogador(i.jogador) for i in evento.inscricoes.select_related('jogador')),
                  key=str.lower)


def detalhe_evento(request, pk):
    evento = get_object_or_404(Event, pk=pk, is_active=True)
    minha = None
    if request.user.is_authenticated:
        minha = evento.inscricoes.filter(jogador=request.user).first()
    inscritos = lista_publica(evento)
    return render(request, 'evento_detalhe.html', {
        'evento': evento,
        'minha': minha,
        'inscritos': inscritos,
        'mostrar_inscricoes': evento.inscricoes_pelo_site or bool(inscritos),
        **_pix(),
    })


@login_required
@require_POST
def inscrever(request, pk):
    evento = get_object_or_404(Event, pk=pk, is_active=True)
    destino = reverse('event_detail', args=[pk])
    if not evento.inscricoes_abertas:
        messages.error(request, 'As inscrições para este evento não estão abertas.')
        return redirect(destino)
    try:
        inscricao, criada = Inscricao.objects.get_or_create(evento=evento, jogador=request.user)
    except IntegrityError:  # dois cliques quase juntos
        criada = False
    if not criada:
        messages.info(request, 'Você já está inscrito neste evento.')
        return redirect(destino)

    email_ok = False
    if request.user.email:
        resposta = enviar_para_usuario(
            f'Inscrição recebida: {evento.title}', request.user.email, 'inscricao_email.txt',
            {'nome': request.user.first_name or request.user.username, 'evento': evento,
             'link_minhas': request.build_absolute_uri(reverse('inscricoes:minhas')), **_pix()})
        email_ok = resposta is not None
    aviso = ('Enviamos para o seu e-mail os dados do Pix.' if email_ok else
             'Os dados do Pix estão abaixo. (Não conseguimos enviar o e-mail; confira se o seu '
             'e-mail está certo em Configurar Perfil.)')
    messages.success(request, f'Inscrição feita! Ela fica confirmada depois do pagamento. {aviso}')
    return redirect(destino)


@login_required
@require_POST
def cancelar(request, pk):
    evento = get_object_or_404(Event, pk=pk)
    destino = request.POST.get('voltar') or reverse('event_detail', args=[pk])
    if not destino.startswith('/'):
        destino = reverse('event_detail', args=[pk])
    inscricao = evento.inscricoes.filter(jogador=request.user).first()
    if not inscricao:
        messages.info(request, 'Você não está inscrito neste evento.')
    elif inscricao.pago:
        messages.error(request, 'Seu pagamento já foi confirmado. Para cancelar, fale com a OBD.')
    elif not evento.inscricoes_abertas:
        messages.error(request, 'O prazo de inscrições terminou. Para cancelar, fale com a OBD.')
    else:
        inscricao.delete()
        messages.success(request, f'Sua inscrição em "{evento.title}" foi cancelada.')
    return redirect(destino)


@login_required
def minhas_inscricoes(request):
    inscricoes = (Inscricao.objects.filter(jogador=request.user).select_related('evento')
                  .order_by('-evento__event_date'))
    agora = agora_no_relogio_da_obd()
    return render(request, 'minhas_inscricoes.html', {
        'proximas': [i for i in inscricoes if i.evento.event_date >= agora],
        'passadas': [i for i in inscricoes if i.evento.event_date < agora],
        **_pix(),
    })


@login_required
@permission_required(PERMISSAO_ADMIN, raise_exception=True)
def painel(request):
    eventos = (Event.objects.filter(Q(inscricoes_pelo_site=True) | Q(inscricoes__isnull=False))
               .annotate(total=Count('inscricoes', distinct=True),
                         pagos=Count('inscricoes', filter=Q(inscricoes__pago=True), distinct=True))
               .distinct().order_by('-event_date'))
    agora = agora_no_relogio_da_obd()
    eventos = list(eventos)
    for e in eventos:
        e.pendentes = e.total - e.pagos
    return render(request, 'painel_inscricoes.html', {
        'proximos': [e for e in eventos if e.event_date >= agora][::-1],
        'passados': [e for e in eventos if e.event_date < agora][:20],
    })


@login_required
@permission_required(PERMISSAO_ADMIN, raise_exception=True)
def painel_evento(request, pk):
    evento = get_object_or_404(Event, pk=pk)
    inscricoes = list(evento.inscricoes.select_related('jogador', 'jogador__profile').order_by('criada_em'))
    for i in inscricoes:
        perfil = getattr(i.jogador, 'profile', None)
        i.nome = nome_do_jogador(i.jogador)
        i.apelido_n01 = (perfil.nakka if perfil else '') or ''
    pagos = sum(1 for i in inscricoes if i.pago)
    valor = evento.valor_inscricao
    return render(request, 'painel_inscricoes_evento.html', {
        'evento': evento,
        'inscricoes': inscricoes,
        'pagos': pagos,
        'pendentes': len(inscricoes) - pagos,
        'recebido': valor * pagos if valor is not None else None,
        'a_receber': valor * (len(inscricoes) - pagos) if valor is not None else None,
        # Para montar o torneio no N01: o apelido de lá quando existe, senão o nome.
        'lista_n01': '\n'.join(sorted((i.apelido_n01 or i.nome for i in inscricoes), key=str.lower)),
    })


@login_required
@permission_required(PERMISSAO_ADMIN, raise_exception=True)
@require_POST
def marcar_pago(request, pk):
    inscricao = get_object_or_404(Inscricao, pk=pk)
    inscricao.pago = not inscricao.pago
    inscricao.pago_em = agora_no_relogio_da_obd() if inscricao.pago else None
    inscricao.save(update_fields=['pago', 'pago_em'])
    return redirect(reverse('inscricoes:painel_evento', args=[inscricao.evento_id]) + f'#i{inscricao.pk}')


@login_required
@permission_required(PERMISSAO_ADMIN, raise_exception=True)
@require_POST
def remover(request, pk):
    inscricao = get_object_or_404(Inscricao, pk=pk)
    evento_id = inscricao.evento_id
    nome = nome_do_jogador(inscricao.jogador)
    inscricao.delete()
    messages.success(request, f'Inscrição de {nome} removida.')
    return redirect('inscricoes:painel_evento', pk=evento_id)
