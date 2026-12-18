import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { S3Service } from 'src/s3/s3.service';

type ProjectWithTechStack = Prisma.ProjectsGetPayload<{
  include: { techStack: true };
}>;

export type ProjectResponse = ProjectWithTechStack & {
  thumbnailUrl: string | null;
};

type ProjectColumns = Omit<CreateProjectDto, 'techStack'>;

// Columns a request may write. The admin panel sends whole project objects
// back (id, techStack objects, computed thumbnailUrl), and the global
// ValidationPipe doesn't strip unknown fields, so pick what Prisma accepts.
const PROJECT_COLUMNS: (keyof ProjectColumns)[] = [
  'title',
  'description',
  'githubLink',
  'websiteLink',
  'category',
  'thumbnail',
  'featured',
  'sortOrder',
];

const pickProjectColumns = (
  dto: Partial<CreateProjectDto>,
): Partial<ProjectColumns> => {
  const data: Partial<ProjectColumns> = {};
  for (const key of PROJECT_COLUMNS) {
    if (dto[key] !== undefined) {
      Object.assign(data, { [key]: dto[key] });
    }
  }
  return data;
};

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly s3: S3Service,
  ) {}

  private async resolveThumbnailUrl(
    thumbnail: string | null,
  ): Promise<string | null> {
    if (!thumbnail) {
      return null;
    }
    if (/^https?:\/\//i.test(thumbnail)) {
      return thumbnail;
    }
    try {
      return await this.s3.generateViewUrl(thumbnail);
    } catch {
      this.logger.warn('Could not sign a project thumbnail URL');
      return null;
    }
  }

  private async withThumbnailUrl(
    project: ProjectWithTechStack,
  ): Promise<ProjectResponse> {
    return {
      ...project,
      thumbnailUrl: await this.resolveThumbnailUrl(project.thumbnail),
    };
  }

  async create(createProjectDto: CreateProjectDto) {
    const { techStack } = createProjectDto;
    const projectData = pickProjectColumns(createProjectDto);

    const existingTechStack = await this.prisma.techStack.findMany({
      where: {
        name: {
          in: techStack,
        },
      },
    });

    const existingTechStackMap = new Map(
      existingTechStack.map((item) => [item.name, item.id]),
    );

    const techStackData = techStack.map((name) => ({
      where: { id: existingTechStackMap.get(name) || undefined, name },
      create: { name },
    }));

    return await this.prisma.projects.create({
      data: {
        ...(projectData as ProjectColumns),
        techStack: {
          connectOrCreate: techStackData,
        },
      },
    });
  }

  async findAll(): Promise<ProjectResponse[]> {
    const projects = await this.prisma.projects.findMany({
      include: {
        techStack: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    return Promise.all(
      projects.map((project) => this.withThumbnailUrl(project)),
    );
  }

  async findOne(id: number): Promise<ProjectResponse> {
    const existingProject = await this.prisma.projects.findUnique({
      where: {
        id,
      },
      include: {
        techStack: true,
      },
    });
    if (!existingProject) {
      throw new NotFoundException(`Project with id ${id} not found`);
    }
    return this.withThumbnailUrl(existingProject);
  }

  async update(id: number, updateProjectDto: UpdateProjectDto) {
    const { techStack } = updateProjectDto;
    const projectData = pickProjectColumns(updateProjectDto);

    let techStackData = [];
    if (techStack) {
      const existingTechStack = await this.prisma.techStack.findMany({
        where: {
          name: {
            in: techStack,
          },
        },
      });

      const existingTechStackMap = new Map(
        existingTechStack.map((item) => [item.name, item.id]),
      );

      techStackData = techStack.map((name) => ({
        where: { id: existingTechStackMap.get(name) || undefined, name },
        create: { name },
      }));
    }

    return await this.prisma.projects.update({
      where: {
        id,
      },
      data: {
        ...projectData,
        // Replace the list: without `set`, removed tech stayed attached.
        ...(techStack && {
          techStack: {
            set: [],
            connectOrCreate: techStackData,
          },
        }),
      },
    });
  }

  async remove(id: number) {
    const existingProject = await this.prisma.projects.findUnique({
      where: {
        id,
      },
    });

    if (!existingProject) {
      throw new NotFoundException(`Project with id ${id} not found`);
    }

    const project = await this.prisma.projects.delete({
      where: {
        id,
      },
    });

    return project;
  }
}
