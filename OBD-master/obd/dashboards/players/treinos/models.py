from django.contrib.auth.models import User
from django.db import models


class SessaoTreino(models.Model):
    """Um treino feito por um jogador na área "Meus Treinos".

    Cada sessão guarda o treino inteiro num campo JSON (`dados`), no mesmo formato que a
    tela usa. Assim a tela salva e recarrega a sessão sem tradução, e um tipo de treino
    novo não precisa de tabela nova.

    `codigo` é o número do treino que aparece na tela (ano-mês-dia_hora-minuto-segundo
    de quando ele foi iniciado). Ele é gerado pelo navegador e identifica a sessão dentro
    do jogador e do tipo — por isso a restrição de unicidade.
    """

    TIPOS = [
        ('fechamentos', 'Fechamentos 121–130'),
        ('cem', '100 Dardos'),
        ('relogio', 'Volta ao Relógio'),
    ]

    jogador = models.ForeignKey(User, on_delete=models.CASCADE, related_name='sessoes_treino')
    tipo = models.CharField(max_length=20, choices=TIPOS)
    codigo = models.CharField('Nº do treino', max_length=20)
    data = models.DateField()
    dados = models.JSONField(default=dict)
    origem = models.CharField(max_length=20, default='site')
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'sessão de treino'
        verbose_name_plural = 'sessões de treino'
        ordering = ('jogador', 'tipo', 'codigo')
        constraints = [
            models.UniqueConstraint(fields=['jogador', 'tipo', 'codigo'], name='treino_unico_por_jogador'),
        ]

    def __str__(self):
        return f'{self.jogador} · {self.get_tipo_display()} · {self.codigo}'
