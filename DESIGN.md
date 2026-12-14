# LUXE ECHO — 独立站设计与开发文档 v2.0

**交付对象：** Claude Code
**形态：** 单租户、SaaS 级架构的 D2C 跨境独立站（保留多租户扩展缝）
**语言：** 前台 i18n（EN 主 / DE / FR / ES / IT / NL），后台仅 EN
**工期基准：** 6 个迭代（每迭代 3 天），按里程碑交付
**版本说明：** v2.0 将品牌重新定位为**原创高端奢侈品牌**（自有设计、自有品牌）。与 v1.0 的差异见 `DECISIONS.md`。

---

## 0. 给 Claude 的工作约定

1. 先读全文，再按 §12 顺序执行。**每完成一个里程碑停下来等验收**，不要一口气写完全部代码。
2. 严格遵守 §3 的目录结构与 §5 的命名规范。不新增依赖前先说明理由。
3. 所有金额用 `numeric(12,2)` + `currency` 字段，**禁止** float。所有时间戳 `timestamptz`，存 UTC。
4. 所有用户可见文案走 i18n key，不硬编码。英文文案取自 §13，其余语言留 `TODO_TRANSLATE`（运行时回退英文）。
5. 任何写操作必须有 Zod 校验 + RBAC 检查 + audit log。
6. 每个 PR 附带：迁移文件、种子数据更新、Vitest 用例、Playwright 关键路径用例。
7. 质量门禁：`tsc --noEmit`、`eslint`、`vitest run` 全绿方可提交。
8. 遇到本文件未覆盖的决策，选**保守且可回滚**的方案，写进 `DECISIONS.md`。
9. **品牌原创性红线：** 全站（代码、种子数据、文案、图片、SEO 元数据）不得出现其他奢侈品牌的名称、标志性款式名、商标图形或"同厂/平替/1:1/镜像"类表述。所有商品为 Luxe Echo 自有设计。

### 0.1 品牌常量（全局唯一来源，禁止自行变体）

| 常量 | 值 |
|---|---|
| 品牌名 | `Luxe Echo` |
| 大写标识 | `LUXE ECHO` |
| 域名 | `luxeecho.com`（备 `luxe-echo.com`） |
| 事务邮箱 | `hello@luxeecho.com`（发信名 `Luxe Echo`） |
| 客服邮箱 | `care@luxeecho.com`（对外称 Client Care） |
| 订单号前缀 | `LE-` → `LE-2412-0001` |
| npm 包名 / Docker 项目 | `luxe-echo` |
| 支付账单描述符 | `LUXEECHO`（≤ 11 字符，先确认 PSP 限制） |
| 主标语 | `Crafted to resonate.` |
| 副标语 | `Leather goods, ready-to-wear and footwear, made by hand in small runs.` |

**品牌调性：** 安静、克制、编辑式，像一本印刷精良的季刊。说"手艺、材料、时间"，不说"划算、折扣、便宜"。全站不出现价格比较、折扣倒计时、"爆款"、感叹号。

**"Echo" 的寓意：** 回声是声音过去之后仍然留下来的部分——好的东西在你用了很多年之后依然"有回响"。文案可借用此隐喻，但每页最多一次。

---

## 1. 项目概述

**业务：** 面向欧美市场的原创高端皮具、成衣与鞋履 D2C 品牌独立站。全部商品为自有设计，由合作工坊小批量手工制作。

**价格带：** 皮具 $1,200–$4,800 · 成衣 $480–$2,800 · 鞋履 $690–$1,650。目标客单价约 $1,600，目标转化率 1.2%，复购周期 180 天。（具体定价由运营决定，以上为系统设计与种子数据基准。）

**核心差异点（必须在产品里被支撑，不是营销口号）：**

