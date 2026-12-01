MODELOS 3D EXTERNOS DO JOGO
===========================
O jogo carrega automaticamente qualquer um destes arquivos se existirem:
- models/spider.glb  -> Rainha Aranha (aguardando upload do dono)
- models/golem.glb   -> Guardiao de Pedra (persegue nas ruinas)
- models/cyclop.glb  -> Ciclope das Pedras (montanhas rochosas)
- models/player.glb  -> Player (escudeiro; armadura vem do knight.glb)
- models/knight.glb  -> Fonte das pecas de armadura equipaveis
- models/goblins.glb -> 3 variantes de goblin (bomber/spear/wolf rider)

COMO COLOCAR UM MODELO (arquivo grande, ate ~70mb):
1. Hospede o arquivo num site de link direto (ex: pixeldrain.com, catbox.moe,
   Google Drive com "qualquer pessoa com o link").
2. Coloque o link no arquivo models/PENDENTE.txt e faca commit
   (formato do link em uma linha: pixeldrain.com/u/ID, Drive ou Dropbox)
3. O robo (workflow import-pending) baixa, converte FBX se precisar,
   COMPRIME (texturas 1024px + webp) e salva em models/
4. O jogo passa a usar o modelo automaticamente.

COMO COLOCAR UM MODELO PEQUENO (menos de 25mb):
1. Add file -> Upload files nesta pasta
2. Renomeie para um dos nomes acima (ex: spider.glb)
3. Commit changes

Dica: prefira modelos low poly para manter 60fps no celular.
