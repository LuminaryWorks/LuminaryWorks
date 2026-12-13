import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from "typeorm";

@Entity("account_import_runs")
export class AccountImportRunEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column()
  source!: string;

  @Column({ type: "simple-json" })
  counts!: Record<string, number>;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
