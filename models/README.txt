MODELOS 3D EXTERNOS DO JOGO
===========================
O jogo carrega automaticamente qualquer um destes arquivos se existirem:
- models/spider.glb  -> Rainha Aranha
- models/wolf.glb    -> Lobo da Nevoa
- models/dragon.glb  -> Dragao (boss)

COMO COLOCAR UM MODELO (arquivo grande, ate ~70mb):
1. Hospede o arquivo num site de link direto (ex: pixeldrain.com, catbox.moe,
   Google Drive com "qualquer pessoa com o link").
2. No GitHub: aba Actions -> "Importar modelo 3D" -> Run workflow
3. Cole o link no campo "url" e o nome no campo "name" (ex: dragon)
4. O robo baixa, COMPRIME (texturas 1024px + webp) e salva em models/
5. O jogo passa a usar o modelo automaticamente.

COMO COLOCAR UM MODELO PEQUENO (menos de 25mb):
1. Add file -> Upload files nesta pasta
2. Renomeie para um dos nomes acima (ex: spider.glb)
3. Commit changes

Dica: prefira modelos low poly para manter 60fps no celular.
