import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

@Entity("account_coupons")
export class AccountCouponEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column({ name: "subject_id" })
  subjectId!: string;

  @Column({ default: "" })
  title!: string;

  @Column({ type: "int", default: 0 })
  amount!: number;

  @Column({ default: "available" })
  status!: string;

  @Column({ name: "expire_at", default: "" })
  expireAt!: string;

  @Column({ default: "" })
  note!: string;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
