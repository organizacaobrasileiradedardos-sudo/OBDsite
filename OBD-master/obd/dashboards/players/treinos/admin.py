from django.contrib import admin

from .models import SessaoTreino


@admin.register(SessaoTreino)
class SessaoTreinoAdmin(admin.ModelAdmin):
    list_display = ('jogador', 'tipo', 'codigo', 'data', 'origem', 'atualizado_em')
    list_filter = ('tipo', 'origem')
    search_fields = ('jogador__username', 'jogador__first_name', 'jogador__last_name', 'codigo')
    readonly_fields = ('criado_em', 'atualizado_em')
