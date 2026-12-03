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

# RESOLVIDO — dragão e lobo GLB invisíveis (dono confirmou 01/12, resolvido 01/12)

Dragão e lobo GLB (Sketchfab, convertidos de FBX) nunca apareceram mesmo após
correção de materiais. Dono trouxe modelos novos (golem + cyclop, game-ready)
e pediu: dragão virou monstro comum em cubos, lobo voltou ao procedural.
Os dois GLB problemáticos foram REMOVIDOS do repo. Diagnóstico mantido abaixo
para referência caso um GLB futuro não apareça.

Diagnóstico feito abrindo os GLBs (modelos Sketchfab convertidos de FBX):

- **Lobo (wolf.glb, 0.38MB):** veio com 4 cópias do lobo (Wolf, Wolf1, Wolf2,
  Wolf3 — só cópias vazias apareciam como "3 setas brancas"), plano de chão e
  luz do Blender junto. TODAS as texturas faltam (0 imagens no arquivo) e os
  materiais da pelagem/olhos/dentes têm alpha 0 (invisível de fábrica).
  O jogo já esconde as cópias/luz/plano e pinta os materiais — mesmo assim
  invisível. Hipóteses restantes: (a) bounding box do SkinnedMesh dando
  errado → escala absurda (gigante, câmera dentro) ou mínima; (b) mesh
  frustum-culled por boundingSphere errado; (c) load falhando no callback de
  erro silencioso.
- **Dragão (dragon.glb, 2.18MB):** 1 mesh (17k vértices), rig completo, 4
  anims (Fly/Idel/Run/Walk). 1 textura embutida mas NENHUM material
  referencia ela. Materiais semi-transparentes (alpha 0.5) — já forcei
  opaco + pintura preta. Mesmo assim invisível → mesmas hipóteses do lobo
  (provável problema com SkinnedMesh/escala, não material).

**Plano quando retomar:**
1. Adicionar debug visível no jogo: toast/log quando o GLB carrega ou falha
   (callback de erro hoje é silencioso) + tamanho da bounding box e escala
   aplicada — aí descobrimos se é load, escala ou culled.
2. Se escala: usar Box3 por SkinnedMesh.computeBoundingBox() ou normalizar
   pela altura dos ossos do rig.
3. Pedir pro dono, no Sketchfab, baixar o formato **glTF** (não o "source")
   quando possível — vem GLB pronto com texturas embutidas, sem FBX no meio.
4. Modelos mais simples (menos rig) tendem a converter sem esses problemas.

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

# RESOLVIDO — bugs da 2ª rodada GLB (corrigidos 01/12 com ok do dono)

- Causa raiz (gltfHolder não registrado) corrigida DENTRO do bindGltfModel
  (agora ele mesmo registra g.userData.gltfHolder) → cíclope com clipes
  Idle/Walk/Run/Attack funcionando no mapa e na arena; Guardião de Pedra
  agora TROCA pro golem.glb.
- Flutuação do cíclope: bindGltfModel agora calcula o bbox aplicando SKINNING
  na CPU (computeGltfBox) — offset de chão correto para modelos esqueletais.
- Guardião: sem mais "aperta E" — agora é monstro agressivo como o cíclope
  (anda nas ruínas, persegue a 9.5, batalha por proximidade); golemAwaken
  removido do fluxo; GLB sempre visível.
- Dragão no mapa: ganhou branch própria (bater de asas + cauda + bounce) e
  cor mais clara (0x8a4a28) pra aparecer na encosta.
- Pedra do golem (golemThrow): já se FORMA na frente dele e cresce antes do
  arremesso (confirmado no código; melhoria visual pendente se o dono achar).

# NOVOS MODELOS DO DONO (01/12, 3ª rodada) — INSTALADOS

- **models/player.glb (squire, 1MB):** NOVO PLAYER. Rig 17 ossos, clipes
  Idle/Walk/Run, texturas embutidas. Capacete que ele segurava na mão
  (prims Plate/Gilt/Slit) escondido. Fallback: humano procedural antigo se
  o GLB falhar.
- **models/knight.glb (2.6MB):** fonte das peças de ARMADURA (Plate, Gilt,
  Mail, Slit, Plumes). As peças são TRANSPLANTADAS pro esqueleto do squire
  (mesma ordem de ossos, confirmada) via SkinnedMesh.bind — seguem as
  animações. Equipar armadura no inventário liga/desliga e MUDA A COR do
  peitoral (leather=bronze, chain=aço claro, plate=original). Cabelo do
  squire esconde quando armadura equipada (elmo fechado).
- **Espada:** o knight.glb NÃO tinha espada visível (analisado por bbox/nuvem
  de vértices). Espada feita em CUBOS no estilo aprovado, presa no OSSO Chest
  (segue a animação), nas costas. Cor muda por tier (none=velha ferrugem,
  iron=dourada, steel=aço, rune=azul rúnica).
- **models/goblins.glb (do pack tower-defense):** 3 variantes estáticas
  (Goblin_Bomber, Goblin_Spear, Goblin_WolfRider) usadas aleatoriamente por
  goblin spawnado (wolf rider maior). Sem rig/anims — bob procedural.
  O ZIP do pack ficou em prints/tower-defense.zip (futuro: esqueletos, orc,
  wyvern etc.).
- **Mapa grande:** tecla M (ou botão 🗺 no celular) abre overlay com o mundo
  inteiro — regiões, estradas, casas, baús, monstros (boss em roxo), seta do
  player. X ou M fecha.
- ANIM DO PLAYER: clipes GLB (Idle parado, Walk andando, Run com Shift);
  ataques na arena continuam com efeitos de corte (o modelo não tem clipe de
  ataque); monta/desmonta do cavalo adaptado.

# BUGS REPORTADOS (01/12, 2ª rodada GLB) — ANOTADOS, NÃO CORRIGIR AINDA

Dono testou e reportou 6 problemas + 1 pedido. Diagnóstico feito lendo o código.
**CAUSA RAIZ ENCONTRADA (explica 3 dos bugs):** em `makeGolem` e `makeTroll`
o retorno de `bindGltfModel(...)` é salvo numa variável LOCAL (`const holder =`)
e NUNCA em `g.userData.gltfHolder`. Como `setGltfClip`, `gltfActive` e
`golemUseGltf` leem `userData.gltfHolder`, tudo vira no-op para esses dois:

1. **Cíclope sem animação de andar/correr** (fora da arena): `setGltfClip`
   faz `if (!uc.gltfClips || !uc.gltfHolder ...) return;` → nunca troca de
   clipe. Só toca o clipe inicial (Idle) que o bindGltfModel dá play.
2. **Cíclope sem animação na arena (parado/bater):** `updateBattleIdle` testa
   `gltfActive(model)` → false (sem gltfHolder) → chama `trollIdleAnim`, que
   mexe nas peças PROCEDURAIS — que estão invisíveis. Nada se move. E
   `trollSmash` chama `setGltfClip(m, /attack|roar/i)` → no-op → sem animação
   de bater.
3. **Guardião de Pedra não troca pro golem GLB:** `golemUseGltf` começa com
   `if (!uc.gltfHolder) return;` → swap procedural→GLB NUNCA acontece (o
   proceduraal permanece e o holder fica invisível pra sempre).
   **FIX (1 linha em cada):** `g.userData.gltfHolder = holder;` após o bind
   (igual o makeLich faz em game.js:1562). Mais: no makeGolem, se o GLB ainda
   não carregou quando o dono aperta E, o swap falha silencioso — tratar
   (aplicar swap pendente no callback do loader).

4. **Cíclope FLUTUANDO:** o offset `m.position.y = -box.min.y * sc` no
   bindGltfModel usa `Box3.setFromObject`, que NÃO aplica skinning — para
   SkinnedMesh o bbox é da bind pose, mas o pose renderizado (Idle já
   tocando) pode ter os pés em outro Y. Erro aparece flutuando (ou
   afundando), amplificado pelo modelScale 1.25 do tipo troll.
   **Plano:** medir o bbox DEPOIS do primeiro `mixer.update()` com
   `scene.updateMatrixWorld` (pose real animada) ou computar min-Y pelos
   ossos do esqueleto; aplicar correção de offset por modelo (opção
   `yOffset` no bindGltfModel). Adicionar debug temporário (toast/log com
   bbox e offset) pra conferir no jogo.
5. **Dragão não está no jogo:** os 2 dragões (em cubos) spawnam na encosta
   (445,-140) e o código do spawn está OK — não achei motivo pra ausência
   total. Hipóteses: (a) cor muito escura (0x2c2620) + fog 60–175 → difícil
   de ver; (b) NÃO tem branch do dragão no chain de animação do mapa (só em
   batalha, game.js:4036/4105) → ficam parados como estátua, parecendo
   pedra do cenário; (c) dono procurou no covil antigo. **Plano:** adicionar
   branch do dragão no updateEntities (bater de asas + cauda no mapa),
   clarear a cor/reativar aggro visível, e conferir se spawn realmente
   acontece (debug toast). Se confirmado ausência real, investigar mais.
6. **PEDIDO do dono: tirar o "aperta E" do Guardião.** Golem vira monstro
   comum agressivo igual o cíclope: GLB SEMPRE visível andando nas ruínas,
   persegue ao avistar (aggro 9.5), batalha ao encostar. Remover o
   interactable kind 'golem' e a lógica dormindo/acordando (golemAwaken
   vira só a intro da batalha, sem swap). Mudar rotina do golem: procedural
   dormindo deixa de existir.
7. **Lembrar pendente:** animação da pedra do golem (formar na frente e
   arremessar, não "da bunda").

**ORDEM DO FIX (quando autorizado):** (a) 2 linhas do gltfHolder (bugs 1-3);
(b) teste de flutuação + correção de offset (bug 4); (c) branch do dragão no
mapa + verificar presença (bug 5); (d) remover E e ativar golem agressivo
(pedido 6); (e) animação da pedra (item 7).

# Em andamento

## Modelos GLB do dono instalados (01/12, 2ª rodada)

