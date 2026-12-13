import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { AccountModule } from "./account/account.module";
import accountConfig, { type AccountConfig } from "./config/account.config";
import { ALL_ENTITIES } from "./database/entities";
import { AccountSchema1750000000000 } from "./database/migrations/1750000000000-AccountSchema";
import { HealthModule } from "./health/health.module";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [accountConfig],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const account = config.getOrThrow<AccountConfig>("account");
        return {
          type: "postgres" as const,
          url: account.databaseUrl,
          entities: ALL_ENTITIES,
          synchronize: false,
          logging: false,
          migrations: [AccountSchema1750000000000],
          migrationsRun: account.migrationsRun,
        };
      },
    }),
    HealthModule,
    AccountModule,
  ],
})
export class AppModule {}
