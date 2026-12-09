# LuminaryWorks 订阅与权益体系（Subscription & Entitlement）

> **状态**：Accepted · **决策日**：2024-04-28 · **修订**：2026-12-06（对象存储改本地目录 + 静态路径；取代 MinIO/AIStor 默认）
> **关联**：[identity-and-permissions.md](./identity-and-permissions.md) · [payment-platform.md](./payment-platform.md) · [decisions/2026-09-storage-doris-payment.md](./decisions/2026-09-storage-doris-payment.md) · [legal/README.md](./legal/README.md) · [migration-matrix.md](./migration-matrix.md) · [notification-service.md](./notification-service.md) · [ai-platform.md](./ai-platform.md) · [products/index.md](./products/index.md) · [composable-deployment.md](./composable-deployment.md)
> **草案来源**：`LuminaryWorks_Identity_Entitlement_Design.md`（设计输入）；`test.md` 中若干主张已被本规范**显式否决**（见 §0.2），不以 `test.md` 为权威。

## 0. 决策摘要（TL;DR）

| # | 决策 | 落地 |
|---|------|------|
| D-ENT-1 | **三层顺序固定**：Logto AuthN → 中央 Entitlement → 产品 Casbin 资源 AuthZ | 产品 Guard 串联；缺任一层不得放行付费能力 |
| D-ENT-2 | **商业权益不进 JWT / Logto `custom_data`** | Access Token 仅身份与产品准入；权益由 Entitlement API 查询 |
| D-ENT-3 | **统一身份 + 产品本地档案**：全局主键为 Logto `sub` | 各产品以 `externalUserId` / `logtoSub` 映射本地 profile、角色、资源 |
| D-ENT-4 | 权益主体：`USER` \| `ORGANIZATION` \| `DEPLOYMENT` | 个人订阅、企业合同 seat、私有化 License 分轨 |
| D-ENT-5 | Trial 由产品级 `trialPolicy` 控制：`standard_7d` 为**每用户每产品一次** 7 天，`disabled` 永不创建 | 企业合同、私有 License 与 DoerFlow **不创建** Trial |
| D-ENT-6 | 付费档：`trial` / `pro` / `ultra`；企业为合同套餐 + seat | Ultra ⊇ Pro；企业功能由合同 feature 集合定义 |
| D-ENT-7 | 私有化：**签名 License** 授予合同范围内 feature/quota；**绝不**用 Casbin「全局放行」绕过资源 ACL | License ≠ AuthZ bypass |
| D-ENT-8 | 联合会员 = Bundle/SKU 拆分为各产品独立 subscription/grant | Partner API 泛化，不硬编码合作方名称 |
| D-ENT-9 | 关键付费能力：Entitlement 不可确认时 **fail closed** | 短 TTL cache + 有限离线宽限（可配置） |
| D-ENT-10 | 迁移：`shadow_read` → 灰度 enforcement → 全量；可逆 feature flag | 旧字段保留至审计通过 |
| D-ENT-11 | 中央 Entitlement HTTP **冻结端口 `3040`**；产品 `ENTITLEMENT_BASE_URL` / Manifest `services.entitlement.url` 不得再指向历史 `7090` | `ENTITLEMENT_PORT` · Compose 服务名 `entitlement` |
| D-ENT-12 | **无永久 Free**：不存在 `planCode=free`；无有效权益仅登录、账单、公共演示 | UI 不得把「无套餐」写成 Free 会员 |
| D-ENT-13 | 对象存储 = 主机目录 `{DATA_DIR}/{bucket}/{key}` + 公开 URL `{PUBLIC_ENDPOINT}/{bucket}/{key}`；不默认跑 MinIO/AIStor；日后可迁公有云 S3（键不变）；私有化 **不得**再分发 AIStor 二进制 | [ADR](./decisions/2026-09-storage-doris-payment.md) §0 |
| D-ENT-14 | Doris 按需共享演示：FE+BE cgroup **合计** 25% 内存（24 GB → 6 GB），不停止其他服务；低于官方最低规格，仅 **Pilot** | `analytical.shared_demo` / `analytical.dedicated_service` |
| D-ENT-15 | 支付在中央编排：服务端定价、原始 body 验签、可配置 provider；内置能力 ≠ 运营启用 | [payment-platform.md](./payment-platform.md) |
| D-ENT-16 | 可信地理路由：CN hosted 默认已启用支付宝；海外展示已启用渠道；IP **不是**加密合规的充分证明 | CN 加密渠道：IP 或 billing country 任一为 CN 即拒绝 |
| D-ENT-17 | Trial 到期 **立即阻断**；产品数据 **异步永久删除**；保留身份 / 账单 / 审计 | T-3、T-1、`trial.purge`；见 [legal](./legal/README.md) |
| D-ENT-18 | 注册与首次激活 Trial 须显式接受版本化政策；未接受当前 Trial 政策不得 `ensure` | `policyVersion` + `acceptedAt` + ip / ua / `logtoSub` |
| D-ENT-19 | 目录可含六产品 `productCode`；`sellable` 与 `trialPolicy` 独立。VistaCast / SyncroBrain 会员与共享 AI 点数包可售，`trialPolicy` 保持 `disabled` | DoerFlow 保持 `trialPolicy=disabled` |

核心原则：**身份统一，权益中央，资源权限产品私有；商业能力与 ACL 永不混装进 Token。**

### 0.1 权威边界

| 文档 | 角色 |
|------|------|
| **本文** | 订阅 / 套餐 / 配额 / License / Partner / Trial 清理 / HTTP 权益契约的**唯一权威** |
| [payment-platform.md](./payment-platform.md) | 支付 adapter、订单状态、验签、市场路由、provider 矩阵 |
| [decisions/2026-09-storage-doris-payment.md](./decisions/2026-09-storage-doris-payment.md) | 存储（本地目录权威）/ Doris / 支付地域；§5 含历史 AIStor 表 |
| [legal/README.md](./legal/README.md) | 条款 / 隐私 / Trial 删除工程模板（非法律意见） |
| [identity-and-permissions.md](./identity-and-permissions.md) | AuthN（Logto）与**资源** AuthZ（Casbin）；不定义商业套餐 |
| 各产品 `spec/` | 产品 feature code 清单与本地 Guard 接线；不得另立平行会员事实源 |

