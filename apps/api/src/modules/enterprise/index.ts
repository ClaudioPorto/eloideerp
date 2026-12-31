// Interface pública do módulo. Outros módulos só podem importar deste arquivo.
export { parseCnpj } from './companies/cnpj.ts';
export { type CompanyName, CompaniesService } from './companies/companies.service.ts';
export { EnterpriseModule } from './enterprise.module.ts';
export { currentProfile, ProfilesService } from './profiles/profiles.service.ts';
