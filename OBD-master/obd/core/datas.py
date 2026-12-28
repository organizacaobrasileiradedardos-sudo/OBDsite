"""Datas no horário da OBD.

O servidor roda em UTC (TIME_ZONE em settings.py), e pelo relógio dele o dia vira às 21h de
Brasília. "Hoje" e "este ano" têm que virar à meia-noite daqui. O pytz traz a própria tabela
de fusos e não depende de ela estar instalada no container.
"""
import pytz
from django.utils import timezone

FUSO_DA_OBD = pytz.timezone('America/Sao_Paulo')


def hoje_na_obd():
    """Data de hoje no horário de Brasília."""
    return timezone.now().astimezone(FUSO_DA_OBD).date()


def agora_no_relogio_da_obd():
    """A hora de Brasília, no mesmo formato em que as datas do calendário ficam gravadas.

    Com TIME_ZONE = 'UTC', o admin grava a hora exatamente como foi digitada: "23:59"
    vira 23:59 UTC, embora quem digitou quisesse dizer 23:59 de Brasília. Comparar isso
    com o relógio real do servidor fecharia um prazo de inscrição 3 horas antes da hora.
    Por isso a comparação usa a hora de Brasília marcada como UTC, igual ao que está
    gravado.
    """
    return timezone.now().astimezone(FUSO_DA_OBD).replace(tzinfo=pytz.utc)
