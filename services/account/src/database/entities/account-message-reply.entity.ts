import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

@Entity("account_message_replies")
export class AccountMessageReplyEntity {
  @PrimaryColumn("uuid")
  id!: string;

  @Column({ name: "message_id" })
  messageId!: string;

  @Column({ name: "subject_id" })
  subjectId!: string;

  @Column({ name: "sender_name", default: "" })
  senderName!: string;

  @Column({ type: "text", default: "" })
  content!: string;

  @Column({ name: "is_mine", default: false })
  isMine!: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt!: Date;
}
