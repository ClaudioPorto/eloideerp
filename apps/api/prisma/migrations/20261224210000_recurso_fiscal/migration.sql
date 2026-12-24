-- Um valor novo de enum só pode ser usado depois de confirmado; por isso, fica em migração própria.
ALTER TYPE "capability" ADD VALUE 'FISCAL';

ALTER TYPE "audit_action" ADD VALUE 'REVENUE_CATEGORY_CLASSIFIED';