- **Atelier Inspection：** 每件出库前 27 点工坊质检，并为客户**拍摄其本人那一件**的实物照片，发货前发送确认（`orders.qc_photo_status`）。
- **材料与出处透明：** 每件商品有"Provenance"卡片——材料、产地、工坊、工时、编号（§13.4）。
- **终身护理：** 免费护理建议、付费修复服务（换五金、补边油、换鞋底），30 天退换。
- **小批量编号：** 每个款式按批次限量，商品附手写编号卡。

**必须解决的三个业务难题：**

| 难题 | 技术方案 |
|---|---|
| 新品牌在高价位缺乏信任 | 工坊故事内容、Provenance 卡片、本件实拍、带图真实评价、Client Care 预约 |
| 高客单价支付成功率与风控 | 合规的多 PSP 结账：按地区偏好排序 + 仅在技术故障时切换 + 风控人工审核（§7.3） |
| 尺码/版型纠纷 | 每 SKU 强制填实测数据 + 尺码对照表 + 免费换码 + 预约量体建议 |

**明确不做：** 多供应商 marketplace、订阅制、App、实时聊天自建（用 Crisp 嵌入）、站内限时折扣/秒杀。

---

## 2. 架构

```mermaid
flowchart LR
  U[Browser] -->|HTTPS| CDN[Cloudflare]
  CDN --> N[Next.js 15 App Router]
  N -->|server actions / RSC| API[Route Handlers /api/v1]
  API --> PG[(Postgres 16)]
  API --> RD[(Redis 7)]
  API --> OBJ[(R2 / S3)]
  API --> Q[BullMQ 队列]
  Q --> WK[Worker 进程]
  WK --> MAIL[Resend]
  WK --> PSP[Stripe / PayPal / Mollie]
  WK --> MEILI[Meilisearch]
  API --> MEILI
  N --> AN[GA4 / Meta CAPI / TikTok 服务端]
```

- **单体部署，逻辑分层**：`app/`（路由）→ `modules/`（领域服务）→ `db/`（仓储）。不引微服务。
- Worker 与 Web 同镜像、不同启动命令，独立伸缩。
- 缓存：商品/集合/汇率走 Redis，TTL 60s，写操作主动失效。

---

## 3. 技术栈与目录

**栈：** Next.js 15 (App Router, RSC) · TypeScript strict · Tailwind v4 + shadcn/ui · Postgres 16 + Prisma · Redis + BullMQ · better-auth · Zod · next-intl · Meilisearch · Cloudflare R2 · Resend · Sentry · Playwright + Vitest · Docker Compose（本地）/ Fly.io（生产）

```
src/
├── app/
│   ├── (shop)/[locale]/{page,collections,products,cart,checkout,account,journal,pages}
│   ├── (admin)/admin/{dashboard,products,orders,customers,crm,tickets,content,settings}
│   ├── api/v1/{...}            # 见 §7
│   └── api/webhooks/{psp,shipping,email}
├── modules/
│   ├── catalog/ ordering/ payments/ crm/ identity/ cms/ search/ notify/
│   └── <模块>/{service.ts,repo.ts,schema.ts,types.ts}
├── components/{ui,shop,admin}/   # ui 为 shadcn 生成物
├── db/{schema.prisma,seed/,migrations/}
├── lib/{auth,rbac,redis,queue,storage,i18n,currency,logger}
├── messages/{en,de,fr,es,it,nl}.json
└── styles/tokens.css
```

**命名：** 文件 kebab-case，组件 PascalCase，DB snake_case，API JSON camelCase，环境变量 `SCREAMING_SNAKE`。

---

## 4. 数据模型

关键枚举：

```sql
CREATE TYPE order_status AS ENUM ('pending','awaiting_payment','paid','qc_pending','qc_sent','packed','shipped','delivered','cancelled','refunded');
CREATE TYPE payment_status AS ENUM ('created','authorized','captured','failed','refunded','disputed');
CREATE TYPE fulfillment_status AS ENUM ('unfulfilled','partial','fulfilled','returned');
CREATE TYPE staff_role AS ENUM ('owner','manager','ops','support','warehouse','content');
CREATE TYPE lead_stage AS ENUM ('new','contacted','quoted','won','lost');
```

