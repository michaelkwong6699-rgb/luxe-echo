-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "qc_approved_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "refunded_amount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "shipments" ADD COLUMN     "items" JSONB;

-- AlterTable
ALTER TABLE "staff_users" ADD COLUMN     "two_factor_enabled_at" TIMESTAMPTZ(6),
ADD COLUMN     "two_factor_last_step" INTEGER;
