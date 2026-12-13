# Account Service

跨产品账号数据面。产品服务用 `X-Service-Key` 和 `X-Act-As-Subject` 代用户调用。浏览器不直连本服务。

规格：[`spec/account-service.md`](../../spec/account-service.md)。

```bash
# MetaRepo 根目录
pnpm ent:up
node scripts/ensure-account-db.mjs

cd services/account
cp env.example .env
# ACCOUNT_DATABASE_URL 的密码与 control-plane.env 的 ACCOUNT_DB_PASSWORD 相同
pnpm install
pnpm start:dev
```

本机默认 `http://127.0.0.1:3070`。健康检查：`/health`、`/ready`。

导入教育端旧表（只复制，不删源表）：

```bash
node ../../BlockyEdu/scripts/import-edu-account.mjs
```

脚本路径按工作区并列目录解析，见规格迁移一节。
