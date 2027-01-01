from django.db import models
from django.utils import timezone
from django.contrib.auth.models import User
from django.db import models
from django.utils import timezone
from cloudinary.models import CloudinaryField

from obd.core import tournament_categories


class Event(models.Model):
    """Model for events calendar"""
    EVENT_TYPES = [
        ('tournament', 'Torneio'),
        ('championship', 'Campeonato'),
        ('training', 'Treinamento'),
        ('meeting', 'Reunião'),
        ('other', 'Outro'),
    ]
    
    title = models.CharField('Título', max_length=200)
    description = models.TextField('Descrição')
    event_date = models.DateTimeField('Data do Evento')
    end_date = models.DateTimeField('Data de Término', null=True, blank=True)
    location = models.CharField('Local', max_length=200)
    event_type = models.CharField('Tipo', max_length=50, choices=EVENT_TYPES, default='other')
    registration_link = models.URLField('Link de Inscrição', blank=True)
    # Inscrição pelo próprio site (seção 5.16 da documentação). Só quem tem cadastro se
    # inscreve; o pagamento é por Pix e quem marca "pago" é o administrador.
    inscricoes_pelo_site = models.BooleanField(
        'Aceita inscrições pelo site', default=False,
        help_text='Mostra o botão "Inscrever-me" no evento para quem tem cadastro no site.')
    inicio_inscricao = models.DateTimeField(
        'Início das inscrições', null=True, blank=True,
        help_text='Hora de Brasília em que o botão "Inscrever-me" aparece. Vazio: abre assim que você salvar.')
    prazo_inscricao = models.DateTimeField(
        'Prazo das inscrições', null=True, blank=True,
        help_text='Até quando o jogador pode se inscrever ou cancelar. Vazio: até o início do evento.')
    valor_inscricao = models.DecimalField(
        'Valor da inscrição (R$)', max_digits=8, decimal_places=2, null=True, blank=True,
        help_text='Vai no e-mail de confirmação, com a chave Pix da OBD. Vazio: "valor a confirmar".')
    flyer = CloudinaryField('Flyer', blank=True, null=True)
    is_active = models.BooleanField('Ativo', default=True)
    created_at = models.DateTimeField('Criado em', auto_now_add=True)
    updated_at = models.DateTimeField('Atualizado em', auto_now=True)
    
    class Meta:
        verbose_name = 'Evento'
        verbose_name_plural = 'Eventos'
        ordering = ['event_date']
    
    def __str__(self):
        return f"{self.title} - {self.event_date.strftime('%d/%m/%Y')}"
    
    @property
    def is_upcoming(self):
        return self.event_date >= timezone.now()

    @property
    def fim_das_inscricoes(self):
        return self.prazo_inscricao or self.event_date

    def clean(self):
        from django.core.exceptions import ValidationError
        fim = self.prazo_inscricao or self.event_date
        if self.inicio_inscricao and fim and self.inicio_inscricao >= fim:
            raise ValidationError({'inicio_inscricao': 'O início das inscrições tem que ser antes do prazo '
                                                       '(ou, sem prazo, antes do início do evento).'})

    @property
    def inscricoes_ainda_nao_abriram(self):
        """Inscrições ligadas, mas com início marcado para mais tarde (hora de Brasília)."""
        from obd.core.datas import agora_no_relogio_da_obd
        return (self.is_active and self.inscricoes_pelo_site and self.inicio_inscricao is not None
                and agora_no_relogio_da_obd() < self.inicio_inscricao)

    @property
    def inscricoes_abertas(self):
        """Dá para se inscrever (ou cancelar) agora? Início e prazo em hora de Brasília (core/datas.py)."""
        from obd.core.datas import agora_no_relogio_da_obd
        agora = agora_no_relogio_da_obd()
        return (self.is_active and self.inscricoes_pelo_site
                and (self.inicio_inscricao is None or self.inicio_inscricao <= agora)
                and agora < self.fim_das_inscricoes)


