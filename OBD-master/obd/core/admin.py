from django.contrib import admin
from .models import BannerInicial, Event, News, NewsImage, Document, TentativaDeLogin


class NewsImageInline(admin.TabularInline):
    model = NewsImage
    extra = 1
    fields = ('image', 'caption', 'order')


@admin.register(BannerInicial)
class BannerInicialAdmin(admin.ModelAdmin):
    list_display = ('titulo', 'inicio', 'fim', 'ativo', 'no_ar')
    list_filter = ('ativo',)
    fieldsets = (
        (None, {
            'fields': ('titulo', 'video', 'imagem', 'texto_alternativo', 'link'),
            'description': 'O banner entra no lugar do banner da OBD, no topo da página inicial, e volta sozinho '
                           'ao normal quando sai do ar. Vídeo toca sem som, em repetição.',
        }),
        ('Quando fica no ar', {
            'fields': ('inicio', 'fim', 'ativo'),
            'description': 'Digite em hora de Brasília, como no relógio, sem descontar o aviso de '
                           '"3 horas atrás do servidor". Com dois banners no ar ao mesmo tempo, vale o que '
                           'começou por último.',
        }),
    )

    @admin.display(boolean=True, description='No ar agora')
    def no_ar(self, obj):
        return obj.esta_no_ar


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ('title', 'event_type', 'event_date', 'location', 'inscricoes_pelo_site', 'is_active', 'is_upcoming')
    list_filter = ('event_type', 'is_active', 'event_date')
    search_fields = ('title', 'description', 'location')
    date_hierarchy = 'event_date'
    ordering = ('event_date',)
    fieldsets = (
        ('Informações Básicas', {
            'fields': ('title', 'description', 'event_type')
        }),
        ('Data e Local', {
            'fields': ('event_date', 'end_date', 'location')
        }),
        ('Flyer', {
            'fields': ('flyer',)
        }),
        ('Inscrições pelo site', {
            'fields': ('inscricoes_pelo_site', 'inicio_inscricao', 'prazo_inscricao', 'valor_inscricao'),
            'description': 'Quem tem cadastro se inscreve pela página do evento e recebe por e-mail a chave Pix '
                           'da OBD. Você acompanha e marca os pagamentos em "Inscrições em Torneios", no painel '
                           'do administrador. Início e prazo são em hora de Brasília: digite como no relógio, '
                           'sem descontar o aviso de "3 horas atrás do servidor".'
        }),
        ('Configurações', {
            'fields': ('registration_link', 'is_active'),
            'description': 'O "Link de Inscrição" é para inscrições fora do site (formulário, WhatsApp). '
                           'Com as inscrições pelo site ligadas, ele não aparece.'
        }),
    )


@admin.register(News)
class NewsAdmin(admin.ModelAdmin):
    class Media:
        """Editor visual no campo de conteúdo.

        O Quill é carregado do CDN e aplicado à caixa de texto pelo arquivo abaixo.
        Se o CDN estiver fora do ar, a caixa de texto simples continua funcionando —
        só sem a barra de formatação.
        """
        css = {'all': ('https://cdn.jsdelivr.net/npm/quill@2.0.3/dist/quill.snow.css',)}
        js = ('https://cdn.jsdelivr.net/npm/quill@2.0.3/dist/quill.js',
              'core/admin_noticia_editor.js')

    list_display = ('title', 'source', 'published_date', 'is_featured', 'is_active')
    list_filter = ('is_featured', 'is_active', 'published_date', 'source')
    search_fields = ('title', 'summary', 'source')
    date_hierarchy = 'published_date'
    ordering = ('-published_date',)
    inlines = [NewsImageInline]
    fieldsets = (
        ('Informações da Notícia', {
            'fields': ('title', 'summary', 'content', 'link', 'source')
        }),
        ('Mídia', {
            'fields': ('image', 'image_url', 'image_link'),
            'description': 'Imagem principal: envie um arquivo OU informe uma URL externa (se as duas forem '
                            'preenchidas, o upload tem prioridade). No site, clicar nela abre a foto inteira '
                            'num popup. Para adicionar mais fotos, use a seção "Imagens da Galeria" logo abaixo.'
        }),
        ('Data e Configurações', {
            'fields': ('published_date', 'is_featured', 'is_active')
        }),
    )


@admin.register(Document)
class DocumentAdmin(admin.ModelAdmin):
    list_display = ('title', 'category', 'version', 'publish_date', 'is_active')
    list_filter = ('category', 'is_active', 'publish_date')
    search_fields = ('title', 'description')
    date_hierarchy = 'publish_date'
    ordering = ('category', '-publish_date')
    fieldsets = (
        ('Informações do Documento', {
            'fields': ('title', 'description', 'category', 'version')
        }),
        ('Arquivo', {
            'fields': ('file',)
        }),
        ('Data e Configurações', {
            'fields': ('publish_date', 'is_active')
        }),
    )


@admin.register(TentativaDeLogin)
class TentativaDeLoginAdmin(admin.ModelAdmin):
    """Tentativas de entrada que falharam, para consulta e para destravar alguém."""
    list_display = ('identificador', 'ip', 'criado_em')
    list_filter = ('criado_em',)
    search_fields = ('identificador', 'ip')
    date_hierarchy = 'criado_em'
