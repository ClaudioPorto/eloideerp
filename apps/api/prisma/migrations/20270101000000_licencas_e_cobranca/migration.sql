-- O PostgreSQL só deixa usar um valor novo de enum depois da transação que o cria; aqui ele só é criado.
ALTER TYPE "audit_action" ADD VALUE 'LICENSE_CHANGED';
ALTER TYPE "audit_action" ADD VALUE 'LICENSE_ENDED';

CREATE TYPE "subscription_status" AS ENUM ('INCOMPLETE', 'INCOMPLETE_EXPIRED', 'TRIALING', 'ACTIVE', 'PAST_DUE', 'UNPAID', 'PAUSED', 'CANCELED');

CREATE TYPE "billing_interval" AS ENUM ('MONTH', 'YEAR');

-- Quem administra o EloideERP. Fora de `public` porque não pertence a um cliente. A API só lê: a
-- permissão nasce do comando `pnpm admin:grant`, com outro papel.
CREATE TABLE "operation"."platform_admin" (
  "user_id" UUID NOT NULL,
  "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "platform_admin_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "operation"."platform_admin" ADD CONSTRAINT "platform_admin_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

GRANT SELECT ON "operation"."platform_admin" TO eloide_app;

-- O que o EloideERP vende. Fora de `public` porque é igual para todos os clientes.
CREATE TABLE "operation"."plan" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "capabilities" "capability"[] NOT NULL,
  "price" DECIMAL(10,2) NOT NULL,
  "interval" "billing_interval" NOT NULL,
  "stripe_product_id" TEXT NOT NULL,
  "stripe_price_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archived_at" TIMESTAMPTZ(3),

  CONSTRAINT "plan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "plan_price_positive" CHECK ("price" > 0)
);

CREATE UNIQUE INDEX "plan_stripe_product_id_key" ON "operation"."plan"("stripe_product_id");

-- Os recursos e a frequência de um plano não mudam depois de vendidos.
GRANT SELECT, INSERT, UPDATE ("name", "price", "stripe_price_id", "archived_at") ON "operation"."plan" TO eloide_app;

-- Quanto tempo quem cadastra uma empresa usa sem pagar. Uma linha só. Nulo não tem prazo. Vale para os
-- cadastros novos: quem já usa não muda.
CREATE TABLE "operation"."trial_offer" (
  "id" SMALLINT NOT NULL,
  "days" INTEGER,

  CONSTRAINT "trial_offer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "trial_offer_single" CHECK ("id" = 1),
  CONSTRAINT "trial_offer_days" CHECK ("days" BETWEEN 1 AND 365)
);

-- Campanha de lançamento, definida por Claudio em 31/12/2026.
INSERT INTO "operation"."trial_offer" ("id", "days") VALUES (1, 90);

GRANT SELECT, UPDATE ("days") ON "operation"."trial_offer" TO eloide_app;

-- O cliente no Stripe. Existe desde a primeira vez que ele abre a tela de pagamento.
CREATE TABLE "billing_account" (
  "tenant_id" UUID NOT NULL,
  "stripe_customer_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "billing_account_pkey" PRIMARY KEY ("tenant_id")
);

-- Cópia da assinatura que está no Stripe, atualizada pelos avisos dele.
CREATE TABLE "subscription" (
  "tenant_id" UUID NOT NULL,
  "id" UUID NOT NULL,
  "stripe_subscription_id" TEXT NOT NULL,
  "plan_id" UUID NOT NULL,
  "status" "subscription_status" NOT NULL,
  "price" DECIMAL(10,2) NOT NULL,
  "interval" "billing_interval" NOT NULL,
  "current_period_end" TIMESTAMPTZ(3) NOT NULL,
  "cancel_at" TIMESTAMPTZ(3),
  "started_at" TIMESTAMPTZ(3) NOT NULL,
  "synced_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "subscription_pkey" PRIMARY KEY ("tenant_id","id")
);

CREATE UNIQUE INDEX "subscription_tenant_id_stripe_subscription_id_key" ON "subscription"("tenant_id", "stripe_subscription_id");

ALTER TABLE "billing_account" ADD CONSTRAINT "billing_account_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscription" ADD CONSTRAINT "subscription_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscription" ADD CONSTRAINT "subscription_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "operation"."plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Nulo no contrato definido por quem administra.
ALTER TABLE "contract" ADD COLUMN "subscription_id" UUID;