核心表（Prisma 模型，摘要；字段 `id uuid pk default gen_random_uuid()`、`created_at`、`updated_at` 省略）。完整定义以 `src/db/schema.prisma` 为准。

```prisma
model Customer {
  email String @unique  phone String?  locale String @default("en")  currency String @default("USD")
  firstName String?  lastName String?  acceptsMarketing Boolean @default(false)
  rfmSegment String?            // champion|loyal|at_risk|hibernating|new
  lifetimeValue Decimal @db.Decimal(12,2) @default(0)  orderCount Int @default(0)
  tags String[]  addresses Address[]
  @@index([rfmSegment]) @@index([createdAt])
}

model Product {
  slug String @unique  status ProductStatus @default(draft)   // draft|active|archived
  title String  subtitle String?  description String @db.Text
  categoryId String  supplierId String?
  collectionLine String?        // 自有系列名，如 "Atelier Line"、"Nocturne"
  material String?  origin String?  atelier String?  craftHours Int?  editionSize Int?
  careInstructions String?
  qcChecklist Json              // 27 点工坊质检项
  seoTitle String?  seoDescription String?
  variants Variant[]  media ProductMedia[]  collections CollectionProduct[]
  @@index([status, categoryId])
}

model Variant {
  productId String  sku String @unique  size String?  color String?  colorHex String?
  price Decimal @db.Decimal(12,2)  compareAtPrice Decimal? @db.Decimal(12,2)   // 仅季末归档用，前台默认不展示
  cost Decimal? @db.Decimal(12,2)  weightGrams Int?  barcode String?
  stock Int @default(0)  lowStockThreshold Int @default(2)
  measurements Json             // 实测：胸围/衣长/肩宽/鞋内长(mm)/包体长宽高(mm)
  @@index([productId])
}

model Order {
  number String @unique         // LE-2412-0001
  customerId String?  email String
  status OrderStatus @default(pending)  paymentStatus PaymentStatus @default(created)
  fulfillmentStatus FulfillmentStatus @default(unfulfilled)
  currency String  subtotal Decimal @db.Decimal(12,2)
  discountTotal Decimal @db.Decimal(12,2) @default(0)  shippingTotal Decimal @db.Decimal(12,2) @default(0)
  taxTotal Decimal @db.Decimal(12,2) @default(0)  grandTotal Decimal @db.Decimal(12,2)
  shippingAddress Json  billingAddress Json?  shippingMethod String
  trackingNumber String?  carrier String?
  qcPhotoStatus String @default("pending")  // pending|shot|sent|approved
  giftWrap Boolean @default(false)  giftMessage String?
  riskScore Int @default(0)  riskFlags String[]
  notes String? @db.Text  ipAddress String?  userAgent String?
  items OrderItem[]  payments Payment[]  shipments Shipment[]
  @@index([status, createdAt]) @@index([email])
}
```

其余表：`Payment`、`Shipment`、`Return`、`ReturnItem`、`Discount`、`DiscountRedemption`、`Review`、`Ticket`、`TicketMessage`、`Lead`、`LeadActivity`、`Segment`、`Campaign`、`StaffUser`、`AuditLog`、`Setting`、`Page`、`Post`、`MediaAsset`、`Consent`、`CurrencyRate`、`Address`、`Category`、`Collection`、`CollectionProduct`、`ProductMedia`、`Supplier`、`InventoryMovement`、`Cart`、`CartItem`、`OrderItem`、`Session`、`WishlistItem`、`SearchQuery`、`Appointment`（新增：Client Care 预约，见 §8）。

v1 → v2 字段变更：**删除** `Product.brandRef`；**新增** `Product.collectionLine / atelier / craftHours / editionSize`、`Order.giftWrap / giftMessage`、`Appointment` 表。

