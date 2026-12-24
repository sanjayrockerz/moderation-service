import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";

@Injectable()
export class HealthService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  liveness(): { status: "ok" } {
    return { status: "ok" };
  }

  async assertReady(): Promise<{ status: "ok" }> {
    try {
      await this.prisma.ping();
      return { status: "ok" };
    } catch {
      throw new ServiceUnavailableException("not_ready");
    }
  }
}
