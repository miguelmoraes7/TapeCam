# TapeCam

O fisheye agora preenche todo o quadro. Um recorte automático ajustado à intensidade mantém as coordenadas dentro da imagem e remove as faixas pretas geradas pela distorção. A opção de máscara de borda foi removida. O ajuste vale para a prévia e para o arquivo exportado. A vinheta continua ajustável separadamente. A nova transformação foi verificada por testes matemáticos de enquadramento, mas ainda precisa de conferência visual no iPhone.

## Atualização de configurações inspirada nas referências

Este pacote acrescenta looks Padrão e VX suave, saída DV e Tape/VHS, contorno VHS, deslocamento de cor, liga/desliga da emulação VX, velocidades de zoom lenta/média/rápida, zoom digital até 20×, fisheye preenchendo a imagem sem borda preta, modo para lente fisheye física, zebra e histograma apenas no visor. As preferências de imagem são guardadas no navegador.

Exposição, obturador, foco, balanço de branco e lanterna são consultados nas capacidades da câmera. Os controles ficam desativados quando o navegador não disponibiliza o recurso. Cada alteração é conferida nas configurações retornadas pela câmera. A lanterna pode ser acionada durante a gravação quando houver suporte. A seleção de microfone lista somente as entradas disponibilizadas pelo sistema após a permissão. Para atualizar a lista, use ATUALIZAR MICROFONES.

Ainda pendentes das referências: cartela de abertura na exportação e zoom sensível à pressão. Intensidade da lanterna, seleção específica de rota Bluetooth, estabilização, botões de volume/Camera Control e bloqueio de orientação no Safari exigem avaliação na futura versão nativa.

O código passou na verificação de sintaxe e em testes de estado simulados para inicialização, controles indisponíveis, parâmetros dos efeitos, modo de lente física, compensação de exposição confirmada e execução das ferramentas do visor. A nova versão ainda requer teste visual dos efeitos WebGL e gravação no iPhone. As verificações no navegador listadas mais abaixo se referem à versão anterior.

Para instalar esta atualização, extraia o ZIP e copie o conteúdo da pasta TapeCam para sua pasta do projeto, substituindo os arquivos correspondentes. Depois envie os arquivos atualizados ao mesmo repositório do GitHub Pages. O service worker usa uma nova versão do cache. Feche as janelas do TapeCam e abra novamente após o site atualizar.

Câmera para todos os momentos, com visual preto, branco e vermelho inspirado em MiniDV / Sony VX1000. Versão web de desenvolvimento, sem pagamentos, anúncios, bibliotecas externas ou marca-d'água. Não é uma emulação física exata da VX1000.

## Começar pelo Windows

1. No VS Code, abra **Arquivo → Abrir Pasta** e escolha `C:\Users\Miguel\TapeCam`.
2. No painel de arquivos, clique com o botão direito em `index.html`.
3. Escolha **Open with Live Server**.
4. O endereço deve começar com `http://127.0.0.1` ou `http://localhost`. Não abra apenas dando dois cliques no arquivo.
5. Clique em **ATIVAR CÂMERA** e permita câmera e microfone quando quiser testá-los. Se o PC não tiver câmera, faça o teste no iPhone depois da publicação HTTPS.
6. Para usar sem microfone, abra a engrenagem, desmarque **Gravar áudio** e ative a câmera novamente.

O Live Server no PC não cria automaticamente um endereço HTTPS para o iPhone. Abrir o IP do PC no celular por HTTP pode mostrar o layout, mas não atende ao requisito de câmera em contexto seguro.

## Controles

- **NORMAL / FISHEYE:** ativa ou desativa a distorção. Ajuste a intensidade na engrenagem. O modo Normal mantém a cor MiniDV e a vinheta; coloque ambas em zero para uma imagem mais neutra.
- **3:4 / 4:3:** troca a proporção e a resolução do arquivo. Retrato: 480 × 640. Paisagem: 640 × 480. A troca é bloqueada durante uma gravação.
- **W / T:** segure para variar o zoom digital suavemente. O controle deslizante também funciona; com teclado, use o slider ou ative W/T para pequenos passos.
- **0,5×:** só é habilitado quando a câmera expõe e confirma esse valor. O efeito fisheye não aumenta o campo de visão físico.
- **Câmera / lente:** depois de liberar a câmera, a lista mostra os dispositivos que o navegador permite selecionar. Uma ultrawide pode aparecer como dispositivo separado, sem o navegador informar sua equivalência em 0,5×. Acesso a todas as lentes não é garantido.
- **1×:** volta ao zoom base; durante uma gravação iniciada em 0,5×, usa recorte digital para chegar a 1× sem reconfigurar a câmera.
- **Botão vermelho:** inicia e encerra o clipe. O botão muda para um quadrado ao gravar.
- **Último vídeo:** abre ou esconde o último clipe desta sessão.
- **Trocar câmera:** solicita câmera frontal ou traseira. No PC, o navegador pode ter apenas uma disponível.
- **DESLIGAR CÂMERA:** interrompe as trilhas de câmera e microfone.

## Salvar um vídeo

1. Grave um clipe curto e pressione o botão vermelho novamente.
2. Aguarde a mensagem **Vídeo pronto**.
3. Toque em **SALVAR VÍDEO**. Quando houver suporte ao compartilhamento de arquivos, também aparece **COMPARTILHAR / SALVAR**.
4. No iPhone, o menu do sistema pode oferecer salvar em Arquivos ou Fotos, conforme o formato e o navegador. Confira a reprodução e o áudio no arquivo salvo.

O contêiner é negociado com o navegador: MP4 quando aceito, ou WebM. Não há conversão automática. O vídeo vem do canvas com os efeitos aplicados; o nome TapeCam, botões, contadores e molduras da interface não entram na imagem exportada.

