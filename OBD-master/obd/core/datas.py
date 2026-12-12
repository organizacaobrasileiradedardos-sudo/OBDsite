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