### 0.2 对既有草案的显式纠正（相对 `test.md` 等）

下列主张**禁止**进入实现（即便出现在内部备忘录中）：

| 错误主张 | 正确做法 |
|----------|----------|
| 私有化通过 Casbin「宽泛模型 / Guard 放行」绕过鉴权 | License 只注入 **Entitlement 结果**；Casbin 继续做资源 ACL |
| SaaS 企业 / 普通用户从 JWT `entitlements` claim 判定商业能力 | 产品调用 Entitlement Service；JWT **不得**携带业务权益 |
| 将资产标签写入 Logto `custom_data` 并签发进 Access Token | Logto 只管身份、组织归属、产品准入；权益库在中央服务 |
| Casbin matcher：`r.sub.entitlements.contains(p.sub)` | Casbin 只匹配资源策略；商业 feature 由 Entitlement Guard 判定 |
| 企业 Pro 权限写入 Organization `custom_data` | Organization 订阅 / seat 记在 Entitlement；Logto Org 仅身份与成员关系 |
| 业务代码大量 `if (isPrivate)` 分支改计费 | `DEPLOYMENT` 主体 + License 解析；部署模式不替代权益引擎 |
| 永久 Free 档 / `planCode=free` 作为中央套餐 | 无套餐 = `none`：登录 + 账单 + 公共演示；适用产品走 7 天 Trial 或付费 |
| 默认依赖 MinIO/AIStor 进程；CDN 当作「已不占磁盘」 | 本地目录权威 + 静态 PUBLIC_ENDPOINT；CDN/静态入口不减少冷数据占用 |
| 把 AIStor 二进制打进私有化 pack 转售 | 默认不依赖 AIStor；若客户自备须自行接受许可证，pack 不得再分发二进制 |
| 客户端提交 `amountCents` 定价；IP 单独证明加密支付合规 | 服务端 catalog；加密渠道同时检查 IP 与 billing country |

---

## 1. 三层检查顺序

```text
Request
  → 1. Logto AuthN（JWKS 验签，解析 sub / org / app_access）
  → 2. Entitlement（plan · feature · quota · seat · license）
  → 3. Casbin 资源 AuthZ（dashboard / course / device / …）
  → 业务逻辑
```

```mermaid
flowchart LR
  Logto["Logto: Identity and SSO"] --> ProductSession["Product local session / profile"]
  ProductSession --> Entitlement["Entitlement: plan, quota, license"]
  Entitlement --> Casbin["Casbin: resource ACL"]
  Casbin --> ProductAPI["Product API"]
  Contract["Enterprise contract"] --> Entitlement
  Partner["Partner API"] --> Entitlement
  License["Signed private license"] --> Entitlement
```

| HTTP / 语义 | 典型原因 |
|-------------|----------|
| `401` | 未登录 / Token 无效 |
| `402` 或稳定业务码 `ENTITLEMENT_*`（见 §9） | 身份有效但无商业权益 / 配额不足 / Trial 过期 |
| `403` | 有身份与（若需要）权益，但 **Casbin** 拒绝资源操作 |
| `429` | 配额限流（可选，与 `ENTITLEMENT_QUOTA_EXCEEDED` 并存时优先业务码） |

**禁止**：用 `403` 同时表示「没付钱」和「没资源权限」而不区分错误码。前端升级页只响应 entitlement 错误族；资源无权限走既有 ACL UX。

---

## 2. 账户模型

### 2.1 统一 Luminary Account

- 全局身份主键：**Logto `sub`**（字符串，稳定、不复用）。
- 用户注册一次，可访问已准入的多个产品（`app_access` / Application 授权）。
- **会员事实不按产品库分表主写**：中央 `subscriptions` / `grants` 为权威；产品本地仅缓存只读投影（可选）。

### 2.2 产品本地 Profile

每个产品保留自己的用户表 / 角色 / 资源图：

| 字段（示意） | 说明 |
|--------------|------|
| `id` | 产品本地主键 |
| `externalUserId` / `logtoSub` | 等于 Logto `sub`，唯一索引 |
| 角色、偏好、业务外键 | 产品私有 |

首次认证成功时 **upsert** 本地 profile（与 [identity-and-permissions.md](./identity-and-permissions.md) / product-auth skill 一致）。  
**不得**用本地 `role === 'vip'` 推断会员档；会员档只来自 Entitlement。

### 2.3 组织映射

- Logto **Organization** = 身份侧租户（SSO、成员、JIT）。
- 产品侧 Space / Team / Org（如 DataLuminary Space）保留本地 ACL 与业务数据。
- 显式映射：`logtoOrgId` ↔ 产品 `organizationId` / `spaceId`。
- **Seat 与企业订阅**挂在 Entitlement 的 `ORGANIZATION` 主体上；Space ACL **不**写入 Logto 或权益表。

---

## 3. 主体、产品与套餐

### 3.1 Subject kinds

| `subjectKind` | 标识 | 典型用途 |
|---------------|------|----------|
| `USER` | `logtoSub` | ToC Trial / Pro / Ultra / 个人 Partner redemption |
| `ORGANIZATION` | `logtoOrgId`（或已映射的稳定 org key） | 企业合同、seat 池 |
| `DEPLOYMENT` | `deploymentId`（私有化实例） | 签名 License |

解析上下文：`subject + productCode + optional org/deployment + asOfTime`。

### 3.2 产品 code、可售卖与 Trial 政策

稳定 `productCode`（小写）：