**约束：** 下单扣库存走 `SELECT ... FOR UPDATE` + `InventoryMovement` 流水；`orders.grand_total = subtotal - discount_total + shipping_total + tax_total`（DB CHECK）。

---

## 5. 设计系统（高端奢侈）

目标：第一眼就像一家有历史的 maison，而不是一个电商模板。手段是**克制**：更大的留白、更慢的节奏、更少的颜色、更少的元素，每一屏只讲一件事。

### 5.1 Tokens（v1 为基础，向上精修）

```css
/* src/styles/tokens.css */
/* 墨色与纸色：比 v1 更暖、更深，避免纯黑纯白 */
--ink:#121110; --ink-80:#2B2926; --ink-60:#5C5853; --ink-30:#A29C94;
--ivory:#F6F2EA; --paper:#FBF9F4; --bone:#EDE6DA; --line:#DDD5C7;
/* 单一点缀色：哑光铜金，只用于焦点环、细线强调和极少量标识 */
--gilt:#9C7A4A; --gilt-dark:#7D5F36;
/* 深色"夜场"表面：用于 Atelier 区块与页脚 */
--night:#16130F; --night-line:#2E2923; --night-ink:#EDE6DA;
--success:#2F5E48; --warn:#8C6420; --danger:#8E3A33;
--r-none:0; --r-sm:2px; --r-full:999px;
--s-1:4px; --s-2:8px; --s-3:16px; --s-4:24px; --s-5:40px; --s-6:64px; --s-7:96px; --s-8:144px; --s-9:192px;
--ease:cubic-bezier(.22,.61,.36,1); --ease-slow:cubic-bezier(.16,1,.3,1);
--dur:240ms; --dur-slow:900ms;
```

### 5.2 字体

- **展示/标题：** `Cormorant Garamond`（可变字重，常用 300–500）。高对比衬线，大字号时极其优雅；H1 桌面 72–112px，行高 1.0，字距 -0.01em。斜体用于引语与系列名。
- **正文/界面：** `Inter`（可变），15–16px，行高 1.65。
- **标签/导航/按钮：** `Inter` 11–12px，全大写，字距 +0.18em，字重 500。
- 全部 `@fontsource-variable/*` 本地托管，`font-display: swap`，仅加载 latin + latin-ext 子集。
- 价格用正文字体 + tabular-nums，不加粗、不用颜色强调，前面不出现"Only/Just"。

### 5.3 版式与节奏

- **栅格：** 移动 4 列 / 平板 8 列 / 桌面 12 列，容器 max 1440px，外边距 clamp(20px, 5vw, 80px)，正文最大 60ch。
- **区块间距：** 桌面 `--s-8`（144px）起，移动 `--s-6`。宁可少放一个模块。
- **直角为主**，按钮与输入框 0 圆角；只有 pill 标签用 `--r-full`。
- **细线：** 1px `--line`；不使用投影、不使用渐变、不使用玻璃拟态。
- **明暗交替：** 页面以 `--paper` 为主，Atelier 故事区块与页脚用 `--night` 深色反白，形成"翻页"感。

### 5.4 影像

- 主图 4:5，细节 1:1，编辑大图 16:9 / 3:2。
- 拍摄风格：静物、自然侧光、暖灰背景、可见材料纹理；人像以局部（手、肩、步态）为主，不用棚拍白底。
- 列表页 hover 换第二张图（细节或上身），过渡 `--dur-slow`。
- 在真实摄影到位前，开发期使用**品牌化占位图**（同色系纯色底 + 细线轮廓），不得使用任何第三方商品图。

### 5.5 标识

纯字标 `LUXE ECHO`，Cormorant Garamond 500，全大写，字距 +0.32em。辅图形为两道错位细环（回声），仅用于 favicon、包装贴、编号卡与加载态。

### 5.6 动效

- 只做 opacity + translateY(12px) 的入场，时长 `--dur-slow`，`--ease-slow`；图片 hover 缩放 ≤ 1.03。
- 无弹跳、无视差滚动、无自动轮播。
- 尊重 `prefers-reduced-motion`：降级为无动画。