ALTER TABLE "contract" ADD CONSTRAINT "contract_tenant_id_subscription_id_fkey" FOREIGN KEY ("tenant_id", "subscription_id") REFERENCES "subscription"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "billing_account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "billing_account" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "billing_account"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());
GRANT SELECT, INSERT ON "billing_account" TO eloide_app;

ALTER TABLE "subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscription" FORCE ROW LEVEL SECURITY;
CREATE POLICY "tenant_isolation" ON "subscription"
  USING ("tenant_id" = current_tenant_id())
  WITH CHECK ("tenant_id" = current_tenant_id());
GRANT SELECT, INSERT, UPDATE ("plan_id", "status", "price", "interval", "current_period_end", "cancel_at", "synced_at") ON "subscription" TO eloide_app;

-- Quem administra lê, de todos os clientes, só o cadastro e a licença. Nenhuma outra tabela tem esta
-- política: lançamentos, notas, agenda e o resto continuam fechados também para ele (ADR-0009).
CREATE FUNCTION is_platform_admin() RETURNS boolean
  LANGUAGE sql STABLE PARALLEL SAFE
  AS $$ SELECT EXISTS (
    SELECT 1 FROM "operation"."platform_admin"
     WHERE "user_id" = nullif(current_setting('app.admin_id', true), '')::uuid
  ) $$;

CREATE POLICY "platform_admin_read" ON "tenant" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "membership" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "company" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "establishment" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "contract" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "tenant_entitlement" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "subscription" FOR SELECT USING ((SELECT is_platform_admin()));
CREATE POLICY "platform_admin_read" ON "deletion_request" FOR SELECT USING ((SELECT is_platform_admin()));

-- Único caminho para mudar a licença do cliente definido na transação. Roda como o dono das tabelas
-- porque a API não tem permissão de gravar nelas. Encerra o que vale agora e, se `resources` não for
-- nulo, começa outro contrato no mesmo instante. Nada é apagado.
CREATE FUNCTION set_license(resources "capability"[], last_day date, subscription uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
  AS $$
DECLARE
  tenant uuid := public.current_tenant_id();
  -- O último dia vale inteiro, no horário de Brasília.
  ends timestamptz(3) := (last_day + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo';
  started timestamptz(3);
  contract uuid;
BEGIN
  -- Uma mudança por vez para o mesmo cliente.
  PERFORM 1 FROM public.tenant t WHERE t.id = tenant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Nenhum cliente definido.'; END IF;

  -- O relógio é lido depois da espera acima: `now()` poderia ser anterior ao contrato que acabou de
  -- ser gravado. Dois contratos nunca começam no mesmo milissegundo.
  SELECT greatest(date_trunc('milliseconds', clock_timestamp()), max(e.valid_from) + interval '1 millisecond')
    INTO started FROM public.tenant_entitlement e WHERE e.tenant_id = tenant;
  IF ends <= started THEN RAISE EXCEPTION 'O último dia do contrato já passou.'; END IF;

  UPDATE public.contract c SET ended_at = started
   WHERE c.tenant_id = tenant AND c.ended_at IS NULL AND (c.valid_to IS NULL OR c.valid_to > started);
  UPDATE public.tenant_entitlement e SET valid_to = started
   WHERE e.tenant_id = tenant AND (e.valid_to IS NULL OR e.valid_to > started);
  IF resources IS NULL THEN RETURN NULL; END IF;

  contract := gen_random_uuid();
  INSERT INTO public.contract (tenant_id, id, valid_from, valid_to, subscription_id)
    VALUES (tenant, contract, started, ends, subscription);
  -- Sem o cadastro da empresa nada abre: ele entra em toda licença.
  INSERT INTO public.tenant_entitlement (tenant_id, id, capability, valid_from, valid_to, contract_id)
    SELECT DISTINCT ON (r) tenant, gen_random_uuid(), r, started, ends, contract
      FROM unnest(resources || 'COMPANY'::public.capability) AS r;
  INSERT INTO public.tenant_capability (tenant_id, capability)
    SELECT DISTINCT tenant, r FROM unnest(resources || 'COMPANY'::public.capability) AS r
    ON CONFLICT DO NOTHING;
  RETURN contract;
END
$$;

REVOKE EXECUTE ON FUNCTION set_license("capability"[], date, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_license("capability"[], date, uuid) TO eloide_app;
