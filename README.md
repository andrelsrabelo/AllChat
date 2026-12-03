# AllChat

Gerenciador desktop de múltiplas contas de **WhatsApp Web** e **Telegram** para Windows,
com abas customizáveis (nome, cor e ícone por conta) e sessões totalmente isoladas.

![Electron](https://img.shields.io/badge/Electron-33-47848F)
![React](https://img.shields.io/badge/React-18-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6)

---

## Como rodar

```bash
npm install
npm run dev
```

> Na primeira instalação o npm 11 pergunta sobre os scripts de instalação do
> `electron` e do `esbuild`. Eles baixam os binários e são obrigatórios — se o
> `npm install` avisar `allow-scripts`, rode `npm approve-scripts electron esbuild`
> e instale de novo.

Gerar o executável e o instalador:

```bash
npm run dist
```

Saída em `release/`:

| Arquivo | O que é |
| --- | --- |
| `AllChat-Setup-1.0.0.exe` | Instalador NSIS (escolhe a pasta, cria atalhos) |
| `win-unpacked/AllChat.exe` | Build solto, roda sem instalar |

Para uma versão portátil de arquivo único: `npm run dist:portable`.

Depois de empacotar, confira se nenhuma dependência ficou de fora do asar:

```bash
npm run verify:asar
```

### Trocar o ícone do app

A origem é o `icone.png` na raiz do projeto. Depois de substituí-lo:

```bash
npm run make:icon
```

O script decodifica o PNG e gera um `.ico` multi-resolução (16, 24, 32, 48, 64,
128 e 256px) em dois lugares, que servem a propósitos diferentes:

| Destino | Quem usa |
| --- | --- |
| `build/icon.ico` | `electron-builder` — ícone do `.exe` e do instalador |
| `assets/icon.ico` | o app em execução — ícone da janela e da bandeja |

**Os dois são necessários.** O `electron-builder` trata `build/` como pasta de
*buildResources* e a exclui do pacote, então um ícone que more só ali some no
app instalado — a janela e a bandeja ficam sem imagem, sem erro no log. Por
isso os assets de runtime vivem em `assets/`, que entra no `files` e sai do asar
via `asarUnpack`.

Use uma origem de **256x256 ou maior**. O script avisa quando a imagem é menor:
os tamanhos pequenos saem bem (são reduções), mas o Alt+Tab e o Menu Iniciar
usam 256px e vão ficar suaves demais se a origem for pequena.

### Dois tropeços conhecidos do `npm run dist` no Windows

**1. `Cannot create symbolic link` ao baixar o `winCodeSign`.** O pacote de
assinatura traz symlinks de macOS e o Windows exige privilégio para criá-los.
Ligue o **Modo de Desenvolvedor** (Configurações → Sistema → Para
desenvolvedores) ou rode o build num terminal como administrador. Alternativa
sem elevação: extrair o `.7z` manualmente ignorando a pasta `darwin`, que não é
usada em builds Windows:

```bash
7za x "%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\<hash>.7z" -o"%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\winCodeSign-2.6.0" -xr!darwin
```

**2. `Cannot find module 'call-bind-apply-helpers'` ao abrir o .exe.** O
`electron-builder` 25 monta o asar com a própria varredura de dependências e,
com o layout do npm 11, deixava pacotes de topo para trás — o app compilava,
empacotava e só quebrava na primeira execução do instalado. O projeto usa a
**versão 26**, que reescreveu esse resolvedor. Se precisar voltar para a 25, o
`npm run verify:asar` detecta o problema antes de você distribuir.

---

## Arquitetura

```
electron/            processo main (Node)
  main.ts            janela, tray, IPC, atalhos, hardening das webviews
  preload.ts         ponte contextIsolation → window.allchat
  sessions.ts        partições por conta, proxy, permissões
  store.ts           persistência criptografada (electron-store + DPAPI)
  telegram.ts        bots via Bot API (long polling)
  updater.ts         auto-update opcional (electron-updater)

shared/              tipos e nomes de canais usados pelos dois lados
src/                 renderer (React)
  App.tsx            orquestra abas, não lidas, notificações, atalhos
  components/        TitleBar, TabBar, Sidebar, WebviewHost, modais
  state/             hook de contas e configurações
```

### Por que `<webview>` e não Puppeteer/Playwright

O pedido original citava Puppeteer/Playwright para o WhatsApp Web. Na prática
eles abrem um **Chromium separado** do app: o usuário veria duas janelas, as
sessões ficariam fora do controle do Electron e o WhatsApp Web tende a detectar
o navegador automatizado.

A `<webview>` do Electron com `partition="persist:<id>"` resolve o mesmo
problema de forma nativa:

- isolamento total de cookies, `localStorage` e IndexedDB por conta;
- persistência automática em `%APPDATA%/AllChat/Partitions/<id>`;
- proxy, User-Agent e permissões configuráveis por partição;
- automação continua possível via `executeJavaScript` na webview — é assim que o
  app detecta a tela de QR e o estado de login.

---

## Funcionalidades

### Abas
- Nome, cor e ícone customizáveis por conta.
- Reordenação por **drag-and-drop**; a ordem é persistida.
- Badge de não lidas lido do título da página (`(3) WhatsApp`).
- Indicador de estado: carregando, aguardando QR, conectado, erro.
- Botão do meio do mouse fecha a aba.

### Sessões
Cada conta vive numa partição própria. Dá para manter vários números de WhatsApp
logados ao mesmo tempo, algo impossível num navegador comum. O botão de lixeira
na barra da conta limpa a sessão e força um novo QR.

### Telegram
Dois modos:

| Modo | Uso | Como funciona |
| --- | --- | --- |
| **Conta pessoal (Web)** | suas conversas | Telegram Web numa webview, igual ao WhatsApp |
| **Bot (token)** | atendimento/automação | Bot API com long polling no processo main |

O modo Bot traz um cliente próprio: lista de conversas, feed em tempo real e
caixa de resposta. A Bot API **não** dá acesso às conversas de uma conta
pessoal — para isso use o modo Web.

### Armazenamento
`%APPDATA%/AllChat/accounts.json`, criptografado pelo `electron-store`. A chave
é aleatória e fica em `allchat.key`, protegida pelo **DPAPI do Windows** via
`safeStorage` — só a sua conta de usuário consegue lê-la, copiar o arquivo para
outra máquina não decifra nada. Tokens de bot entram nesse mesmo arquivo.

### Proxy por conta
Opcional, no modal de criação. Aceita `http://`, `https://` e `socks5://`, com
ou sem credenciais embutidas (`http://user:senha@host:8080`) — as credenciais
são extraídas e respondidas no evento `login`, já que o Chromium não aceita
usuário e senha dentro das regras de proxy.

### Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl` + `1`…`9` | Ir para a conta N |
| `Ctrl` + `Tab` / `Ctrl` + `Shift` + `Tab` | Próxima / anterior |
| `Ctrl` + `T` | Nova conexão |
| `Esc` | Fechar o modal |

### Bandeja e notificações

Fechar a janela minimiza para a bandeja (configurável). O menu do tray lista as
contas e pula direto para elas.

**Quem notifica é o site, não o app.** O WhatsApp e o Telegram Web já emitem
notificações nativas com remetente e prévia da mensagem — muito melhores que um
genérico "3 mensagens não lidas". O app não duplica isso; ele **governa** quem
pode notificar, através da permissão `notifications` de cada partição:

| Ação | Efeito |
| --- | --- |
| Silenciar a aba (botão direito) | `Notification.permission` vira `denied` só naquela conta, e o áudio é cortado |
| Desligar "Notificações do Windows" | `denied` em todas as contas |
| Ambos ligados | `granted` — o site notifica normalmente |

A política é consultada a cada chamada do handler de permissão, então a mudança
vale **na hora**, sem recarregar a aba.

O modo Bot do Telegram é a exceção: não tem página própria, então quem dispara a
notificação é o app.

**Para os toasts realmente aparecerem, o app precisa estar instalado.** O
Windows só renderiza notificação de um app cujo `AppUserModelID` tenha um atalho
correspondente no Menu Iniciar — criado pelo instalador NSIS. Rodando por
`npm run dev` ou pela build solta em `win-unpacked`, o Windows recebe a
notificação e a descarta em silêncio.

Se as notificações do WhatsApp não aparecerem mesmo com tudo ligado, confira
também as **configurações do próprio WhatsApp Web** (Configurações →
Notificações): o interruptor de lá é independente do app.

### Auto-update
Desligado por padrão. Para ligar, descomente o bloco `publish` em
`electron-builder.yml`, aponte para onde os arquivos serão hospedados e publique
`latest.yml` junto dos instaladores. Sem provider configurado o updater nem
inicializa, para não poluir o log.

---

## Segurança

- `contextIsolation: true` e `nodeIntegration: false` na janela e em toda webview.
- `will-attach-webview` remove qualquer `preload` que a página tente injetar.
- Links externos abrem no navegador padrão; nada abre janela nova dentro do app.
- CSP no shell do app (as webviews têm as próprias políticas dos sites).
- Permissões liberadas apenas para o necessário: notificações, mídia (áudio e
  vídeo para chamadas), clipboard e fullscreen.
- Cada conta roda numa `ErrorBoundary`: uma falha isolada não derruba o app.

---

## Limitações conhecidas

- O contador de não lidas vem do título da página. Se o WhatsApp mudar o formato
  do título, o badge para de funcionar (o resto segue normal).
- O modo Bot do Telegram só enxerga conversas com o próprio bot. Acesso completo
  a uma conta pessoal exigiria MTProto/TDLib.
- O WhatsApp Web segue o tema do sistema; o tema escuro se ajusta nas
  configurações do próprio WhatsApp, não no AllChat.
- Build assinado não está configurado — o SmartScreen vai avisar na primeira
  execução do instalador. Para resolver, adicione um certificado de code signing
  na chave `win.certificateFile` do `electron-builder.yml`.
