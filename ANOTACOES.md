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
   do corredor do píer (fora das tábuas). **[CORRIGIDO]**
6. **Quinas/bordas das casas atravessáveis** — o collider é um círculo (r 5.1)
   no centro da casa, então os cantos ficam de fora (dá pra entrar pela quina).
   **[CORRIGIDO]** — casas agora usam collider retangular (AABB) alinhado à
   rotação (hw 4.7 × hd 3.95) no collide().
7. **Câmera entra dentro das casas/construções** — a câmera livre não tem
   colisão com geometria. **[CORRIGIDO]** — raycast do alvo até a câmera contra
   as casas (camBlockers); se atravessa parede/telhado, a câmera encosta na
   parede (distância - 0.6) em vez de entrar.

**[CORRIGIDOS: 1, 2, 3, 4, 5, 6, 7]**

# Otimização de FPS (pedido do dono)

- Sombra: mapa 4096/1536 → 2048/1024.
- pixelRatio: touch 1.5 → 1.25, desktop 2 → 1.75.
- Monstros a mais de 55 de distância ficam sem animação/movimento detalhado.
- Lobo GLB: só 1 dos 4 meshes era o lobo de verdade (Wolf1/2/3 eram cópias
  vazias — as "3 setas brancas"); plano de chão e luz do Blender escondidos;
  materiais sem textura com alpha 0 (pelagem invisível) agora são pintados.
- Dragão GLB: materiais vieram semi-transparentes (alpha 0.5) — agora opacos
  e pintados de preto (olhos amarelos mantidos). Covil marcado com espinhos
  de pedra, ossos e placa de aviso em (445, -140), encosta da montanha.

# Em andamento

- OK: dragão (Sketchfab, FBX→GLB, 2.1MB) e lobo (Sketchfab, FBX→GLB) importados
  via workflow (baixa + converte + otimiza). Dragão virou BOSS (Dragão Negro,
  3 ataques: baforada de fogo, cauda, mergulho) na encosta da montanha.
- Dono vai mandar link Sketchfab da aranha (skfb.ly/O9rY) — precisa baixar o zip
  no site e subir no pixeldrain (Sketchfab bloqueia download automático).
- Se o lobo vier sem cor (texturas TGA faltando no zip), o jogo pinta o material
  com fallback cinza — combinar com o dono se o visual ficou bom.
- Rework em cubos (estilo Minecraft add-on): HUMANS feito (player + NPCs);
  faltam monstros procedurais (slime rei, golem, troll, lich...).

# Direção de modelagem combinada (próxima grande atualização)

- Refazer os modelos no **estilo Minecraft add-on**: caixas sobre caixas
  (BoxGeometry), nada de esferas/cilindros arredondados.
- Motivos: mapeamento de textura pixel por face fica limpo, animação por
  pivôs rígidos fica sólida (sem "papel dobrando"), e o visual combina com as
  texturas em pixel art já aplicadas.
- Aplicar em: player, NPCs, monstros, armas e armaduras.
