import { EntitlementException } from "../src/common/errors";
import { OrdersService } from "../src/modules/orders/orders.service";

const createdAt = new Date("2026-12-08T12:27:00.000Z");
const updatedAt = new Date("2026-12-08T12:28:00.000Z");

const row = {
  id: "ord-1",
  subjectId: "user-a",
  subjectKind: "USER",
  productCode: "blockyedu",
  planCode: null,
  offeringSku: "blockyedu.credits.6500",
  interval: "once",
  status: "fulfilled",
  amountCents: 1000,
  currency: "USD",
  paymentProvider: "creem",
  returnUrl: "https://pay.example/return?token=secret",
  providerRef: "creem_secret",
  metadata: { offeringKind: "ai_credit_pack", resourceRef: "6500", note: "internal" },
  createdAt,
  updatedAt,
};

function serviceWith(qb: Record<string, jest.Mock>) {
  const orders = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
  const service = new OrdersService(
    {} as never,
    orders as never,
    {} as never,
    {} as never,
    {} as never,
    undefined,
    { record: jest.fn() } as never,
    {} as never,
  );
  return service;
}

function queryBuilder(result: unknown[] = [row], total = 1) {
  return {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([result, total]),
  };
}

describe("listOwnedOrders", () => {
  it("returns only the caller subject and drops private fields", async () => {
    const qb = queryBuilder();
    const service = serviceWith(qb);
    const page = await service.listOwnedOrders({
      subjectId: " user-a ",
      productCode: "blockyedu",
      page: 1,
      pageSize: 8,
    });

    expect(qb.where).toHaveBeenCalledWith("o.subjectId = :subjectId", { subjectId: "user-a" });
    expect(qb.andWhere).toHaveBeenCalledWith("o.productCode = :productCode", {
      productCode: "blockyedu",
    });
    expect(qb.take).toHaveBeenCalledWith(8);
    expect(page).toEqual({
      page: 1,
      pageSize: 8,
      total: 1,
      items: [
        {
          id: "ord-1",
          status: "fulfilled",
          productCode: "blockyedu",
          planCode: null,
          offeringSku: "blockyedu.credits.6500",
          interval: "once",
          amountCents: 1000,
          amountMinor: 1000,
          currency: "USD",
          paymentProvider: "creem",
          kind: "ai_credit_pack",
          resourceRef: "6500",
          createdAt: createdAt.toISOString(),
          updatedAt: updatedAt.toISOString(),
        },
      ],
    });
    expect(page.items[0]).not.toHaveProperty("subjectId");
    expect(page.items[0]).not.toHaveProperty("returnUrl");
    expect(page.items[0]).not.toHaveProperty("providerRef");
    expect(page.items[0]).not.toHaveProperty("metadata");
  });

  it("caps page size and skips a product filter when none is given", async () => {
    const qb = queryBuilder([], 0);
    const service = serviceWith(qb);
    const page = await service.listOwnedOrders({ subjectId: "user-a", pageSize: 500 });
    expect(qb.andWhere).not.toHaveBeenCalled();
    expect(qb.take).toHaveBeenCalledWith(50);
    expect(page.pageSize).toBe(50);
    expect(page.total).toBe(0);
  });

  it("rejects a missing subject before querying", async () => {
    const qb = queryBuilder();
    const service = serviceWith(qb);
    await expect(service.listOwnedOrders({ subjectId: "  " })).rejects.toBeInstanceOf(
      EntitlementException,
    );
    expect(qb.where).not.toHaveBeenCalled();
  });
});
