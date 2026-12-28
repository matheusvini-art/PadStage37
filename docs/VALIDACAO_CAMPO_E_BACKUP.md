# Homologação de campo e integridade de backup — v16

## O que foi automatizado

- Formato de backup passa a carregar `schemaVersion: 1`, nome do app e data de criação.
- Importação mantém compatibilidade com backups legados sem `schemaVersion`.
- Rejeita versões futuras, estrutura inválida, coleções em formato incorreto e quantidades excessivas de sets/samples.
- Limita o arquivo de backup a 25 MB, cada sample importado a 5 MB e o conjunto de samples a 20 MB.
- Os samples são lidos e validados antes de cada gravação no IndexedDB; o estado e os sets só são substituídos após a importação dos samples.
- A URL temporária do arquivo exportado só é revogada depois que o navegador inicia o download.
- O CI testa os casos válidos, legados e inválidos do validador.

## Matriz obrigatória de homologação física

| Grupo | Cenário | Evidência a registrar |
|---|---|---|
| Android | aparelho de entrada, intermediário e topo de linha | modelo, versão Android e resultado |
| Tela | celular compacto, tablet retrato e paisagem | screenshots e fluxo |
| MIDI | Note On/Off, velocity, sustain, CC, pitch bend, aftertouch | comandos recebidos e resposta |
| USB | conectar, remover e reconectar durante execução | tempo de recuperação e notas presas |
| Áudio | alto-falante, fone com fio e USB Audio disponível | rota real, underruns e loopback |
| Performance | acordes, camadas, pads e 64 vozes | render máximo, underruns e cortes |
| Estabilidade | sessão de 30–60 minutos | falhas, temperatura, bateria e áudio |
| Ciclo de vida | tela bloqueada, app em segundo plano, chamada e notificação | retomada e estado do motor |
| Backup | exportar, limpar dados e restaurar | sets, mapeamentos, pads e samples preservados |
| Atualização | instalar versão nova sobre a anterior | dados e permissões preservados |

## Como medir latência

A medição deve ser feita com um sinal físico: pressionar a tecla e capturar o evento/saída por loopback de áudio. Registrar pelo menos 100 eventos por rota e aparelho, calculando P50, P95 e P99. Não usar apenas a latência declarada pelo AudioTrack ou a carga de renderização como medida de tecla→som.

## Pendências não executáveis sem hardware

- Não temos como confirmar aqui a enumeração MIDI do SMK37 real.
- Não temos como comprovar se a porta P2 do SMK37 aparece como USB Audio no Android.
- Não temos medição física de latência, jitter, ruído, underruns audíveis ou estabilidade prolongada.
- Não declarar homologação aprovada até preencher a matriz com evidências reais.

## Limites do backup

A validação estrutural não garante que um arquivo de áudio importado seja decodificável em todos os dispositivos. O teste de restauração precisa ser repetido com arquivos reais, interrupção durante a importação, armazenamento cheio e versões anteriores.
