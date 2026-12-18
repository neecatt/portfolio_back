import { Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaService } from './prisma/prisma.service';
import { EducationModule } from './education/education.module';
import { ExperienceModule } from './experience/experience.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProjectsModule } from './projects/projects.module';
import { ResumeModule } from './resume/resume.module';
import { S3Module } from './s3/s3.module';

@Module({
  imports: [
    AuthModule,
    EducationModule,
    ExperienceModule,
    PrismaModule,
    ProjectsModule,
    ResumeModule,
    S3Module,
  ],
  controllers: [AppController],
  providers: [AppService, PrismaService],
})
export class AppModule implements NestModule {
  configure() {
    console.log('AppModule configured');
  }
}
