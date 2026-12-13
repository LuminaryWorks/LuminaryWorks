import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

@Entity("account_invites")
export class AccountInviteEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column({ name: "subject_id" })
  subjectId!: string;

  @Column()
  name!: string;

  @Column({ name: "join_date", default: "" })
  joinDate!: string;

  @Column({ type: "int", default: 0 })
  reward!: number;

  @Column({ default: "pending" })
  status!: string;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