### 5.7 无障碍与暗色

- 对比度 ≥ 4.5:1（`--ink-60` on `--paper` 已校验），焦点环 1px `--gilt` + 3px offset，全部表单 label 关联，图片必须有 alt。
- 暗色模式 v1 不做，`--night-*` token 已预留。

---

## 6. 前台页面规格

每页含：`generateMetadata`（title/description/canonical/hreflang）、结构化数据、骨架屏、空态、错误态。

| 路由 | 内容与交互 | 验收 |
|---|---|---|
| `/[locale]` | 全幅 Hero（§13.1）+ 服务承诺条（§13.2）+ 三个品牌支柱（§13.3）+ 新作 8 件（横向滑动）+ 品类三联画 + Atelier 故事深色区块（§13.4）+ 客户评价（带图）+ 订阅（§13.8） | LCP < 2.0s，Hero 图 AVIF |
| `/collections/[slug]` | 筛选（品类/尺寸/颜色/价格/现货）+ 排序 + 分页 24/页 + 分面计数 | 筛选走 URL 参数，可分享、可后退 |
| `/products/[slug]` | 图廊（主图+细节+视频+本件实拍样张）、价格、颜色/尺码选择、实测表、尺码对照、Provenance 卡片、库存提示、加入购物袋、预约 Client Care、评价、配送/退换/护理折叠、搭配推荐 | 缺货变体禁用并提示到货通知；结构化数据 `Product`+`Offer`+`AggregateRating` |
| `/cart` | 购物袋：行项目编辑、礼品包装与手写卡、优惠码（仅限邀请码/员工码，入口折叠）、运费说明 | 侧滑抽屉 + 独立页双实现 |
| `/checkout` | 单页三步（信息/配送/支付），地址自动补全，游客可结，订单摘要常驻 | 字段级校验，失败保留输入，支付走 hosted fields |
| `/checkout/success` | 订单号、预计发货、本件实拍说明、账号创建引导 | 幂等，刷新不重复下单 |
| `/account/*` | 登录/注册/魔法链接、订单列表与详情、本件实拍照片下载、退货申请、地址簿、尺码档案、护理预约、订阅偏好、删除账号 | 订单详情含物流轨迹 |
| `/journal`、`/pages/[slug]` | 品牌内容（工坊、材料、护理指南；MDX 渲染自 `Post.bodyMd`） | 目录锚点、阅读进度 |
| `/search` | 即时搜索（防抖 200ms）、联想、最近搜索 | Meilisearch，P95 < 150ms |

**全局：** 语言/货币切换（按 `Accept-Language` + IP 初判，可手动覆盖并持久化 cookie）、cookie 同意条（分类开关）、页脚（Client Care、法律信息、公司信息）、Client Care 入口（WhatsApp/邮件/预约，非悬浮气泡，置于页头右侧）、回到顶部。

---

## 7. 后端规格

### 7.1 API（REST，`/api/v1`，JSON，Bearer 或 session cookie）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/products` | 公开 | 分页、筛选、排序 |
| GET | `/products/:slug` | 公开 | 详情 + 变体 + 评价摘要 |
| GET | `/search` | 公开 | 代理 Meilisearch |
| POST | `/cart/items` · PATCH `/cart/items/:id` · DELETE | 会话 | 加购/改量/删 |
| POST | `/checkout/session` | 会话 | 创建支付会话，返回 PSP 跳转 |
| POST | `/orders` | 会话 | 幂等键 `Idempotency-Key` |
| GET | `/orders/:number` | 本人/员工 | |
| POST | `/returns` | 本人 | |
| POST | `/reviews` | 已验证购买 | 进审核队列 |
| POST | `/appointments` | 公开 | Client Care 预约（限流） |
| POST | `/newsletter` | 公开 | 双确认 |
| POST | `/auth/{register,login,magic-link,logout,2fa}` | 公开 | 限流 |
| GET/POST/PATCH/DELETE | `/admin/products[/:id]` | ops/manager | |
| GET/PATCH | `/admin/orders[/:id]` | ops/support | 状态机校验 |
| POST | `/admin/orders/:id/qc` | warehouse | 上传本件实拍 + 触发邮件 |
| GET/PATCH | `/admin/customers[/:id]` | support/manager | |
| CRUD | `/admin/{leads,tickets,segments,campaigns,discounts,pages,posts,staff,settings,appointments}` | 按角色 | |
| POST | `/admin/import` | manager | CSV 批量导入商品 |

