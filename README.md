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
- **Habilidades** gastam **Mana**: Bola de Fogo, Cura, Relâmpago, **Lança de Gelo** (nível 7) e **Tempestade** (nível 9).
- Mana recupera **meditando** (botão 🧘 na batalha ou no menu) ou tomando **Éter**; HP volta com **Poções** ou com a Lyra.
- Todos os submenus têm botão **◀ Voltar** — nunca mais fica preso sem Mana.

## Recursos

- Mapa grande (320×320) com campos, floresta, pântano enevoado, lago, ruínas antigas — biomas espalhados e conectados por trilhas, com vento animando árvores, grama e arbustos
- **Vila de verdade**: 8 casas, cercas, barracas de feira, fogueira acesa, espantalho, píer com barco — e nenhum monstro dentro dela
- **8 NPCs**: Ancião Rowan, Curandeira Lyra, Luna, **Mercador Finn** (poções), **Ferreira Mira** (armas e armaduras), Tom, Kael e Pip
- **Loja com interface própria**: compre poções com o Finn e equipamentos na forja da Mira
- **Armas e armaduras equipáveis** (Ferro, Aço, Rúnica / Couro, Malha, Placas) que somam no ataque e na defesa
- **Pontos de atributo**: ao subir de nível você ganha 3 pontos e escolhe onde gastar (Força, Resistência, Vida, Mana, Energia) no menu
- 6 monstros: Slime, Morcego Sombrio, Lobo da Névoa, **Goblin** e **Espectro** — mais os chefes Guardião de Pedra (golem corcunda de pedra esverdeada com olho azul) e **Kraken do Lago** (roxo-avermelhado, 8 tentáculos com ventosas e um olhão amarelo), deitado na arena com poça d'água
- HUD completo: HP/Mana/Energia/XP, nível, gold, minimapa em tempo real, objetivo e **contador de FPS** no topo
- **Menu em abas**: Status (atributos), **Inventário** (troque arma e armadura na hora) e Sistema
- **Armas e armaduras aparecem no herói**: couraça, cota de malha e armadura de placas mudam o visual (e a arma muda a bainha) — sem quebrar a animação
- NPCs com biotipos variados: magros, gorduchos, musculosos e até criança — corpos modelados em vários segmentos
- Menu (Esc/M): status, atributos, equipamento, itens, meditar, salvar e som
- Save/Load via localStorage (botão Continuar na tela título; saves antigos continuam funcionando)
- Baús espalhados pelo mapa, cogumelos, tocos e decoração
- Sombras de alta resolução (4096 no PC), idle respirando em personagens e monstros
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
