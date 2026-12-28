# Validação do motor de áudio — métricas da v16 em desenvolvimento

## Objetivo

Dar visibilidade ao comportamento do AudioTrack e do renderizador sem afirmar que métricas internas substituem uma medição física de latência.

## Métricas exibidas em Ajustes > Diagnóstico

- **Sample rate:** taxa configurada no AudioTrack (48 kHz nesta implementação).
- **Bloco:** número de frames processados por ciclo e duração teórica do bloco.
- **Buffer atual/capacidade:** frames configurados no AudioTrack.
- **Underruns:** contador retornado por AudioTrack.getUnderrunCount(); -1 significa que a leitura não estava disponível.
- **Render atual/máximo:** tempo gasto para calcular o bloco PCM, antes da escrita no AudioTrack.
- **Carga de renderização:** tempo de cálculo comparado com a duração do bloco.
- **Vozes ativas:** snapshot atualizado pela thread de áudio.
- **Cortes de voz:** quantas vezes o limite máximo de 64 vozes foi atingido e uma voz precisou ser removida.

## Como interpretar

- O bloco atual tem 192 frames a 48 kHz, ou aproximadamente 4 ms.
- Um tempo de renderização consistentemente próximo ou acima da duração do bloco indica pouca margem de processamento e merece investigação.
- Underruns crescentes são um sinal de que o AudioTrack não está sendo alimentado a tempo. Zero underruns em uma sessão curta não comprova ausência de falhas audíveis.
- Cortes de voz diferentes de zero indicam que a polifonia chegou ao limite do motor; isso deve ser investigado com a carga musical real.
- Essas métricas não medem latência ponta a ponta entre pressionar uma tecla e ouvir o som. Essa medição exige loopback físico e equipamento externo.

## Protocolo de homologação ainda obrigatório

1. Testar o SMK37 real por USB em cada aparelho homologado.
2. Medir ida tecla→saída de áudio por loopback, registrando P50/P95/P99.
3. Tocar acordes sustentados, mudanças de timbre, camadas e pads simultâneos.
4. Observar métricas durante pelo menos 30 minutos.
5. Repetir com alto-falante, fone com fio e USB Audio quando disponível.
6. Repetir após suspensão, notificação, chamada, troca de rota e reconexão USB.

**Não usar as métricas internas isoladamente para anunciar latência inferior a 20 ms.**
