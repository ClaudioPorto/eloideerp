// Interface pública do módulo. Outros módulos só podem importar deste arquivo.
export { CategoriesService } from './categories/categories.service.ts';
export {
  ContactsService,
  type ContactSummary,
  type OwnerData,
  type RatePlanData,
  type SupplierData,
} from './contacts/contacts.service.ts';
export {
  newSupplierSchema,
  NewSupplierRequest,
  OwnerRequest,
  ownerSchema,
} from './contacts/contact.dto.ts';
export { monthSchema } from './entries/entry.dto.ts';
export { FinancialModule } from './financial.module.ts';
export { InstallmentProgress, startDateSchema } from './recurring/recurring-title.dto.ts';
export {
  type InstallmentPlan,
  isOver,
  progressOf,
  RecurringTitlesService,
  WITH_NEXT_UNPAID,
} from './recurring/recurring-titles.service.ts';
export { type CompanyTarget, registryUpdate } from './registry.ts';
export { ResultService } from './result/result.service.ts';
export {
  newPurchaseSchema,
  PurchaseRequest,
  scheduledPurchaseSchema,
  ScheduledPurchaseRequest,
} from './sales/purchase.dto.ts';
export { newSaleSchema, SaleRequest } from './sales/sale.dto.ts';
export { type NewPurchase, type NewSale, SalesService } from './sales/sales.service.ts';
