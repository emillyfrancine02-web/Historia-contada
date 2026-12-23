HISTÓRIA CONTADA — versão inicial (PWA)

O que já funciona:
- Biblioteca local de histórias e capítulos, usando IndexedDB.
- Pesquisa por título, autor e gênero.
- Leitor com navegação entre capítulos.
- Progresso e marcador salvos automaticamente.
- Modo noturno.
- Estantes personalizadas e organização de histórias.
- Comentários locais por capítulo.
- Importação de capas em imagem.
- Exportação de backup pelo botão ⇧. Para restaurar, clique com o botão direito no botão ⇧ (em dispositivos sem botão direito, use o seletor de arquivo no navegador/desktop ou peça a próxima melhoria para incluir um botão Restaurar).
- Cache dos arquivos do aplicativo para abrir offline após a primeira visita.

Como testar:
1. Extraia o ZIP.
2. Para testar no computador, execute um servidor local na pasta (por exemplo: python -m http.server 8000) e abra http://localhost:8000.
3. Para instalar em Android/iPhone/desktop, publique a pasta em um host HTTPS com plano gratuito (ex.: GitHub Pages) e use "Adicionar à tela inicial"/"Instalar aplicativo".
4. HTTPS ou localhost é necessário para o Service Worker e modo PWA.

Importante:
- Esta versão é uma biblioteca pessoal, sem anúncios, sem conta e sem mensalidade.
- Dados, comentários, estantes e histórias ficam no aparelho/navegador. O backup exportado deve ser guardado por você e pode ser restaurado no mesmo aplicativo.
- O modo offline não pode ultrapassar o espaço disponível no dispositivo/navegador.
- Comentários são privados/locais nesta versão; comentários compartilhados entre leitores exigiriam backend, hospedagem e regras de privacidade.
- A biblioteca inicial está vazia: cadastre suas próprias histórias e textos que você tem direito de armazenar.
- Importação de arquivos EPUB/PDF/TXT e sincronização entre dispositivos ainda não estão implementadas; esta versão permite cadastrar capítulos e importar capas.
