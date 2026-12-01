COMO TROCAR A ARANHA POR UM MODELO 3D DA INTERNET
==================================================

1. Baixe um modelo de aranha (.glb ou .gltf) gratuito em um destes sites:
   - Sketchfab (filtro: "Downloadable" + "Free")  https://sketchfab.com
   - Poly Pizza (CC0 / gratis)                    https://poly.pizza
   - Quaternius (pacotes CC0)                     https://quaternius.com
   - Kenney (CC0)                                 https://kenney.nl

2. Renomeie o arquivo para:  spider.glb

3. Coloque o arquivo NESTA pasta (models/), junto deste README, e faca commit/push
   (ou suba pelo proprio GitHub: botao "Add file" -> "Upload files").

4. Pronto! O jogo detecta models/spider.glb automaticamente e usa ele no lugar
   da Rainha Aranha procedural. A escala e ajustada sozinha (normalizada para
   caber na arena), e o modelo ganha as animacoes de idle (flutuacao + balanco).

Dica: prefira modelos "low poly" (ate ~50k triangulos) para manter os 60 FPS
no celular. Sem o arquivo, o jogo usa o modelo procedural (nenhum erro ocorre).
