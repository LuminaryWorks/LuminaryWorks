import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { ALL_ENTITIES } from "../database/entities";
import { AccountController } from "./account.controller";
import { AccountService } from "./account.service";
import { ImportController } from "./import.controller";

@Module({
  imports: [TypeOrmModule.forFeature(ALL_ENTITIES)],
  controllers: [AccountController, ImportController],
  providers: [AccountService],
})
export class AccountModule {}
