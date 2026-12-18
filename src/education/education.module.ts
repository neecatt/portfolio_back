import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PrismaService } from 'src/prisma/prisma.service';
import { EducationController } from './education.controller';
import { EducationService } from './education.service';

@Module({
  imports: [PrismaModule],
  controllers: [EducationController],
  providers: [EducationService, PrismaService],
})
export class EducationModule {}
