# Backlog

## Sprint 3 — SaaS e mobile

| Ordem | ID     | Entrega                                                  | Depende de                 | Estado                                         |
| ----- | ------ | -------------------------------------------------------- | -------------------------- | ---------------------------------------------- |
| 1     | OPS-01 | Logs estruturados, sem dados pessoais                    | F0-07                      | Concluído                                      |
| 2     | OPS-02 | Ambiente de homologação com API, banco e e-mail          | ADR-0007                   | No ar; falta a prova 3 da ADR-0007             |
| 3     | OPS-03 | Backup e restauração ensaiados                           | OPS-02                     | Ensaiado localmente; falta repetir no Supabase |
| 4     | SAA-01 | Planos e contratos que concedem os direitos de acesso    | F0-07                      | Concluído                                      |
| 5     | SEG-01 | Limite de tentativas de entrada também por conta         | F0-04                      | Concluído                                      |
| 6     | WEB-01 | Design do site e do sistema conforme as imagens          | F0-09                      | Concluído                                      |
| 7     | MOB-01 | App Flutter: entrar, resumo e lançamento rápido          | OPS-02                     | Concluído                                      |
| 8     | LGP-01 | Exportação, exclusão e retenção de dados                 | Revisão jurídica           | Cópia e pedido concluídos; falta apagar        |
| 9     | COB-01 | Cobrança dos planos                                      | SAA-01, preço e fornecedor | Aguarda decisão de Claudio                     |
| 10    | OPS-04 | Abertura da produção                                     | Todos os anteriores        | Alertas e retorno concluídos; falta abrir      |
| 11    | MOB-02 | App: valores em aberto e obrigações do MEI               | MOB-01                     | Concluído                                      |
| 12    | FIN-07 | Transferência entre contas, no site e no app             | FIN-04, MOB-02             | Concluído                                      |
| 13    | FIN-08 | Parcelas mensais de uma venda ou compra                  | FIN-07                     | Concluído                                      |
| 14    | FIN-09 | Juros, multa e desconto no pagamento                     | FIN-08                     | Concluído                                      |
| 15    | MOB-03 | Página do site para baixar o app de testes               | MOB-01, WEB-01             | Concluído                                      |
| 16    | COM-01 | Clientes e fornecedores, no site e no app                | FIN-08, MOB-02             | Concluído                                      |
| 17    | FIN-10 | Cliente ou fornecedor e parcelas nos lançamentos         | COM-01, FIN-08             | Concluído                                      |
| 18    | FIN-11 | Entradas e saídas por caixa, banco e cartão              | FIN-10                     | Concluído                                      |
| 19    | SEG-02 | Lembrar a senha e entrar com biometria, no site e no app | F0-04, MOB-02              | Concluído                                      |
| 20    | MOB-04 | App sem internet, com envio automático                   | MOB-02, FIN-11             | Concluído                                      |
| 21    | FIN-12 | Contas que se repetem todo mês                           | FIN-11, MOB-04             | Concluído                                      |
| 22    | FIN-13 | Cadastrar no formulário e editar um registro             | FIN-12                     | Concluído                                      |
| 23    | COM-02 | Orçamentos que viram venda                               | COM-01                     | Concluído                                      |
| 24    | COM-03 | Produtos e serviços para escolher no orçamento           | COM-02                     | Concluído                                      |
| 25    | COM-04 | Estoque, ficha técnica e ordens de compra                | COM-03                     | Concluído                                      |
| 26    | WEB-05 | Listas do site em tabela, com busca e páginas            | WEB-01, COM-04             | Concluído                                      |
| 27    | EST-01 | Busca geral, avisos e previsão de estoque                | WEB-05                     | Concluído                                      |
| 28    | CUS-01 | Veículos, custo e lucro por km                           | EST-01                     | Concluído                                      |
| 29    | CUS-02 | Seguro, IPVA e desvalorização no custo por km            | CUS-01                     | Concluído                                      |
| 30    | COM-05 | Completar o cadastro logo depois de salvar               | COM-04                     | Concluído                                      |
| 31    | WEB-06 | Telas do site no padrão das imagens de referência        | WEB-05                     | Concluído                                      |
| 32    | FIN-14 | Subcategorias, com total da categoria pai e detalhe      | FIN-13                     | Concluído                                      |
| 33    | CUS-03 | Vários combustíveis, contas extras e custo pelo cadastro | CUS-02                     | Concluído                                      |
| 34    | AGE-01 | Agenda de visitas e atendimentos                         | COM-01, WEB-06             | Concluído                                      |
| 35    | CTR-01 | Contratos e garantias, com aviso antes de vencer         | COM-01, WEB-06             | Concluído                                      |
| 36    | FIN-15 | Importar notas de compra por XML, PDF ou foto            | COM-04, FIN-13             | Concluído                                      |
| 37    | WEB-07 | Painéis com indicadores, gráficos e análise              | WEB-06, FIN-15             | Concluído                                      |
| 38    | COM-06 | Comparar fornecedores por preço e qualidade              | COM-04, FIN-15             | Concluído                                      |
| 39    | MOT-01 | App do motorista: turnos, corridas e meta do dia         | CUS-03, MOB-04             | Etapa 2 em revisão                             |

A ordem põe primeiro o que não depende de fornecedor. A COB-01 pode ficar para depois da abertura, se o início for sem cobrança; isso também é decisão de Claudio.

### Critérios de aceitação

