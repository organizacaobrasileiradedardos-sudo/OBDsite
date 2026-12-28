from django.contrib.auth.models import User
from django.db import models


class Inscricao(models.Model):
    """Inscrição de um jogador num evento do calendário (seção 5.16 da documentação).

    Só existe enquanto vale: quando o jogador cancela, a linha é apagada. O pagamento
    é feito por Pix fora do site, e quem marca ``pago`` é o administrador.
    """
    # PROTECT: apagar um torneio que já tem inscritos precisa ser uma decisão
    # consciente, e não levar junto, sem aviso, a lista de quem já pagou.
    evento = models.ForeignKey('core.Event', on_delete=models.PROTECT, related_name='inscricoes',
                               verbose_name='Evento')
    jogador = models.ForeignKey(User, on_delete=models.CASCADE, related_name='inscricoes',
                                verbose_name='Jogador')
    criada_em = models.DateTimeField('Inscrito em', auto_now_add=True)
    pago = models.BooleanField('Pago', default=False)
    pago_em = models.DateTimeField('Pagamento marcado em', null=True, blank=True)

    class Meta:
        verbose_name = 'Inscrição'
        verbose_name_plural = 'Inscrições'
        ordering = ['criada_em']
        constraints = [
            models.UniqueConstraint(fields=['evento', 'jogador'], name='uma_inscricao_por_jogador'),
        ]

    def __str__(self):
        return f'{nome_do_jogador(self.jogador)} — {self.evento.title}'


def nome_do_jogador(user):
    return f'{user.first_name} {user.last_name}'.strip() or user.username