| `productCode` | 产品 | `trialPolicy` | `sellable`（Hosted 默认） |
|---------------|------|---------------|---------------------------|
| `dataluminary` | DataLuminary | `standard_7d` | `true` |
| `blockyedu` | BlockyEdu | `standard_7d` | `true` |
| `vistaremote` | VistaRemote | `standard_7d` | `true` |
| `doerflow` | DoerFlow | `disabled` | `true`（仅 Pro / Ultra / Enterprise） |
| `vistacast` | VistaCast | `disabled` | `true`（Pro / Ultra + AI 点数包；无 Trial） |
| `syncrobrain` | SyncroBrain | `disabled` | `true`（Pro / Ultra + AI 点数包；无 Trial） |

`products.trial_policy`（API 为 `trialPolicy`）只允许 `standard_7d | disabled`。
`sellable` 控制 `POST /v1/orders` 与面向用户的价格方案；与 `trialPolicy` **独立**。不可售产品仍可出现在中央目录，供超管配置、AI 计量接线或后续开通，但：

- 不得发布面向用户的价格 / Checkout；
- 不得发放 Trial；
- 跨产品用量在就绪前仍走 DoerFlow `integration.*`（不因此把 VistaCast / SyncroBrain 标成已上线 SKU）。

DoerFlow 既有权威规范冻结为无 Trial；**本修订不改变**该政策。VistaCast / SyncroBrain 会员与共享 AI 点数包 `sellable=true`，`trialPolicy` 仍为 `disabled`：不发放 Trial。Cloud Bridge、stub CV，以及 SyncroBrain HA 与 DoerFlow commerce，仍不授予 ToC。

`products.status`（API 为 `status`）只允许 `active | suspended | retired`，默认 `active`。它与 `sellable`、`active` 布尔独立：

- `suspended`：拒绝该 `productCode` 的新订单、续费履约、Trial ensure 与新的合作伙伴兑换，稳定错误码 `PRODUCT_SUSPENDED`（HTTP 402）。已付费权益保留到当前 `endsAt`，不自动撤销。
- `retired`：同样拒绝新商业写入，错误码 `PRODUCT_RETIRED`。
- 公开 `GET /v1/catalog/offerings` 只返回 `status=active` 且 `sellable=true` 的 SKU。`GET /v1/catalog/plans` 仍返回该产品并带上 `status`，供控制台显示熔断状态。
- 权益解析不因 `suspended` 提前失效。需要立即切断时调用 force-revoke。

重新灌入种子目录不得把已熔断的 `status` 改回 `active`。

实现种子目录在代码工作包同步前可能仍只含四码；契约以本表为准，测试与种子滞后视为已知缺口（见 ADR 后果）。

### 3.3 Plan tiers

| `planCode` | 说明 |
|------------|------|
| `trial` | ToC 试用；固定 7×24 小时；每用户每产品至多一次；**不是**可售 SKU |
| `pro` | 个人 / 小团队付费档 |
| `ultra` | 更高付费档；feature/quota **⊇ Pro**（并集超集） |
| `enterprise` | 合同套餐；可带 seat、自定义 feature 集合；**跳过 Trial** |

**禁止**中央 `planCode=free` 或永久 Free 档。无有效 grant 时有效档标签为 `none`：可登录、看账单、用公共演示，不可使用付费 / Trial 能力。

VistaRemote 现有本地模型为 `free` / `pro` / `enterprise`（见 `vistaremote/shared/src/billing`）。迁移时：

- 本地 `free` + 有效 `trialEndsAt` → 中央 `trial`；无有效 Trial 且无付费 → 中央 `none`（**不要**映射成永久 Free 套餐）；
- 本地 `pro` → `pro`；
- 本地 `enterprise` → `enterprise`（合同或历史 perpetual 映射）；
- 中央新增 `ultra` 为跨产品统一更高档；VistaRemote Ultra feature 集合在迁移表中显式列出（默认可对齐现 Enterprise 能力子集 + 扩展项，以种子目录为准）。

### 3.4 Feature 与配额

- **Feature**：布尔或枚举能力，稳定 `featureCode`（建议 `domain.action`，如 `webrtc.sfu`、`dashboard.export`）。
- **Quota**：数值额度 + 周期（`lifetime` | `calendar_month` | `calendar_day` | `rolling_days` | `concurrent`）。
- **计量模式** `meteringMode`：`counter`（默认）或 `gauge`。API / 月度 / 语音等消耗走 `counter` + `consume`；资源个数与字节走 `gauge` + 资源 allocation/release（绝对量上报）。
- Plan 通过 `plan_features` 绑定：`effect = allow | deny`，`limitValue` 可空（布尔 feature 为空）。

**种子 feature 基线（迁移期，可扩展，不可静默改语义）**：

| 产品 | 示例 `featureCode`（非穷尽） | 来源 |
|------|------------------------------|------|
| VistaRemote | `webrtc.sfu`, `recording`, `ai.recording_summarize`, `ai.cloud_infer`, `recording.sfu_server`, `telemetry.enterprise`；建议对象配额 Trial 100 MiB / Pro 1 GiB / Ultra 5 GiB（Ultra 最长保留 30 天） | 现有 `ProductFeature`；超额存储包在独立大容量存储卷 / S3 上线前不可售 |
| BlockyEdu | `code.execute.pro`, `ai.copilot`, `ai.tutor`, `ai.voice`, `ai.voice.trial.seconds`, `ai.voice.monthly.seconds`, `ai.voice.purchased.seconds`, 班级/学员额度类 quota | `code_pro` / memberTier 迁移；口语分钟 ≠ 7 天 Trial |
| DataLuminary | `dashboard.export`, `ai.analysis`, `storage.bytes`, `dashboard.count`，`analytical.shared_demo`, `analytical.dedicated_service` 等 | 商业能力与容量门禁；共享 Doris 为 Pilot，专属 Doris 仅人工开通 |
| DoerFlow | `agent.publish`, `skill.register`, `task.publish`, `ai.strategy.run`, `settlement.merkle_batch`, `admin.ops.read`；`agent.limit`, `task.publish.monthly`, `api.request.monthly` 配额；跨产品 `integration.provider.register`, `integration.event.submit`, `integration.event.monthly`, `integration.api.monthly` | 托管平台能力 + 生态 integration 门禁。**Pro 不开放 provider/event 写**；Ultra 小额、Enterprise 高额。**协议费、Job 单价、Escrow、Gas 不进入 Entitlement。** `trialPolicy=disabled` 不变。VistaCast / SyncroBrain ToC 价格为保守 Pro / Ultra 月年价，外加共享点数阶梯；无 Trial |
| VistaCast / SyncroBrain | 会员 Pro / Ultra 与共享 AI 点数包 | **可售、无 Trial**；不得把 stub CV、HA 或 DoerFlow commerce 标成 ToC SKU |

