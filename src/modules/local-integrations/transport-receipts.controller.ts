import {
  Body,
  Controller,
  Inject,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { LocalSourceGuard } from "./local-source.guard.js";
import { SyntheticTransportReceipts } from "./transport-receipts.service.js";

@Controller("internal/synthetic/transport/:source")
@UseGuards(LocalSourceGuard)
export class SyntheticTransportReceiptsController {
  constructor(
    @Inject(SyntheticTransportReceipts)
    private readonly receipts: SyntheticTransportReceipts,
  ) {}
  @Post("receipts")
  async receive(@Body() body: unknown, @Param("source") source: string) {
    if (source !== "realtime") throw new NotFoundException();
    try {
      return await this.receipts.receive(body);
    } catch {
      throw new ServiceUnavailableException("Synthetic receipt unavailable");
    }
  }
}