- **golem.glb (3.5MB)** e **cyclop.glb (3.7MB)** vindos de prints/ via git mv.
  Game-ready: 1 mesh skinned cada, texturas embutidas e referenciadas,
  materiais OPAQUE, bbox sã (golem 2.33 alto, cyclop 2.39), 6 anims cada:
  Idle, Walk, Run, Attack, Roar, Die (~52k verts). Carregados com {raw:true}
  (materiais originais preservados).
- **Guardião de Pedra:** dorme procedural nas ruínas (interact E). Ao acordar
  (golemAwaken) troca para o GLB (golemUseGltf). Na batalha usa clipes GLB
  (Idle/Attack/Die) via setGltfClip.
- **Cíclope das Pedras** (substitui o Troll, mesmo tipo 'troll'): GLB sempre
  visível, spawn nas Montanhas Rochosas (406, -294) — spawn havia sido
  perdido num refactor anterior, restaurado. Placas atualizadas.
- **Perseguição (pedido do dono):** cíclope caminha pela área dele (wanderR 9)
  e, ao avistar o player (aggro 9.5), CORRE na direção dele (speed 4.3, clipe
  Run). Golem só persegue depois de acordado (awakenedOnce). Ataque normal dos
  dois na arena: corre até o player e bate (clipe Attack).
- **Dragão:** deixou de ser boss — monstro comum em cubos, 2 na encosta
  (445, -140) com covil mantido (espinhos, ossos, placa). dragon.glb removido.
- **Lobo:** voltou ao modelo procedural antigo ("bota o lobo antigo") —
  loader do wolf.glb removido, wolf.glb deletado.

## Pendente (combinado com o dono)

- **Animação da pedra do golem** (golemThrow): dono disse "você ainda vai ter
  que fazer" — pedra deve se FORMAR na frente dele e ser arremessada (hoje
  vem "da bunda" kkk). Pendente, dono autorizou.
- **Aranha:** dono vai baixar a aranha grotesca do Sketchfab (skfb.ly/O9rY) como
  glTF e subir no pixeldrain; jogo já suporta spider.glb com animações.
- Teste visual dos novos GLBs pelo dono (alta confiança: texturas embutidas,
  opacos, bbox sã). Se algo não aparecer, plano de debug está na seção acima.
- Verify: tween de morte (rotation.z + scale down) roda junto com clipe Die —
  conferir se não fica estranho no victory().

# Direção de modelagem combinada (próxima grande atualização)

- Refazer os modelos no **estilo Minecraft add-on**: caixas sobre caixas
  (BoxGeometry), nada de esferas/cilindros arredondados.
- Motivos: mapeamento de textura pixel por face fica limpo, animação por
  pivôs rígidos fica sólida (sem "papel dobrando"), e o visual combina com as
  texturas em pixel art já aplicadas.
- Aplicar em: player, NPCs, monstros, armas e armaduras.


## RESOLVIDO — "modelos novos nao substituiram os antigos" (causa raiz confirmada)
O dono supos "dois modelos com o mesmo nome". Quase isso: modelos SOBREPOSTOS.
1. Goblins: makeGoblin adicionava o GLB novo POR CIMA do procedural antigo, sem esconder o antigo -> via-se o velho na frente. FIX: procedural agora vive num grupo `legacy` que fica invisivel quando o GLB chega (se o GLB falhar, legacy continua visivel como fallback).
2. Player: se o graft da armadura (knight.glb) lancasse erro DEPOIS do player.glb carregar, o catch empilhava o makeHuman procedural POR CIMA do squire GLB -> parecia o player antigo. FIX: o catch so constroi o fallback se `gltfHolder` nao existe; se o player carregou e so a armadura falhou, mostra aviso no toast e segue com o squire sem armadura.
3. Versao bumpada para v3.2 no titulo (marcador de cache para o dono).


## RESOLVIDO — BUG RAIZ DE TODOS OS MODELOS (print do dono, v3.2)
Toast: "sw.getComponent is not a function". Causa: GLBs do dono (glTF-Transform) vem com
vertex data ENTRELAÇADO (byteStride 44/68 no mesmo bufferView p/ JOINTS+WEIGHTS) -> three
0.160 cria InterleavedBufferAttribute, que nao tem getComponent() -> computeGltfBox explode ->
bindGltfModel inteiro falha -> fallback antigo. UM bug, tres sintomas: player antigo, guardiao
antigo (golem.glb nunca trocava), ciclope flutuando/sem animacao. FIX: helper gltfComp()
le getComponent se existir, senao data.array[i*stride+offset+k] (interleaved), senao
array[i*itemSize+k]. Versao v3.3.


## RECONSTRUCAO DO ZERO (pedido do dono, v3.4)
Dono mandou apagar player/golem/ciclope antigos e adicionar do zero. Feito:
- makeGolem: so GLB (golem.glb, 2.75). Procedural apagado (4.2k chars). Erro visivel no toast.
- makeTroll (ciclope): so GLB (cyclop.glb, 2.8). Procedural apagado (7.4k chars). Erro visivel no toast.
- Player: fallback procedural (makeHuman) REMOVIDO do catch. Se player.glb falhar, toast mostra o erro.
- Funcoes orfas do modo dual removidas: golemAwaken, golemUseGltf. Nenhum gltfParts sobrou.
- Anims de batalha (golemIdleAnim, trollIdleAnim, golemThrow, trollBoulder etc.) tem guards e continuam funcionando com GLB.


## CAUSA DO MISTERIO FINAL (v3.5): cache duplo
Dono via "v3.4" no titulo (vem do index.html) mas rodava o game.js VELHO (cache separado
do navegador; o script era chamado sem versao na URL). FIX: cache-busting —
`game.js?v=35` e `style.css?v=35` no index.html. REGRA: cada nova versao precisa bumpar
esse ?v= junto com o titulo. APK (Capacitor) nao sofre desse problema (arquivos locais).


## CRITICO RESOLVIDO (v3.6): jogo morto - dangling async
Corte do golemAwaken deixou um 'async' orfao na linha (a declaracao era 'async function golemAwaken()').
Um identifier 'async' solitario compila (passou no node --check) mas da ReferenceError no runtime do
modulo -> TODOS os botoes mortos (novo jogo/continuar), no link E no APK. FIX: removido.
PROTECAO NOVA: teste de fumaca em Node com stubs de DOM/WebGL que roda o modulo inteiro e simula o
clique em Novo Jogo. Toda atualizacao precisa passar nele antes do push (copia dev: smoke-test.mjs).


## v3.7 - BUG RAIZ ABSOLUTO + SUPER ATUALIZACAO (sandbox resetado, repo reclonado)
1. BUG RAIZ DE TODOS OS MODELOS (achado com teste de fumaca + GLTFLoader REAL em Node): computeGltfBox usava Matrix4.add() que NAO EXISTE no three.js -> todo GLB com skinning
 (player, knight, golem, cyclop) crashava no bind -> player/golem/ciclope invisiveis.
 Goblins funcionavam porque o mesh nao tem skin. FIX: acumulacao com Vector4 (tem .add).
2. updatePlayer: branch sem GLB agora tem guard if(limbs) - nunca mais crash por quadro.
3. Reservas de emergencia: player ganha manequim com espada se GLB falhar; golem/ciclope
 ganham corpos de pedra/carne simplisticos; tudo com try/catch no bind e toast explicativo.
4. SUPER ATUALIZACAO (pedido do dono): texturas pixel art 16-32px -> 128x128, com escala
 relativa (u = n/16), mais tons, flores no gramado, rachaduras+musgo na pedra, nos no tronco,
 tijolos com junta vertical e brilho, telhas com sombra/luz, veios e pregos na madeira.
5. Validado: teste de fumaca PASSA nos dois cenarios (GLBs OK e GLBs falhando).


## v3.8 - Pacote de bugs das 6 prints + lista do dono
1. CRITICO (congelou o jogo na aranha): useAttack, ultima linha do retorno
 'await tween(0.3, k => { armR.rotation.x = ... })' SEM guard - com player GLB
 armR e null -> TypeError -> afterPlayerAction() nunca roda -> jogo congela
 apos ataque pesado depois de magias. FIX: if (armR).
2. Animacoes de magia com ossos do GLB (novos helpers gltfBone/castPose/castRestore):
 fadeOut do clipe atual ANTES de posar (senao o mixer sobrescreve o tween).
 - fogo: braco estendido + orb se formando na mao (Hand_R), pequena, cresce e lanca
 - raio: levanta a mao | tempestade: levanta as duas maos
 - gelo: aponta o braco | cura: mao no peito + brilho verde pulsante no Chest
3. Melee: player DESEMBAINHA a espada (sai das costas -> Hand_R), pose, golpe,
 guarda de volta (swordBackTransform salvo no bind). Espada nas costas reposicionada.
4. Efeito de corte NOVO: slashArc reescrito (crescente em anel parcial com varredura
 rotacional + borda branca + rajada de foscas).
5. Grama de verdade estilo Minecraft: cones trocados por 2 planos cruzados com
 textura alpha (TEX.grassBlade 64px, lâminas) + vento (addWind 0.14), base cola no chao
 (altura calculada com vnoise/pathFactor).
6. Pixels do chao: TEX.grass ganhou manchas suaves + grao fino (quebra de tiling).
7. Telhado das casas: paineis afundavam na parede (eave y=2.44 vs parede 3.0).
 FIX: Box(3.8,0.24,5.8) pos(+-1.65,3.8) rot +-0.427 -> eave y=3.015, cume y=4.585;
 cumeeira 4.42->4.6, gables 1.55->1.6.
8. Telhado do celeiro: paineis cobriam x=0.28-3.72 mas parede vai ate x=4 (buraco).
 FIX: Box(5.85,0.3,6.6) pos(+-2.52,5.44) rot +-0.55; cumeeira 6.2->6.95; gables
 triangulares novos (y=4.2, apex 6.9); trims acompanhando a inclinacao; loft 5.0->3.9.
