import "reflect-metadata";
import { DataSource } from "typeorm";
import { ALL_ENTITIES } from "./entities";
import { AccountSchema1750000000000 } from "./migrations/1750000000000-AccountSchema";

const url =
  process.env.ACCOUNT_DATABASE_URL ?? "postgres://account:CHANGE_ME@127.0.0.1:5433/account";

export default new DataSource({
  type: "postgres",
  url,
  entities: ALL_ENTITIES,
  migrations: [AccountSchema1750000000000],
  synchronize: false,
});
