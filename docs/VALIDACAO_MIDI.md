# Validação do protocolo MIDI — PadStage 37

## Mensagens processadas

| Mensagem | Tratamento |
|---|---|
| Note On | Dispara pad mapeado ou voz de instrumento |
| Note Off | Libera a voz correspondente |
| Note On com velocity 0 | Tratado como Note Off |
| Control Change | Sustain, MIDI Learn e controles CC configurados |
| Program Change | Exposto por evento para futura associação de presets; não troca timbre automaticamente |
| Channel Pressure | Controla pressão global das vozes ativas |
| Polyphonic Aftertouch | Atualiza pressão somente nas vozes da nota correspondente |
| Pitch Bend | Converte o valor de 14 bits para faixa de -2 a +2 semitons |

## Regras e limites

- O canal MIDI permanece disponível no evento decodificado.
- O canal 10 pode continuar reservado para pads quando essa opção estiver ativada.
- Pitch bend e aftertouch são encaminhados ao motor nativo quando executado no Android. O fallback Web Audio ainda não implementa a mesma expressão.
- Program Change é reconhecido, mas não altera automaticamente o timbre: isso exige um mapa de programas configurável e uma decisão de UX para não mudar sons inesperadamente durante a apresentação.
- A ponte MIDI ainda usa o caminho MidiReceiver → WebView → JavaScript → AudioEngine. A latência e o jitter desse caminho precisam ser medidos no hardware real; a próxima evolução arquitetural deve avaliar o tratamento direto de notas no lado nativo.

## Testes automatizados

`scripts/midi-protocol-tests.mjs` testa Note On/Off, velocity zero, CC, Program Change, channel pressure, polyphonic aftertouch e os extremos/centro do pitch bend.

Esses testes validam decodificação de mensagens. Não comprovam que o SMK37 envia todos esses comandos nem que cada controle físico está mapeado corretamente.

## Homologação física

1. Conectar o SMK37 e confirmar nome/estado da porta.
2. Testar todas as teclas em diferentes velocities.
3. Segurar e soltar sustain em acordes.
4. Testar pitch bend nos dois extremos e no centro.
5. Testar modulação e aftertouch se o controlador transmitir essas mensagens.
6. Aprender K1–K8 e os quatro faders, salvar, fechar e reabrir o app.
7. Desconectar o USB com notas pressionadas e confirmar que nenhuma voz fica presa.
8. Repetir com sessão longa e registrar underruns/cortes no painel de diagnóstico.