统一响应 `{ data, meta? }` / `{ error: { code, message, fields? } }`。列表默认 20/页，上限 100。

### 7.2 状态机

`pending → awaiting_payment → paid → qc_pending → qc_sent → packed → shipped → delivered`，旁支 `cancelled`（仅 paid 前）、`refunded`。非法跃迁返回 409。每次跃迁写 audit log 并触发对应邮件。

### 7.3 支付（合规多 PSP）

1. **地区偏好排序：** 按买家地区展示常用支付方式（EU→Mollie/Stripe，含 iDEAL/Bancontact/SEPA；US/CA→Stripe/PayPal；其余→Stripe/PayPal）。所有 PSP 均以 Luxe Echo 真实主体、真实品类与真实商品信息开户。
2. **故障切换仅限技术原因：** PSP 不可用（超时、5xx、服务中断）时可切换到下一个 PSP，最多 1 次，并记录事件。**发卡行拒付、3DS 验证失败、PSP 风控拒绝不自动切换**——向客户展示明确提示，由客户自行选择其他支付方式或联系 Client Care。
3. **风控评分 `riskScore`**（反欺诈用途）：账单/收货国不一致 +20，一次性邮箱域名 +15，订单 > $3,000 且为新客 +25，同卡 24h 内多次失败 +20；≥ 50 进入人工审核，审核通过后再发货。
4. **3DS / SCA：** EU 订单默认启用 3DS2；高额订单（> $3,000）全地区要求 3DS。
5. Webhook 必须验签 + 幂等（`providerRef` 唯一）+ 重放保护（5 分钟窗口）。
6. 所有 PSP 的账单描述符统一为 `LUXEECHO`，方便持卡人对账、减少误拒付。

### 7.4 后台任务

| 任务 | 频率 | 说明 |
|---|---|---|
| `abandoned-bag` | 每 15 分钟 | 4h / 48h 两封，语气为"为您保留"，不发折扣码；命中即停 |
| `review-request` | 每日 | 签收后 14 天 |
| `aftercare-reminder` | 每日 | 签收后 6 个月，发送护理建议 |
| `rfm-recalc` | 每日 03:00 | 重算分群 |
| `fx-refresh` | 每小时 | 更新汇率 |
| `stock-alert` | 库存变动时 | 到货通知 |
| `sitemap-rebuild` | 每日 | |
| `search-reindex` | 商品变更时 | 防抖 30s |

---

## 8. CRM 规格

- **客户 360：** 基础信息、LTV、订单序列、退货率、工单历史、预约记录、邮件打开/点击、标签、备注、RFM 分群、尺码档案、偏好材料/颜色、来源归因。
- **线索管道：** 六阶段看板拖拽，卡片显示预估金额与停留时长；每条线索有活动时间线（电话/邮件/WhatsApp/备注）。适用于定制与 VIP 客户。
- **分群规则引擎：** AND/OR 嵌套，字段含分群、LTV、订单数、末次购买天数、品类偏好、国家、语言、标签；动态分群每日重算，静态分群手动快照。
- **营销活动：** 选分群 → 编辑（块编辑器，含商品卡块）→ 测试发送 → 排期 → 统计（送达/打开/点击/归因 GMV）。
- **工单：** 渠道（邮件/表单/WhatsApp）、SLA 计时、优先级、宏回复、订单侧栏联动、升级规则。
- **Client Care 预约：** 线上视频选品/量体建议，客户自选时段，员工确认后发日历邀请。
- **自动化：** 触发器（注册/购物袋未结/签收/低评分/退货批准/预约完成）→ 条件 → 动作（发信/打标签/建工单/进分群）。