9. Cercas do celeiro atravessaveis: posts agora geram colliders (r=0.5).
10. Camera atravessando construcoes: camBlockers para celeiro, silo, cripta, torre, mina
 (casas ja tinham).
11. Capacete REMOVIDO do player mas GUARDADO: Slit/Plume viram helmetParts (invisiveis);
 Plate/Gilt (corpo+elmo no MESMO material) separados por altura de triangulo
 (triangulo acima do osso Neck = elmo) -> bodyList=armorParts, helmList=helmetParts.
 Futuros capacetes = itens separados usando helmetParts.
12. Validado: teste de fumaca PASSA nos dois cenarios.


## v3.11 - "Manda bala" (autorizacao dada pelo dono no lote inteiro)
1. GOLEM/CICLOPE INVISIVEIS: CORRIGIDO - gltfWeight() decodifica skinWeight Uint8/Uint16
   normalizado (golem/cyclop usam Uint16; player/knight float) + trava de sanidade no
   computeGltfBox (caixa > 40 = usa setFromObject). Testado em Node com parse real:
   golem agora escala 0.35 (2.75 alvo) e ciclope 0.37 (2.8) com pe no chao.
2. REI DOS SLIMES NOVO (dono: "tres bolinhas estranhas/horriveis"): refeito voxel medieval
   medonho - gelatina CUBO translucida escura, nucleo vermelho pulsante, olhos acesos com
   sobrancelhas bravas, boca com dentes, coroa de ferro/ouro com gema, ombreiras de armadura
   e espada antiga fincada no topo. Mesmo contrato de userData (body/crown/core/drips/mouth)
   entao o idle anim e o ataque continuam funcionando.
3. ESPADA: lamea agora PRA FRENTE na mao (rotacao X positiva; antes -1.35 apontava pra tras,
   estilo adaga de anime invertido); nas costas mais engainhada (menos torta: tilt -0.9->-0.42);
   golpe fluido: antecipacao (recuo do braco) + aceleracao no fim do golpe (easeIn) + overshoot.
4. CAMERA NA CASA: margem do raycast 0.6 -> 1.4 (camera para mais longe da parede).
5. PE AFUNDADO NO CHAO: terrainY() replica a formula exata do terreno; player (GLB/procedural),
   cavalo, NPCs e monstros (menos voadores/nadador/rei-slime) acompanham a altura do chao.
6. GRAMA MAIS DENSA: 7200 -> 12000 tufos (72k lâminas), flores 800 -> 1200.
7. ARENA: arvore removida (treeSpotOk agora exclui raio 20 da arena); cristais 6 -> 14 em dois
   aneis (azuis + roxos) com brilho 0.8 -> 1.7 e 2 point lights cianas; estrelas 240 -> 460;
   lua com halo no fundo espacial. Chao azul-meio-cinza mantido.
8. PEDRAS DO MAPA: colisao agora proporcional ao tamanho desenhado (antes r=0.8 fixo vs pedra
   de escala 1.7 - dava sensacao de atravessar). Dono mandou print de "construcoes estranhas"
   mas o upload nao chegou no repo - se forem outras estruturas, aguardar a print.

## PENDENTES DO DONO (reportados a noite, prints vem amanha - NAO corrigir sem autorizacao)
1. Golem e Ciclope INVISIVEIS de novo - CAUSA RAIZ CONFIRMADA COM TESTE EM NODE (diag com parse
 real dos GLBs, 3 cenrios):
   - golem.glb e cyclop.glb salvam skinWeight como Uint16Array NORMALIZED (valores crus 0-65535,
     ex: 48921 = peso 0.746). player.glb e knight.glb usam Float32Array (0-1 direto).
   - A GPU entende normalized e desenha certo, mas o computeGltfBox (bbox na CPU pra escalar o
     modelo) le o valor CRU 48921 como peso -> caixa explode pra 152.000 unidades de altura ->
     escala final = 2.75/152712 = 0.000018 -> modelo vira um PONTO invisivel. O load NAO falha
     (por isso o fallback nunca aparece: o bind "funciona").
   - CORRECAO PROPOSTA (aguarda ok do dono): no computeGltfBox/gltfComp, se attr.normalized,
     dividir por 65535 (Uint16) ou 255 (Uint8); + trava de sanidade (se size.y > 40, usar
     setFromObject). Deve deixar golem/ciclope visiveis e escalados (~2.7-2.8) de vez.
   - Knight/player/graft da armadura NAO sao afetados (float32). Dono tambem quer modelagens com
     animacao pra eles: os GLBs JA tem clipes Idle/Walk/Run/Attack/Roar/Die (confirmado no parse),
     entao com o fix de escala as animacoes devem funcionar via setGltfClip.
2. Espada ainda bugada (posicao/desenho - ver prints de amanha).
3. Cabeca do player fica MUITO PEQUENA sem capacete (o squire tem cabeca menor q o knight;
 considerar escala da cabeca ou outro modelo).
4. Animacao de bater (melee) estranha: pega a espada de um jeito estranho e bate estranho
 (ajustar pose/desembainhar/golpe).
5. Animacao das magias esta legal, mas deixar o movimento mais FLUIDO (curvas/easing).
6. Grama nova: "nao tem quase nada no mapa, muito simples" (aumentar densidade/variedade mais).

## v3.9 - Grafico + UI + Menu de Tempestade (o que o dono pediu pra fazer agora)
1. Chao repintado: TEX.grass 128->256px, manchas grandes de tom, pontinhos de terra,
 flores e grao fino (quebra de tiling), repeat 170->120.
2. Grama: 3000 -> 7200 laminas em TUFOS (6 por tufo, cluster de raio 1.5), altura variada
 (0.75-2.0), variacao de tom por instancia (instanceColor), exclusao leve na vila.
3. Luz/sombras: hemi 1.1->0.85 (ceu/chaos novos), sol 2.0->2.3, sombra APERTADA no player
 (frustum 55->38, far 160->130 = sombra mais nitida no mesmo mapSize), bias -0.0004,
 normalBias 0.045, e DirectionalLight de preenchimento azulada 0.55 (volume nas sombras,
 feel de shader). Nao muda custo no mobile (sem shadow map extra).
4. Botoes TODOS estilizados (global button): pedra escura com bisel (inset light/shadow),
 borda #0e1322, hover dourado com glow, press fisico. Mobile buttons redondos 58px.
5. Barras HP/MP/EN/XP/HP-inimigo: moldura escura + brilho interno + ICONES (coracao/estrela/
 raio/espadas) + gloss no fill (inset shadows).
6. Painéis (status/menu/loja/dialog/inimigo): gradiente + borda dourada sutil + inner glow;
 titulos com fonte Cinzel (Google Fonts, fallback serif).
7. MENU INICIAL = TEMPESTADE: ceu de chuva animado (CSS), canvas #title-fx com 150 gotas de
 chuva, RAIOS (jagged bolt + flash do ceu, a cada 3.5-9s) com TROVAO sintetizado (noise
 burst + lowpass sweep), chuva em loop (noise + bandpass, comeca no 1o toque), e DRAGAO 2D
 desenhado em canvas (asas batendo, olhos laranja que acendem no relampago) cruzando o ceu
 em direcao a camera sem se aproximar (pulsos de escala). Nome AETHERIA com Cinzel
 Decorative, gradiente ouro metalico + glow pulsante, ornamento e divisoria.
8. Tudo para ao comecar o jogo (stopTitleFx nos 2 botoes). Mute desliga a chuva.
9. Teste de fumaca: PASSA nos dois cenarios.
7. DRAGAO DO MENU: "uma bosta total, parece um morcego passando no fundo" - refazer
 (maior, mais lento, silhueta mais imponente, talvez versao 3D com o dragon.glb que ja temos,
 com raios iluminando ele). AGUARDA autorizacao/detalhes do dono.

## v3.10 - Sistema de carregamento
- Tela #loading (padrao RPG): logo Aetheria, spinner, barra dourada com % e dicas por etapa.
- Fluxo: mostra na hora -> mundo constroi -> ESPERA os GLBs (player/knight, goblins, golem,
 ciclope) -> renderer.compile() + 3 quadros escondidos = PRE-COMPILA os shaders -> ai sim
 revela o menu. Motivo do FPS cair no jogo era compilacao de shader na hora + GLBs chegando
 tarde; agora tudo quente antes do jogo comecar.
- Tempestade do menu so liga depois do carregamento (titleFxOn gate).
- Validado: teste de fumaca nos dois cenarios.

## v3.12 - Mundo dos packs 3D + combate sincronizado
### Bugs anotados do dono (prints de 03/12):
1. Golem/Ciclope: animacao de bater ATRASADA ("avanca, bate, volta e ai anima") - CAUSA ACHADA:
   updateEntities rodava no estado 'battle' e chamava setGltfClip(walk/idle) TODOS os frames,
   sobrescrevendo o clipe Attack um frame depois de setado. FIX: gate `else if (state === 'world')`
   + retrigger de one-shots no setGltfClip + updateBattleIdle devolve pro idle quando o Attack
   termina (clamped). Corrigido SEM esperar ok (autorizacao total dada: "Pode mandar bala").
2. Golem/Ciclope muito pequenos: alvo de altura 2.75/2.8 -> 3.8/4.1 (bindGltfModel).
3. Golem ganha magia NOVA: golemCrystal() - estende os 2 bracos (castPose Arm/Forearm), cristais
   octaedros convergem em espiral, rajada = feixe cilindrico ate o player + fragmentos + dano.
   Novo roll: punch 30% / throw 25% / crystal 25% / slam 20%.
4. Ciclope: trollBoulder refeito com ossos (Thigh/Shin/Spine agacha, pedra cresce no chao,
   castRestore levanta, windup Arm_R/-2.75 com pedra indo pra Hand_R, swing e solta).
5. Golem throw idem: abaixa (Spine/Arm_R), rocha cresce no chao, ergue com Hand_R, swing, arco.
6. Arena ainda antiga no print (grama verde, cristais enterrados): buildGround achatado dentro
   de r17 (fator flat), cor lerp pra 0x6b7d9e, terrainY com o MESMO fator (pe nao flutua),
   cristais baseY 1.1-2.1.
