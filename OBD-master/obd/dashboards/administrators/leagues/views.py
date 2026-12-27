from django.shortcuts import render
from obd.dashboards.administrators.leagues.models import League
from decimal import Decimal
from obd.dashboards.administrators.leagues.models import OrderOfMeritEntry
from obd.dashboards.administrators.leagues.models import NationalRankingEntry
from obd.core.datas import hoje_na_obd


def _temporada(request, etapas):
    """Ano mostrado na tela e os anos que têm etapas, do mais recente.

    Order of Merit e Ranking Nacional são da temporada: cada ano começa do zero, pelo ano
    da data da etapa (célula B2 da planilha). Até 27/12/2026 as duas telas somavam etapas
    de todos os anos. Sem ?ano= na URL vale o ano mais recente com etapa, sem passar do
    ano corrente: em janeiro, antes da 1ª etapa do ano, a tela continua mostrando o ano
    anterior em vez de aparecer vazia.
    """
    anos = sorted({d.year for d in etapas.values_list('start_date', flat=True)}, reverse=True)
    pedido = request.GET.get('ano', '')
    if pedido.isdigit() and int(pedido) in anos:
        return int(pedido), anos
    corrente = hoje_na_obd().year
    return next((a for a in anos if a <= corrente), corrente), anos

# Vagas no GRAND PRIX OBD: os primeiros colocados do Order of Merit são convocados. A
# tela marca até onde vai a classificação, com uma linha de corte depois do último.
VAGAS_GRAND_PRIX = 16


def orderofmerit(request):
    # Etapas que já tiveram alguma importação, em ordem cronológica
    etapas = League.objects.filter(
        order_of_merit_entries__isnull=False
    ).distinct().order_by('start_date')
    ano, anos = _temporada(request, etapas)
    etapas = etapas.filter(start_date__year=ano)

    entries = OrderOfMeritEntry.objects.select_related('player', 'player__profile', 'league').filter(
        league__start_date__year=ano)

    player_data = {}
    for entry in entries:
        pid = entry.player_id
        if pid not in player_data:
            player_data[pid] = {
                'player': entry.player,
                'values_by_league': {},
                'total': Decimal('0'),
            }
        player_data[pid]['values_by_league'][entry.league_id] = entry.value
        player_data[pid]['total'] += entry.value

    ranking = []
    for data in player_data.values():
        values = [data['values_by_league'].get(etapa.id) for etapa in etapas]
        ranking.append({
            'player': data['player'],
            'values': values,
            'total': data['total'],
        })

    ranking.sort(key=lambda x: (-x['total'], x['player'].first_name.lower(), x['player'].last_name.lower()))

    # Calcula a posição considerando empates (ex: 1º, 2º, 2º, 4º)
    rank = 0
    prev_total = None
    for idx, row in enumerate(ranking, start=1):
        if row['total'] != prev_total:
            rank = idx
        row['position'] = rank
        prev_total = row['total']

    # A tela numera as linhas em sequência, e o Grand Prix tem um número fixo de vagas.
    # Por isso a classificação segue a ordem exibida, e não a colocação com empates.
    for indice, row in enumerate(ranking, start=1):
        row['classificado'] = indice <= VAGAS_GRAND_PRIX
        # A linha de corte só faz sentido se houver alguém depois dela.
        row['ultimo_classificado'] = (indice == VAGAS_GRAND_PRIX
                                      and len(ranking) > VAGAS_GRAND_PRIX)

    context = {
        'etapas': etapas,
        'ranking': ranking,
        'vagas_grand_prix': VAGAS_GRAND_PRIX,
        'tem_classificados': bool(ranking),
        'ano': ano,
        'anos': anos,
    }
    return render(request, 'user_public_order_of_merit.html', context)


NATIONAL_RANKING_BEST_OF = 8


def national_ranking(request):
    etapas = League.objects.filter(
        national_ranking_entries__isnull=False
    ).distinct().order_by('start_date')
    ano, anos = _temporada(request, etapas)
    etapas = etapas.filter(start_date__year=ano)

    # Os 8 melhores resultados contam dentro da temporada.
    entries = NationalRankingEntry.objects.select_related('player', 'player__profile', 'league').filter(
        league__start_date__year=ano)

    player_data = {}
    for entry in entries:
        pid = entry.player_id
        if pid not in player_data:
            player_data[pid] = {
                'player': entry.player,
                'values_by_league': {},
            }
        player_data[pid]['values_by_league'][entry.league_id] = entry.points

    ranking = []
    for data in player_data.values():
        values_by_league = data['values_by_league']

        # A partir da 9ª participação, só os 8 maiores resultados contam no total.
        counted_league_ids = {
            league_id
            for league_id, _ in sorted(
                values_by_league.items(), key=lambda item: item[1], reverse=True
            )[:NATIONAL_RANKING_BEST_OF]
        }
        total = sum(
            points for league_id, points in values_by_league.items()
            if league_id in counted_league_ids
        )

        values = [
            {
                'value': values_by_league.get(etapa.id),
                'counted': etapa.id in counted_league_ids,
            }
            for etapa in etapas
        ]

        ranking.append({
            'player': data['player'],
            'values': values,
            'total': total,
        })

    ranking.sort(key=lambda x: (-x['total'], x['player'].first_name.lower(), x['player'].last_name.lower()))

    # Calcula a posição considerando empates (ex: 1º, 2º, 2º, 4º)
    rank = 0
    prev_total = None
    for idx, row in enumerate(ranking, start=1):
        if row['total'] != prev_total:
            rank = idx
        row['position'] = rank
        prev_total = row['total']

    context = {
        'etapas': etapas,
        'ranking': ranking,
        'ano': ano,
        'anos': anos,
    }
    return render(request, 'user_public_national_ranking.html', context)
