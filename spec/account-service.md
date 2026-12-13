# LuminaryWorks Account Service

> 状态：v0.1（2026-12-12）。
> 实现：`services/account`。BlockyEdu 接入见 BlockyEdu `spec/account-center-spec.md`。

## 1. 职责

Account Service 保存**跨产品**的终端用户资料扩展、站内消息、关注与拉黑、邀请记录、通知偏好和演示优惠券。

它不负责：

- 密码、MFA、会话（Logto / IdP）
- 会员与订单（Entitlement / 产品 commerce BFF）
- AI 点数（AI Platform）
- 认证邮件投递（Notification Service）
- 课程、证书、实名与资质文件（产品私有）

`apps/account-center`（`:3060`）是平台自己的账户页。本服务是产品 BFF 调用的数据面，端口 `3070`，二者不是同一个进程。

## 2. 调用方式

浏览器只打产品 API。产品服务端用服务密钥代用户调用本服务。

| 头 | 含义 |
| --- | --- |
| `X-Service-Key` | 与 `ACCOUNT_SERVICE_KEY` 相同，长度至少 16 |
| `X-Act-As-Subject` | 用户主体。优先 IdP `sub`（`externalUserId`）。`sub` 与本地用户 id 不同时用 `sub`。否则用产品本地用户 id。权益里的 `local:{id}` 不写入账号 subject |

主体键在服务内原样保存。同一人在两个产品上都完成 IdP 登录后，`externalUserId` 相同，数据才真正合一。只做过本地演示登录、且两个产品本地 id 不同的账号，迁移后仍是两份，直到完成 IdP 映射。

未配置服务地址时，产品可以继续读自己的旧表。一旦配置了 `ACCOUNT_BASE_URL`，共享写入只走本服务，失败返回 503，不回落到本地表，避免两份数据分叉。

## 3. API

前缀 `/v1/account`。健康检查在根路径：`/health`、`/ready`、`/version`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/v1/account/profile` | 当前主体资料。没有记录时创建 |
| PUT | `/v1/account/profile` | 更新名称、电话、简介、性别、生日、地区、网站、头像 URL |
| GET | `/v1/account/messages` | `{ items, unread }` |
| POST | `/v1/account/messages/read-all` | 全部已读 |
| POST | `/v1/account/messages/:id/read` | 单条已读 |
| GET | `/v1/account/messages/:id/replies` | 回复列表 |
| POST | `/v1/account/messages/:id/replies` | `{ content, senderName? }` |
| GET | `/v1/account/social?type=` | `follow` 或 `block` |
| POST | `/v1/account/social` | 新增关注或拉黑 |
| DELETE | `/v1/account/social/:id` | 删除 |
| GET | `/v1/account/invite` | 邀请码、统计、记录 |
| GET | `/v1/account/notifications` | 通知偏好 |
| PUT | `/v1/account/notifications` | `{ settings }` |
| GET | `/v1/account/coupons` | 演示优惠券；不参与定价 |
| POST | `/internal/account/import` | 幂等导入。按来源 id upsert，不删除来源表 |

## 4. 数据

控制面共享 Postgres 上的独立库 `account`，角色 `account`。已有数据卷不会重跑 init，用 `deploy/compose/init/add-account-db.sh` 补建。

表：

- `account_profiles`：按 `subject_id` 唯一
- `account_messages`
- `account_message_replies`
- `account_social`
- `account_invites`
- `account_coupons`
- `account_import_runs`：导入批次，便于核对行数

## 5. 迁移（非破坏）

1. 源仍是产品库。BlockyEdu 教育端源表是 `edu_account_*`。
2. 导入脚本只读源库，写入本服务。同一来源 id 重复导入覆盖目标行。
3. 源表保留。回滚：产品去掉 `ACCOUNT_BASE_URL`，重新读源表。本服务库可以留着。
4. 确认两端读写都走本服务、抽查条数一致之后，源表才进入只读观察期。观察期内仍不删除。
5. 删除源表是另一次变更，需要单独批准。本规格不授权删除。

导入键：

- 资料、消息、社交、邀请、优惠券：保留源 `id` 与源 `userId` 作为初始 `subject_id`。
- 若源用户行有 `externalUserId`，导入脚本把该用户的行改写到 IdP subject。没有映射的行保持源 user id。

## 6. 本地

```bash
pnpm ent:up
node scripts/ensure-account-db.mjs
pnpm account:install
pnpm account:dev    # :3070
```

默认不随 BlockyEdu 或控制面 Compose 启动。需要时单独起本机进程。