7. Gelo caia pouco: 3 -> 7 estacas (cone 0.34, queda 0.13). Raios: castBolt 1 fake -> 4 raios
   REAIS em posicoes variadas; castStorm 4 -> 9 raios.
8. Fogo travou e depois lancou: CAUSA = new THREE.PointLight em tempo real recompila shaders e
   congela o frame. FIX: pool fxLights (2 PointLights intensity 0 ja na cena) + takeFxLight();
   fireball/bolt/storm/heal agora usam o pool (luz nunca e removida, so desliga).
9. Rei dos Slimes "4 cocozinho no chao": eram os 4 blobs dos cantos + 4 drips da base.
   REMOVIDOS os dois grupos (userData.drips = [] mantido por compatibilidade).
10. "Construcoes estranhas" = cemiterio (lapides + cripta): buildGraveyard() com return;
    (removido sem bugar; baus continuam). Minimapa sem GRAVEYARD.
11. Packs 3D do dono (pixeldrain 5adDAKd6 / GhLfZufH / LatyUkQT / UG94whMX):
    - 34 GLBs em models/ (29MB): 3 casas, pousada, torre do sino, moinho, estabulo, serraria,
      quartel, banco, barril, caixote, carroca, banca de mercado, coreto + 5 arvores + arbustos,
      samambaias, grama, capim alto, pedra grande, seixo + mago (skinned, sem clipes - uso futuro).
    - buildTrees GLB (340 arvores, 4 variantes, VENTO), buildGrassAndRocks GLB (4600 tufos de
      grama + capim alto + arbustos + ferns + pedras com colisao + seixos, tudo com VENTO),
      makeHouse GLB (house1/house2 alternado), buildProps GLB (barril/caixote).
    - buildPropsGlb NOVO: torre do sino, pousada, quartel, 2 bancas, 2 bancos (vila); carroca,
      moinho, estabulo (fazenda); serraria (mina); coreto (lago); cabana de pedra (ruinas).
    - MAGO ELDIN: NPC estatico interativo na vila (E pra conversar, dialogo de 3 linhas).
    - Ventinho nas plantas via addWind (merge geometry + onBeforeCompile).
12. Loading: pode demorar mais (GLBs merged sao esperados pela tela de carregamento).

### v3.12.1 - CORRECAO DA v3.12 (prints de 0943xx do dono)
O dono reportou FPS 27-36, casas antigas nao substituidas, casas aleatorias/sobrepostas,
mago gigante, chiado infinito, arena com grama e textura corrompida, casa em cima do
lugar do golem, fazenda bagunçada, construcao de pedras estranha.
CAUSAS RAIZ ACHADAS (aprendizado: testar clone/cache!):
1. **loadGltfCached NAO clonava**: placeGltf reusava o MESMO gltf.scene pra TODOS os
   placements -> re-parentava o objeto (so a ultima casa ficava no lugar certo, com
   escala recalculada), e as casas antigas (procedural com `if (true)`!!!) continuavam
   sendo construidas POR CIMA em todos os 8 spots. FIX: SkeletonUtils.clone(gltf.scene)
   no placeGltf + casa procedural `if (false)`.
2. **Chiado infinito**: ensureRainSound era ligado a pointerdown/keydown GLOBAIS e
   recriava o loop de chuva do menu DEPOIS de stopTitleFx (rainSrc=null) -> chuva
   infinita durante o jogo. FIX: gate `!titleFxOn`.
3. **Golem "mago gigante"**: era o GOLEM a 3.8 de altura + a cabana house3 colocada
   EM CIMA do spawn dele nas ruinas. FIX: golem 3.2 / ciclope 3.6 + house3 movida
   pra (RUINS.x+15, RUINS.z+11).
4. **Arena**: plataforma r15-16.5 com topo em y=0 DAVA Z-FIGHT com o terreno (textura
   "corrompida" do print) e a grama do terreno aparecia nas bordas. FIX: plataforma
   r17.2-18.2 com topo +0.08, cor azul do terreno ate r19, vegetacao excluida ate r20.5.
5. **FPS**: vegetacao GLB pesada (3.5M verts, arbustos com sombra = 2x o custo).
   FIX: grama 4600->3200, arvores 340->240, bushes/ferns/pebbles menos densos,
   arbustos sem sombra, pedras menores (0.45-0.8) e mais enterradas.
6. **Fazenda**: moinho/estabulo/carroca em cima do nucleo (celeiro/silo/plantacao/
   fardos/cocho ja ocupados). FIX: moinho (-124,16), estabulo (-174,48), carroca pra vila.
7. **Vila reorganizada**: bell tower (10,66), pousada (-15,82), quartel (15,74),
   bancas (±6,85), bancos (±4,88), carroca (11,89), mago (5,72) - NADA na estrada x=0,
   nada em cima do poco (0,80).
8. **Sincronia dos golpes**: golemPunch agora espera 420ms de windup do clipe Attack
   ANTES do avanco; golemThrow/trollBoulder refeitos com Promise.all (agacha E a pedra
   cresce junto; levanta E a pedra sobe pra mao junto; depois armado -> swing -> arco).
9. Estrelas 460 -> 800 (fundo espacial da arena mais denso).
10. Smoke test 2 cenarios: PASSOU (wrapper SkeletonUtils adicionado ao harness).

---

## 4a rodada — CORRECOES v3.13 (turno "arena continua bugada" + prints novas)

### Causa raiz PROVADA do Mago gigante (prova matematica, teste headless three.js)
- `placeGltf` media o bbox da GEOMETRIA (Box3.setFromObject): mage.glb geometria = 1.948 de altura.
- Mas o RENDER real (skinning CPU, mesma formula do shader) = **6.99 de altura x 5.93 de largura**:
  a pose AUTORADA do esqueleto (no Armature com scale 19.94) difere da bind pose.
- Resultado: escala 0.95 aplicada num corpo que renderiza 6.99 → mago de ~6.6 no jogo = GIGANTE.
- FIX: `placeGltf` agora usa `computeGltfBox(m)` (skinning na CPU, o mesmo do player/golem).
  Fallback automatico pra setFromObject em modelos estaticos. Nao afeta moinho/estabulo/etc.

### Arena espacial — por que "continua bugada" e o que mudou
1. O chao ao redor so era pintado de azul ate r19 e a grama/vegetacao so era excluida
   ate r20.5 — mas a cupula do espaco deixa visivel TUDO dentro de ~46m da camera.
   Ou seja: gramado verde + arvores apareciam em volta do circulo azul (print do dono).
   FIX: chao espacial (0x46527a) ate r28 com fade ate r46; vegetacao/arvores/flores/
   cogumelos/tocos/vaga-lumes excluidos ate r46.
2. Terreno subia por CIMA da plataforma no anel r8-17 (flat antigo so achatava de r6 pra
   dentro). FIX: terreno 100% plano dentro de r18, rampa suave r18→r26 (terrainY + buildGround).
3. Cristais "enterrados na terra": a ponta inferior (cr*sy ate 3.0) descia abaixo da base
   (baseY 1.1-2.1). FIX: baseY = cr*sy + rand(0.5, 1.6) → sempre flutuando de verdade.
4. Fog azul-claro (0x9fd4ea, near 60) atingia a cupula/estrelas/lua da arena.
   FIX: fog:false no ceu, estrelas, lua e halo do espaco.

### Animacoes Ciclope/Golem — 3 bugs de sincronia (prints + relato do dono)
1. **"Avanca, bate, volta e AI a animacao acontece"**: golemPunch/trollSmash davam
   `setGltfClip(/attack/)` (clipe com timing proprio, sobrescrevendo os ossos a cada frame)
   E manipulavam o braco por tween ao mesmo tempo → o soco visual chegava depois do dano.
   FIX: clipe removido dos golpes; pose 100% manual via castPose (windup 140ms → avanço →
   swing 90ms → DANO no impacto exato → recuperacao → castRestore → volta pro lugar).
2. **"Braço levanta super rápido no fim"**: castRestore interpolava de `to`→`from`, mas o
   swing tinha DEIXADO o osso em outro angulo → snap instantaneo pro angulo do windup.
   FIX: castRestore agora captura a rotacao ATUAL do osso e interpola atual→repouso
   com smoothstep. Vale pra todos os usos (trollBoulder, golemThrow, golemCrystal).
3. **"Flutua do nada no agachar"**: pernas dobravam mas a raiz ficava no lugar (corpo
   "sentado no ar"). FIX: trollBoulder afunda a raiz -0.62 durante o agachar e sobe de
   volta junto com a pedra (Promise.all). Braço do porrete não sobe mais no arremesso
   (só o braço direito).
4. "Delei na porrada": era o item 1 — resolvido junto.

### Mapa — remocoes pedidas (nada de "casa ali????")
- Torre de Vigia procedural (150,-80, em cima da estrada) → REMOVIDA (+ marcador do
  minimapa/bigmap + placa retextada pra "→ Nordeste").
- Mina procedural + sawmill.glb (330,-280 / 316,-270, par na estrada do Ciclope) → REMOVIDOS
  (+ marcadores). Baús da mina/torre mantidos (loot no mato, sem construcao).
- house3.glb ao lado das Ruinas (55,-289 — "OLHA O LOCAL DO GOLEM. PQ TEM UMA CASA ALI?")
  → REMOVIDA.
- Celeiro + silo PROCEDURAIS antigos da fazenda → REMOVIDOS; ficam moinho + estabulo GLB
  do dono + plantacao/cercas/fardos/cocho. Nada velho por cima do novo.

### NOVO: Modo Construtor (o "sistema de posição" pedido)
- Tecla **G** (ou botão 📐 no mobile): liga grade de 20m no chão + HUD fixo com
  `x, z` exatos do player e a região mais próxima + distância.
- O dono anda até qualquer coisa errada, tira print com o HUD visível e manda —
  correção no ponto exato, sem adivinhação.