### 3.5 DoerFlow 跨产品 integration（种子可增，语义冻结）

VistaCast server 与 SyncroBrain gateway 以 M2M 调用 DoerFlow API 时，除 Logto scopes 外还须通过中央 feature/quota（映射到现有 Pro / Ultra / Enterprise，不新增档位或价格）：

| `featureCode` | 类型 | 含义 |
|---------------|------|------|
| `integration.provider.register` | bool | 注册/更新跨产品 provider offering |
| `integration.event.submit` | bool | 提交 integration 事件（可能创建 Task） |
| `integration.event.monthly` | quota `calendar_month` | 每月 integration 事件条数 |
| `integration.api.monthly` | quota `calendar_month` | 每月 integration API 调用 |

| 档位 | provider/event 写 | `event.monthly` | `api.monthly` |
|------|-------------------|-----------------|---------------|
| Pro | **不开放**（计划省略这些 feature；禁止 `deny`，以免与 Ultra/Enterprise 并集时覆盖允许） | — | — |
| Ultra | 允许 | 10_000 | 100_000 |
| Enterprise | 允许 | 100_000 | 10_000_000 |

这些门禁 **不是** Job 单价、协议费、Escrow 锁仓或 Gas 代付。

---

## 4. Trial（ToC）

产品策略：

| `trialPolicy` | 合同 |
|---------------|------|
| `standard_7d` | 按下表执行一次性 7 天 Trial |
| `disabled` | `POST /v1/trials/ensure` 返回 `PRODUCT_TRIAL_DISABLED`；不得创建 redemption、subscription、grant 或 Trial outbox 事件；订单、Partner redemption、Admin/manual grant 均不得为该产品发放 `trial` |

DoerFlow 为无试用、付费优先产品，固定 `disabled`，目录只含 Pro / Ultra / Enterprise。客户端必须依据目录 `trialPolicy` 或快照 `trial.eligible=false` 隐藏 Trial CTA 与倒计时。VistaCast / SyncroBrain 同样不得展示 Trial CTA。

| 规则 | 值 |
|------|-----|
| 时长 | **7×24 小时**（从 `startsAt` 起算；服务端时钟权威；界面展示精确 `endsAt`） |
| 发放时机 | 用户**首次进入**某产品受控面（首次需鉴权的业务会话或显式 `POST /trials/ensure`） |
| 政策接受 | 该产品第一次激活 Trial 前必须显式接受当前版本《服务条款》《隐私政策》《Trial 与数据删除政策》；Entitlement 保存 `policyVersion` / `acceptedAt` / `ip` / `userAgent` / `logtoSub`。未接受 → 不得创建 Trial |
| 唯一性 | **once per (`logtoSub`, `productCode`)**；用 `trial_redemptions` 或等价唯一约束防重放 |
| 企业 / 私有 | `ORGANIZATION` 有效企业订阅或 `DEPLOYMENT` 有效 License 存在时：**不创建** Trial |
| `endsAt` 到达 | **立即**从解析中去掉 Trial grant；受控业务 API 返回 §9 `402`；仍可登录、看账户/账单、走升级 |
| 物理清理 | 异步投递签名 `trial.purge`；删除该 Trial 的产品私有资源、同步任务/检查点、Doris 表、对象目录文件与上传。**保留** Logto 身份、订单、支付、审计、Trial 兑换/用量。不可恢复 |
| 通知 | T-3、T-1、到期；已升级则取消待发通知与 purge |
| Trial 能力 | 默认授予该产品 **Pro 等价 feature 集**（产品可在目录中收窄，须文档化） |

幂等：`standard_7d` 产品的 `ensureTrial` 多次调用返回同一 subscription/grant，不延长期限。现有三个产品的一次性规则不因 DoerFlow 接入而改变。清理必须带 `trialRedemptionId` / billing owner；不得按模糊 `creator` 删除已转入付费组织的资源。付款与 purge 互斥：有效付费则取消清理；purge 完成后付款不能伪造数据恢复。

法律文案模板：[legal/README.md](./legal/README.md)（非法律意见）。

---

## 5. 企业合同与 Seat

- 合同创建 `ORGANIZATION` 订阅：`planCode=enterprise`（或合同定制 plan），`source=contract`。
- **Seat**：`organization_seats`（`orgId`, `productCode`, `seatLimit`, `seatUsed`）；成员占用在加入产品企业上下文时校验。
- 用户在企业上下文访问：有效权益 = 个人 `USER` 权益 ∪ 当前 org 的 `ORGANIZATION` 权益（见 §7）。
- 有有效企业订阅的 org 成员：**不触发**该产品 ToC Trial 发放。
- Seat 超限：`ENTITLEMENT_SEAT_EXHAUSTED`；不静默挤占。

---

## 6. 私有化 License

### 6.1 原则

- 私有化属于 **物理部署隔离**，不是「关闭权限系统」。
- License 经验证后映射为 `DEPLOYMENT` 主体上的 grant（或本地等价缓存），**仅**开放合同声明的 products / features / limits。
- **禁止**：Casbin 加载「全局 allow」；**禁止**跳过 JWT/OIDC（除非产品显式 `IDP_MODE` 小型离线模式，且仍须本地用户 + Casbin，见 identity 规范私有化 C，不推荐）。

### 6.2 载荷（Ed25519 签名）

