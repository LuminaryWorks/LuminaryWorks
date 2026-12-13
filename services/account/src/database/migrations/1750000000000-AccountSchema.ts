import type { MigrationInterface, QueryRunner } from "typeorm";

export class AccountSchema1750000000000 implements MigrationInterface {
  name = "AccountSchema1750000000000";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_profiles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        subject_id varchar(128) NOT NULL UNIQUE,
        name varchar(160) NOT NULL DEFAULT '',
        email varchar(320) NOT NULL DEFAULT '',
        phone varchar(64) NOT NULL DEFAULT '',
        bio text NOT NULL DEFAULT '',
        avatar_url varchar(1024),
        gender varchar(16) NOT NULL DEFAULT 'secret',
        birthday varchar(32),
        location varchar(160) NOT NULL DEFAULT '',
        website varchar(320) NOT NULL DEFAULT '',
        join_date varchar(32) NOT NULL DEFAULT '',
        invite_code varchar(32) NOT NULL DEFAULT '',
        notification_settings jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_messages (
        id uuid PRIMARY KEY,
        subject_id varchar(128) NOT NULL,
        type varchar(32) NOT NULL DEFAULT 'system',
        title varchar(320) NOT NULL,
        content text NOT NULL DEFAULT '',
        read boolean NOT NULL DEFAULT false,
        avatar varchar(1024),
        time varchar(64) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS account_messages_subject ON account_messages (subject_id, created_at DESC)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_message_replies (
        id uuid PRIMARY KEY,
        message_id uuid NOT NULL,
        subject_id varchar(128) NOT NULL,
        sender_name varchar(160) NOT NULL DEFAULT '',
        content text NOT NULL DEFAULT '',
        is_mine boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS account_message_replies_message ON account_message_replies (message_id, created_at)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_social (
        id uuid PRIMARY KEY,
        subject_id varchar(128) NOT NULL,
        type varchar(16) NOT NULL,
        target_id varchar(128) NOT NULL DEFAULT '',
        target_name varchar(160) NOT NULL,
        target_title varchar(320) NOT NULL DEFAULT '',
        course_count integer NOT NULL DEFAULT 0,
        student_count integer NOT NULL DEFAULT 0,
        reason varchar(320),
        blocked_at varchar(32) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS account_social_subject ON account_social (subject_id, type)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_invites (
        id uuid PRIMARY KEY,
        subject_id varchar(128) NOT NULL,
        name varchar(160) NOT NULL,
        join_date varchar(32) NOT NULL DEFAULT '',
        reward integer NOT NULL DEFAULT 0,
        status varchar(16) NOT NULL DEFAULT 'pending',
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS account_invites_subject ON account_invites (subject_id)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_coupons (
        id uuid PRIMARY KEY,
        subject_id varchar(128) NOT NULL,
        title varchar(160) NOT NULL DEFAULT '',
        amount integer NOT NULL DEFAULT 0,
        status varchar(16) NOT NULL DEFAULT 'available',
        expire_at varchar(32) NOT NULL DEFAULT '',
        note varchar(320) NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS account_coupons_subject ON account_coupons (subject_id)`,
    );
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS account_import_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        source varchar(64) NOT NULL,
        counts jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS account_import_runs`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_coupons`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_invites`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_social`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_message_replies`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_messages`);
    await queryRunner.query(`DROP TABLE IF EXISTS account_profiles`);
  }
}
