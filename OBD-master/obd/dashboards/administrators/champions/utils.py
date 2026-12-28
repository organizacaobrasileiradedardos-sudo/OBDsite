"""Utility helpers for champion capture.

These functions are used by the N01TournamentScraper to ensure that the necessary
User, Profile, League, Division and Champion objects exist.
"""

import datetime
from django.contrib.auth.models import User
from django.db import transaction
from obd.dashboards.players.profiles.models import Profile
from obd.dashboards.administrators.leagues.models import League
from obd.dashboards.administrators.divisions.models import Division
from obd.dashboards.administrators.champions.models import Champion


def get_or_create_player(name: str, pin: str) -> User:
    """Return a User (and Profile) for the given name and PIN.

    Procura primeiro um cadastro existente pelo apelido do jogador no N01
    (``Profile.nakka``) — é o campo que liga a conta do site à identidade dele
    no n01: obrigatório no perfil e validado como único.

    Sem essa busca, a única forma de reaproveitar uma conta era o ``username``
    coincidir com o nome usado no n01, o que raramente acontece — e jogadores
    já cadastrados acabavam duplicados a cada captura.

    If the user does not exist, it is created with a generated e‑mail address.
    The associated Profile is also created via the post_save signal, but we set the
    ``pin`` and ``nickname`` fields explicitly when the profile is newly created.
    """
    from obd.dashboards.players.profiles.models import jogador_por_apelido_n01

    registered = jogador_por_apelido_n01(name)
    if registered:
        return registered

    first, *last = name.split()
    last_name = " ".join(last) if last else ""
    user, created = User.objects.get_or_create(
        username=pin,
        defaults={
            "first_name": first,
            "last_name": last_name,
            "email": f"{pin}@example.com",
        },
    )
    if created:
        # The post_save signal creates an empty Profile; we fill the required fields.
        # O nakka entra aqui de propósito: sem ele a conta provisória nasceria sem o
        # campo que a torna reconhecível, e a captura seguinte criaria outra igual.
        Profile.objects.filter(user=user).update(
            pin=pin, nickname=name, nakka=name.strip(), is_verified=False
        )
    return user

def _herdar_apelidos_n01(source_user, target_user):
    """Passa para o destino os nomes do N01 que a conta absorvida usava.

    Sem isso a mesclagem se desfaz sozinha: o perfil da origem é apagado junto com o
    usuário, o apelido some, e na captura seguinte o robô não reconhece mais aquele
    nome e cria o cadastro de novo.

    Devolve a lista de apelidos herdados.
    """
    from obd.dashboards.players.profiles.models import ApelidoN01, apelido_n01_em_uso

    origem = getattr(source_user, 'profile', None)
    destino = getattr(target_user, 'profile', None)
    if destino is None:
        return []

    herdados = []
    vistos = set()

    # Os apelidos que a origem já tinha gravados **mudam de dono**, em vez de serem
    # criados de novo no destino. O campo `apelido` é único no banco e a linha da
    # origem só seria apagada no fim da mesclagem: criar uma cópia antes disso viola
    # a chave única e derruba a página com erro 500. Foi assim que a mesclagem de uma
    # conta que já tinha absorvido outra parou de funcionar.
    if origem is not None:
        for registro in origem.apelidos_n01.all():
            nome = (registro.apelido or '').strip()
            chave = nome.lower()
            if not nome or chave in vistos:
                continue
            vistos.add(chave)
            registro.profile = destino
            registro.save(update_fields=['profile'])
            herdados.append(nome)

    # Os outros lugares onde pode estar o nome com que o N01 mostra esse jogador: o
    # apelido gravado no perfil, o apelido do cadastro provisório criado pelo robô, e
    # o nome completo da conta. Esses ainda não têm linha própria, então são criados.
    candidatos = []
    if origem is not None:
        candidatos += [origem.nakka, origem.nickname]
    candidatos.append(f'{source_user.first_name} {source_user.last_name}'.strip())

    for nome in candidatos:
        nome = (nome or '').strip()
        chave = nome.lower()
        if not nome or chave in vistos:
            continue
        vistos.add(chave)
        # Se o destino já responde por esse nome, não há o que herdar. Se outro
        # cadastro responde, o nome não é nosso para tomar.
        if apelido_n01_em_uso(nome, ignorar_profile=origem):
            continue
        ApelidoN01.objects.create(profile=destino, apelido=nome)
        herdados.append(nome)

    return herdados