```json
{
  "licenseId": "lic_…",
  "kid": "2024-04-key",
  "deploymentId": "dep_…",
  "products": ["dataluminary", "blockyedu"],
  "features": {
    "dataluminary": { "dashboard.export": true, "dashboard.count": 200 },
    "blockyedu": { "code.execute.pro": true, "student.limit": 500 }
  },
  "seats": { "dataluminary": 100 },
  "issuedAt": "2024-04-01T00:00:00.000Z",
  "expiresAt": "2025-04-01T00:00:00.000Z",
  "offlineGraceDays": 14,
  "customerName": "Example Corp"
}
```

- 签名：对 canonical JSON（或分离的 payload bytes）做 **Ed25519**；产品内置公钥集按 `kid` 选择。
- 校验失败 / 过期且超出 grace：**fail closed**（除登录与 License 更新入口）。
- Grace：仅允许在已成功校验过的缓存基础上短暂离线；首次安装无缓存不得宽限。

---

## 7. 权益解析语义

输入：`{ subjectKind, subjectId, productCode, organizationId?, deploymentId?, asOf }`。

1. 收集所有 **active** 来源：未撤销、`startsAt ≤ asOf < endsAt`（`endsAt` 空视为长期）、License 在有效期或 grace。
2. 来源可包括：Trial grant、个人 Pro/Ultra subscription、Bundle 拆分 grant、Partner redemption、Org 企业订阅、Deployment License。
3. **布尔 feature**：任一来源 `allow` 且无显式 `deny` 覆盖 → `true`。（同 feature 上 `deny` 优先于 `allow`。）
4. **Quota**：默认 **取各来源 limit 的最大值**（`max`）；目录可对特定 feature 声明 `quotaMerge=sum`（须种子标注）。`remaining = limit - usage`（usage 来自 `usage_counters`）。
5. **Effective plan label**（展示用）：按优先级 `enterprise > ultra > pro > trial > none`；`none` **不是** Free 套餐。不影响 feature 并集计算。
6. 过期 / 撤销：**立即**从解析中消失；cache TTL 必须短于或等于配置上限（默认 ≤ 60s）。Trial 过期同时使受控 API 失败，不等待 purge 完成。
7. 写入一律带 `source`、`sourceRef`、审计日志；人工发放走管理 API + audit。
8. `endsAt` 空视为长期仅适用于企业合同 / License 等显式来源；**ToC 付费订阅必须有具体 `endsAt`**（30 / 365 天）。禁止签发无到期的个人 Free/Pro。

### 7.1 配额消费

- `POST /v1/entitlements/consume`：**原子**增减；并发下用行锁 / 条件更新。仅用于 `meteringMode=counter`。
- `POST /v1/entitlements/allocations`：对单个 `resourceId` **原子 upsert 绝对量**（看板=1、对象=bytes、Doris 数据集=当前逻辑字节）；计算 delta、锁 `usage_counters`、校验当前权益 limit，总额不得为负。同一 amount 重复提交幂等。
- `POST /v1/entitlements/allocations/release`：释放该资源占用；重复释放幂等。
- 幂等键：`Idempotency-Key` 或 body `idempotencyKey`；同一键重复返回首次结果。
- 不足：不部分扣减 / 不部分占用；返回 `ENTITLEMENT_QUOTA_EXCEEDED`。
- 快照 `used/remaining` 以 `usage_counters` 为聚合快路径；gauge 的 allocation 与聚合必须同事务更新。`POST /v1/admin/usage/reconcile` 可从 `resource_allocations` 重建 gauge 聚合。
- 档位 limit 下调到低于当前 used：已占用资源保留，`remaining=0`，禁止继续增加。

---

## 8. Bundle、联合会员与 Partner

### 8.1 Bundle（生态内联合）

- `bundles` + `bundle_items`：一个 SKU 对应多 `(productCode, planCode)`。
- 购买成功 → **拆分**为各产品独立 `subscriptions` / `grants`（同源 `orderId` / `bundleId`）。
- 撤销 / 退款：按政策级联撤销同源 grant；部分产品保留须显式配置。

### 8.2 Partner protocol（跨企业）

不硬编码「京东 / 喜马拉雅」等名称；一律 Partner 记录：

| 能力 | 要求 |
|------|------|
| 认证 | OAuth2 **client_credentials**（Partner M2M） |
| 兑换 | `POST /v1/partner/redemptions`：幂等 `redemptionId`；绑定 `logtoSub` 或兑换码 |
| Webhook | 签名（HMAC-SHA256 或非对称）+ `timestamp` + nonce；拒绝重放窗口外请求 |
| 撤销 | `POST /v1/partner/redemptions/{id}/revoke` |
| 对账 | 分页列出时间窗内 redemption 状态 |

成功兑换 → 生成带 `source=partner` 的有期限 grant（映射到声明的 product/plan/features）。

---

## 9. HTTP 与错误语义（冻结）

Base path（SaaS）：`/v1`。管理端与 Partner 端使用独立 audience / scope；**不信任**浏览器传入的 `subjectId`（以 Token `sub` / M2M 声明为准）。

### 9.1 核心 API

