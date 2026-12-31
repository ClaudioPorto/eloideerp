# Dados pessoais

O que o EloideERP guarda, como o cliente obtém ou pede para apagar os dados e o que ainda depende de um advogado. Este documento não é parecer jurídico.

## O que é guardado

| Dado                                                                                                                                                                                                                | Onde                                                         | Por quanto tempo hoje                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------- |
| Nome e e-mail                                                                                                                                                                                                       | `identity.user`                                              | Sem prazo                                                        |
| Senha, só como hash                                                                                                                                                                                                 | `identity.account`                                           | Sem prazo                                                        |
| Sessões, com IP e navegador                                                                                                                                                                                         | `identity.session`                                           | A sessão vale 7 dias; a linha não tem rotina própria de limpeza  |
| Aparelhos que entram com biometria: nome, data e chave pública                                                                                                                                                      | `identity.passkey`                                           | Até a pessoa remover ou trocar a senha                           |
| Códigos de confirmação e de senha nova                                                                                                                                                                              | `identity.verification`                                      | Valem 1 hora                                                     |
| Contagem de tentativas de entrada                                                                                                                                                                                   | `identity.rate_limit`                                        | Limpa pela biblioteca de login                                   |
| Empresa, CNPJ, financeiro, obrigações, contratos e pedidos                                                                                                                                                          | Tabelas de negócio, por cliente                              | Sem prazo                                                        |
| Clientes, fornecedores e colaboradores do cliente: nome, CPF ou CNPJ, e-mail, telefone e, do colaborador, o que faz, o vínculo, a comissão e, se for terceiro, quanto quer ganhar, os gastos e as horas de trabalho | `person`, `customer`, `supplier` e `collaborator`            | Sem prazo; pode ser editado ou arquivado, não apagado            |
| Agenda e contratos: com quem, quando, local, quem atende, valor e observações                                                                                                                                       | `appointment` e `agreement`                                  | Sem prazo; pode ser editado, cancelado ou encerrado, não apagado |
| Comissões pagas a cada colaborador, com valor e quantidade de serviços                                                                                                                                              | `commission_payment`                                         | Sem prazo; pode ser desfeita, não apagada                        |
| Dono do MEI como colaborador: o dia em que recebe e o dinheiro reservado para 13º, férias e DAS. O nome, o CPF e o telefone ficam em `person`                                                                       | `owner_pay` e `reserve_movement`                             | Sem prazo; o cadastro pode ser editado                           |
| Notas de compra: número, chave de acesso (tem o CPF ou CNPJ de quem emitiu), itens e valores                                                                                                                        | `purchase_invoice` e `purchase_invoice_item`                 | Sem prazo; pode ser desfeita, não apagada                        |
| Extratos do banco importados: data, valor e descrição de cada movimento, que costuma ter o nome de quem pagou ou recebeu, e o saldo                                                                                 | `bank_statement` e `bank_statement_line`                     | Até a pessoa apagar o extrato                                    |
| Turnos e corridas de quem dirige: horários, km, valor, meta e lucro desejado, sem o trajeto                                                                                                                         | `driver_shift`, `driver_trip`, `driver_goal` e `profit_goal` | Sem prazo; pode ser cancelado ou desfeito, não apagado           |
| Cliente e assinatura no Stripe: identificadores, plano, valor, situação e datas, sem dados do cartão                                                                                                                | `billing_account` e `subscription`                           | Sem prazo                                                        |
| Quem administra o EloideERP                                                                                                                                                                                         | `operation.platform_admin`                                   | Até a permissão ser tirada                                       |
| Ações importantes: quem, o quê e quando, sem nome, valor ou texto                                                                                                                                                   | `audit_event`                                                | Sem prazo; a aplicação não apaga                                 |
| Erros do servidor: rota, resultado e quando, sem pessoa ou empresa                                                                                                                                                  | `operation.server_error`                                     | 30 dias                                                          |
| No celular de quem usa o app: nome, e-mail, números do mês, valores em aberto e nomes de clientes                                                                                                                   | Arquivo cifrado do app                                       | Até sair da conta ou desinstalar                                 |
| Cópia de tudo, menos sessões e códigos                                                                                                                                                                              | Pasta `backups/` de quem roda o banco                        | Até alguém apagar                                                |

No cadastro de uma empresa nova, o nome, o CPF e o telefone do dono ficam só no navegador ou no app da pessoa até ela salvar tudo ou escolher “Começar de novo”.

A digital e o rosto nunca chegam ao EloideERP: quem confere é o aparelho. No app, se a pessoa pedir, o e-mail e a senha ficam cifrados no próprio celular.

O CNPJ e a razão social de um MEI identificam uma pessoa. O cadastro de clientes, fornecedores e colaboradores guarda dados de pessoas que não usam o EloideERP; só o nome é obrigatório. As descrições de lançamentos e títulos e os itens e as observações de orçamentos, os agendamentos e os contratos são livres e também podem citar essas pessoas.

No cadastro de uma empresa nova, o que a pessoa preenche (CNPJ, nome, veículo, valores) fica só no navegador dela, junto do e-mail de quem preenche, ou no app, no arquivo cifrado do aparelho, até ela salvar na última etapa. É apagado ao salvar, ao sair da conta ou em “Começar de novo”.

O arquivo ou a foto de uma nota de compra é lido no navegador e não é enviado nem guardado: só vai para o banco o que a pessoa confirma.