class News(models.Model):
    """Model for darts news"""
    title = models.CharField('Título', max_length=200)
    summary = models.TextField('Resumo')
    content = models.TextField(
        'Conteúdo Completo',
        blank=True,
        help_text='Preencha para notícias próprias da OBD (sem link de fonte externa). '
                   'Vira a página que abre ao clicar na notícia no site.',
    )
    link = models.URLField('Link da Notícia (fonte externa, opcional)', blank=True)
    source = models.CharField('Fonte', max_length=100)
    published_date = models.DateField('Data de Publicação')
    image = CloudinaryField('Imagem (upload)', blank=True, null=True)
    image_url = models.URLField('URL da Imagem (alternativa ao upload)', blank=True)
    image_link = models.URLField(
        'Link da Imagem Principal (opcional)',
        blank=True,
        help_text='Normalmente deixe vazio: clicar na imagem já abre a foto inteira. '
                  'Preencha só quando a imagem precisar levar a outro lugar (um formulário '
                  'de inscrição, por exemplo) — aí o clique vai para este endereço em vez '
                  'de abrir a foto. Não confundir com "URL da Imagem", que é onde a foto está.',
    )
    is_featured = models.BooleanField('Destaque', default=False)
    is_active = models.BooleanField('Ativo', default=True)
    created_at = models.DateTimeField('Criado em', auto_now_add=True)
    updated_at = models.DateTimeField('Atualizado em', auto_now=True)
    
    class Meta:
        verbose_name = 'Notícia'
        verbose_name_plural = 'Notícias'
        ordering = ['-published_date']
    
    def __str__(self):
        return f"{self.title} - {self.source}"

    @property
    def display_image_url(self):
        """Prioriza a imagem enviada por upload; usa a URL externa como alternativa."""
        if self.image:
            # angle='exif' aplica a rotação correta com base no EXIF da foto
            # (comum em fotos de celular), já que nem todo visualizador/crawler
            # (ex: gerador de prévia do WhatsApp) respeita o EXIF sozinho.
            return self.image.build_url(angle='exif')
        return self.image_url


    def get_absolute_url(self):
        """Endereço público desta notícia.

        Definir isto faz o admin do Django mostrar o botão "Ver no site" na tela de
        edição — que é o caminho para conferir um rascunho antes de publicar.
        """
        from django.urls import reverse
        return reverse('news_detail', args=[self.pk])


class NewsImage(models.Model):
    """Extra gallery images for a News article, in addition to its main image"""
    news = models.ForeignKey(News, on_delete=models.CASCADE, related_name='gallery_images')
    image = CloudinaryField('Imagem')
    caption = models.CharField('Legenda', max_length=200, blank=True)
    order = models.PositiveIntegerField('Ordem', default=0)

    class Meta:
        verbose_name = 'Imagem da Galeria'
        verbose_name_plural = 'Imagens da Galeria'
        ordering = ['order', 'id']

    def __str__(self):
        return f"Imagem de {self.news.title}"

    @property
    def display_url(self):
        return self.image.build_url(angle='exif')


class Document(models.Model):
    """Model for official documents"""
    CATEGORY_CHOICES = [
        ('statute', 'Estatuto'),
        ('rules', 'Regras'),
        ('regulation', 'Regulamento'),
        ('guide', 'Guia'),
        ('other', 'Outro'),
    ]
    
    title = models.CharField('Título', max_length=200)
    description = models.TextField('Descrição')
    category = models.CharField('Categoria', max_length=50, choices=CATEGORY_CHOICES, default='other')
    file = CloudinaryField('Arquivo', resource_type='raw', folder='documents')
    version = models.CharField('Versão', max_length=20, default='1.0')
    publish_date = models.DateField('Data de Publicação', default=timezone.now)
    is_active = models.BooleanField('Ativo', default=True)
    created_at = models.DateTimeField('Criado em', auto_now_add=True)
    updated_at = models.DateTimeField('Atualizado em', auto_now=True)
    
    class Meta:
        verbose_name = 'Documento'
        verbose_name_plural = 'Documentos'
        ordering = ['category', '-publish_date']
    
    def __str__(self):
        return f"{self.title} (v{self.version})"


