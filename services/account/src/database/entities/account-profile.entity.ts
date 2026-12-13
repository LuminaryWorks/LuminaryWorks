import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("account_profiles")
export class AccountProfileEntity {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ name: "subject_id", unique: true })
  subjectId!: string;

  @Column({ default: "" })
  name!: string;

  @Column({ default: "" })
  email!: string;

  @Column({ default: "" })
  phone!: string;

  @Column({ type: "text", default: "" })
  bio!: string;

  @Column({ name: "avatar_url", type: "varchar", nullable: true })
  avatarUrl!: string | null;

  @Column({ default: "secret" })
  gender!: string;

  @Column({ type: "varchar", nullable: true })
  birthday!: string | null;

  @Column({ default: "" })
  location!: string;

  @Column({ default: "" })
  website!: string;

  @Column({ name: "join_date", default: "" })
  joinDate!: string;

  @Column({ name: "invite_code", default: "" })
  inviteCode!: string;

  @Column({ name: "notification_settings", type: "simple-json", nullable: true })
  notificationSettings!: Record<string, boolean> | null;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt!: Date;
}
