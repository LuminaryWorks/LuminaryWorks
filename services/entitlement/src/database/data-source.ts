import "reflect-metadata";
import { DataSource } from "typeorm";
import { ALL_ENTITIES } from "./entities";
import { InitialSchema1730000000000 } from "./migrations/1730000000000-InitialSchema";
import { Todo3Extensions1730100000000 } from "./migrations/1730100000000-Todo3Extensions";
import { OutboxLeaseClaim1730200000000 } from "./migrations/1730200000000-OutboxLeaseClaim";
import { ProductTrialPolicy1730300000000 } from "./migrations/1730300000000-ProductTrialPolicy";
import { PromotionRedemptions1730400000000 } from "./migrations/1730400000000-PromotionRedemptions";
import { PricedCatalog1730500000000 } from "./migrations/1730500000000-PricedCatalog";
import { ResourceAllocations1730600000000 } from "./migrations/1730600000000-ResourceAllocations";
import { PolicyAcceptanceAndCleanup1730700000000 } from "./migrations/1730700000000-PolicyAcceptanceAndCleanup";
import { PaymentPlatform1730800000000 } from "./migrations/1730800000000-PaymentPlatform";
import { BillingProfilePayerType1730900000000 } from "./migrations/1730900000000-BillingProfilePayerType";
import { PaymentChannelLifecycle1731000000000 } from "./migrations/1731000000000-PaymentChannelLifecycle";
import { PaymentCatalogOrder1731100000000 } from "./migrations/1731100000000-PaymentCatalogOrder";
import { ProductIsolation1731200000000 } from "./migrations/1731200000000-ProductIsolation";
import { OfferingKindResourceRef1731300000000 } from "./migrations/1731300000000-OfferingKindResourceRef";
import { OrderIntervalOnce1731400000000 } from "./migrations/1731400000000-OrderIntervalOnce";

const url =
  process.env.ENTITLEMENT_DATABASE_URL ??
  "postgres://entitlement:CHANGE_ME@127.0.0.1:5433/entitlement";

export default new DataSource({
  type: "postgres",
  url,
  entities: ALL_ENTITIES,
  migrations: [
    InitialSchema1730000000000,
    Todo3Extensions1730100000000,
    OutboxLeaseClaim1730200000000,
    ProductTrialPolicy1730300000000,
    PromotionRedemptions1730400000000,
    PricedCatalog1730500000000,
    ResourceAllocations1730600000000,
    PolicyAcceptanceAndCleanup1730700000000,
    PaymentPlatform1730800000000,
    BillingProfilePayerType1730900000000,
    PaymentChannelLifecycle1731000000000,
    PaymentCatalogOrder1731100000000,
    ProductIsolation1731200000000,
    OfferingKindResourceRef1731300000000,
    OrderIntervalOnce1731400000000,
  ],
  synchronize: false,
});