- Dica de teclas atualizada na tela de título.

### Pendente (proximo turno)
- Dono testar: arena (so circulo azul + cristais flutuando + estrelas), mago normal,
  soco/pedra sincronizados, construcoes sumidas, modo construtor.
- Pack tower-defense.zip ainda tem skeleton trio / orc brute / wyvern pra uso futuro.

### HOTFIX v3.13.1 — tela de carregamento infinita ("Forjando o mundo")
- CAUSA: na remocao do celeiro/silo ficou `camBlockers.push(barn, silo);` no fim do
  buildFarm -> ReferenceError no BOOT do modulo -> carregador nunca comeca (barra 0%,
  dica default do HTML). Reproduzido: smoke test da versao quebrada imprime
  `ERRO NO MODULO: ReferenceError: barn is not defined`.
- FIX: linha removida. Smoke test rodando contra o game.js CERTO: PASSOU (modulo,
  novo jogo, world, andar, correr, mapa grande).
- PROCESSO (pra nunca mais): o smoke-test.mjs importa `/tmp/smoke/game.js` — SEMPRE
  `cp game.js /tmp/smoke/` antes de rodar, senao ele testa copia velha (foi o que
  deixou o bug vazar no v3.13).

## v3.13.2 — Rei Slime (causa raiz PROVADA), pedra fluida, vila alinhada, FPS adaptativo

### Rei dos Slimes INVISIVEL — causa raiz provada com three.js real (headless)
- Diagnostico: harness node + three 0.160 REAL (/tmp/skreal) instanciando o mundo;
  inspecao do modelo do rei: `children: 0` — o grupo estava VAZIO.
- CAUSA: em makeSlimeKing TODAS as pecas eram filhas do `body` (corpo, coroa, ombreiras,
  espada, rosto) mas o `body` NUNCA era adicionado ao grupo `g` (nao existia `g.add(body)`).
  Grupo sem filhos = rei 100% invisivel, no mundo E na batalha. Nao era material nem escala.
- FIX: `g.add(body);` antes do traverse de sombras. Prova pos-fix: children=1, 29 meshes
  renderizaveis, bbox mundo 5.0x4.9x3.8 no spawn (60,420), 150 quadros sem erro.
- Mantido o modelo voxel medieval (coroa + ombreiras + espada + cara medonha) — o dono
  nunca chegou a VE-lo; se nao gostar, ai sim trocamos pelo gosma antigo.

### Pedra/arremesso fluido (golem + ciclope) e braco ESQUERDO
- Reclamacao: "pedra nasce rapido, sobe rapido, braco lanca mais rapido ainda — parece
  delay e animacao travada".
- trollBoulder: CICLOPE AGORA ARREMESSA COM O BRACO ESQUERDO (o livre; o do porrete fica
  em repouso) — crouch Arm_R->Arm_L (z espelhado), Hand_R->Hand_L, windup/swing Arm_L.
  Ritmo: agachar 0.45->0.8s, pedra crescendo 0.4->0.9s, pedra subindo pra mao 0.28->0.55s,
  windup-lerp 0.12->0.25s + PAUSA de mira 280ms, swing 0.16->0.32s, arco 0.55->0.85s.
  Easing easeInOut na subida/descida do corpo e na pedra (sem linear seco).
- golemThrow: mesmos tempos (crescer 0.85s, subir 0.55s, pausa 280ms, swing 0.32s, arco 0.8s).
  Golem mantem braco direito (reclamacao de lado era so do ciclope).

### Vila: rotacoes das construcoes corrigidas (metodo, nao chute)
- Descoberta: TODOS os GLBs das construcoes tem rotacao -90graus X "assada" no node
  (Z-up->Y-up, escala 100). Render de diagnostico ANTES de aplicar o transform do node
  dava porta no lugar errado (foi o que confundiu as heuristicas anteriores).
- Render pixel-true COM o transform aplicado (PIL, triangulos + cor da textura):
  house1, house2 e stable tem PORTA/ENTRADA no +Z local. Logo a formula do anel
  (rotY = atan2(-hx, VILLAGE.z - hz), que aponta +Z pro centro) esta CORRETA.
- As tortas eram as rotacoes MANUAIS: barracks estava 35 graus fora, stable idem, mill/
  bell_tower/markets/benches/cart arbitrarios. Todas recalculadas apontando a face +Z
  (porta) pro poco (vila) ou pro centro da fazenda:
  bell_tower 0.4->-0.62, inn 1.8->1.7, barracks -1.8->-1.19, markets 0.3/-0.6->-2.27/2.27,
  benches 1.2/-1.9->-2.68/2.68, cart 0.8->-2.26, mill 0.5->-1.08, stable 1.6->2.21.
- Prints deste turno visualizadas e APAGADAS (privacidade).

### FPS baixo — resolucao adaptativa + throttle de minimapa
- Resolucao adaptativa: media de FPS (janela 2s). fpsAvg < 27 -> pixelRatio -0.15 (min
  0.55); fpsAvg > 45 -> sobe +0.10 ate o teto (touch 1.25 / desktop 1.75). Celular fraco
  perde resolucao ANTES de perder jogabilidade; tela boa recupera nitidez sozinha.
- Minimapa 2D desenhado todo frame (custo real em mobile) -> throttle 0.12s (8x/s).

### Pendente (proximo turno)
- Dono conferir: rei slime VISIVEL (e se curte o modelo medieval), pedra fluida, braco
  esquerdo do ciclope, fachadas da vila (se alguma casa do anel ainda parecer virada,
  e flip de 180 graus — com modo construtor fica facil confirmar).

## v3.14 — MODO CONSTRUCAO interativo + VILA MURALHADA (estilo AoT) + pedra sincronizada + rei redondo

### Pedra x braco: sincronizados de verdade
- Antes o swing terminava e SO DEPOIS a pedra voava (braco "bem mais rapido que a pedra").
- Agora a pedra SOLTA DA MAO a 70% do swing (tween aninhado): braco e pedra andam juntos.
  Swing 0.32->0.55s nos dois (golem e ciclope), voo 0.7-0.75s, pausa de mira 280->220ms.

### Rei Slime redondo
- Corpo Box 2.5 -> IcosahedronGeometry(1.35, detail 1) achatado (scale y 0.92): silhueta
  redonda de gosma com faces cubicas (estilo aprovado). Rosto/coroa/ombreiras/espada
  reposicionados na curva. Prova headless: geometria Icosahedron, 29 meshes, bbox ok.

### MODO CONSTRUCAO (G ou botao 90) — o dono posiciona as casas DENTRO do jogo
- Todo placeGltf com collide/r/camBlocker registra um BUILD_ITEM (32 itens: casas, inn,
  barracks, markets, benches, cart, mill, stable, gazebo, barrels, crates...).
- Perto de uma construcao (30m): F (ou botao 📍) PEGA — ela segue o player a 5m na frente,
  snaped em 1m no chao; F de novo SOLTA. R/T (ou botões ↺↻) giram 15 graus por toque.
- Colisao atualizada junto (x/z/rot do collider).
- 📋 copiar (tecla C): gera codigo "AETHERIA-BUILD v1 | house1 x=.. z=.. rot=.." e copia
  pro clipboard — o dono cola e manda pro Vibe, que HARDCODA no game.js.
- Salvamento automatico em localStorage (aetheriaBuild): aplicado no boot com retry
  (as colocacoes sao async) — a vila fica do jeito dele entre sessoes no aparelho.
- HUD do modo construtor agora mostra item selecionado/carregado + botões touch.

### VILA AMPLIADA — muralha estilo Attack on Titan
- Muralha de pedra R=36 em volta da vila (H=9): 60 segmentos MERGEADOS em 1 mesh
  (1 draw call), ameias no topo, colisores rotacionados por segmento.
- 4 PORTOES (norte/sul/leste/oeste) alinhados com as estradas existentes (PATHS):
  torres de portao (pilar + capitel) + verga por cima do vao (~12m de passagem).
- 4 torres de esquina com telhado cone.
- O player agora SPAWN do lado de fora do portao norte (0,118) e ENTRA pela muralha.
- 6 casas novas no anel interno (r~15): (12,89) (-11,100) (17,63) (-17,60) (-20,72) (21,84)
  — todas pela formula do anel (porta pro centro). Carroca movida pro beco leste.
- 3 lojas (market.glb) nas entradas dos portoes norte/leste.
- Becos de terra (circulos colados no terreno, mergeados), 6 arvores e 10 matos dentro
  da muralha (com vento, scatterGltf).
- Minimapa e mapa grande desenham o anel da muralha.

### Pendente (proximo turno)
- Dono testar modo construcao e MANDAR O CODIGO copiado — posicoes viram fixas no codigo.
- Confirmar se muralha/portoes/casas internas ficaram no lugar certo (modo construtor
  mostra x,z de tudo).


## v3.15 — FIX: modo construcao + muralha + pedra na mao + rei slime + chao plano

### 1. MODO CONSTRUCAO NAO SELECIONAVA — CAUSA RAIZ ACHADA (prova no harness)
- CSS: #build-hud tem `pointer-events: none` e os BOTOES (bb-pick/rotl/rotr/copy) nao tinham
  `pointer-events: auto` -> no celular o toque NUNCA chegava nos botoes. A logica JS estava
  SEMPRE certa (harness three real: buildNearest achou a pousada a 3.6m e buildPick funcionou).
- Fix: `pointer-events: auto` nos botoes do build-hud.
- Bonus: emojis do HUD estavam com barra dupla literal (`\\u{1F4CD}` aparecia como texto) — corrigido.

### 2. MURALHA: buraco enorme + retangulos voando — 2 causas matematicas provadas
- RETANGULOS VOANDO: a verga do portao usava `rotation.y = -ga` (RADIAL, atravessava o vao
  pra fora). Correto: `-(ga + PI/2)` (tangencial). Verga agora 15.8m apoiada nos pilares.
