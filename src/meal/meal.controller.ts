import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { RangeDto } from '../common/common.dto';
import { ParseDayPipe } from '../common/parseDay.pipe';
import { Upload } from '../common/upload';
import {
  EstimateMealDto,
  SaveFavouriteDto,
  SaveMealDto,
  WaterDto,
} from './meal.dto';
import { MealService } from './meal.service';

@ApiTags('Meals')
@ApiBearerAuth()
@Controller()
export class MealController {
  constructor(private readonly meals: MealService) {}

  @Get('meals')
  async getAll(@CurrentUser() me: Session, @Query() { from, to }: RangeDto) {
    const [items, water] = await Promise.all([
      this.meals.getRange(me.id, from, to),
      this.meals.getWater(me.id, from, to),
    ]);
    return { items, water };
  }

  /** A meal from a photo, a description or both; the photo isn't kept. */
  @ApiConsumes('multipart/form-data')
  @Post('meals/estimate')
  @HttpCode(200)
  @UseInterceptors(Upload(['image/jpeg', 'image/png', 'image/webp'], 8))
  estimate(
    @Body() { text }: EstimateMealDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.meals.estimate(text, file);
  }

  @Post('meals')
  create(@CurrentUser() me: Session, @Body() dto: SaveMealDto) {
    return this.meals.create(me.id, dto);
  }

  @Put('meals/:id')
  @HttpCode(204)
  update(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveMealDto,
  ) {
    return this.meals.update(me.id, id, dto);
  }

  @Delete('meals/:id')
  @HttpCode(204)
  remove(@CurrentUser() me: Session, @Param('id', ParseIntPipe) id: number) {
    return this.meals.remove(me.id, id);
  }

  @Get('favourite-meals')
  async favourites(@CurrentUser() me: Session) {
    return { items: await this.meals.getFavourites(me.id) };
  }

  @Post('favourite-meals')
  createFavourite(@CurrentUser() me: Session, @Body() dto: SaveFavouriteDto) {
    return this.meals.createFavourite(me.id, dto);
  }

  @Delete('favourite-meals/:id')
  @HttpCode(204)
  removeFavourite(
    @CurrentUser() me: Session,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.meals.removeFavourite(me.id, id);
  }

  @Put('water/:day')
  @HttpCode(204)
  saveWater(
    @CurrentUser() me: Session,
    @Param('day', ParseDayPipe) day: string,
    @Body() { ml }: WaterDto,
  ) {
    return this.meals.saveWater(me.id, day, ml);
  }
}
