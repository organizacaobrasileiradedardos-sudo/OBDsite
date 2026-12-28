from django.urls import path

from . import views

app_name = 'inscricoes'
urlpatterns = [
    path('minhas/', views.minhas_inscricoes, name='minhas'),
    path('evento/<int:pk>/inscrever/', views.inscrever, name='inscrever'),
    path('evento/<int:pk>/cancelar/', views.cancelar, name='cancelar'),
    path('painel/', views.painel, name='painel'),
    path('painel/evento/<int:pk>/', views.painel_evento, name='painel_evento'),
    path('painel/inscricao/<int:pk>/pago/', views.marcar_pago, name='marcar_pago'),
    path('painel/inscricao/<int:pk>/remover/', views.remover, name='remover'),
]