- BURACO: grade fixa de 60 segmentos com skip por distancia NAO fechava contra os pilares
  (vao de ate ~1.5m dependendo do alinhamento da grade com o portao). Reescrito: cada arco
  ENTRE portoes e preenchido com segmentos distribuidos EXATAMENTE da face interna de um
  pilar ao outro (verificacao numerica: fecha nos 4 portoes, zero frestas fora dos vaos).

### 3. PEDRA FORMA NA MAO (ciclope + golem) — redesign pedido pelo dono
- Antes: abaixava, pedra crescia no chao, subia ate a mao, swing (dessoria braco/pedra).
- Agora: ERGUE o braco livre (ciclope esquerdo / golem direito, 0.75-0.8s easeInOut),
  a pedra NASCE PRESA NA MAO erguida (posicao segue o osso Hand por frame = sincronizacao
  perfeita), graos cinzas (16 mini-pedras) sobem DO CHAO convergindo pra mao, pausa de mira
  200ms, swing e solta a 70% (pedra continua grudada ate o release). Voo 0.75s em arco.

### 4. REI SLIME v3.15 (sem ombreiras, espada quebrada, mais medonho)
- REMOVIDAS as ombreiras + rebites (prova harness: 0 pads).
- NOVA modelagem: poça de gosma na base + saia facetada ancorando o corpo, soquetes escuros
  atras dos olhos acesos, presas de cima E de baixo, corpo icosaedro 1.42 (mais redondo).
- ESPADA ANTIGA QUEBRADA NO MEIO (2.2x maior): cabo, guarda, meia-lamina reta, lasca do
  corte, metade de cima torta/deslocada — trofeu do futuro boss gigante. Coroa mantida.
- Prova headless: 31 meshes, 0 invisiveis, bbox 7.9x5.0x5.6 (com modelScale 1.5).

### 5. CHAO PLANO VERDE (FPS — autorizacao explicita do dono)
- terrainY() retorna 0 (era noise 0.35 consultado por todas as entidades/decos).
- buildGround: 1 quad com textura pixel verde repetida (96x96) em vez de 63k vertices
  com vertex colors por noise. Ganho grande de FPS (vertices + normals + fillrate).
- Estradas preservadas: buildPaths() desenha faixas de terra (1 mesh mergeado) no PATHS.
- Lagoa ganhou leito de areia; becos elevados p/ 0.07 (nao piscam com estradas 0.05);
  tufos de grama usam terrainY (nao flutuam mais).


## v3.15.1 — POSICOES DO DONO viram padrao do jogo
- Dono consertou a vila com o MODO CONSTRUCAO (funcionou na v3.15!) e mandou o codigo
  AETHERIA-BUILD v1. As 7 posicoes (market, barracks, 2 barrels, house1, house2,
  bell_tower) viraram BUILD_DEFAULTS: aplicadas no boot quando nao ha save local
  (mesma logica de loadBuildOverrides, provado 7/7 no harness three real).
- Ordem das linhas do codigo do dono: mais recente primeiro (a 1a linha e a final).
- Chao unico verde: JA entregue na v3.15 (dono provavelmente testou a v3.14 ainda /
  cache ou APK velho — orientado Ctrl+F5 e APK novo).


## v3.16 — carregamento vivo + barris com aneis + chao verde solido + MODO CONSTRUCAO camera livre

### 1. Carregamento "travando em 42%" (dono)
- Causa: a barra ficava PARADA enquanto ~29MB de GLB baixavam/decodificavam (33 modelos).
- Agora: progresso AO VIVO ("Invocando as criaturas (n/total)") a cada modelo resolvido +
  timeout de seguranca 20s por modelo (nenhum GLB preso trava o boot) + golem/ciclope
  (7.2MB, so usados em batalha distante) carregam em BACKGROUND.
- BUG REAL achado no harness: gltfCache mistura flags booleanas (golem_ok, goblins_ok...)
  com promessas — o filtro novo agora so espera promessas (typeof .catch === 'function').

### 2. Barris: aneis FILHOS do holder (dono: "nao da pra mover")
- Os aneis (torus) e a borda da caixe eram meshes soltos na cena em posicao absoluta —
  quando o barril movia, eles ficavam. Agora sao filhos do holder do GLB (movem/giram juntos).
- Fallbacks invisiveis removidos + colisor duplicado removido (placeGltf ja cria via opts.r).

### 3. Chao: UM bloco verde SOLIDO (dono: "sem textura por enquanto")
- buildGround: cor 0x4d8f3f pura, 1 quad, sem textura. Estradas de terra mantidas (navegacao).

### 4. MODO CONSTRUCAO v2 — CAMERA LIVRE (lógica do dono)
- HUD normal ESCONDE (status/minimapa/objetivo/joystick/botoes) via body.buildcam; ficam so
  os controles de construcao + FPS. Botao novo "❕ sair" no build-hud (o mb-build some com o HUD).
- Camera LIVRE que orbita um FOCO (cursor azul no chao) — nao depende do player; player PARADO.
- Controles: 1 dedo arrasta = pan do foco (estilo mapa); 2 dedos = pinca zoom + girar;
  wheel = zoom; WASD/setas = pan fino (desktop). G/T... F pega/solta no FOCO, R/T gira, C copia.
- Selecao (buildNearest) e soltar item usam o FOCO da camera, nao o player.
- Prova no harness (three real): foco inicia no player OK; pan WASD moveu 13.7m OK; camera
  segue o foco OK; selecao pelo foco achou a pousada OK; soltar no cursor (5,95) exato OK; sair OK.


## v3.17 — goblin maior + variante sincronizada + raycast no build + camera gira + otimizacao + varredura de arquivos

### 1. Goblins pequenos demais (dono: "kkkkkkkk")
- Escala base 1.1 -> 1.65 e lobo-montado 1.5 -> 2.2 (makeGoblin).

### 2. Goblin na batalha aparece COM lobo quando o do mundo NAO tem
- Causa raiz: makeGoblin sorteava a variante com Math.random() A CADA chamada — a
  batalha recria o modelo (MONSTER_FACTORIES) e sorteara de novo.
- Fix: a variante fica registrada em model.userData.goblinVariant no spawn; startBattle
  le a variante do monstro do MUNDO (goblinVariantReq) e a factory usa ela. Provo no
  harness: 6 spawns registraram variantes 0/1/2 e o pipeline mundo->batalha esta no codigo.

### 3. Modo construcao: "o objeto duplica, nao pega"
- Causa: pegar usava o item MAIS PERTO do foco por distancia. Carregando A e apertando
  sobre B parecido: soltava A (parecia duplicar) e re-pegava A (distancia 0).
- Fix: buildPickTarget() com RAYCAST da camera ate o ponto de foco — pega o objeto que
  esta DEBAIXO do cursor azul; se nao acerta nada, cai no nearest. Provo no harness:
  raio acertou a pousada exata; foco vazio -> fallback nearest OK.

### 4. Modo construcao: "nao consigo virar a camera"
- A pinca multiplicava o zoom toda hora (erro acumulado) e o giro por dx com 2 dedos
  nao funcionava direito.
- Fix: pinca ZOOM absoluta (referencia do pointerdown), gesto de TWIST (girar os 2 dedos
  = rodar a camera), pan com 2 dedos juntos, e BOTOES "cam" no build-hud (gira 22.5 graus
  por toque — garantia de que da pra virar sempre).

### 5. Vila lenta (FPS)
- Sombra: PCFSoft -> PCF simples no touch; mapa de sombra atualiza a cada 2 frames no
  touch (metade do custo do shadow pass); pixelRatio touch 1.25 -> 1.1 (a resolucao
  adaptativa ja existente continua agindo por cima).
- Props pequenos (5 markets, 2 benches, cart, gazebo) sem castShadow (nao muda nada visual).

### 6. Varredura de arquivos
- models/house3.glb e models/sawmill.glb -> models/nao_usados/ (nao sao usados no mapa;
  mantidos pq sao do dono). models/PENDENTE.txt vazio removido (workflow import-pending
  le o link do chat, nao desse arquivo).
