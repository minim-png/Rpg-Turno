# Aetheria — RPG de Turnos 3D

RPG completo em 3D (visão de cima, estilo Pokémon), feito com **Three.js** puro — sem build, sem dependências locais. Abra e jogue.

## Como jogar

Opção 1 — local: abra o arquivo `index.html` em um navegador (Chrome/Edge/Firefox).
É necessário internet apenas para carregar a biblioteca Three.js via CDN.

Opção 2 — servidor local:
```bash
npx serve .          # ou: python3 -m http.server 8080
```
E acesse a URL indicada.

## Combate

- **Golpe / Corte / Ataque Pesado** gastam **Energia** (barra laranja), que recupera aos poucos a cada turno e fora de batalha.
- **Habilidades** (Bola de Fogo, Cura, Relâmpago) gastam **Mana**.
- Mana recupera **meditando** (botão 🧘 na batalha ou no menu) ou tomando **Éter**; HP volta com **Poções** ou com a Lyra.
- Todos os submenus têm botão **◀ Voltar** — nunca mais fica preso sem Mana.

## Recursos

- Mundo 3D low-poly: campos, floresta, lago, vilarejo, ruínas antigas — com vento animando árvores e grama
- Batalhas por turnos: Atacar, Habilidades, Itens, Fugir (com críticos e animações)
- 5 monstros: Slime, Morcego Sombrio, Lobo da Névoa, o chefe Guardião de Pedra e o **Kraken do Lago** — o chefe final, escondido nas águas ao sul
- 4 NPCs vivos que vagam pelo mapa: Ancião Rowan, Curandeira Lyra (cura grátis), Mercador Finn (vende poções) e Luna (dicas)
- Level up, XP, gold, 3 habilidades (Bola de Fogo, Cura, Relâmpago)
- HUD completo: HP/MP/XP, nível, gold, minimapa em tempo real, objetivo
- Menu (Esc/M): status, usar itens, salvar, som
- Save/Load via localStorage (botão Continuar na tela título)
- Baús espalhados pelo mapa
- Efeitos sonoros gerados por síntese (sem arquivos de áudio), tecla M no menu alterna

## Controles

| Tecla | Ação |
|---|---|
| WASD / Setas | Mover |
| Shift | Correr |
| E | Interagir / avançar diálogo |
| 1-4 | Ações de batalha |
| Esc / M | Menu |

**No celular:** joystick virtual no canto esquerdo, botões **E** e **☰** no canto direito.
Toque na caixa de diálogo para avançar.

## Visual

Personagens chibi estilo Pokémon com sombreamento toon (cel-shading),
olhos com brilho, bochechas, chapéus e cabelos únicos por NPC;
monstros redesenhados (slime translúcido, morcego com asas articuladas,
lobo com juba e patas, golema de pedra com musgo e rachaduras brilhantes);
ávores em camadas e flores coloridas pelo mapa.

## Performance

Geometria low-poly com `InstancedMesh` para vegetação, sombras suaves e névoa.
Roda a 60fps em qualquer computador moderno.

## Estrutura

```
index.html   — página e camadas de UI (HUD, diálogo, batalha, menu, título)
style.css    — estilização da UI
game.js      — toda a lógica do jogo (mundo, entidades, batalha, save)
```