**约束：** 每封营销邮件含退订链接与 `List-Unsubscribe` 头；退订写 `Consent` 并即时同步到发送端。

---

## 9. 管理后台

`/admin`：2FA 强制、15 分钟闲置登出、IP 白名单（可配）、全部写操作进 audit log（可按实体追溯）。

模块：仪表盘（GMV/订单/转化/退款率/待拍摄实拍/低库存/风险订单/今日预约）、商品（含 27 点质检模板、Provenance 字段、媒体拖拽排序、变体矩阵生成、CSV 导入导出）、订单（时间线、改价、拆单、发货、退款、实拍上传）、客户、CRM、预约、工单、折扣、内容（页面/Journal/媒体库）、评价审核、设置（店铺/支付/物流/税费/语言/角色/API Key）。

权限矩阵：`owner` 全部；`manager` 除员工与设置；`ops` 商品与订单；`support` 订单只读+工单+客户+预约；`warehouse` 仅 QC 与发货；`content` 仅内容与媒体。

---

## 10. 非功能要求

- **性能预算：** LCP < 2.0s（4G）、CLS < 0.05、INP < 200ms、JS < 180KB gzip、图片 AVIF/WebP + `srcset`。
- **缓存：** 静态资源 immutable；商品页 ISR 300s + 标签失效；API 私有 `no-store`。
- **SEO：** 每语言独立 URL + `hreflang`、自引用 canonical、`sitemap.xml` 分语言、`robots.txt` 屏蔽 `/admin` `/api` `/checkout`、面包屑结构化数据。
- **安全：** 密码 Argon2id、登录限流 5 次/15 分、Turnstile 防刷、CSP、HSTS、上传白名单（jpg/png/webp/mp4 ≤ 20MB）、Prisma 参数化查询、密钥仅服务端。
- **合规：** GDPR/CCPA（导出、删除、同意记录）、价格含税提示（EU 含 VAT 展示）、页脚法律信息（公司主体、Imprint、条款、隐私、退货政策）、营销内容真实（不使用虚构销量与评价数）。
- **可观测：** Sentry（前后端）、结构化日志带 `requestId`、`/api/health`、支付失败率告警。
- **备份：** 每日全量 + WAL，保留 30 天，季度恢复演练。

---

## 11. 环境与部署

`.env.example` 覆盖：`DATABASE_URL`、`REDIS_URL`、`BETTER_AUTH_SECRET`、`R2_*`、`RESEND_API_KEY`、`RESEND_FROM=Luxe Echo <hello@luxeecho.com>`、`STRIPE_*`、`PAYPAL_*`、`MOLLIE_*`、`MEILI_HOST`、`MEILI_KEY`、`TURNSTILE_*`、`SENTRY_DSN`、`DEFAULT_CURRENCY`、`FEATURE_*`。

`docker-compose.yml` 起 web、worker、postgres、redis、meilisearch。迁移用 `prisma migrate deploy`，种子分 `dev`/`staging`。生产 Fly.io 双进程组 + Neon 分支库，蓝绿发布，回滚靠镜像 tag。

---

## 12. 交付里程碑

| # | 范围 | 完成标准 |
|---|---|---|
| M1 | 脚手架、tokens、UI 基元、布局、i18n 骨架、Prisma 全量迁移、种子 40 件原创商品 | `docker compose up` 可跑，首页出图 |
| M2 | 商品列表/详情/搜索/购物袋 | 可加购，Playwright 通过 |
| M3 | 结账、支付、订单、邮件、账户 | 沙箱完成真实下单到发货全流程 |
| M4 | 后台商品/订单/客户/QC 实拍 | 全流程可后台操作 |
| M5 | CRM 全套 + 预约 + 自动化 | 分群、活动、工单、预约闭环 |
| M6 | 性能、SEO、安全、无障碍、备份、文档 | 达标 §10 全项 |