O arquivo do extrato também é lido no navegador e não é enviado nem guardado. Os movimentos e o saldo vão para o banco de dados ao importar; o número da agência e o da conta, não.

No cadastro da empresa e quando o dono toca em “Buscar pelo CNPJ”, a API envia só o CNPJ à Minha Receita (minhareceita.org), uma consulta pública dos dados abertos da Receita Federal. A resposta traz também sócios, endereço e telefone: a API lê só os códigos das atividades (CNAE), a razão social, o nome fantasia e a opção pelo MEI, com a data, e descarta o resto. O nome e a data só preenchem o formulário do cadastro, para a pessoa conferir, e a API tira o CPF que as razões sociais antigas de MEI trazem no fim. `CNPJ_LOOKUP_URL=off` desliga a consulta.

Quando o dono abre o pagamento de um plano, a API envia ao Stripe a razão social, o e-mail dele e o identificador do cliente. Os dados do cartão são digitados na página do Stripe e nunca passam pelo EloideERP. O teste grátis não envia nada.

Quem administra o EloideERP vê, de cada cliente, a empresa, o CNPJ, o nome e o e-mail do dono, a licença, a assinatura e o pedido de exclusão. O banco não deixa ver por ali o que o cliente registra.

Os logs da API não têm nome, e-mail, documento, valor nem IP. Vercel (site e API), Supabase (banco), Resend (e-mail) e Stripe (cobrança) operam dados em nome do EloideERP.

## O que o cliente pode fazer

- **Baixar uma cópia:** Conta > Seus dados. Qualquer pessoa conectada recebe os dados da própria conta; o dono recebe também os da empresa. Vale sem contrato e sem empresa. O arquivo é JSON, com uma explicação em português para cada tabela; os nomes dos campos são os do banco. Senha e tokens nunca entram.
- **Pedir a exclusão:** na mesma tela, só o dono. O pedido fica em `deletion_request`, e nada é apagado por ele. O cliente continua usando o sistema e pode desistir.

`pnpm deletion:list` mostra a quem opera o sistema os pedidos em aberto; com `--hospedado`, os do ambiente hospedado. Ninguém é avisado quando chega um pedido: a lista precisa ser consultada.

Quem tem assinatura aberta precisa que ela seja cancelada no Stripe antes da exclusão, ou continua sendo cobrado.

**Ainda não existe a exclusão em si.** Ela depende das respostas abaixo, porque não pode ser desfeita.

## O que a lei diz

Consultado em 24 e 25/12/2026.

| Regra                                                                                                                                         | Fonte                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A pessoa pode pedir acesso aos dados, portabilidade e, conforme o caso, eliminação                                                            | [LGPD, art. 18](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)                                              |
| O acesso é imediato, em formato simplificado, ou em até 15 dias, em declaração completa                                                       | [LGPD, art. 19](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)                                              |
| Terminado o uso, os dados são eliminados, salvo, entre outros casos, para cumprir obrigação legal ou regulatória                              | [LGPD, arts. 15 e 16](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)                                        |
| Agente de pequeno porte pode ter prazos em dobro e responder em formato simplificado em até 15 dias, com exceções                             | [Resolução CD/ANPD 2/2022, arts. 3º, 14 e 15](https://www.normasbrasil.com.br/norma/resolucao-2-2022_426801.html) (cópia não oficial) |
| Pessoa jurídica que oferece aplicação de internet, de forma profissional e com fins econômicos, guarda os registros de acesso por 6 meses     | [Marco Civil, art. 15](https://www.legjur.com/legislacao/art/lei_00129652014-15) (cópia não oficial)                                  |
| Optante do Simples Nacional guarda os documentos que fundamentaram os impostos até o fim da decadência e da prescrição; o prazo não é em anos | [LC 123/2006, art. 26, II](https://juridico.ai/leis/simples-nacional/art-26/) (cópia não oficial)                                     |

O dever do último item é da empresa do cliente, e não claramente do EloideERP. Por isso, a tela pede que ele baixe a cópia antes.

## Perguntas para o advogado

1. Que dados o EloideERP deve ou pode manter depois de um pedido de exclusão, por quanto tempo e com que base?
2. Os lançamentos do cliente podem ser apagados logo, se o dever de guardar documentos fiscais é dele?
3. Em que prazo o pedido precisa ser respondido e concluído? O EloideERP se enquadra como agente de pequeno porte?
4. Os registros de acesso do Marco Civil são exigidos já na fase de testes? Hoje o IP fica só na sessão, sem garantia de seis meses.
5. O registro de auditoria pode ficar, sem identificar a pessoa? Por quanto tempo?
6. O que fazer com os backups que ainda contêm os dados apagados?
7. A cópia em JSON, com nomes de campos em inglês, atende ao direito de acesso, ou é preciso um formato para leitura?
8. O cliente cadastra outras pessoas, com CPF, e-mail e telefone, e as cita nos lançamentos. Qual é o papel de cada um (controlador e operador)? O que fazer quando uma delas pede para ser apagada?
9. Que texto a política de privacidade e os termos de uso precisam ter? Quem é o encarregado, ou qual é o canal de contato?

## Limites conhecidos

- Quem tem conta, mas não cadastrou empresa, baixa os dados e ainda não consegue pedir a exclusão pela tela.
- Não há aviso por e-mail do pedido, nem para o cliente nem para quem opera.
