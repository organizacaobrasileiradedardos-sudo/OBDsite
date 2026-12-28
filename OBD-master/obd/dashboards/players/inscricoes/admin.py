from django.contrib import admin

from .models import Inscricao


@admin.register(Inscricao)
class InscricaoAdmin(admin.ModelAdmin):
    list_display = ('evento', 'jogador', 'criada_em', 'pago', 'pago_em')
    list_filter = ('pago', 'evento')
    search_fields = ('jogador__first_name', 'jogador__last_name', 'jogador__username', 'evento__title')
    raw_id_fields = ('jogador',)
