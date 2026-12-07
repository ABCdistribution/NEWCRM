import { Module } from '@nestjs/common';
import { ArticlesController } from './articles.controller';
import { ArticlesService } from './articles.service';
import { StockImportService } from './stock-import.service';

@Module({
  controllers: [ArticlesController],
  providers: [ArticlesService, StockImportService],
})
export class ArticlesModule {}
