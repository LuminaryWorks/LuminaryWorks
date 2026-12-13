import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

@Entity("account_messages")
export class AccountMessageEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column({ name: "subject_id" })
  subjectId!: string;

  @Column({ default: "system" })
  type!: string;

  @Column()
  title!: string;

  @Column({ type: "text", default: "" })
  content!: string;

  @Column({ default: false })
  read!: boolean;

  @Column({ type: "varchar", nullable: true })
  avatar!: string | null;

  @Column({ default: "" })
  time!: string;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