@transaction.atomic
def merge_player_accounts(source_user, target_user):
    """Migra todos os dados vinculados de source_user para target_user e apaga source_user.

    Devolve (movidos, descartados, apelidos_herdados).

    A mesclagem é feita **em bloco**: ou tudo acontece, ou nada acontece. São muitos
    passos seguidos, e o último apaga o cadastro de origem. Sem isso, uma falha no meio
    do caminho deixaria metade do histórico de um jogador num cadastro e metade no
    outro, sem nenhum aviso — e não há como desfazer à mão o que já foi movido.
    """
    from obd.core.models import PlayerTournamentStat
    from obd.dashboards.administrators.leagues.models import OrderOfMeritEntry, NationalRankingEntry
    from obd.dashboards.administrators.champions.models import Champion

    moved = 0
    skipped = 0

    apelidos = _herdar_apelidos_n01(source_user, target_user)

    # A mesma pessoa nunca disputa uma etapa com dois nomes diferentes, então duas
    # linhas para o mesmo torneio só podem ser duplicidade — igual ao que já era
    # feito com as entradas de ranking logo abaixo.
    for stat in PlayerTournamentStat.objects.filter(player=source_user):
        if PlayerTournamentStat.objects.filter(player=target_user, tournament=stat.tournament).exists():
            stat.delete()
            skipped += 1
        else:
            stat.player = target_user
            stat.save()
            moved += 1

    for entry in OrderOfMeritEntry.objects.filter(player=source_user):
        if OrderOfMeritEntry.objects.filter(player=target_user, league=entry.league).exists():
            entry.delete()
            skipped += 1
        else:
            entry.player = target_user
            entry.save()
            moved += 1

    for entry in NationalRankingEntry.objects.filter(player=source_user):
        if NationalRankingEntry.objects.filter(player=target_user, league=entry.league).exists():
            entry.delete()
            skipped += 1
        else:
            entry.player = target_user
            entry.save()
            moved += 1

    for field in ['p1', 'p2', 'p3', 'p4']:
        Champion.objects.filter(**{field: source_user}).update(**{field: target_user})

    # Inscrições em torneios: sem este passo, apagar a origem levaria junto, por
    # cascata, as inscrições dela (inclusive as já pagas). Se os dois cadastros se
    # inscreveram no mesmo torneio, fica uma inscrição só, paga se qualquer uma era.
    from obd.dashboards.players.inscricoes.models import Inscricao
    for inscricao in Inscricao.objects.filter(jogador=source_user):
        existente = Inscricao.objects.filter(jogador=target_user, evento=inscricao.evento).first()
        if existente:
            if inscricao.pago and not existente.pago:
                existente.pago, existente.pago_em = True, inscricao.pago_em
                existente.save(update_fields=['pago', 'pago_em'])
            inscricao.delete()
            skipped += 1
        else:
            inscricao.jogador = target_user
            inscricao.save(update_fields=['jogador'])
            moved += 1

    source_user.delete()

    return moved, skipped, apelidos

def get_or_create_league(name: str, start_date: datetime.date, category: str = None) -> tuple[League, Division]:
    """Return a League and its principal Division.

    The function creates the League (and Division) if they do not already exist.
    Minimal required fields are provided; optional fields use sensible defaults.

    ``category`` é o tipo de torneio, usado só quando a liga é criada. Numa liga que
    já existe ele não é tocado, porque o administrador pode ter corrigido o tipo à mão.
    """
    slug = name.lower().replace(" ", "-")
    defaults = {
        "slug": slug,
        "start_date": start_date,
        "end_date": start_date + datetime.timedelta(days=30),  # provisional
        "runoff": 1,
        "phase": 0,
        "scope": 2,  # Nacional (reasonable default)
        "status": True,
    }
    if category:
        defaults["category"] = category

    league, _ = League.objects.get_or_create(name=name, defaults=defaults)
    # Ensure a principal division exists (name "Principal - League Name")
    # We must properly handle the unique constraints on 'name' and 'slug'
    from django.utils.text import slugify
    div_name = f"Principal - {league.name}"
    div_slug = slugify(div_name)
    
    division, _ = Division.objects.get_or_create(
        league=league,
        name=div_name,
        defaults={
            "formation": 1,
            "slug": div_slug
        },
    )
    return league, division


def register_champion(league: League, division: Division, champion_user: User, p2_user: User = None, p3_user: User = None) -> Champion:
    """Create or update a Champion record for the given league/division.

    Sets the first place (p1) and optionally second (p2) and third (p3) places.
    """
    champion, created = Champion.objects.get_or_create(
        league=league,
        division=division,
        defaults={
            "p1": champion_user,
            "p2": p2_user,
            "p3": p3_user,
        },
    )
    if not created:
        champion.p1 = champion_user
        if p2_user:
            champion.p2 = p2_user
        if p3_user:
            champion.p3 = p3_user
        champion.save()
    return champion


def remove_champion_from_tournament(tournament):
    """Apaga o campeão registrado para um torneio que voltou a ficar em andamento.

    Enquanto a etapa está em disputa, quem está em 1º é apenas o líder do momento —
    não é campeão, e não pode aparecer no Hall dos Campeões. Como o registro do
    campeão é feito com get_or_create e nada o apagava, um campeão gravado antes de
    a etapa ser marcada como em andamento ficava lá para sempre.

    Devolve quantos registros foram removidos.
    """
    league = League.objects.filter(name=tournament.name).first()
    if not league:
        return 0
    removidos, _ = Champion.objects.filter(league=league).delete()
    return removidos


def register_champion_from_tournament(tournament):
    """Registra o campeão de um torneio já capturado, usando os dados do banco.

    Serve para o momento em que uma etapa é marcada como finalizada: o pódio já
    está gravado em PlayerTournamentStat, então não é preciso recapturar nada.
    Devolve o Champion criado/atualizado, ou None se não houver 1º colocado.
    """
    def player_at(rank):
        stat = tournament.stats.filter(rank=rank).first()
        return stat.player if stat else None

    champion_user = player_at(1)
    if not champion_user:
        return None

    league, division = get_or_create_league(tournament.name, tournament.date, tournament.category)
    return register_champion(
        league, division, champion_user,
        p2_user=player_at(2),
        p3_user=player_at(3),
    )
