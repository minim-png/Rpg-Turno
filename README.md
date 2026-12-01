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

- **Mapa gigante (1080×1080)** preenchido de ponta a ponta: campos, floresta densa, pântano enevoado, montanhas rochosas, lago e ruínas antigas, tudo conectado por uma rede de trilhas — com vento animando árvores, grama, arbustos e bandeiras
- **5 locais construídos no mapa**: Fazenda (celeiro vermelho, silo, plantação, abóboras, fardos), Cemitério abandonado (cripta, lápides, cruzes, árvores mortas), Acampamento Goblin (tendas, fogueira acesa, totum, estande de armas), Mina abandonada (portal de madeira, trilhos, vagoneta, picareta) e Torre de Vigia (ameias e bandeira ao vento) — todos com baús e placas indicando o caminho
- **Câmera livre**: arraste com 1 dedo (ou mouse) para girar, pinça / scroll para dar zoom de pertinho na espada e na armadura — o movimento acompanha a direção da câmera
- **Cais do lago**: um píer de madeira com lampião leva até o meio do lago — agora dá para enfrentar o **Kraken** (ele nada até você)
- **Cavalo para montar**: ele past preso na vila perto das placas; aperte E perto dele para cavalgar (1,9× mais rápido, trote animado, desmonta sozinho em batalha)
- **Vila de verdade**: 8 casas organizadas em anel ao redor da praça com o poço central (todas viradas para a praça), cercas com colisão de verdade, barracas de feira, fogueira acesa, espantalho, píer com barco — e nenhum monstro dentro dela
- **8 NPCs**: Ancião Rowan, Curandeira Lyra, Luna, **Mercador Finn** (poções), **Ferreira Mira** (armas e armaduras), Tom, Kael e Pip
- **Loja com interface própria**: compre poções com o Finn e equipamentos na forja da Mira
- **Armas e armaduras equipáveis** (Ferro, Aço, Rúnica / Couro, Malha, Placas) que somam no ataque e na defesa
- **Pontos de atributo**: ao subir de nível você ganha 3 pontos e escolhe onde gastar (Força, Resistência, Vida, Mana, Energia) no menu
- 6 monstros espalhados pelos biomas: Slime, Morcego Sombrio, Lobo da Névoa, **Goblin** e **Espectro** — mais **6 chefes** nos cantos do mapa, cada um com idle vivo (respiração, partes se mexendo, lascas caindo) e ataque próprio animado: Guardião de Pedra (ruínas ao norte), **Kraken do Lago**, **Rei dos Slimes** (salto e desabada — olhos, coroa e gosma colados no corpo), **Rainha Aranha** (salto com presas, 8 pernas com joelhos articulados), **Lich do Pântano** (lança arcana, crânio procurando, mandíbula batendo) e **Troll das Pedras** (clavada, respiração e pedras rangendo)
- **Botão de teste no menu Sistema**: coloca o herói no nível 15 com todos os pontos de atributo e +900 gold e ativa velocidade alta pra atravessar o mapa; aperte de novo para voltar ao normal
- **Chefes com repertório**: Rainha Aranha (salto, cuspe de veneno ☠ que corrói por 3 turnos, teia pegajosa), Lich (lança arcana, saraivada de 3 projéteis, nova profana com ondas duplas), Troll das Pedras (clavada, arremesso de rocha das costas, terremoto com 3 ondas de choque) e Guardião de Pedra com **animação de despertar**: chega apagado, olhos piscam, núcleo acende e ele se ergue
- **Botão ✕ no topo do menu** para fechar sem caçar o botão Fechar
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

## Como gerar o APK (Android)

O repositório tem um workflow que empacota o jogo com Capacitor e gera um APK:

1. Abra a aba **Actions** no GitHub (`minim-png/Rpg-Turno`)
2. Selecione o workflow **Build APK** → botão **Run workflow** (ou ele roda sozinho a cada push)
3. Quando terminar, clique na execução e baixe o artifact **aetheria-rpg-debug-apk**
4. Copie o `app-debug.apk` pro celular e instale (permitir "instalar apps de fontes desconhecidas")

O APK carrega o jogo igual à versão web (Three.js via CDN, precisa de internet no primeiro load).

## Como trocar a aranha por um modelo 3D da internet

Veja `models/README.txt`. Resumo: baixe um `.glb` de aranha gratuito (Sketchfab,
Poly Pizza, Quaternius — de preferência CC0/low poly), renomeie para `spider.glb`
e coloque na pasta `models/`. O jogo detecta o arquivo sozinho e troca a Rainha
Aranha procedural pelo modelo baixado, já com escala ajustada e animações de idle.
Sem o arquivo, o modelo procedural é usado normalmente.