class TournamentResult(models.Model):
    """Model for storing N01 tournament results"""
    name = models.CharField('Nome do Torneio', max_length=200)
    source_url = models.URLField('URL da Fonte')
    # Nasce com o dia da primeira captura e é corrigida no painel de captura. Recapturar
    # não mexe nela.
    date = models.DateField('Data do Torneio', default=timezone.now)
    created_at = models.DateTimeField('Capturado em', auto_now_add=True)
    prize_value = models.DecimalField(
        'Premiação Distribuída (R$)',
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        default=None,
        help_text='Torneio avulso (ex: Tour Online): toda a premiação paga. '
                   'Etapa da Liga Nacional: só o que não está na planilha do Order of Merit '
                   '(ex: Premiação de Performance). O que está na planilha já é somado e '
                   'contaria em dobro.',
    )
    category = models.CharField(
        'Tipo de Torneio',
        # 40 e não 20: 'campeonato-brasileiro' tem 21 caracteres, e um identificador que
        # não cabe no campo seria truncado — a categoria deixaria de ser reconhecida.
        max_length=40,
        choices=tournament_categories.CHOICES,
        default=tournament_categories.OUTROS,
        help_text='Define em qual bloco do Hall dos Campeões os campeões deste torneio '
                  'aparecem. Ao capturar, o site sugere um tipo pelo nome do torneio; '
                  'corrija aqui se a sugestão estiver errada.',
    )
    in_progress = models.BooleanField(
        'Etapa em andamento',
        default=False,
        help_text='Marque enquanto a etapa ainda estiver em disputa. Enquanto marcada, o campeão '
                   'não é registrado no Hall dos Campeões e a etapa não aparece na tela inicial. '
                   'Desmarque quando a etapa terminar — o campeão é registrado nesse momento.',
    )

    class Meta:
        verbose_name = 'Resultado de Torneio'
        verbose_name_plural = 'Resultados de Torneios'
        ordering = ['-date']
    
    def __str__(self):
        return f"{self.name} ({self.date})"


class PlayerTournamentStat(models.Model):
    """Model for storing player stats in a tournament"""
    tournament = models.ForeignKey(TournamentResult, on_delete=models.CASCADE, related_name='stats')
    player_name = models.CharField('Nome do Jogador', max_length=100)
    player = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='tournament_stats')
    rank = models.IntegerField('Classificação')
    
    # Match Stats
    matches_played = models.IntegerField('Partidas Jogadas', default=0)
    matches_won = models.IntegerField('Partidas Vencidas', default=0)
    win_rate_matches = models.CharField('Win Rate (Partidas)', max_length=10, default="0%")
    
    # Leg Stats
    legs_played = models.IntegerField('Legs Jogados', default=0)
    legs_won = models.IntegerField('Legs Vencidos', default=0)
    legs_diff = models.IntegerField('Saldo de Legs', default=0)
    win_rate_legs = models.CharField('Win Rate (Legs)', max_length=10, default="0%")
    
    # Averages
    average_3_dart = models.FloatField('Média 3 Dardos', default=0.0)
    average_1_dart = models.FloatField('Média 1 Dardo', default=0.0)
    first_9_average = models.FloatField('Média Primeiros 9', default=0.0)
    
    # High Scores & Finishes
    best_leg = models.IntegerField('Melhor Leg (Dardos)', default=0)
    worst_leg = models.IntegerField('Pior Leg (Dardos)', default=0)
    high_finish = models.IntegerField('Maior Fechamento', default=0)
    count_100_plus = models.IntegerField('100+', default=0)
    count_140_plus = models.IntegerField('140+', default=0)
    count_170_plus = models.IntegerField('170+', default=0) # Although rare/impossible in some formats, column exists
    count_180 = models.IntegerField('180s', default=0)
    count_100_plus_finish = models.IntegerField('Fechamentos 100+', default=0)

    class Meta:
        verbose_name = 'Estatística de Jogador'
        verbose_name_plural = 'Estatísticas de Jogadores'
        ordering = ['rank']
    
    def __str__(self):
        return f"{self.rank}. {self.player_name} - {self.tournament.name}"


