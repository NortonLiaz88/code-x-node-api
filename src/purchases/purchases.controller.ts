import { Controller, Get, Post, Body } from '@nestjs/common';
import { PurchasesService } from './purchases.service';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { CurrentUser } from 'src/main/decorators/current-user.decorator';
import { Roles } from 'src/main/usecases/auth/roles.guard';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

@ApiBearerAuth()
@ApiTags('purchases')
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  // Only for admins until the store charges diamonds for an item (MVP 4).
  @Post()
  @Roles('ADMIN')
  buyNewItem(
    @CurrentUser() currentUser: any,
    @Body() createPurchaseDto: CreatePurchaseDto,
  ) {
    return this.purchasesService.create(
      currentUser.payload.id,
      createPurchaseDto,
    );
  }

  @Get()
  findAll(@CurrentUser() currentUser: any) {
    return this.purchasesService.findAll(currentUser.payload.id);
  }

  @Get('/me')
  findMyAssets(@CurrentUser() currentUser: any) {
    return this.purchasesService.findMyAssets(currentUser.payload.id);
  }
}
