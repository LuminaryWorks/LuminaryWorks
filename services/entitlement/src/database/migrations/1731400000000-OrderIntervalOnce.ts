import type { MigrationInterface, QueryRunner } from "typeorm";

/** One-time orders (AI credit packs, courses) use billing_interval = once. */
export class OrderIntervalOnce1731400000000 implements MigrationInterface {
  name = "OrderIntervalOnce1731400000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "chk_orders_billing_interval"
    `);
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD CONSTRAINT "chk_orders_billing_interval"
        CHECK ("billing_interval" IS NULL OR "billing_interval" IN ('month', 'year', 'once'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "orders" SET "billing_interval" = NULL WHERE "billing_interval" = 'once'
    `);
    await queryRunner.query(`
      ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "chk_orders_billing_interval"
    `);
    await queryRunner.query(`
      ALTER TABLE "orders"
        ADD CONSTRAINT "chk_orders_billing_interval"
        CHECK ("billing_interval" IS NULL OR "billing_interval" IN ('month', 'year'))
    `);
  }
}