- **OPS-01:** cada requisição gera uma linha em JSON com identificador, método, modelo da rota, resultado e duração; nomes, e-mails, documentos, valores e segredos nunca aparecem.
- **OPS-02:** cadastro, entrada e isolamento entre clientes funcionam no ambiente hospedado, só com dados fictícios; os cinco pontos da [ADR-0007](adr/0007-hospedagem.md) são provados.
- **OPS-03:** um banco é restaurado em outro lugar, com saldos, papéis e RLS conferidos; o tempo e a perda máxima de dados são medidos.
- **SAA-01:** o contrato define os recursos e o prazo de cada cliente; sem direito, a API nega; nenhum preço ou plano é publicado antes de Claudio definir.
- **SEG-01:** muitas tentativas na mesma conta são freadas mesmo vindas de IPs diferentes, sem revelar se o e-mail existe.
- **WEB-01:** site, entrada e sistema seguem as imagens de referência em terracota e ardósia, nas três larguras, com contraste AA; o que as imagens mostram e o sistema ainda não tem (planos, preços, teste grátis, outros módulos, busca e avisos) fica de fora.
- **MOB-01:** o app usa a mesma API e as mesmas permissões; funciona só com internet. O uso sem internet veio na MOB-04.
- **MOB-02:** o app registra valores a pagar e a receber, pagamentos totais ou parciais e obrigações cumpridas, com as mesmas regras da web; repetir o envio após uma falha não duplica nada; fica claro que o app não emite guia, não paga e não declara.
- **MOB-03:** o app é baixado pelo site, sem login; cada versão nova instala por cima da anterior; a página diz com clareza se há arquivo para baixar, mostra a versão e a data e só fala do que o app já faz.
- **MOB-04:** pedido de Claudio em 25/12/2026; sem internet, o app abre com os últimos dados, diz de quando eles são e aceita todos os registros; quando a internet volta, envia sozinho, sem duplicar; o que a API não aceita aparece com o motivo, e nada some sem aviso. Conflitos e limites na [ADR-0008](adr/0008-app-sem-internet.md). Fica de fora: enviar com o app fechado.
- **FIN-07:** a transferência muda o saldo das duas contas e não o total; não entra em receita, despesa, resultado nem receita bruta; correção é por estorno; repetir o pedido não duplica.
- **FIN-08:** a soma das parcelas é sempre o valor inteiro; a venda conta inteira no mês em que aconteceu; cada parcela é paga, estornada ou cancelada sozinha, e todas podem ser canceladas juntas se nenhuma tiver pagamento; repetir o pedido não duplica.
- **FIN-09:** o caixa registra o que foi pago de fato; os juros e a multa não abatem o valor em aberto, e o desconto abate; os três contam no resultado do mês do pagamento; o estorno desfaz tudo junto; na receita bruta do MEI, o desconto não reduz e os juros recebidos entram só a partir de 2027.
- **COM-01:** uma lista só, porque a mesma pessoa pode comprar e vender; só o nome é obrigatório, e CPF e CNPJ são conferidos; nome e documento não se repetem entre os ativos; nada é apagado, só arquivado; escolher o cadastro em um valor a pagar ou a receber é opcional, e a lista mostra quanto está em aberto com cada um.
- **FIN-10:** pedido de Claudio em 25/12/2026; o lançamento aceita cliente ou fornecedor, e a baixa de um título mostra o do título. O formulário foi substituído pelo da FIN-11.
- **FIN-11:** pedido de Claudio em 25/12/2026, para simplificar; um formulário só, no site e no app, pergunta de onde sai ou onde entra o dinheiro: caixa, banco, cartão de crédito ou ainda não pago; a compra no cartão conta no resultado na data dela e só muda o saldo quando a fatura é paga; a fatura junta as compras do cartão com o mesmo vencimento e é paga inteira, uma única vez, como uma saída só; o estorno reabre a fatura toda; do cartão, guardam-se só o nome e os dias. Ficam de fora: pagamento parcial e juros do rotativo (registre como despesa).
- **FIN-12:** escolha de Claudio em 26/12/2026; no formulário único, “Repete todo mês” vale para o que ainda não foi pago ou recebido e para o cartão; cada mês aparece sozinho 30 dias antes, uma única vez, mesmo com o app sem internet; o valor muda num mês só ou dali em diante; parar de repetir cancela só os meses que ainda não chegaram e não têm pagamento; nada é pago sozinho. Mudar e parar são feitos no site. Ficam de fora: repetições que não são mensais e aviso por e-mail.
- **FIN-13:** pedido de Claudio em 26/12/2026; no site e no app, dá para cadastrar cliente ou fornecedor, caixa, banco, cartão e categoria sem sair do formulário nem perder o que foi digitado, e o que foi cadastrado já fica escolhido; a conta, a categoria e o cliente ou fornecedor de um registro podem ser trocados, também sem internet no app; o banco guarda os valores anteriores, e a edição fica na auditoria; em um valor parcelado, vale para todas as parcelas e pagamentos; na fatura paga, a conta vale para a fatura toda. O valor e as datas continuam só com estorno ou cancelamento. Em uma conta fixa, a edição vale só para aquele mês.
- **FIN-14:** pedido de Claudio em 28/12/2026. Uma categoria pode ter uma categoria pai do mesmo tipo, em quantos níveis a pessoa quiser, como Troca de óleo dentro de Manutenção. O resultado mostra o total da categoria pai com tudo o que está dentro dela e, ao abrir, cada subcategoria e o que foi registrado direto na pai; o detalhe sempre fecha com o total. O painel mostra só as principais, e filtrar uma lista por uma categoria traz também as subcategorias. Dá para criar já dentro de outra, também no formulário de entradas e saídas e no app sem internet; mudar de lugar vale também para os meses passados e fica na auditoria. Uma categoria não fica dentro dela mesma, e uma ativa não fica dentro de uma arquivada: antes de arquivar a pai, arquivam-se ou mudam-se as subcategorias. O nome continua sem se repetir entre as ativas do mesmo tipo. Na receita bruta do MEI, cada subcategoria de receita é classificada sozinha, sem herdar da pai. No app, mudar a categoria pai e ver o resultado por categoria ficam no site.
- **COM-02:** o orçamento tem cliente, até 50 itens com quantidade e preço, desconto, validade e observações; cada linha é arredondada sozinha (ADR-0006), e o número é sequencial por empresa, sem repetir em pedidos simultâneos; só muda enquanto está aberto; imprime, salva em PDF pelo navegador ou envia em texto pelo aplicativo que a pessoa escolher; quando o cliente aprova, a venda entra no Financeiro na mesma transação e uma única vez, já recebida ou a receber, também parcelada; recusado pode ser reaberto, e qualquer um pode ser copiado; validade vencida avisa, mas não impede a aprovação. Uma venda não se desfaz no orçamento: o valor é estornado ou cancelado no Financeiro, e o orçamento continua aprovado. No app, montar, editar, enviar em texto, aprovar e recusar funcionam também sem internet; imprimir, reabrir e ver os já respondidos ficam no site. Ficam de fora: estoque, nota fiscal e aprovação pelo próprio cliente em um link.
- **COM-03:** pedido de Claudio em 26/12/2026; no site e no app, cada produto ou serviço tem nome, tipo e preço, que pode ficar em branco quando muda a cada venda; no orçamento, escolher da lista preenche o nome e o preço, que ainda podem ser trocados, e o que foi digitado pode ser cadastrado ali mesmo; o orçamento copia os dados, então mudar o cadastro não muda os que já existem; o nome não se repete entre os ativos; nada é apagado, só arquivado; no app, cadastrar, mudar e arquivar funcionam também sem internet, e reativar fica no site. Ficam de fora: controle de estoque, custo, unidade de medida, código e foto.
- **COM-04:** pedido de Claudio em 26/12/2026, em etapas. **Etapa 1, no site:** o cadastro ganha unidade (unidade, quilo, litro ou metro), aviso de estoque baixo e o tipo “ingrediente ou material”, que não aparece nos orçamentos; a ficha técnica diz quanto a receita faz e o que ela leva, e um ingrediente pode ter a própria receita, sem que um produto entre nele mesmo; o estoque é a soma de movimentos que não se apagam (chegou, saiu, contagem, produção e venda); produzir gasta os ingredientes e soma o pronto, e pode ser desfeito; a venda baixa primeiro o que está pronto e, no que faltar, os ingredientes pela receita, na mesma transação; falta de estoque avisa antes de produzir e de vender, no cadastro e no início, mas nunca bloqueia; o que nunca teve quantidade informada, como a água, não é controlado. Estornar a venda no Financeiro não devolve o estoque: registra-se uma entrada. **Etapa 2, no site:** cada item pode ter um fornecedor principal; o sistema monta sozinho um pedido por fornecedor com o que falta, acabou ou chegou ao aviso, já descontando o que está a caminho, e o início avisa; a quantidade sugerida cobre a falta e deixa o dobro do aviso, e pode ser mudada; da falta em um orçamento ou em uma produção também se vai direto à compra; nada é enviado ao fornecedor sem a pessoa; quando a compra chega, a quantidade que veio entra no estoque e, se a pessoa quiser, o valor entra no Financeiro (caixa, banco, cartão ou a pagar), tudo junto e uma única vez; um pedido feito não muda, só é cancelado. Ficam de fora: preço por item, custo do produto e aviso por e-mail. **Etapa 3, no app, também sem internet:** cadastro completo, ficha técnica, estoque, produção, pedidos de compra, chegada e os mesmos avisos, com as mesmas contas da API; o que mexe no estoque é enviado na ordem em que foi feito; o histórico, desfazer uma produção, imprimir e ver os pedidos encerrados ficam no site. **Etapa 4, pedido de Claudio em 26/12/2026:** um insumo pode ter vários fornecedores, cada um com a sua embalagem, preço, prazo, mínimos e frete; o pedido sai na embalagem do fornecedor e entra no estoque na unidade do cadastro; a sugestão sobe até fechar as embalagens e o mínimo, mostra o total previsto com o frete e avisa quando não chega ao pedido mínimo. O que conta em unidades sai inteiro, pelo total da produção ou da venda (duas receitas de 150 ml gastam uma lata de 300 ml); o que conta em quilos sai só no que a receita usa, e ml vira quilo pelo peso que a pessoa informar ou, sem ele, 1 litro vale 1 kg. No app, o mesmo, também sem internet; mudar o pedido mínimo e o frete de um fornecedor já cadastrado fica no site. **Etapa 5, correção de Claudio em 26/12/2026, no site e no app:** a unidade do cadastro (unidade, quilo, litro ou metro) manda em tudo; a compra na embalagem do fornecedor é convertida para ela; o estoque aparece sempre nela, com até três casas (a gasolina é comprada e gasta em litro), e só a receita usa g, ml e cm; a embalagem de um item em unidades traz sempre unidades inteiras, porque outro tamanho, como a caixa de 1,5 litro, é outro produto. **Etapa 6, pedido de Claudio em 26/12/2026, no site e no app:** existe só produto ou serviço, e cada um diz se é vendido; só o que é vendido aparece nos orçamentos. “Insumo” não se escolhe: é o que está na ficha técnica de outro, e pode ser vendido também. Um serviço também tem ficha técnica, com produtos e outros serviços; vendê-lo baixa os insumos do estoque, com os mesmos avisos, mas o serviço em si não tem estoque, produção nem fornecedor. O que era “ingrediente ou material” virou produto não vendido. **Etapa 7, pedido de Claudio em 26/12/2026, no site e no app:** produto e serviço podem ser cadastrados em 37 unidades, por grupo: contagem e embalagem, peso, volume, comprimento e distância (com o quilômetro, para viagens), área e tempo. Só se converte dentro da mesma grandeza, além do volume para peso; diária, semana, mês e ano não se convertem. O que se conta sai inteiro, menos a dúzia, o cento e o milheiro, que aceitam fração.
- **COM-05:** pedido de Claudio em 28/12/2026; no site e no app, o cadastro de produto ou serviço pode ser salvo como antes ou com “Salvar e completar”, que abre na hora a tela dele, para montar a ficha técnica e, em um produto, informar estoque e fornecedores; no app, também sem internet. No site, essa tela ganha “Editar cadastro”, que o app já tinha. O cadastro feito dentro de um orçamento ou de uma ficha técnica não oferece isso, para não perder o que foi digitado.
- **WEB-05:** pedido de Claudio em 26/12/2026, com uma imagem de referência e as cores atuais; só no site, porque o app continua com cartões. Toda lista tem busca (sem depender de acento), filtros, ordem, 10, 20 ou 50 itens por página e as ações em cada linha; em tela estreita, cada linha vira um cartão. As listas trazem até o limite de cada consulta da API, e a busca acontece no navegador. O menu ganha o grupo Cadastros, com Clientes e Fornecedores separados: é o mesmo cadastro, que diz se a pessoa é cliente, fornecedora ou os dois, e usar alguém no outro papel marca o papel sozinho. Arquivar, estornar e cancelar continuam guardando o histórico. Da imagem ficam de fora a seleção de várias linhas, a busca geral, os avisos e a ajuda no alto, o status “Bloqueado” e a categoria “MEI”, que o sistema não tem.
- **WEB-06:** pedido de Claudio em 28/12/2026, com 13 imagens de referência e as cores atuais; só no site. **Etapa 1:** o menu lateral pode ser recolhido, e a escolha fica no navegador; Ctrl + K leva à busca; o nome da pessoa abre um menu com Empresa, Conta e Sair; “A pagar e a receber” ganha cartões do que vence hoje e do que venceu e, ao lado, os próximos vencimentos, a soma por mês e uma dica; o orçamento é montado em partes, com o resumo e o total ao lado. Os componentes do padrão ficam em `apps/web/src/components`: `PageHeader`, `Toolbar`, `Stats`, `Columns`, `Panel`, `SummaryList`, `TotalBox`, `DateTile` e `Tip`; uma tela nova usa esses. **Etapa 2:** o painel e o resultado comparam o mês com o anterior; o resultado traz um demonstrativo com a parte de cada linha na receita; “Entradas e saídas” mostra ao lado as saídas por categoria; estoque, compras, orçamento, fiscal, empresa e conta usam os mesmos blocos. As categorias apareciam em barras; a rosca veio na WEB-07. Veículos, categorias e produtos seguem o padrão nas tarefas próprias deles. Nas imagens, os números e os módulos são ilustrativos: o que o sistema não tem não aparece.
- **EST-01:** pedido de Claudio em 26/12/2026, em etapas. **Etapa 1:** a busca geral do site acha telas, clientes, fornecedores, produtos, orçamentos, pedidos de compra, entradas, saídas e valores a pagar e a receber de qualquer mês, e abre a lista já filtrada; o sino, no site e no app, também sem internet, mostra (no site, em uma lista suspensa que rola sem passar da tela, com atalho para a página de avisos) o que falta, o que está acabando, as compras para aprovar, as compras que passaram do prazo de entrega e os cadastros para conferir. Os avisos são calculados na hora: somem quando a pessoa resolve, e não há aviso por e-mail nem no celular com o app fechado. **Etapa 2:** o estoque ideal e o prazo são calculados para cada produto, pelo consumo em vendas, produção e serviços, pela variação dele e pelo prazo de entrega; a tela prevê 7, 15 e 30 dias, diz o motivo em linguagem simples, avisa quando há pouco histórico e aceita ajuste à mão. A conta usa os últimos 90 dias, começa com saídas em três dias diferentes e fica em `apps/api/src/modules/commercial/products/forecast.ts`: repor ao chegar ao que sai até a entrega mais uma reserva pela variação, até cobrir também o intervalo entre as compras. **Etapa 3:** a previsão sugere compras, na embalagem e no mínimo do fornecedor, e produção do que tem ficha técnica, e os insumos dessa produção entram nas compras. Nada bloqueia a venda, e nenhum pedido vai ao fornecedor sem a pessoa.
- **CUS-01:** pedido de Claudio em 26/12/2026. Cada veículo tem nome, placa, km, combustível, km por litro e o que se gasta com a quilometragem (óleo, pneus e outros), com valor, quantidade e duração em km. **Custo por km:** valor × quantidade ÷ duração, somado ao combustível, que é o último preço pago por litro ÷ km por litro; com três abastecimentos ou mais, o consumo medido substitui o informado. Óleo de R$ 400,00 a cada 10.000 km custa R$ 0,04 por km, e cada pneu de R$ 400,00 que dura 50.000 km, R$ 0,008. O pagamento entra inteiro no Financeiro, na data dele; o custo por km serve só para o lucro. A viagem escolhe o veículo, com o principal já escolhido, e o orçamento mostra preço, custo e lucro no total e por km, só para a pessoa; ao virar venda, o custo do dia fica guardado. A hora da troca vem dos km, das viagens vendidas e dos rodados sem venda, avisa por veículo e leva o item às compras sugeridas se ele sai do estoque. Um veículo só é o principal, e o primeiro já nasce assim. Um produto pode ter custo sem ter estoque controlado: não há saldo, falta, previsão nem compra sugerida, e desligar não apaga os movimentos. Nada bloqueia a venda. As contas ficam em `apps/api/src/modules/commercial/vehicles/vehicle-costs.ts` e `products/costs.ts`. No app, também sem internet, dá para ver os veículos, abastecer, trocar, anotar km, escolher o veículo da viagem e desligar o controle de estoque; o km e as trocas mudam na hora, e o custo por km e o lucro, depois do envio. Cadastrar e mudar veículos e desfazer registros ficam no site.
- **CUS-02:** pedido de Claudio em 26/12/2026 ("Sim, inclua os custos"). Cada veículo pode ter o que custa por ano, rodando ou não: seguro, IPVA, licenciamento, outros e a desvalorização, que é a compra menos a venda esperada, dividida pelos anos de uso. **Custo fixo por km:** total do ano ÷ km por ano. A pessoa informa uma estimativa de km; com três meses anotados, vale o que o veículo rodou no último ano, até a última anotação. O custo de cada km passa a ser o variável (combustível e desgaste) mais o fixo, separados na tela do veículo, e o lucro da viagem usa o total. As vendas já feitas guardam o custo do dia. Nada disso vai ao Financeiro: o seguro e o IPVA pagos são registrados lá à parte, e a desvalorização não é um pagamento. O app mostra os custos; informar e mudar ficam no site. Fica de fora a tabela Fipe. O financiamento veio na CUS-03.
- **CUS-03:** pedido de Claudio em 28/12/2026; o veículo aceita vários combustíveis, cada um com o seu consumo e o seu preço; o custo por km usa o mais usado, e a comparação mostra o mais barato e a economia por km e por ano; cada abastecimento diz o combustível, e o consumo real só conta os km entre dois abastecimentos seguidos do mesmo; os custos do ano aceitam outras contas, por mês ou por ano, como financiamento e salário com encargos; o combustível e o que se gasta com os km podem usar o custo de um produto ou serviço do cadastro e mudam junto com ele; na troca, sai do estoque o que o item ou a ficha técnica dele pede; o que já foi vendido não muda. No app, dá para escolher o combustível ao abastecer e ver a comparação; cadastrar e mudar continuam no site. Ficam de fora: data de término do financiamento e lançamento automático dessas contas no Financeiro.
- **AGE-01:** pedido de Claudio em 28/12/2026, com a imagem “Agenda e Atendimento”; só no site. Cada agendamento diz o que vai ser feito, o dia, a hora de início e de término e, se a pessoa quiser, o cliente, o local, quem atende e observações. A semana aparece em um quadro de horários e, em tela estreita, em uma lista por dia. A situação é falta confirmar, confirmado, realizado, não compareceu ou cancelado; nada é apagado. Horários iguais aparecem lado a lado, sem bloqueio. O pedido de confirmação abre a conversa no WhatsApp com o texto pronto, e quem envia é a pessoa. O sino avisa do que falta confirmar e do que já passou sem situação. Ficam de fora a repetição, o lembrete automático ao cliente, a ligação com outras agendas e a coluna “Canal” da imagem.
- **CTR-01:** pedido de Claudio em 28/12/2026, com a imagem “Gestão de Contratos e Garantias”; só no site. Cada contrato, com um cliente ou fornecedor, tem número próprio, tipo, o que foi combinado, início e, se houver, término, garantia, valor (total ou por mês) e observações; também dá para guardar só uma garantia. O sistema avisa 30 dias antes do término, no sino e na tela, até a pessoa renovar ou encerrar; encerrar pode ser desfeito, e nada é apagado. O valor só informa: não cria nada no Financeiro. Ficam de fora o arquivo assinado, o texto do contrato, a assinatura eletrônica e a cobrança automática.
- **FIN-15:** pedido de Claudio em 28/12/2026. No site, a pessoa escolhe o XML, o PDF ou uma foto da nota do fornecedor, ou digita a nota, confere tudo e salva de uma vez. **Leitura:** acontece no aparelho, sem serviço pago e sem enviar o arquivo, que não é guardado; aceita NF-e, NFC-e e NFS-e (padrão nacional e modelo ABRASF); na foto, usa também o QR code. Foto e cópia digitalizada podem trocar letras, por isso nada é salvo sem conferência, e a conta que não fecha aparece marcada. **Cadastros:** o fornecedor é achado pelo CPF ou CNPJ e, sem ele no cadastro, pelo nome; cada item usa o produto escolhido na nota anterior do mesmo fornecedor ou o de mesmo nome, vira um cadastro novo ou só conta no valor. **Estoque:** soma na unidade do produto, com quantas vêm na embalagem, atualiza o preço do fornecedor e pode entregar um pedido de compra em aberto. **Financeiro:** a despesa tem o total da nota, paga na hora, no cartão ou em até 60 parcelas, com o vencimento e o valor de cada uma, já preenchidos pelas duplicatas. A mesma nota não entra duas vezes. Desfazer tira do estoque, cancela ou estorna a despesa e reabre o pedido; não vale se uma parcela já foi paga. Ficam de fora: buscar a nota na Secretaria da Fazenda, CT-e, guardar o arquivo e importar pelo app.
- **WEB-07:** pedido de Claudio em 28/12/2026: o layout ainda não seguia as imagens, e os painéis deviam ter informação analítica e gráficos, sobretudo em Vendas, Financeiro e Estoque. Só no site, com as cores atuais. **Dashboard:** receitas, despesas e resultado do mês comparados com o anterior, uso do limite do MEI, receitas e despesas em seis meses, despesas por categoria, últimas movimentações, saldo previsto em 30 dias e pendências; dá para trocar o mês. **Financeiro:** o resultado pode ser do mês ou do ano, com demonstrativo por categoria e evolução mensal ou acumulada; o fluxo mostra seis meses e onde está o dinheiro; “A pagar e a receber” traz o saldo previsto. **Vendas:** vendido, lucro, valor médio, vendas e custo por mês, resposta dos clientes, mais vendidos e quem mais comprou, só com as vendas feitas por orçamento. **Estoque:** valor em estoque pelo custo de hoje, situação dos produtos e movimentações do mês. A “Análise” são frases calculadas dos registros, sem inteligência artificial. A rosca tem no máximo cinco fatias, em uma ordem de cores que se distingue também para quem é daltônico, com nome, valor e porcentagem escritos; todo gráfico de meses tem a tabela dos valores. Ficam de fora, porque o sistema não guarda esses dados: meta do mês, custos variáveis separados e pagamentos por Pix, boleto ou cartão. A emissão de notas continua desativada.
- **COM-06:** pedido de Claudio em 28/12/2026; um produto tem vários fornecedores, cada um com o seu preço e uma nota de qualidade de 1 a 5; a comparação é por unidade do estoque, mostra o mais barato, o melhor e quanto um custa a mais que o outro; nas compras, a pessoa escolhe se pesa mais o preço ou a qualidade, e isso não muda o fornecedor principal; sem preço ou nota, o item fica com o principal. O frete não entra na comparação.
- **MOT-01:** pedido de Claudio em 29/12/2026: um app novo para quem dirige, com o O Motora como base, para quem já tem empresa no EloideERP. **Etapa 1 (API e banco, sem telas):** o turno abre e fecha com o km do painel, que também fica anotado no veículo; um veículo só faz um turno de cada vez, e os mesmos km não contam em dois. Cada corrida guarda o valor, os km e a hora, sem guardar o trajeto. Fechado o turno, os km fora das corridas aparecem como rodados sem passageiro e entram no custo, que fica guardado: mudar o custo do veículo depois não muda o lucro. A receita entra no Financeiro uma vez, com o total do turno, já recebida ou a receber; o custo por km serve só para o lucro. Para corrigir, reabre-se o turno, o que estorna a receita; nada é apagado. O mínimo do dia são as contas fixas de despesa divididas pelos dias de trabalho; a meta soma o que a pessoa quer ganhar. Os dois se comparam com o que sobra depois do combustível e do desgaste. Turno, corrida e fechamento podem ser repetidos sem duplicar. **Etapa 2 (app para Android):** o oMotora é um segundo aplicativo da mesma pasta, com a mesma conta, empresa e veículos, e instala ao lado do outro. Abre e fecha o turno, registra a corrida pelo km do painel, com o começo já preenchido, mostra o lucro na hora e compara o dia com o mínimo e a meta. Avisa quando o turno passa de 16 horas aberto. Desfaz corrida, reabre e cancela turno. Tudo funciona sem internet e sobe na ordem; uma corrida recusada segura o fechamento. O veículo, o consumo e as contas fixas são cadastrados no site. **Etapas seguintes:** 3) abastecimento, trocas, avisos de manutenção e escolha do combustível no app; 4) turnos e ganhos no site; 5) publicação. Fica de fora quem dirige só com CPF.
- **SEG-02:** pedido de Claudio em 25/12/2026; no site, a pessoa escolhe se quer ser lembrada e pode entrar com a digital, o rosto ou o PIN do aparelho, sem a senha; no app, a senha só é lembrada se ela marcar, e a mesma confirmação abre o app; nenhuma biometria chega ao servidor; trocar a senha remove os aparelhos do site; sem bloqueio de tela, nada é lembrado no app. Detalhes na [ADR-0005](adr/0005-autenticacao.md#senha-lembrada-e-biometria-seg-02-25122026).
- **LGP-01:** o cliente obtém seus dados e pede a exclusão; o que a lei manda guardar é explicado. A exclusão em si espera as respostas em [dados-pessoais.md](dados-pessoais.md).
- **COB-01:** o pagamento confirmado pelo fornecedor atualiza o contrato uma única vez, mesmo com avisos repetidos.
- **OPS-04:** alertas, plano de retorno a uma versão anterior e revisão contábil dos avisos fiscais concluídos. A lista do que falta está em [operacao.md](operacao.md#o-que-falta-para-abrir-a-produção).

### Decisões pendentes

- Hospedagem da produção: [ADR-0007](adr/0007-hospedagem.md).
- Planos: nomes, recursos e preços.
- Fornecedor de cobrança.
- Prazos de guarda e exclusão definitiva: [perguntas para o advogado](dados-pessoais.md#perguntas-para-o-advogado).

### Gate

- [x] Autorização contratual testada
- [ ] Recuperação de backup validada
- [ ] Fluxos móveis aceitos
- [ ] Requisitos de produção atendidos

## Sprint 2 — Fiscal MEI

| Ordem | ID     | Entrega                                                | Depende de    | Estado    |
| ----- | ------ | ------------------------------------------------------ | ------------- | --------- |
| 1     | FIS-01 | Receita bruta por período                              | FIN-05        | Concluído |
| 2     | FIS-02 | Limites do MEI com vigência e alertas                  | FIS-01, F0-06 | Concluído |
| 3     | FIS-03 | Obrigações e apoio à declaração anual, sem transmissão | FIS-01        | Concluído |

### Critérios de aceitação

- **FIS-01:** a receita bruta de cada mês e do ano segue a data da venda, separada do caixa e por atividade; receita sem classificação aparece como pendente, nunca some; mudar a classificação não altera os anos anteriores.
- **FIS-02:** limites ficam no banco, com vigência e fonte, proporcionais no ano de abertura; o alerta mostra a conta que fez; nada desenquadra a empresa automaticamente.
- **FIS-03:** cada obrigação tem prazo, vigência e fonte; o resumo anual serve só de apoio, e o sistema não emite guia nem transmite declaração.

### Fontes da receita bruta

Consultadas em 24/12/2026. Todas dependem de revisão contábil.

| Fonte                                                                                                                          | Vigência                                                                                                                                                                                                                                                                                | Uso aqui                                                                                           |
| ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [LC 123/2006, art. 3º, § 1º](https://planalto.gov.br/ccivil_03/leis/lcp/Lcp123.htm)                                            | Redação da LC 214/2025                                                                                                                                                                                                                                                                  | O que é receita bruta; vendas canceladas e descontos incondicionais ficam fora                     |
| [Resolução CGSN 140/2018, art. 2º](https://guiatributario.net/wp-content/uploads/2026/08/resolucao140.pdf) (cópia não oficial) | Até 31/12/2026                                                                                                                                                                                                                                                                          | Conta no faturamento, na entrega ou na prestação, o que vier primeiro; juros por atraso ficam fora |
| [Resolução CGSN 190/2026](https://www.normaslegais.com.br/legislacao/Resolucao-cgsn-190-2026.htm) (cópia não oficial)          | A partir de 01/01/2027, segundo o [material da Receita Federal](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/reforma-tributaria-do-consumo/curso/material-de-apoio/modulos-do-curso/rtc-cfc-18-modulo-temas-complementares-gustavo-salton-rotunno.pdf) | Conta na emissão do documento fiscal; juros e multas por atraso entram                             |

Interpretação nossa, a confirmar com um contador: o desconto dado no pagamento é condicional e, por isso, não reduz a receita bruta; a partir de 2027, os juros e a multa contam no mês em que são recebidos, na atividade da categoria da venda.

Pendente: ler a cláusula de vigência e as revogações das Resoluções CGSN 190, 195 e 196/2026 no Diário Oficial.

### Fontes dos limites do MEI

Consultadas em 24/12/2026. Os valores ficam na tabela `catalog.mei_revenue_limit`.

| Ano            | Limite anual  | Por mês, no ano de abertura | Fonte                                                                                   |
| -------------- | ------------- | --------------------------- | --------------------------------------------------------------------------------------- |
| 2018 a 2026    | R$ 81.000,00  | R$ 6.750,00                 | [LC 155/2016](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp155.htm)                |
| 2027           | R$ 110.000,00 | R$ 9.166,67                 | [LC 238/2026, art. 2º](https://www.planalto.gov.br/ccivil_03/Leis/LCP/Lcp238.htm)       |
| 2028 em diante | R$ 140.000,00 | R$ 11.666,67                | [LC 238/2026, arts. 1º e 10](https://www.planalto.gov.br/ccivil_03/Leis/LCP/Lcp238.htm) |

- Passar do limite em até 20% ou em mais de 20% muda a data de saída do MEI: [Perguntas e respostas do MEI](https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/PerguntaoMEI.pdf), 6.4 e 6.8. A pesquisa não achou mudança desses 20% para 2027; a confirmar com o contador.
- Transição de 2026: quem faturou até R$ 110.000,00 pode voltar ao MEI em 2027. A nota do Portal do Simples Nacional, de 18/12/2026, só foi lida por [fonte secundária](https://www.esimplesauditoria.com/reenquadramento-mei-2027).
- O aviso a partir de 80% é escolha do produto, e não regra fiscal.

### Fontes das obrigações

Consultadas em 24/12/2026. Os prazos ficam na tabela `catalog.mei_obligation_rule`, para períodos a partir de 2024.

| Obrigação  | Prazo                                                              | Fonte                                                                                                                            |
| ---------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| DAS        | Dia 20 do mês seguinte; sem expediente bancário, dia útil seguinte | [Manual do PGMEI](https://www8.receita.fazenda.gov.br/simplesnacional/arquivos/manual/manual_pgmei_2018.pdf)                     |
| DASN-Simei | Último dia de maio do ano seguinte, sem mudar no fim de semana     | [Perguntas e respostas do MEI](https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/PerguntaoMEI.pdf), 3.9 e 3.10 |

Os campos do resumo anual seguem o [manual da DASN-Simei](https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/manual_dasn-simei.pdf), seção 4.4.

### Limites conhecidos

- O transportador autônomo de cargas tem outro limite (R$ 251.600,00 por ano, LC 188/2021), que o sistema ainda não trata. A tela avisa.
- Os prazos não consideram feriados nem prorrogações, nem a declaração de baixa do CNPJ, que tem outro prazo.
- Obrigações de quem tem empregado, como o eSocial, não são acompanhadas.
- O sistema não sabe o que foi pago ou entregue fora dele: vale o que o usuário registra.
- O início da atividade é o começo do primeiro perfil da empresa, informado no cadastro.
- O sistema usa a data da venda informada no lançamento e não conhece notas fiscais. A partir de 2027, essa data precisa ser a da emissão do documento.
- Devolução de mercadoria, que se deduz no mês da devolução, ainda não tem registro próprio; o estorno anula no mês original.
- A receita não é separada entre com e sem documento fiscal; por isso, a tela não substitui o Relatório Mensal das Receitas Brutas.

### Gate

- [ ] Fontes e regras verificadas
- [ ] Revisão profissional feita onde é necessária
- [x] Vigências e limites testados

## Sprint 1 — Financeiro (concluída)

| Ordem | ID     | Entrega                                          | Depende de     | Estado    |
| ----- | ------ | ------------------------------------------------ | -------------- | --------- |
| 1     | FIN-01 | Contas e categorias, com arquivamento            | F0-07          | Concluído |
| 2     | FIN-02 | Receitas e despesas rastreáveis                  | FIN-01         | Concluído |
| 3     | FIN-03 | Títulos a pagar e a receber, com baixas          | FIN-02         | Concluído |
| 4     | FIN-04 | Fluxo de caixa                                   | FIN-02, FIN-03 | Concluído |
| 5     | FIN-05 | Resultado gerencial por competência              | FIN-02, FIN-03 | Concluído |
| 6     | FIN-06 | Painel com dados reais (numeração deste arquivo) | FIN-04, FIN-05 | Concluído |

### Critérios de aceitação

- **FIN-01:** nome não se repete entre ativos; arquivar não apaga e pode ser desfeito; saldo inicial é exato, tem data e não muda; toda mudança gera auditoria.
- **FIN-02:** todo lançamento tem conta, categoria e datas de competência e de pagamento separadas; correção é por estorno, sem apagar nem reescrever (desde a FIN-13, a conta, a categoria e o cliente podem ser trocados, com histórico); repetir o pedido não duplica; conta ou categoria arquivada não recebe lançamento novo.
- **FIN-03:** título é separado do lançamento; baixas parciais e totais não passam do valor em aberto nem contam em dobro, mesmo simultâneas; estorno da baixa reabre o título.
- **FIN-04:** saldo final = saldo inicial + entradas liquidadas − saídas liquidadas, por conta e período; títulos em aberto não entram; a baixa entra uma vez, pelo lançamento que ela cria.
- **FIN-05:** receitas menos despesas pela data de competência, por categoria; o título conta pelo valor inteiro e as baixas dele não contam de novo; não se confunde com o saldo de caixa nem com a receita bruta fiscal.
- **FIN-06:** o painel mostra só números calculados a partir dos lançamentos; sem dados, mostra o estado vazio.

### Gate

- [x] Saldos reconciliados em cenários automatizados
- [x] Precisão e idempotência validadas

## Sprint 0 — Fundação (concluída)

| Ordem | ID    | Entrega                                 | Depende de    | Estado                                       |
| ----- | ----- | --------------------------------------- | ------------- | -------------------------------------------- |
| 1     | F0-01 | Stack e ADRs                            | —             | Concluído                                    |
| 2     | F0-02 | Workspace, web, API e CI                | F0-01         | Concluído; CI aprovado no Linux e no Windows |
| 3     | F0-03 | PostgreSQL e migrações                  | F0-02         | Concluído; CI aprovado com PostgreSQL 18     |
| 4     | F0-04 | Identidade, tenant, membership e escopo | F0-03         | Concluído                                    |
| 5     | F0-05 | Cadastro atômico da empresa             | F0-04         | Concluído                                    |
| 6     | F0-06 | Perfil temporal e catálogo MEI          | F0-05         | Concluído                                    |
| 7     | F0-07 | Capacidades e autorização               | F0-04, F0-06  | Concluído                                    |
| 8     | F0-08 | Consolidação dos testes negativos       | F0-04 a F0-07 | Concluído                                    |
| 9     | F0-09 | Shell web e onboarding                  | F0-05, F0-07  | Concluído                                    |

### Critérios de aceitação

- **F0-04:** cadastro, entrada, saída e recuperação de senha funcionam; o escopo vem da sessão; `tenantId` enviado pelo cliente não concede acesso. Começa por uma prova do Better Auth com o NestJS (ADR-0005).
- **F0-05:** Tenant, Organization, Company e Establishment nascem na mesma transação; falha não deixa registros; repetição não duplica; CNPJ alfanumérico aceito.
- **F0-06:** o banco recusa vigências sobrepostas; natureza, enquadramento, porte e regime são campos separados; mudar de MEI para ME preserva o histórico.
- **F0-07:** rota sem permissão declarada é negada; permissão, capacidade e direito contratual são verificados separadamente; ações sensíveis geram auditoria.
- **F0-08:** IDOR, troca de escopo, referência cruzada, rollback e vigência cobertos por testes com o papel real do banco.
- **F0-09:** usuário novo chega ao painel vazio; sem rolagem horizontal em 360 px, tablet e desktop; teclado e contraste AA verificados. Símbolo do logotipo: "E" em ondas, a redesenhar em SVG.

### Gate

- [x] Executa localmente a partir de um clone limpo
- [x] Migrações recriam o banco do zero
- [x] Onboarding completo passa em teste ponta a ponta
- [x] Testes de isolamento passam no CI
- [x] ADRs, README e backlog refletem o estado real