---

## 13. 英文文案（直接使用）

**13.1 Hero** — H1：`Crafted to resonate.` 副：`Leather goods, ready-to-wear and footwear, made by hand in small runs — and photographed for you, piece by piece, before they leave the atelier.` CTA：`Discover the Collection` / `Inside the Atelier`。

**13.2 服务承诺条** — `Complimentary express delivery` · `Your piece, photographed before dispatch` · `30-day returns` · `Lifetime aftercare`

**13.3 品牌支柱**
- `The Atelier Inspection` — `Twenty-seven checks by hand, from edge paint to stitch tension. Then we photograph your exact piece and send it to you before it ships.`
- `Provenance, in full` — `Every piece carries its own record: the leather, where it was finished, the hours it took, and its number in the run.`
- `Made to be kept` — `Full-grain leathers, solid hardware, resoleable construction. When something needs care, we repair it for as long as you own it.`

**13.4 Atelier 故事** — 标题：`Slow by design.` 正文：`We make in small runs because the work asks for it. A structured bag passes through more than forty pairs of hands-hours; edges are painted, dried and burnished three times; every stitch line is checked under raking light. We would rather make fewer things and stand behind every one of them.` CTA：`Read the Atelier Journal`

**13.5 品牌起源（About 首段）** — `An echo is what remains after the sound has gone — the part that stays with you. We started Luxe Echo to make things like that: quiet pieces in honest materials, finished by hand, that feel more like yours with every year you carry them.`

**13.6 品类**
- Bags：`Structured totes, soft shoulder bags and evening clutches in full-grain calf and suede. Hand-painted edges, solid brass hardware, a cotton dust bag and a numbered card with every piece.`
- Ready-to-wear：`Tailoring, knitwear and outerwear cut from our own patterns in wool, cashmere and silk — made to drape, made to last.`
- Footwear：`Loafers, boots and leather sneakers on Blake-stitched and Goodyear-welted soles. Full-grain uppers, leather linings, EU 35–46.`

**13.7 页脚** — 品牌行：`Luxe Echo — leather goods, ready-to-wear and footwear, made in small runs.` 法律行：`© {year} Luxe Echo. All rights reserved.` 链接：`Client Care` · `Shipping & Returns` · `Aftercare` · `Terms` · `Privacy` · `Imprint`

**13.8 微文案**
- 缺货：`Notify me when it returns`
- 实拍：`We photograph your exact piece before it leaves the atelier`
- 尺码：`Measurements are taken flat, in cm — our Client Care team is happy to advise on fit`
- 订阅标题：`Letters from the Atelier` 副：`New pieces, the occasional story from the workshop. Never more than twice a month.`
- 加购按钮：`Add to Bag`
- 订单邮件签名：`— Client Care, Luxe Echo · care@luxeecho.com`

---

## 14. 验收清单

- [ ] 三语言下单全流程无阻断
- [ ] 库存并发不超卖（100 并发压测）
- [ ] PSP 技术故障时切换成功；发卡行/风控拒付不自动切换；Webhook 重放不重复入账
- [ ] 越权访问 `/admin` 全部 403
- [ ] 审计日志覆盖所有写操作
- [ ] Lighthouse 移动端四项 ≥ 90
- [ ] 键盘可完成加购到支付
- [ ] 商品/订单/客户 CSV 往返导入导出无损
- [ ] 备份恢复演练成功
- [ ] 品牌常量全站无残留变体（无 luxeecho.co 等错写）
- [ ] 全站无其他品牌名称、标志性款式名或"replica / mirror / 1:1 / dupe / same factory"类字样（CI 中 `npm run lint:brand` 检查）