| Method | Path | 说明 |
|--------|------|------|
| `GET` | `/v1/entitlements` | 当前主体在 `productCode`（+ org）下的有效权益快照 |
| `POST` | `/v1/entitlements/check` | 批量 `{ featureCode, need? }[]` → allow/deny + reason |
| `POST` | `/v1/entitlements/consume` | 原子配额消费（counter） |
| `POST` | `/v1/entitlements/allocations` | 原子 gauge 资源占用 / 绝对量上报 |
| `POST` | `/v1/entitlements/allocations/release` | 释放 gauge 资源占用 |
| `POST` | `/v1/trials/ensure` | 幂等发放 ToC Trial；缺少当前政策接受则拒绝 |
| `GET` | `/v1/policies/current` | 当前必接受政策版本、文档 URL 与是否已接受 |
| `POST` | `/v1/policies/accept` | 记录版本化条款 / 隐私 / Trial 删除政策接受 |
| `GET` | `/v1/catalog/plans` | 产品套餐目录；每个产品返回 `trialPolicy`、`sellable`、`status` |
| `GET` | `/v1/catalog/features` | feature 定义 |
| `POST` | `/v1/orders` | 创建订单；**仅** `offeringId` 等；拒绝客户端权威 `amountCents` |
| `GET` | `/v1/orders` | 当前主体的订单分页。Query：`productCode`、`page`、`pageSize`（最大 50）。忽略客户端 `subjectId`，不返回其他主体。响应不含 `returnUrl`、`providerRef`、原始 `metadata`。全量列表仍是 `GET /v1/admin/payments/orders`（管理员） |
| `POST` | `/v1/payments/webhooks/:provider/:configId` | 公开回调：原始 body 验签 → 幂等 → 履约 |
| `POST` | `/v1/orders/{id}/pay` | 内部/适配器确认入口（服务端）；不得作为未验签的浏览器支付完成口 |
| `GET` | `/v1/admin/products/{productCode}` | 平台管理员读取目录生命周期。控制台以后接这个路径 |
| `PUT` | `/v1/admin/products/{productCode}/status` | Body `{ status, reason? }`。`status` 为 `active \| suspended \| retired`。仅 `entitlement:admin`（平台管理员 / 服务凭证）。写 `product.lifecycle` 审计 |
| `POST` | `/v1/admin/products/{productCode}/force-revoke` | Body `{ reason }`。对应该产品的订单调用既有 `revokeOrderEntitlements`，立即切断已付费权益。写 `product.force_revoke` 审计 |
| `POST` | `/v1/admin/grants` | 人工合同发放（admin scope）。熔断后此入口仍可用，不代替 force-revoke |
| `POST` | `/v1/admin/usage/reconcile` | 从 allocations 重建 gauge `usage_counters` |
| `GET` | `/v1/admin/cleanup-jobs` | Trial 清理任务列表 |
| `POST` | `/v1/admin/cleanup-jobs/{id}/retry` | 重试失败的 `trial.purge` |
| `POST` | `/v1/admin/cleanup-jobs/{id}/cancel` | 取消 pending 清理 |
| `GET` | `/v1/admin/policy-acceptances` | 政策接受只读 |
| `GET` | `/v1/admin/audit` | 审计只读 |
| `POST` | `/v1/partner/redemptions` | Partner 兑换 |
| `GET` | `/health` | 存活（进程；不探测依赖） |
| `GET` | `/ready` | 依赖就绪（DB）；失败返回非 2xx |
| `GET` | `/version` | `service` / `apiVersion=v1` / `schemaVersion=1` / `gitSha` |

### 9.2 权益快照 DTO（示意）

```json
{
  "productCode": "vistaremote",
  "subjectKind": "USER",
  "subjectId": "user_…",
  "organizationId": null,
  "effectivePlan": "pro",
  "trial": { "active": false, "endsAt": null, "consumed": true, "eligible": false },
  "sellable": true,
  "features": {
    "webrtc.sfu": { "allowed": true, "sources": ["subscription:sub_…"] },
    "ai.cloud_infer": { "allowed": false, "reason": "ENTITLEMENT_FEATURE_REQUIRED" }
  },
  "quotas": {
    "device.limit": { "limit": 10, "used": 3, "remaining": 7, "period": "lifetime", "meteringMode": "gauge" }
  },
  "asOf": "2024-04-28T15:00:00.000Z"
}
```

### 9.3 稳定错误码

响应体：

```json
{
  "error": {
    "code": "ENTITLEMENT_TRIAL_EXPIRED",
    "message": "Trial expired; upgrade required",
    "productCode": "dataluminary",
    "featureCode": "dashboard.export",
    "httpStatus": 402
  }
}
```

| `code` | HTTP | 含义 |
|--------|------|------|
| `ENTITLEMENT_REQUIRED` | 402 | 需要有效订阅 |
| `ENTITLEMENT_TRIAL_EXPIRED` | 402 | Trial 已过期 |
| `ENTITLEMENT_FEATURE_REQUIRED` | 402 | 当前 plan 不含该 feature |
| `ENTITLEMENT_QUOTA_EXCEEDED` | 402 | 额度不足 |
| `ENTITLEMENT_SEAT_EXHAUSTED` | 402 | 企业 seat 用尽 |
| `ENTITLEMENT_LICENSE_INVALID` | 402 | License 无效 / 篡改 |
| `ENTITLEMENT_LICENSE_EXPIRED` | 402 | License 过期（含超出 grace） |
| `ENTITLEMENT_SERVICE_UNAVAILABLE` | 503 | 中央服务不可达且无合法离线缓存（关键路径 fail closed） |
| `PRODUCT_TRIAL_DISABLED` | 402 | 产品策略禁止 Trial；调用方不得重试创建或改走其他发放入口 |
| `PRODUCT_NOT_SELLABLE` | 402 | 目录可配置但 `sellable=false` |
| `PRODUCT_SUSPENDED` | 402 | 产品已熔断：拒绝新购、续费履约、Trial ensure、新的合作伙伴兑换 |
| `PRODUCT_RETIRED` | 402 | 产品已退役：同样拒绝新的商业写入 |
| `TRIAL_POLICY_NOT_ACCEPTED` | 400 | 缺少当前版本 Trial 删除政策的显式接受 |
| `DORIS_WARMING` | 202 | 共享 Doris 正在按需启动（业务码可放 body） |
| `DORIS_DEMO_BUSY` | 503 | 共享演示排队满 / 超时 / OOM / 限流 |
| `UNAUTHORIZED` | 401 | 身份无效 |
| `FORBIDDEN` | 403 | **仅**资源 ACL（Casbin）；产品层使用，非 Entitlement 服务主码 |

产品可在本地兼容层将历史 reason（如 VistaRemote `TRIAL_EXPIRED_REQUIRES_PRO`）**映射**到上表，对外逐步统一。

### 9.4 监听端口与 AI 组合门禁

中央 Entitlement HTTP **冻结 `ENTITLEMENT_PORT=3040`**。Compose 服务名 `entitlement`，控制面内部 URL `http://entitlement:3040`。产品 `ENTITLEMENT_BASE_URL` / Manifest `services.entitlement.url` / `LW_ENTITLEMENT_URL` 一律指向 3040。历史文档或 env 中的 **`7090` 视为漂移，必须改正**，不得作为兼容别名保留。