class TentativaDeLogin(models.Model):
    """Uma tentativa de entrar no site que não deu certo.

    Serve para limitar quantas vezes seguidas alguém pode errar a senha. A regra e os
    limites estão em `obd/core/seguranca.py`.

    Fica no banco, e não em memória, porque o Railway roda vários processos do gunicorn
    — um contador em memória seria por processo, e cada um deixaria passar o limite
    inteiro.
    """

    identificador = models.CharField('Usuário tentado', max_length=150, blank=True, db_index=True)
    ip = models.CharField('Endereço de origem', max_length=45, blank=True, db_index=True)
    criado_em = models.DateTimeField('Quando', auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = 'tentativa de login'
        verbose_name_plural = 'tentativas de login'
        ordering = ('-criado_em',)

    def __str__(self):
        return f'{self.identificador or "(sem usuário)"} em {self.criado_em:%d/%m/%Y %H:%M}'


class BannerInicial(models.Model):
    """Banner do topo da página inicial, com data para entrar e sair do ar (seção 5.17).

    Fora do período de todos os banners, a página mostra o banner fixo da OBD
    (static/media/logos/grok-new-banner-obd-menor.png). Com dois no ar ao mesmo tempo,
    vale o que começou por último.

    Início e fim são digitados no admin em hora de Brasília e gravados como se fossem UTC
    (armadilha do CLAUDE.md): por isso a comparação usa agora_no_relogio_da_obd().
    """

    titulo = models.CharField('Nome', max_length=120, help_text='Só para você achar o banner aqui no admin. Não aparece no site.')
    video = CloudinaryField('Vídeo (mp4)', resource_type='video', folder='banners', blank=True, null=True,
                            help_text='Toca sozinho, sem som e em repetição. Prefira vídeos curtos e leves (até uns 10 MB).')
    imagem = CloudinaryField('Imagem', folder='banners', blank=True, null=True,
                             help_text='Use no lugar do vídeo. Com os dois, a imagem vira a capa que aparece enquanto o vídeo carrega.')
    link = models.URLField('Link ao tocar no banner', blank=True, help_text='Opcional. Vazio: o banner não é clicável.')
    texto_alternativo = models.CharField('Descrição', max_length=200, default='Banner da OBD',
                                         help_text='Lida em voz alta para quem usa leitor de tela. Ex.: "Feliz Ano Novo da OBD".')
    inicio = models.DateTimeField('Entra no ar em', help_text='Hora de Brasília, como no relógio.')
    fim = models.DateTimeField('Sai do ar em', help_text='Hora de Brasília. Para ficar até o dia 15 inteiro, ponha 15 às 23:59.')
    ativo = models.BooleanField('Ativo', default=True, help_text='Desmarque para tirar do ar antes da hora, sem apagar.')
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'banner da página inicial'
        verbose_name_plural = 'banners da página inicial'
        ordering = ('-inicio',)

    def __str__(self):
        return self.titulo

    def clean(self):
        from django.core.exceptions import ValidationError
        erros = {}
        if not self.video and not self.imagem:
            erros['video'] = 'Envie um vídeo ou uma imagem.'
        if self.inicio and self.fim and self.fim <= self.inicio:
            erros['fim'] = 'A saída tem que ser depois da entrada.'
        if erros:
            raise ValidationError(erros)

    @classmethod
    def no_ar(cls):
        """O banner que a página inicial deve mostrar agora, ou None (banner fixo da OBD)."""
        from obd.core.datas import agora_no_relogio_da_obd
        agora = agora_no_relogio_da_obd()
        return cls.objects.filter(ativo=True, inicio__lte=agora, fim__gt=agora).order_by('-inicio').first()

    @property
    def esta_no_ar(self):
        from obd.core.datas import agora_no_relogio_da_obd
        agora = agora_no_relogio_da_obd()
        return bool(self.ativo and self.inicio <= agora < self.fim)

    @property
    def capa_url(self):
        """Capa do vídeo enquanto ele carrega: a imagem enviada ou o 1º quadro do próprio vídeo."""
        if self.imagem:
            return self.imagem.url
        if self.video:
            return self.video.build_url(format='jpg')
        return ''
