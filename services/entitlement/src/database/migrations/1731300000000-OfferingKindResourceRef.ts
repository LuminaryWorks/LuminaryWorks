import type { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Course / pack offerings: kind + resource_ref, nullable plan_code, interval=once.
 * Spec: edu-membership-monetization C2 / C4.
 */
export class OfferingKindResourceRef1731300000000 implements MigrationInterface {
  name = "OfferingKindResourceRef1731300000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "offerings"
        ADD COLUMN IF NOT EXISTS "kind" varchar(32) NOT NULL DEFAULT 'subscription'
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings"
        ADD COLUMN IF NOT EXISTS "resource_ref" varchar(128)
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings"
        ALTER COLUMN "plan_code" DROP NOT NULL
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_offerings_kind'
        ) THEN
          ALTER TABLE "offerings"
            ADD CONSTRAINT "chk_offerings_kind"
            CHECK ("kind" IN ('subscription', 'course', 'ai_credit_pack', 'voice_pack'));
        END IF;
      END $$;
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_offerings_kind"
        ON "offerings" ("kind")
    `);
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_offerings_resource_ref"
        ON "offerings" ("resource_ref")
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings" DROP CONSTRAINT IF EXISTS "chk_offerings_interval"
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings"
        ADD CONSTRAINT "chk_offerings_interval"
        CHECK ("billing_interval" IN ('month', 'year', 'once'))
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings" DROP CONSTRAINT IF EXISTS "chk_offerings_plan_code"
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings"
        ADD CONSTRAINT "chk_offerings_plan_code"
        CHECK (
          "plan_code" IS NULL
          OR "plan_code" IN ('pro', 'ultra')
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_offerings_resource_ref"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_offerings_kind"`);
    await queryRunner.query(`
      ALTER TABLE "offerings" DROP CONSTRAINT IF EXISTS "chk_offerings_kind"
    `);
    await queryRunner.query(`
      UPDATE "offerings" SET "plan_code" = 'pro' WHERE "plan_code" IS NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "offerings" ALTER COLUMN "plan_code" SET NOT NULL
    `);
    await queryRunner.query(`ALTER TABLE "offerings" DROP COLUMN IF EXISTS "resource_ref"`);
    await queryRunner.query(`ALTER TABLE "offerings" DROP COLUMN IF EXISTS "kind"`);
  }
}