本服务**不是** AI Platform，也**不**为 `ai=central` 背书。中央 AI 当前为 **lab**（无 AuthN、无对本服务的强制门禁、metering 仅进程内存、无 `/ready`、provider secret 无 vault）。Control Manifest preflight 在 `pilot` / `production` **拒绝** `ai=central`；那些阶段使用 `ai=off` 或 `ai=local_byok`。`AI_CENTRAL_HARDENING_GATES`（`authn` / `entitlement` / `persistentMetering` / `secretVault` / `readiness`）必须与能力落地**同一次改动**一起翻转。详见 [composable-deployment.md §8–§9](./composable-deployment.md)。

---

## 10. 通知（Trial T-3、T-1 与到期）

依赖 [notification-service.md](./notification-service.md) 与 `@luminaryworks/notification`；Entitlement 服务侧用 **transactional outbox** 投递，避免双写丢失。

| 事件 | 时机 | 渠道（适配器） |
|------|------|----------------|
| `trial.expiring` | 到期前 **3 天**（T-3） | 站内信、Email、APP Push（按用户偏好） |
| `trial.expiring_t1` | 到期前 **1 天**（T-1） | 同上 |
| `trial.expired` | `endsAt` 到达后（访问已阻断） | 同上 |
| `trial.purge` | 到期后投递；产品侧异步永久删除 | 内部签名 outbox，非营销通知 |

规则：

- 同一 `(user, product, eventType, scheduledFor)` **至多成功发送一次**；失败可重试，成功去重。
- 已升级为付费 / 已有企业权益：取消待发 Trial 通知 **与** pending purge。
- 界面在 Trial 有效期内持续展示倒计时、精确 `endsAt` 与导出入口。
- 文案与品牌由产品模板提供；共享包只做传输。法律含义以 [legal](./legal/README.md) 版本为准。

---

## 11. 数据模型（实现冻结形状）

PostgreSQL。表名稳定；列可增不可静默改语义。

| 表 | 用途 |
|----|------|
| `products` | `code` 唯一；`trial_policy = standard_7d | disabled`；`sellable` 布尔；`status = active | suspended | retired`（默认 `active`） |
| `features` | `product_id` + `code`；类型 bool/quota；quota 可带 `metering_mode=counter|gauge`（默认 counter） |
| `plans` | `product_id` + `code`（trial/pro/ultra/enterprise；**无 free**） |
| `plan_features` | plan↔feature；limit / effect / quota_merge |
| `bundles` / `bundle_items` | 联合 SKU |
| `catalog_revisions` / `offerings` | 服务端定价快照；见支付规范 |
| `subscriptions` | subject、plan、状态、起止、source；ToC 付费必须有 `endsAt` |
| `grants` | 细粒度或覆盖型授权（partner/manual/license 投影） |
| `organization_seats` | seat 限额与占用 |
| `usage_counters` | 配额用量聚合（counter 与 gauge 快路径） |
| `resource_allocations` | gauge 资源占用；唯一键 `(subject_kind, subject_id, product_code, feature_code, resource_id)`；`amount >= 0` |
| `trial_redemptions` | `(logto_sub, product_code)` 唯一 |
| `policy_acceptances` | `(logto_sub, policy_kind, policy_version)` + ip / ua |
| `trial_cleanup_jobs` | Trial 物理清理；`endsAt` 调度；投递/ack 状态 |
| `promotion_redemptions` | `(subject, product_code, promotion_code)` 唯一；口语注册 300 秒等 once-grant |
| `partners` / `partner_benefits` | 合作方与权益模板 |
| `redemptions` | 兑换记录与幂等键 |
| `licenses` | 已签发 / 已激活 License 元数据 |
| `orders` / `payment_attempts` / `payment_provider_configs` / `provider_webhook_events` | 订单与支付；细节 [payment-platform.md](./payment-platform.md) |
| `outbox_events` | 通知、`trial.purge` 与对外事件 |
| `audit_logs` | 写入审计链 |

`subscriptions.status`：`active` | `canceled` | `expired` | `pending`。  
所有写路径记录 `actor`、`reason`、`requestId`。

---

## 12. 共享客户端与产品接线

目标包：`shared/packages/entitlement-client`（`@luminaryworks/entitlement-client`）。

能力：NestJS module、短 TTL cache、批量 check、quota consume、gauge allocate/release、License 本地校验 fallback、统一错误 DTO。

产品 Guard 顺序（示意）：

```text
LuminaryJwtAuthGuard → EntitlementGuard(feature) → PermissionGuard(Casbin)
```

| 产品 | 适配要点（现状 → 目标） |
|------|-------------------------|
| **DataLuminary** | DataTalk：`JwtAuthGuard` + `PermissionGuard` 之间插入 Entitlement；Casbin 继续管 dashboard/space/dataset；高级分析/导出/容量走 feature/quota。DataView：Trial 倒计时、Pro/Ultra 升级、企业视图。Space ↔ Logto Org 显式映射 + seat。 |
| **BlockyEdu** | `edu-server` / `server` 接入 client；`memberTier` / `code_pro` 等改为 feature code；课程班级作业 ACL 仍 Casbin。双前端 Trial/升级 UX；OIDC 未稳时保留 legacy 登录开关。 |
| **VistaRemote** | 以 `shared/src/billing` catalog 为迁移基线；`server` billing 改为中央适配器，保持 `GET /billing/entitlements` 等 DTO 兼容；SFU/AI/录制门禁走 entitlement；设备会话归属仍 Casbin/ABAC。 |
| **DoerFlow** | Logto JWT → Entitlement（含 `integration.*`，`trialPolicy=disabled`）→ Casbin；平台套餐不含协议费 / Escrow / Gas；钱包/SIWE 另轨。无 Trial CTA。 |
| **VistaCast / SyncroBrain** | 会员与点数包可售；`trialPolicy=disabled`，不接线 Trial。产品 `ENTITLEMENT_MODE=off` 时收银台仍关闭。跨产品 commerce 仍走 DoerFlow `integration.*`。 |

