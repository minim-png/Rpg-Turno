# INVENTARIO DE MODELOS — o que e o quê (v3.19)

## USADOS NO JOGO (nao renomear! o codigo referencia o nome exato)
| Arquivo | Uso no game.js |
|---|---|
| player.glb | Player (escudeiro, sem capacete) |
| knight.glb | Pecas da armadura equipavel (graft no esqueleto do player) |
| goblins.glb | 3 variantes de goblin (Bomber/Spear/WolfRider) |
| golem.glb | Guardiao de Pedra (Ruinas) |
| cyclop.glb | Ciclope das Pedras (Montanha, boss) |
| mage.glb | Mago Eldrin (NPC na vila, uso futuro: feiticos) |
| mill.glb | Moinho (fazenda) |
| stable.glb | Estabulo (fazenda) |
| gazebo.glb | Coreto (lagoa) |
| tree1/tree2/tree3.glb | Arvores espalhadas pelo mapa |
| deadtree.glb | Arvores mortas (cemiterio/pantano) |
| grass.glb / tallgrass.glb | Grama espalhada (mergeada, sem sombra) |
| bush.glb / bush_flowers.glb | Arbustos (mergeados, sem sombra) |
| fern.glb | Samambaias (mergeadas, sem sombra) |
| rock_big.glb | Rochas grandes (com colisor) |
| pebble.glb | Pedrinhas (mergeadas, sem sombra) |

## NAO USADOS (nao apagar: sao do dono, podem entrar no futuro)
- nao_usados/house3.glb — cabana; dono pediu remocao do mapa ("pq tem uma casa ali?")
- nao_usados/sawmill.glb — serraria; removida do mapa na v3.13
- v3.19 (vila em CUBOS procedurais, pedido do dono — "do jeito antigo, mais leve"): nao_usados/house1.glb, house2.glb, inn.glb, barracks.glb, bell_tower.glb, market.glb, bench.glb, cart.glb, barrel.glb, crate.glb. As construcoes da vila agora sao geradas por codigo (makeXxxCube + placeCube), com nomes de registro identicos (house1/house2/inn/barracks/bell_tower/market/bench/cart/barrel/crate) — saves do modo construcao continuam valendo.

## PACOTES DO DONO (prints/, fora do git — nao sobem pro Pages)
- prints/tower-defense.zip — pack FUTURO: esqueletos, orc brute, wyvern
- prints/pending/pack1 — pack vila (fence, blacksmith, bonfire, hay, well, portas/janelas...)
- prints/pending/pack2 — pack natureza (flores, cogumelos, twisted trees, pine variants...)

## IMPORTANTE
- models/PENDENTE.txt TEM QUE EXISTIR (mesmo vazio): o workflow import-pending le dele
  os links pixeldrain/Drive. Nao remover de novo!

## PENDENTE DO DONO
- spider.glb — Rainha Aranha (nome esperado: models/spider.glb)
