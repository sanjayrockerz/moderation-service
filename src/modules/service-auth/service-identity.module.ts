import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { ServiceIdentityService } from "./service-identity.js";

@Module({
  imports: [ConfigModule],
  providers: [ServiceIdentityService],
  exports: [ServiceIdentityService, ConfigModule],
})
export class ServiceIdentityModule {}
