# ADR-0009: Emissão de notas fiscais

- Status: **Aceita** por Claudio em 28/12/2026 para o caminho: direto no governo, NFS-e primeiro. A guarda do certificado continua como proposta
- Data: 2026-12-28

## Contexto

Claudio pediu a emissão de notas em 28/12/2026. O MEI emite três tipos, e cada um tem regras e sistemas próprios:

| Nota  | Para quê                              | Quem recebe            |
| ----- | ------------------------------------- | ---------------------- |
| NFS-e | Serviços                              | Sistema Nacional NFS-e |
| NFC-e | Produtos para o consumidor, no balcão | SEFAZ do estado        |
| NF-e  | Produtos para empresa ou com entrega  | SEFAZ do estado        |

Nas imagens de referência, uma NFC-e traz um serviço e cada item da NFS-e tem o próprio código. As regras não permitem: serviço vai na NFS-e, produto na NF-e ou na NFC-e, e a NFS-e nacional tem um código só por nota. Seguimos as regras.

## Caminhos

| Caminho                        | A favor                                                                 | Contra                                                                                                                               |
| ------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Direto no governo**          | Sem mensalidade por nota; o ambiente de testes é oficial                | Cada cliente precisa de certificado digital, e nós o guardamos; mudanças de leiaute são por nossa conta; NF-e e NFC-e são por estado |
| **Provedor pago**              | Uma API para os três tipos; o provedor acompanha as mudanças            | Custo mensal; os dados e o certificado do cliente passam por outra empresa                                                           |
| **Sem transmitir** (como está) | Sem certificado e sem custo; o emissor do governo aceita a conta gov.br | A pessoa copia os dados e volta para registrar a chave                                                                               |

**Decisão:** direto no governo, só a NFS-e primeiro. O sistema é um só para o país e é obrigatório para o MEI prestador de serviços. Depois, reavaliar um provedor para NF-e e NFC-e, que dependem da SEFAZ de cada estado e de dados que o cadastro não tem: NCM, CFOP, inscrição estadual e endereço.

## Certificado digital

O manual integrado 1.00.02 e o Anexo I 1.02 confirmam: a API exige certificado ICP-Brasil na conexão e na assinatura da DPS. A assinatura pode ser de (regra E0718): a própria empresa; a pessoa física dona do MEI, com e-CPF; ou outra pessoa ou empresa com **procuração eletrônica** ativa.

**Opção a avaliar:** cada cliente dá uma procuração ao EloideERP, e um certificado só assina por todos. Assim, não guardamos o certificado de ninguém. Falta confirmar qual procuração o sistema aceita e a responsabilidade jurídica.

Sem procuração, guardamos o certificado de cada cliente:

- O arquivo A1 e a senha dele permitem assinar em nome da empresa. São mais sensíveis que qualquer dado que o sistema guarda hoje.
- Ficam cifrados com uma chave que não está no banco, em um serviço de chaves, com uso só pela API e registro de cada uso.
- Nunca aparecem em log, na cópia de dados nem em resposta da API. O cliente pode apagar quando quiser, e o vencimento gera aviso.
- O A3, em cartão ou token, não serve para um servidor.
- O serviço de chaves e o custo dele são decididos antes de receber o primeiro certificado real.

## Ambientes de teste

O Sistema Nacional tem a produção restrita, e as SEFAZ têm a homologação. As notas de lá não têm valor fiscal. O desenvolvimento usa só esses ambientes; emitir a primeira nota real é decisão de Claudio.

## O que já existe (FIS-04)

A pessoa prepara a nota, confere o que falta, copia os dados para o emissor do governo e registra a chave de acesso. O sistema lê na chave o tipo, o CNPJ, o número e o mês. **Nada é enviado, consultado nem cancelado no governo**, e as telas dizem isso. A nota não muda o Financeiro nem a receita bruta.

## Estado da transmissão

Desativada por Claudio em 28/12/2026, com toda a emissão de notas: só volta quando ele pedir. Prontos, sem uso na tela, em `apps/api/src/modules/fiscal/nfse`: a montagem da DPS do MEI (leiaute 1.02) e a assinatura. Três exemplos passaram no esquema oficial 20261208, com chave fictícia. Falta:

- Decidir quem assina e onde fica o certificado.
- Guardar o município da empresa e o do serviço (código do IBGE), a série e a sequência das DPS.
- Endereço do cliente com CNPJ, obrigatório (regra E0235).
- Confirmar o grupo IBSCBS: o leiaute o pede ao Simples Nacional a partir de 2027, e a resolução 190 dispensa o MEI do destaque.
- Confirmar o algoritmo da assinatura: o manual 1.00.02 cita SHA-1, e usamos SHA-256.
- Enviar, consultar e cancelar no ambiente de testes, o que já exige um certificado ICP-Brasil.

## Fontes, lidas em 27 e 28/12/2026

- [Documentação técnica da NFS-e](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/producao-restrita): leiaute 1.02, esquemas XSD e NT 009. Oficial.
- Resolução CGSN 190/2026, arts. 106 a 106-B (cópia no LegisWeb): o MEI emite documento fiscal nas vendas e nos serviços; a NFS-e nacional é obrigatória e gratuita para serviços; para produtos, de preferência a Nota Fiscal Fácil. A cláusula de vigência não foi lida; fontes secundárias dizem 01/01/2027.
- Resolução CGSN 195/2026, art. 106-C (cópia, não oficial): a venda a consumidor pessoa física pode ter a DASN-Simei como documento fiscal. A resolução 196/2026 não foi lida.
- [Preços da Focus NFe](https://focusnfe.com.br/precos/): a partir de R$ 94,90 por mês com 1 CNPJ e 100 notas; R$ 572,00 por mês com CNPJs ilimitados e 4.000 notas. Um provedor só, como referência.
- [Manual integrado 1.00.02](https://www.gov.br/nfse/pt-br/biblioteca/documentacao-tecnica/leiaute-e-esquemas-antigos/manualintegradosnnfse_v1-00-02-producao.pdf/@@download/file), seção 6.1: certificado e assinatura. Oficial, mas antigo.

As regras precisam de revisão de contador antes do primeiro cliente.