**Salve antes de fechar, atualizar ou gravar outro clipe.** Esta versão mantém apenas o último vídeo em memória. Não tem biblioteca persistente nem recuperação após fechar. Mantenha a tela desbloqueada e o app em primeiro plano. Ao ocultar a página durante uma gravação, o app solicita a finalização; isso não garante recuperação se o sistema encerrar o navegador. Prefira clipes curtos até validar memória e estabilidade no seu aparelho.

## FPS e efeitos

É possível solicitar 30 ou 60 FPS. A câmera pode negociar uma taxa menor. O painel informa a taxa configurada pela câmera; o visor mostra **FX**, uma medição dos quadros processados. Nenhum desses valores comprova sozinho a taxa efetiva do arquivo exportado. Capacidade do sensor, iluminação, aquecimento e carga do aparelho influenciam o resultado.

O renderizador WebGL aplica fisheye, vinheta, ajuste de cor, separação sutil de canais e ruído em tempo real. Se WebGL não estiver disponível, há uma alternativa 2D com recorte, vinheta e ajuste de cor simplificado; o fisheye fica desabilitado. Perda do contexto WebGL exige salvar o clipe disponível e recarregar a página.

## Publicar no GitHub Pages

Estes arquivos estão preparados para hospedagem estática. Nenhum repositório foi criado ou publicado durante esta retomada.

1. Entre na sua conta em [github.com](https://github.com).
2. Crie um repositório chamado `TapeCam`. Para a opção sem plano pago, use um repositório público e confirme que os arquivos enviados são somente os do aplicativo.
3. Use **Add file → Upload files** e envie os arquivos desta pasta para a raiz do repositório. `index.html` deve ficar diretamente na raiz, sem uma pasta TapeCam adicional por cima. Confirme o envio com **Commit changes**.
4. Abra **Settings → Pages**.
5. Em **Build and deployment**, escolha **Deploy from a branch**.
6. Selecione a branch `main`, a pasta **/(root)** e clique em **Save**.
7. Aguarde o GitHub mostrar o endereço publicado. Em geral será `https://SEU-USUARIO.github.io/TapeCam/`; use o endereço exibido no seu repositório.
8. Verifique **Enforce HTTPS** quando disponível. Abra o endereço HTTPS no iPhone.

Não envie a pasta de backup dos arquivos originais nem materiais pessoais para o repositório. Os arquivos do aplicativo são públicos em um repositório público; vídeos gravados ficam na sessão do navegador e não são enviados pelo código do TapeCam.

Referências: [criar um site com GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) e [HTTPS no GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https).

## Instalar no iPhone

1. Abra o endereço HTTPS publicado no Safari.
2. Abra o menu de compartilhamento.
3. Escolha **Adicionar à Tela de Início**.
4. Se aparecer **Abrir como App da Web**, mantenha ativado e confirme **Adicionar**.
5. Abra pelo ícone TapeCam e faça um clipe de cinco segundos com áudio.

O manifesto e o service worker preparam o app para instalação e cache da interface após um carregamento bem-sucedido em HTTPS. A disponibilidade da câmera offline e o comportamento instalado precisam de teste no aparelho. A instalação de novas versões aguarda o fechamento das janelas do app para evitar recarregar uma gravação em andamento. Ao mudar os arquivos, incremente o nome `CACHE` em `sw.js`. O cache não é registrado em localhost nesta versão para facilitar o desenvolvimento.

Referência: [transformar um site em app no iPhone — Apple](https://support.apple.com/en-lamr/guide/iphone/iphea86e5236/ios).

## Verificação realizada em 4 de dezembro de 2026

- Confirmado acesso de leitura aos três arquivos originais. `index.html` e `style.css` tinham conteúdo; `camera.js` tinha zero bytes.
- Durante o trabalho, `camera.js` foi preenchido com a implementação inicial em 2D. Essa versão também foi lida e incluída no backup antes da atualização.
- Código JavaScript passou pela verificação de sintaxe do Node.
- Interface e painel de configurações inspecionados no navegador integrado do computador.
- Teste no navegador com uma imagem animada sintética, sem usar câmera ou microfone físicos: inicialização, compilação dos shaders WebGL, leitura de pixels do canvas, negociação simulada de 60 para 30 FPS, seleção de fisheye, bloqueio da proporção durante gravação, exportação com MediaRecorder, decodificação do arquivo em 480 × 640, extensão compatível com o contêiner, mudança do canvas para 640 × 480, desabilitação de 0,5× ausente e encerramento da câmera.
- Ainda não verificado: câmera física, captura de áudio, concessão/negação de permissões reais, resultado visual comparado ao vídeo de referência, acesso às lentes do iPhone, 60 FPS efetivos, gravações longas, GitHub Pages, instalação/cache offline e Safari no iPhone.

As imagens e o vídeo da conversa anterior não foram disponibilizados pelo histórico recuperado. O desenvolvimento preserva o HTML e CSS encontrados e as decisões descritas no pedido atual.

## Próximas etapas

1. Validar um clipe curto em uma câmera real no Windows.
2. Publicar no GitHub Pages e validar no iPhone: câmera traseira/frontal, áudio, lentes, fisheye, vinheta, ambos os formatos e salvamento.
3. Medir 30/60 FPS reais e ajustar qualidade/performance com base no aparelho.
4. Comparar o look com as referências quando os arquivos estiverem disponíveis.
5. Planejar versão nativa para acesso mais previsível às lentes e captura no iPhone. Nenhuma versão nativa foi criada neste pacote.

APIs utilizadas: [WebKit MediaRecorder](https://webkit.org/blog/11353/), [capacidades das trilhas](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrack/getCapabilities), [captura do canvas](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream).
