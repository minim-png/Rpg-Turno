# Anotações de bugs pendentes (NÃO corrigir ainda — pedido do dono)

1. **Golem cai LIGADO na arena** — deveria cair desligado (a flag `awake = false`
   não está pegando; provável: a cinemática de despertar ou o `userData.awake`
   sendo sobrescrito depois da queda, ou o `golemAwaken` rodando antes do set).
2. **Kraken: patas atravessam o chão** nos ataques de patada (sem clamp de altura
   na ponta das patas / sem colisão com o piso da arena).
3. **Poça de água embaixo do Kraken atravessa o chão da arena** (o plano da poça
   fica em y fixo baixo e some/fura o piso).
4. **Efeitos de impacto também atravessam o chão** (anéis/partículas nascem em y
   fixo e não respeitam a altura do piso da arena).
5. **Píer: corrimãos ("cercas") sem hitbox** — dá pra atravessar, cair na água e
   o empurrão do collider te devolve pra terra. Falta collider fino nas laterais
   do corredor do píer (fora das tábuas).

# Direção de modelagem combinada (próxima grande atualização)

- Refazer os modelos no **estilo Minecraft add-on**: caixas sobre caixas
  (BoxGeometry), nada de esferas/cilindros arredondados.
- Motivos: mapeamento de textura pixel por face fica limpo, animação por
  pivôs rígidos fica sólida (sem "papel dobrando"), e o visual combina com as
  texturas em pixel art já aplicadas.
- Aplicar em: player, NPCs, monstros, armas e armaduras.
