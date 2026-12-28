from django.urls import path

from . import views

app_name = 'treinos'
urlpatterns = [
    path('', views.meus_treinos, name='meus_treinos'),
    path('salvar/', views.salvar, name='salvar'),
    path('cancelar/', views.cancelar, name='cancelar'),
]