- prints/pending/*.bin (86MB, downloads pixeldrain ja extraidos) apagados da maquina
  local (nunca subiram pro git). pack1/pack2 e tower-defense.zip MANTIDOS (modelos futuros).
- models/INVENTARIO.md criado: cada GLB -> onde e usado no jogo. NUNCA renomear os usados
  (quebra o codigo e as posicoes do dono).


## v3.18 — PLANO DE MAPA (mapa declarativo) + FPS no modo construcao

### 1. PLANO DE MAPA (escolha do dono pra "construcao do mapa complicada")
- Novo bloco MAP_PLAN no topo do game.js: o mapa INTEIRO declarado num lugar so —
  zonas (vila/fazenda/lagoa) com layout AUTOMATICO: anel de casas (ringPts: n casas
  igualmente espacadas, viradas pro poco), listas de becos, bancas/barris por pontos.
- buildPropsGlb/houseSpots/buildProps agora LEEM do MAP_PLAN (mesmas posicoes e mesma
  ordem de antes — nada visual mudou, provado no harness: 32/32 itens, defaults do
  dono aplicados 7/7 nas MESMAS coordenadas).
- Pra organizar o mapa agora: mexe no MAP_PLAN (codigo) ou usa o modo construcao.

### 2. BUG REAL achado e consertado: ordem de registro das construcoes era sorteada
- placeGltf registrava o BUILD_ITEM DEPOIS do await do GLB — a ordem do array dependia
  de qual arquivo terminava de carregar primeiro (podia VARIAR por dispositivo!). Os
  BUILD_DEFAULTS do dono podiam cair em outra banca/casa em outro celular.
- Fix: registro SINCRONO na hora da chamada (holder null ate carregar) + guards em
  buildNearest/applyBuildItem. Prova: casas alternam house1/house2 deterministicamente.

### 3. FPS no modo construcao (dor do dono)
- No editor o MUNDO CONGELA: monstros/particulas/interacao/minimapa nao atualizam
  (if (!buildMode) no animate) — processamento todo vai pra camera/edicao.
- Sem sombras dinamicas dentro do editor (sun.castShadow=false, volta ao sair) +
  resolucao 0.85 dentro do editor + PIX_CAP do touch alinhado em 1.1.
- Prova no harness: sombra liga/desliga, monstros congelam no editor e voltam a andar
  ao sair (timer decrementa de novo).

### 4. ANOTADO (AGUARDANDO AUTORIZACAO do dono — "e ja anota ai")
- [BUG] Player piscando/flicando quando anda. Investigacao: setGltfClip NAO reinicia
  clipe ja ativo (descartado). Suspeitos: (a) joystick oscilando perto do deadzone faz
  "moving" alternar walk<->idle com fade de 0.22s = pisca — corrigir com HISTERese
  (entrar andando com mag>0.25, sair so com mag<0.12); (b) material da armadura graft
  (clone do knight) com transparent/alpha causando flicker de ordenacao contra o corpo.
- [BUG] Espada ainda torta nas costas. Causa provavel: o mount copia chest.quaternion
  (rotation LOCAL do osso) — se o esqueleto tem rotacao herdada do pai, a orientacao
  final sai errada. Fix planejado: usar chest.getWorldQuaternion() depois de
  updateMatrixWorld(true) e ajustar offset pra lombar/costas.

## v3.19 — VILA EM CUBOS PROCEDURAIS + fixes anotados (AUTORIZADOS pelo dono)

### 1. RESOLVIDO — player piscando ao andar (autorizado no cf3a017f)
- Causa confirmada: joystick perto do deadzone fazia `moving` alternar true/false
  a cada frame (mag saltando em volta de 0.05) = walk<->idle com fade 0.22s = pisca.
- Fix: HISTERESE — entra "andando" so com mag > 0.22, so solta com mag < 0.10
  (moveLatch). Teclado/WASD nunca pisca (mag fica 0 ou ~1).

### 2. RESOLVIDO — espada torta nas costas (autorizado no cf3a017f)
- Causa confirmada: o mount copiava chest.quaternion (rotation LOCAL do osso),
  que ignora a rotacao herdada dos pais do esqueleto = espada saia torta.
- Fix: holder.updateMatrixWorld(true) + mount.quaternion = INVERSO do
  getWorldQuaternion do Chest + mount.position = getWorldPosition do Chest.
  Espada agora pende reta no meio das costas (lamina pra baixo), e os valores
  gravados no swordBackTransform (melee) acompanham.

### 3. VILA EM CUBOS (pedido principal: "mapa por grade de cubos, vila em um
### unico quadrado, do jeito antigo, minimo de blocos, bonitas, pixels detalhadas")
- NOVOS: mergeGroup (junta as geometrias de um Group por material via
  mergeGeometries = 1-6 draw calls por construcao) + placeCube (MESMO contrato do
  placeGltf: registro SINCRONO no BUILD_ITEMS, colisor, camBlocker, terrainY).
- 9 builders de cubos com as texturas pixel art (wall/roof/rock/wood 128px):
  makeBarrelCube (com aneis FILHOS do mesmo grupo — fim do "barril separado"),
  makeCrateCube (arestas), makeBenchCube, makeCartCube (4 rodas + varais),
  makeMarketCube (balcao + toldo listrado colorido por banca + bugigangas),
  makeHouseCube (a casa procedural ANTIGA revivida, 2 variantes de cor),
  makeInnCube (2 andares + placa dourada), makeBarracksCube (hall 9x5 + banner
  vermelho com vento), makeBellTowerCube (pedra + campanario aberto + sino,
  ~10m) + makeHunterCampCube (abrigo de cacador).
- MAP_PLAN.construcoesVila: `model:` virou `build:` (MESMOS dx/dz/rot; market
  ganharam cores de toldo diferentes). buildPropsGlb usa CUBE_BUILDERS pra vila;
  moinho/estabulo/coreto seguem GLB (teste do conceito e SO a vila).
- NOMES DE REGISTRO MANTIDOS (house1/house2/inn/barracks/bell_tower/market/
  bench/cart/barrel/crate): BUILD_DEFAULTS e o localStorage 'aetheriaBuild' do
  dono continuam aplicando sem migracao (prova 7/7 no harness).
- makeHouse rewritten: procedural, registra 'house1'/'house2' com collide+camBlocker.
- Natureza GLB do dono MANTIDA na vila (arvores/arbustos) + NOVIDADE: fernas e
  grama alta GLB com vento DENTRO da vila (becos e cantos) + 4 arvores a mais.
- Material compartilhado (cmat cacheado por cor+textura) e consolidacao de
  pecas (ridge no material do telhado, chamine+fundacao numa pedra so, gable na
  parede): cada casa fica em 6 draw calls, torre 6, banca 5, barril 3, caixote 2.

### 4. PREENCHER O MAPA ("ja preenche mais o mapa, por favor")
- Grama GLB: 3200 -> 4300 tufos (tries 90k -> 120k). Arvores: 240 -> 300
  (tries 22k -> 28k).
- NOVO buildHunterCamps(): 3 abrigos de cacador em cubos (lean-to + toras +
  pedras) em [[180,340],[-280,10],[60,-180]], registrados como 'abrigo' (moveis
  no modo construcao). Chamada no boot depois de buildRuins().

### 5. LIMPEZA (varredura pedida antes)
- 10 GLBs sairam do jogo e foram pra models/nao_usados/: house1, house2, inn,
  barracks, bell_tower, market, bench, cart, barrel, crate. Carregamento fica
  MAIS RAPIDO (~16 GLBs no boot em vez de ~31) e a lista de preload (dinamica,
  do gltfCache) encolhe sozinha. INVENTARIO.md atualizado. PENDENTE.txt INTOCADO.
- Total de BUILD_ITEMS agora = 35 (4 cargas + 14 casas + 11 vila + moinho/
  estabulo/coreto + 3 abrigos), ordem deterministica provada no harness.

### 6. Validacao
- node --check OK; smoke test OK (30/60/90 quadros, mapa grande).
- Harness three real: v317 + v318 + v319 TODOS PASSANDO (35 itens, ordem,
  abrigos, <=6 draw calls por construcao, defaults do dono 7/7, build mode
  liga/desliga, histerese e getWorldQuaternion no fonte).
- Harness v317 ganhou o padrao toWorld() (o dialog assincrono deixava o teste
  rodando em state='dialog' — flake antigo, nao era bug do jogo).

## v3.19.1 — o dono reportou: mapa ainda "tudo torto" + player AINDA piscando.
### Investigacao profunda do piscar (o fix da histerese NAO resolveu sozinho)
Descartado nesta rodada (comprovado no codigo/arquivo):
- Clipe Walk do player.glb: 1.10s, 16 canais — SAUDAVEL (nao e clipe quebrado).
- Mixer do player: atualizado 1x por frame (activeMixers) — nao e animacao 2x.
- Joystick: sem auto-run; mag do touch vai 0..1 limpo.
- terrainY = 0 (chao 100% plano) — nao e o chao tremendo.
- Orientacao dos GLBs antigos: porta/frente em +Z (comprovado renderizando o
  house1.glb triangulo a triangulo) = MESMA convencao dos cubos novos. O
  "tudo torto" NAO e inversao de 180 graus.
Achado provavel + fix aplicado:
- O pulo manual `|sin(walkTime)|*0.05` por cima do bob que ja vem DENTRO do
  clipe Walk tinha cuspide seca (velocidade descontinua no valley do |sin|) =
  tranco/vibracao repetida ao andar. REMOVIDO do player GLB (mantido no
  manequim procedural que nao tem bob no clipe).
Diagnostico pro dono (v3.19.1):
- A linha do FPS agora mostra `| Clipe m<mag> ANDA/PARA`. Pedido: quando o
  player piscar, OLHAR essa linha. Se oscilar Walk<->PARA = logica (me manda).
  Se ficar fixa "Walk m1.00 ANDA" piscando = problema VISUAL (material/sombra) —
  aí o proximo passo e desligar a armadura graft e o shadow 2-em-1 pra isolar.
### Pousada em cubos: oitões (gables) adicionados
- As pontas do telhado da pousada ficavam com um BURACO triangular aberto
  (esqueci os gables no builder) — parte do "tudo torto". Fechado com paredes
  triangulares (mesmo material da parede).

## v3.19.2 — CAUSA RAIZ DO PISCAR ENCONTRADA (prova mecanica)

**Prova do dono**: linha do FPS mostrava `Walk m1.00 ANDA` FIXO e ainda piscava/vibrava ao andar → logica 100% ok, problema era no RENDER da sombra.

**Causa raiz (conflito de 2 sistemas)**:
1. `updateCamera` movia o SOL todo frame seguindo o player (`sun.position.set(focus.x + 22, ...)`)
2. No touch, o shadow map so atualizava a cada 2 frames (`gFrameN & 1`, hack de FPS da v3.17)
→ Nos frames impares a sombra ficava 1 posicao atrasada do sol = TODAS as sombras vibravam sim/nao. Pior no player (colado na camera). So acontece ANDANDO (parado o sol nao se move) = o report exato do dono.

**Fixes aplicados**:
- Sol em DEGRAUS discretos de 4 unidades (snap); no frame do degrau o shadow pass e forcado (`shadowDirty`) → zero mismatch sol/sombra, custo medio igual ou menor
- Pes do player +0.02 acima do chao (sola nunca coplanar com o plano y=0, evita z-fight)
- Removido modelStatus duplicado no catch do player (2o assign tinha escape literal)

## v3.20 — Rodada 3 anti-vibracao + FASE 1 (marcadores de mapa)

**Vibracao (dono: "player vibrando muito" apos o snap)**:
- Sombra agora atualiza TODO FRAME enquanto o player anda (touch). A sombra do proprio
  player defasada 1 frame do corpo = vibracao embaixo dos pes — ultimo candidato mecanico
  de sombra. Parado volta pro ritmo economico (1-em-2) pra nao gastar FPS.
- NOVO: TOQUE no contador de FPS cicla o ISOLAMENTO VISUAL:
  normal -> [SEM-SOMBRA] -> [SEM-ARMADURA] -> [SEM-ESPADA] -> normal.
  Se a vibracao PARAR num modo, o culpado ta identificado na hora (o modo aparece escrito
  na propria linha do FPS). Evidencia direto do celular do dono, sem adivinhacao.

**FASE 1 aprovada — marcadores numerados (modo construcao)**:
- Cada construcao/objeto (BUILD_ITEMS) ganha feixe de luz + numero flutuante visivel
  ATRAVES dos objetos (depthTest off)
- Ciano = posicao padrao | Ambar = posicao movida (override/save)
- Ao entrar no modo construcao, o console loga a tabela completa: #, nome, x, z, rot
- Marcador acompanha o objeto carregado em tempo real

## v3.21 — Duplicação de casas RESOLVIDA + telhados + construção salva no jogo

**Casas 17/18 duplicando ao selecionar (CAUSA RAIZ)**:
- Saves de construção eram POR NOME; existem 8 itens 'house1'/'house2' no registro.
  Sessões antigas acumulavam entradas repetidas no localStorage (mesmo nome, mesmas
  coords) → várias casas empilhadas no mesmo ponto → mover uma "revela" a outra.
- FIX: save POR ID estável (índice determinístico do registro). Entradas legadas
  (só nome) são deduplicadas (mesmo nome + coords <2.5u = lixo descartado) e
  aplicadas na construction MAIS PRÓXIMA ainda não movida (recompõe a intenção).

**Mercado/prédio 21**:
- "Placa vermelha voando" = bandeira do quartel com VENTO 0.12 (deslocava ~0.3u).
  Reduzido pra 0.035 (balanço suave).
- "Meio do telhado faltando" = as duas águas do telhado deixavam FRESTA no pico
  (casa 0.5 / pousada 0.7 / quartel 0.2 de vão, cumeeira pequena demais e baixa).
  Cumeeiras alargadas e levantadas nas 3 construções + oitões encostando no telhado.

**Modo construção — novidades**:
- Rotação 15° → 5° por toque ("tá virando muito").
- POÇO (fonte), 6 POSTES de luz, 10 ÁRVORES, 10 arbustos, 7 fernas e 8 matos da
  vila agora são ITENS MOVÍVEIS (individualizados; vento preservado via material
  compartilhado). Colisor/interação acompanham o objeto.
- Posição das construções vai DENTRO DO SAVE DO JOGO (ideia do dono): salvar +
  continuar restaura TUDO do jeito que deixou. localStorage continua como backup.

**FASE 2 (vila = mapa separado com portões + transição fade)**: autorizada — será
o foco EXCLUSIVO do próximo turno, com teste de cada transição (plano aprovado
pelo dono: "com calma e testando cada transição antes de avançar").

## v3.22 — FASE 2: VILA COMO REGIÃO SEPARADA (portões + fade, autorização: "Pode iniciar a fase 2")
**Como funciona:** a vila continua no MESMO lugar do mapa (mesma grade de coordenadas — save, minimapa e modo construção intactos), mas agora é uma REGIÃO: fora dela, TUDO da vila descarrega (muralha, torres, casas, cercas, fogueira, becos, NPCs, colisores) = peso sai do mapa principal. Nos 4 portões (N/S/Leste/Oeste) tem barreira invisível + interactable: chega perto, aperta E → tela escurece (fade de 420ms, igual batalha) → troca de região → aparece do lado certo do portão 4,5m além da barreira → tela clareia + toast "Vila de Aetheria"/"Campos de Aetheria". Portão FECHADO dos dois lados: só entra/sai interagindo.
- **Estado preservado no travel:** vida/mana/inventário/XP/missões/baús/monstros mortos/construções movidas — nada é tocado; o save agora guarda `region` (vila/mundo). Save ANTIGO sem região: deduz pela posição (dentro da muralha = vila). Novo jogo sempre começa no campo.
- **NPCs da vila (7 + Mago):** invisíveis e NÃO PENSAM (zero updateEntities) fora da vila; Pescador Tom continua no lago (mundo). Mago Eldrin é async (GLB) — entra na região da vila no .then com visibilidade correta (bug pego no teste: ele nasceria visível no campo).
- **Modo construção:** vila sempre visível no editor, independente da região (pode editar de qualquer lugar).
- **Árvores:** exclusão ampliada para 6m além da muralha (nada colado nela, nada de colisor invisível fora da região).
- **Testes:** suíte v322 nova com 39 provas (boot descarregado, barreira empurrando, entrar/sair com teleport do lado certo, labels Entrar/Sair, mago async, modo construção, interactables on/off) — TODAS PASSARAM; v317/v318/v319 seguem passando; smoke test OK.
- **Fase 3 (futura):** dividir o resto do campo (floresta, pântano, montanha) em regiões — vai precisar de seeds determinísticos pro scatter (rand() muda a cada load).

## v3.23 — AJUSTE DA FASE 2 (feedback do dono depois de testar)
O dono salvou, saiu e voltou: o save funcionou ✅, mas a v3.22 não ficou como ele queria:
1. **"Quando eu apertei pra sair, ela ficou invisível"** → CORRIGIDO: a vila NUNCA mais fica invisível. Muralha, casas, NPCs continuam visíveis de fora (ela existe no mundo). O que separa os ambientes agora é SÓ o portão fechado. Colisores da vila SEMPRE ligados (nada de entrar no invisível e pegar o cavalo dentro kkkk).
2. **Portões de madeira VISÍVEIS** → 4 portões duplos novos (marrom 0x7a5230 com textura de casca + 2 travessas de ferro cada), 2 folhas de 5,9×8,0 por portão com pivô na DOBRADIÇA (borda encosta exata na face do pilar — sem atravessar nada, vão entre pilares é 11,8 e as folhas somam 11,8). No travel, as folhas ABREM girando na dobradiça durante o fade escuro e FECHAM atrás do player.
3. **"O cavalo continuou no local"** → CORRIGIDO: o cavalo atravessa o portão JUNTO (aparece 2,4m ao lado do player do lado certo, montado ou esperando).
4. **Build permanente no "Novo Jogo"** → já existia (loadBuildOverrides roda no boot +1,5s e a cada edição salva no localStorage) — PROVADO com teste de import do zero: seed salvo → boot → casa no lugar certo → "Novo Jogo" → CONTINUA no lugar. 4/4 provas.
- Suíte v3.23: 22 provas (portões fechados bloqueando, folhas abrindo 1.5 rad e fechando, cavalo junto, vila visível dos dois lados, labels) TODAS PASSARAM; v317/v318/v319 + smoke seguem verdes.
- Nota de perf: com a vila sempre visível, o ganho de FPS da fase 2 fica por conta dos NPCs não pensarem fora dela + frustum culling (a vila é pequena); a fase 3 (regiões do campo) é quem vai dar o ganho grande.

## v3.24 — PORTÃO FECHADO DE VERDADE + MODO BORRÃO (feedback do dono)
1. **BUG DO PORTÃO ABERTO:** as folhas cresciam PRA FORA da dobradiça (a folha saía do pilar pra fora da muralha = parecia portão aberto o tempo todo). A geometria era transladada no sentido errado: `translate(+s*2.95)` → `translate(-s*2.95)`. Agora as folhas crescem pro centro e se encontram nele, cobrindo o vão de 11,8m exato (prova geométrica na suíte: spans -5.90..0 e 0..5.90). Meu teste não pegou porque o harness não tem olhos — agora a suíte v3.24 verifica a GEOMETRIA (bounding box dentro do vão).
2. **MODO BORRÃO (ideia do dono: "a vila para de existir, mas continua ali"):** de fora da vila, a muralha + portões + torres continuam normais (a vila existe no horizonte), mas TUDO dentro (casas, bancos, barracas, cercas, fogueira, poço, vegetação, NPCs, mago) vira "borrão sem textura": material único liso compartilhado (0xa89a86) + castShadow/receiveShadow OFF (sai do shadow pass). Menos troca de textura/shader na GPU + menos custo de sombra. Ao entrar, cada mesh volta pro material original (guardado em userData). No modo construção o borrão desliga sozinho (editar precisa ver direito).
3. Suíte v3.24: 19 provas (geometria do portão, borrão on/off nos dois sentidos, muralha intacta, cavalo junto) TODAS PASSARAM; v317/v318/v319 + smoke verdes.

## v3.25 — PORTÃO AINDA "ABERTO" NO CELULAR: causa = CACHE + fresta no topo (turno 3d8da25e)
1. **DIAGNÓSTICO:** o build v3.24 no Pages está CORRETO — provado 2x (bounding box na suíte + desenho top-down matplotlib analisado visualmente: folhas cobrem ±5.900, vão entre pilares ±5.887, encontro no centro). O dono estava vendo BUILD VELHO: o cache-busting do index.html estava CONGELADO em `game.js?v=43` desde antes da v3.22 — o game.js mudou 3x (v3.22/23/24) com a MESMA tag, então o navegador do celular reutilizou o JS antigo (que tinha as folhas pra fora = portão aparentemente aberto). LIÇÃO: SEMPRE bumpar o ?v= quando mudar game.js.
2. **FIX 1 — cache-busting:** `game.js?v=43` → `game.js?v=44` (força todo mundo a baixar o JS novo).
3. **FIX 2 — fresta real no topo do vão:** folhas tinham 8.0 de altura num vão de 9.0 (a verga começa em y=9.0) = fresta de 1m × 11,8m por cima da porta. Folhas agora 9.0 (translate y 4.5, base no chão, topo na altura da muralha).
4. **FIX 3 — cinto de segurança:** no fim do tween de fechamento do travel, `rotation.y = 0` forçado nas folhas (porta FECHADA de verdade sempre, mesmo se algo interromper o tween).
5. Suítes v323/v323boot/v324/v322save re-passaram no harness reconstruído (stub do renderer + __API refeitos do zero após perda do /tmp); v317/v318/v319 verdes; v322 tem 12 FAILS ESPERADOS (exige "vila invisível", comportamento substituído de propósito na v3.23).
