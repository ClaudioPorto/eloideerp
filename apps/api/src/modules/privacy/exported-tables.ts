/**
 * Tabelas de negócio que entram na cópia dos dados do cliente, com a explicação que vai no
 * arquivo. Um teste compara a lista com o banco: uma tabela nova o faz falhar até entrar aqui.
 */
export const EXPORTED_TABLES = {
  tenant: 'Seu cadastro no EloideERP.',
  membership: 'Pessoas com acesso à sua empresa e o papel de cada uma.',
  tenant_capability: 'Recursos ligados.',
  contract: 'Contratos, atual e anteriores.',
  tenant_entitlement: 'Recursos a que o contrato dá direito.',
  organization: 'Grupo a que a empresa pertence.',
  company: 'Empresa.',
  establishment: 'Estabelecimentos da empresa, com CNPJ e nome fantasia.',
  company_profile: 'Enquadramento e regime da empresa em cada período.',
  financial_account: 'Contas: caixa, bancos e outras.',
  financial_category: 'Categorias de receita e de despesa.',
  credit_card: 'Seus cartões de crédito, só com o nome e os dias de fechamento e vencimento.',
  card_invoice_payment: 'Pagamentos de faturas do cartão.',
  contact: 'Seus clientes e fornecedores, com documento e contato.',
  financial_entry: 'Receitas recebidas e despesas pagas.',
  financial_entry_reversal: 'Lançamentos estornados, com o motivo.',
  financial_edit: 'O que cada registro tinha antes de você trocar conta, categoria ou cliente.',
  recurring_title: 'Contas fixas, que se repetem todo mês.',
  financial_title: 'Valores a pagar e a receber.',
  financial_title_cancellation: 'Valores a pagar e a receber cancelados, com o motivo.',
  financial_transfer: 'Transferências entre as suas contas.',
  financial_transfer_reversal: 'Transferências estornadas, com o motivo.',
  quote: 'Orçamentos feitos para os seus clientes.',
  quote_item: 'O que cada orçamento oferece, com quantidade e preço.',
  revenue_classification: 'Atividade de cada categoria na receita bruta do MEI.',
  mei_obligation_record: 'DAS e declarações que você informou ter pago ou entregue.',
  deletion_request: 'Pedidos de exclusão dos dados.',
  audit_event: 'Registro das ações importantes: quem fez, o quê e quando.',
} as const;
