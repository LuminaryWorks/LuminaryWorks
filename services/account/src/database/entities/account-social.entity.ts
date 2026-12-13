import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

@Entity("account_social")
export class AccountSocialEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column({ name: "subject_id" })
  subjectId!: string;

  @Column()
  type!: string;

  @Column({ name: "target_id", default: "" })
  targetId!: string;

  @Column({ name: "target_name" })
  targetName!: string;

  @Column({ name: "target_title", default: "" })
  targetTitle!: string;

  @Column({ name: "course_count", type: "int", default: 0 })
  courseCount!: number;

  @Column({ name: "student_count", type: "int", default: 0 })
  studentCount!: number;

  @Column({ type: "varchar", nullable: true })
  reason!: string | null;

  @Column({ name: "blocked_at", default: "" })
  blockedAt!: string;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
