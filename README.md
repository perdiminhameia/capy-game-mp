# Capybara Springs

Um joguinho tranquilo para jogar junto, no celular ou no computador, usando o Wi-Fi de casa. Vocês são capivaras e
cuidam de uma fonte termal: colhem laranjas, fazem suco, atendem os clientes e juntam moedas para o lugar crescer.

## Antes de começar

O computador que vai rodar o jogo precisa do [Node.js](https://nodejs.org) (versão 20 ou mais nova). Só isso: o resto
já vem junto.

## Como iniciar

1. Baixe o jogo: `git clone https://github.com/perdiminhameia/capy-game-mp.git`, ou baixe o ZIP pelo botão **Code** desta
   página e descompacte.
2. Abra um terminal na pasta do jogo.
3. Rode:

   ```
   node server/server.js
   ```

4. Vai aparecer um endereço parecido com este:

   ```
   Abra no celular (mesmo Wi-Fi): http://192.168.1.23:8377/
   ```

Deixe o terminal aberto enquanto jogam. Para parar, aperte **Ctrl + C**.

## Como jogar no celular

1. Conecte o celular no **mesmo Wi-Fi** do computador.
2. Abra o navegador (Safari no iPhone, Chrome no Android) e digite o endereço que apareceu no terminal.
3. Escreva seu nome, escolha sua capivara e toque em **Jogar**.

**Não abriu?** Veja se o terminal continua aberto e se o celular está no mesmo Wi-Fi. Se o Windows perguntar, permita o
Node.js em redes privadas. Wi-Fi de visitantes costuma não funcionar: use a rede principal.

**Quer um ícone na tela inicial?** No iPhone, toque em Compartilhar e em **Adicionar à Tela de Início**. No Android, abra o
menu de três pontinhos e toque em **Adicionar à tela inicial**.

## Da fonte à praia

Numa sala que começa na Primavera, terminem a **Primavera** para abrir o **Verão**. Toquem na casinha e escolham uma opção em **Estações**. Toda a sala viaja
junta, mas qualquer pessoa pode tocar em **Agora não** para ficar. Cada lugar guarda as próprias moedas e melhorias.
Na praia, parem no coqueiro para pegar cocos, abram no balcão e sirvam água de coco a quem está na água. Para pegar ou
deixar alguma coisa numa árvore, num balcão ou numa barraca, é preciso parar.

Depois vêm o açaí (pegue a tigela e ponha as frutas), o queijo coalho do caminhão, o camarão do píer e as cadeiras com
guarda-sol, que precisa ser empurrado até a marca na areia. A onça ajuda a empurrar. No fim, o castelo de areia traz uma
festa com fogos ao pôr do sol e um chapéu de presente, como o Chapéu de praia da Primavera.

Terminando o Verão, vocês abrem o **Outono**, uma fazenda com suco de uva, pinhão e pizzas. Quando o sino tocar,
levem ingredientes ao carrinho e andem ao lado dele para preparar a pizza gigante. No fim, o forno-capivara traz uma
festa e o Chapéu de pizza.

## Conchinhas e roupas

Quem ajuda ganha **conchinhas** sempre que vocês abrem algo novo. Com elas dá para comprar chapéus, roupas e calçados no
guarda-roupa (o cabide, embaixo à esquerda). As roupas são só enfeite e ficam guardadas no aparelho de cada pessoa.

## Salas

- Quem cria uma sala escolhe onde começar: **Nível 1 · Primavera** (fácil), a fonte termal; **Nível 2 · Verão** (médio), a praia;
  ou **Nível 3 · Outono** (difícil), a fazenda. A lista de salas mostra em que estação cada uma está. Numa sala que começou
  na praia ou na fazenda, os lugares anteriores também ficam abertos.
- Dá para ter até 5 salas, com até 4 pessoas em cada uma. Cada sala tem suas moedas e seu progresso.
- Uma sala pode ser **aberta** ou ter um **código** de 4 números.
- Para convidar alguém, entre na sala, toque na casinha no alto da tela e em **Convidar pelo WhatsApp**. O link já leva o
  código, então quem recebe o link consegue entrar. Ele só funciona no mesmo Wi-Fi do computador do jogo.
- Só dá para apagar uma sala vazia. A Spring Principal não pode ser apagada.

## Onde fica o progresso

O jogo salva sozinho na pasta `data`. Para não perder nada, não apague essa pasta.

- Para atualizar o jogo, pare o servidor, rode `git pull` e inicie de novo. Se você usa o ZIP, copie a pasta `data` para a pasta
  nova.
- Para começar tudo do zero, pare o jogo e apague a pasta `data`. Isso apaga todas as salas.

## Para quem programa

JavaScript puro, sem etapa de build e sem pacotes para instalar.

- `shared/`: regras, mapa e preços, usados pelos dois lados
- `server/`: roda o jogo, as salas e o salvamento, e entrega a página
- `client/`: a página; `world.js` e `world/` desenham o jardim em 3D
- `docs/SPEC.md` (em inglês) explica como tudo se encaixa, e `AGENTS.md` traz as regras do projeto

`node scripts/balance.mjs 1` joga uma partida inteira com um jogador de treino. Os testes que só precisam do Node:
`node --test tests/server.test.js tests/rooms-server.test.js tests/sim.test.js tests/sim-balance.test.js tests/language.test.js`.
Os testes de navegador também precisam do Playwright em `.runtime/` (veja `scripts/pw.mjs`).

O jogo usa [three.js](https://threejs.org) para o 3D e [ws](https://github.com/websockets/ws) para a rede, ambos com licença MIT.