---

## 13. 迁移、Shadow-read 与 Flag

| Flag / 模式 | 行为 |
|-------------|------|
| `ENTITLEMENT_MODE=off` | 不调用中央；沿用产品本地会员事实（回滚） |
| `ENTITLEMENT_MODE=shadow_read` | 双读：本地决策仍生效；中央结果记差异日志 |
| `ENTITLEMENT_MODE=enforce` | 中央结果生效；本地只读兼容字段 |
| 灰度 | 按 `productCode` + 用户百分比 / org allowlist |

顺序建议：DataLuminary → BlockyEdu → VistaRemote。  
旧列（如 `User.plan`、`trialEndsAt`）在审计通过前 **不删除**。迁移脚本须可重复执行、可对账。

---

## 14. 安全与非目标

**必须**：

- 管理 / Partner 端点独立 scope；校验 deployment / partner 身份。
- 关键路径在权益不确定时 fail closed。
- License 防篡改、过期、kid 轮换；Partner 防重放。
- 不在浏览器存储长期 Partner 密钥。

**非目标**：

- 不在 Logto / JWT 中存放商业 entitlements。
- 不用 Entitlement 表存储产品资源 ACL。
- 不强制六产品同一套本地角色表。
- 不在产品仓实现平行支付验签或客户端定价；中央编排见 [payment-platform.md](./payment-platform.md)。
- VistaCast / SyncroBrain 发布会员与点数包价格，不发布 Trial；跨产品用量走 DoerFlow `integration.*`。
- 不把协议费、Job 单价、Escrow 或 Gas 编进套餐 feature。
- 不默认启动 MinIO/AIStor；不把 CDN/静态入口计为冷数据容量减免。
- 不把 AIStor 二进制打进私有化 pack 转售。
- 不为启动 Doris 停止其他服务；不把 6 GB 共享 Doris 标成生产 SLA。
- 不发明永久 Free 档。

---

## 15. 对象存储（本地目录 + 静态路径）

权威决策：[decisions/2026-09-storage-doris-payment.md](./decisions/2026-09-storage-doris-payment.md) §0（D-STOR-1'/2'/3'）。

- 权威面：`{OBJECT_STORAGE_DATA_DIR}/{bucket}/{key}`；公开读 `{OBJECT_STORAGE_PUBLIC_ENDPOINT}/{bucket}/{key}`。
- 应用契约：`put` / `get` / `delete` / `head` / `listPrefix`（文件系统实现）；浏览器上传经产品 API，下载普通文件用静态 URL。
- 日后迁公有云 S3：键与桶名不变，只换目录同步与 `PUBLIC_ENDPOINT`。
- CDN / 静态网关降低回源，**不**减少磁盘占用。Trial 对象随 purge 删除。
- 建议 bucket 与产品隔离：`luminary-media`、`vistaremote-recordings`、`vistacast-recordings`、`blockyedu-media`、`dataluminary-media`、`backup-staging`。

## 16. 共享 Doris 演示（Pilot）

- 按需启动；FE+BE cgroup 合计 ≤ 主机内存 25%（24 GB → 6 GB；默认 FE 2 GB + BE 4 GB；2 vCPU；同步并发 1）。
- **不得**为启动 Doris 停止 ThingsBoard、媒体、AI、TURN 或其他服务。空闲 30 分钟可关停。
- 低于 Apache Doris 官方最低参考（约 FE 8 GB + BE 16 GB），只能标 **Pilot**，无 HA/SLA。
- Trial/Pro/Ultra 默认可申请 `analytical.shared_demo`；`analytical.dedicated_service` 仅人工开通。
- 升温：`202` + `DORIS_WARMING`；忙：`DORIS_DEMO_BUSY`，文案导向购买专属 Doris。

## 17. 支付编排

细节只在 [payment-platform.md](./payment-platform.md)。此处冻结与权益的交叉点：

- 服务端 offering 定价；付费成功写入带具体 `endsAt` 的 30/365 天订阅。
- Hosted `CN` 默认已启用支付宝；海外为全部运营启用渠道；加密渠道双重阻断 CN。
- 内置 adapter ≠ `enabled`。

## 18. 实现冻结检查清单

在编写 `services/entitlement` 与产品适配前，下列项视为已冻结（变更需改本文件并 bump 决策日）：

1. 三层顺序与「权益不进 JWT」  
2. Subject 三种类与 Trial 唯一性规则  
3. Plan 档位命名：`trial` / `pro` / `ultra` / `enterprise`（**无 free**）；`none` 仅展示
4. 错误码表与 `402` vs `403` 分工  
5. License 不绕过 Casbin  
6. Bundle 拆分与 Partner 幂等兑换形状  
7. T-3 / T-1 / 到期通知事件名与去重键；`trial.purge` 签名 outbox
8. `ENTITLEMENT_MODE` 三态迁移  
9. 监听端口 `3040`（不作 `7090`）；`GET /version` 契约  
10. 无永久 Free；ToC 付费必须有 `endsAt`
11. 产品 `sellable` 与 `trialPolicy` 分离；DoerFlow 无 Trial；VistaCast / SyncroBrain 可售且无 Trial
12. 服务端定价与原始 body 支付验签（见支付规范）
13. 版本化政策接受后方可激活 Trial
14. 本地目录对象存储 + 静态 PUBLIC_ENDPOINT；AIStor 不随私有包再分发；Doris 6 GB Pilot

OpenAPI 以本契约为准生成；种子目录可增 feature，不得改变已发布 code 语义。

## 19. 相关文档

- [payment-platform.md](./payment-platform.md)
- [decisions/2026-09-storage-doris-payment.md](./decisions/2026-09-storage-doris-payment.md)
- [legal/README.md](./legal/README.md)
- [products/index.md](./products/index.md)
- [identity-and-permissions.md](./identity-and-permissions.md)
- [composable-deployment.md](./composable-deployment.md)
