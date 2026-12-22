# Régua de Preços

Motor de regras de preço para vários canais de venda: acha o menor preço que entrega a margem líquida pedida, mostra de onde veio cada centavo e o que muda no catálogo antes de publicar.

![Simulador: a régua com as faixas de comissão, a curva de margem e a cascata do custo ao lucro](docs/inicio.png)

A loja, os produtos, os canais, as taxas e as pessoas são fictícios. Não há integração com nenhum marketplace.

## O que faz

- **Simulador**: régua com as faixas de comissão, curva da margem em cada preço e cascata custo, frete, tarifa, comissão, imposto e lucro, na mesma escala. Arraste a régua para testar outro preço ou mexa nas taxas; o ajuste pode virar regra.
- **Regras** com prioridade e escopo (canal, categoria ou produto), que definem margem, comissão por faixa com tarifa fixa, frete, imposto e final do preço. O que uma regra não define vem das de baixo.
- **Aviso de regra encoberta**: aponta a regra que nunca decide nada e quem decide no lugar dela.
- **Impacto antes de gravar**: preço e margem, antes e depois, em todos os produtos e canais.
- **Histórico**: cada publicação é uma versão, com a diferença das regras e dos preços, e dá para voltar a qualquer uma.
- **Catálogo** com preço e margem por canal, cadastro de produto e exportação em CSV.

![Impacto de uma mudança de margem no catálogo](docs/impacto.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com dados de exemplo na primeira vez.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**O preço é resolvido por trecho.** A margem depende da comissão, a comissão depende da faixa e a faixa depende do preço. Iterar até estabilizar pode oscilar entre duas faixas para sempre. Em vez disso, `src/core/preco.ts` corta os preços nos pontos em que alguma taxa muda (limites de faixa e início do frete). Dentro de cada trecho a conta é linear e tem solução fechada; ela só vale se cair no próprio trecho, inclusive depois do arredondamento. Fica o menor preço que atinge o alvo, e daí saem três respostas: fecha; não há preço com a margem exata, e o começo da faixa seguinte rende mais; ou não há preço possível. Um teste compara o resultado com a busca exaustiva em 600 cenários sorteados.

**Inteiros em tudo.** Dinheiro é em centavos e percentual em pontos-base. A decisão de margem é feita sem arredondar parcelas. Na cascata, comissão e imposto são arredondados ao centavo e o lucro é o resto, então a soma sempre fecha com o preço. Por isso o lucro exibido pode diferir em um centavo do percentual exato.

**A regra vence por parâmetro, não por inteiro.** Uma regra que só define margem não precisa repetir a tabela de comissão do canal. O custo é ser menos óbvio quem decidiu o quê; por isso o simulador mostra a regra de origem de cada parâmetro. No empate de prioridade ganha o escopo mais específico e, depois, a regra mais antiga.

**A cobertura é conferida no catálogo atual.** Uma regra pode estar encoberta pela soma de várias, sem que nenhuma sozinha a cubra. Percorrer produto por canal pega esse caso. Em troca, o aviso vale para os produtos de hoje: um cadastro novo pode mudar a resposta.

**Versões só crescem.** Cada publicação grava o conjunto completo de regras e os preços resultantes. Voltar cria uma versão nova com o conteúdo antigo. Publicar exige o número da versão que se estava vendo, e quem chega atrasado recebe um conflito em vez de sobrescrever. Mudança de custo também gera versão, mas voltar uma versão restaura as regras, não os custos.

O que ele não resolve: comissão progressiva (cada faixa só sobre a sua parte), teto de comissão, frete por peso ou região e preço de concorrente. Não há login: o nome de quem publicou é informado na hora.

## Estrutura

```
src/core/     regras puras: escopo, preço, cobertura e impacto
src/server/   esquema, repositório, validação e rotas (Hono + SQLite)
src/web/      telas em React; o simulador usa o mesmo core da API
src/demo/     adaptador de banco para o navegador
tests/        regras e API
```

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
