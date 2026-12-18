import { NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { S3Service } from 'src/s3/s3.service';
import { ProjectsService } from './projects.service';

type ProjectRow = {
  id: number;
  title: string;
  description: string;
  githubLink: string | null;
  websiteLink: string | null;
  category: string;
  thumbnail: string | null;
  featured: boolean;
  sortOrder: number;
  techStack: { id: number; name: string }[];
};

const makeProject = (overrides: Partial<ProjectRow> = {}): ProjectRow => ({
  id: 1,
  title: 'Project',
  description: 'Description',
  githubLink: null,
  websiteLink: null,
  category: 'AI',
  thumbnail: null,
  featured: false,
  sortOrder: 0,
  techStack: [],
  ...overrides,
});

describe('ProjectsService', () => {
  let prisma: {
    projects: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    techStack: { findMany: jest.Mock };
  };
  let s3: { generateViewUrl: jest.Mock };
  let service: ProjectsService;

  beforeEach(() => {
    prisma = {
      projects: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      techStack: { findMany: jest.fn().mockResolvedValue([]) },
    };
    s3 = {
      generateViewUrl: jest
        .fn()
        .mockImplementation((key: string) =>
          Promise.resolve(`https://signed.example/${key}`),
        ),
    };
    service = new ProjectsService(
      prisma as unknown as PrismaService,
      s3 as unknown as S3Service,
    );
  });

  describe('findAll', () => {
    it('orders by sortOrder, then id', async () => {
      prisma.projects.findMany.mockResolvedValue([]);

      await service.findAll();

      expect(prisma.projects.findMany).toHaveBeenCalledWith({
        include: { techStack: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
    });

    it('adds thumbnailUrl for keys, external URLs and missing thumbnails', async () => {
      prisma.projects.findMany.mockResolvedValue([
        makeProject({ id: 1, thumbnail: 'projects/cover.png' }),
        makeProject({ id: 2, thumbnail: 'https://cdn.example/cover.png' }),
        makeProject({ id: 3, thumbnail: null }),
      ]);

      const result = await service.findAll();

      expect(result.map((project) => project.thumbnailUrl)).toEqual([
        'https://signed.example/projects/cover.png',
        'https://cdn.example/cover.png',
        null,
      ]);
      expect(result[0].thumbnail).toBe('projects/cover.png');
      expect(s3.generateViewUrl).toHaveBeenCalledTimes(1);
      expect(s3.generateViewUrl).toHaveBeenCalledWith('projects/cover.png');
    });

    it('returns a null thumbnailUrl when signing fails', async () => {
      prisma.projects.findMany.mockResolvedValue([
        makeProject({ thumbnail: 'projects/cover.png' }),
      ]);
      s3.generateViewUrl.mockRejectedValue(new Error('Missing credentials'));

      const result = await service.findAll();

      expect(result[0].thumbnailUrl).toBeNull();
    });
  });

  describe('findOne', () => {
    it('returns the project with a thumbnailUrl', async () => {
      prisma.projects.findUnique.mockResolvedValue(
        makeProject({ id: 7, thumbnail: 'projects/seven.png' }),
      );

      const result = await service.findOne(7);

      expect(result.thumbnailUrl).toBe(
        'https://signed.example/projects/seven.png',
      );
    });

    it('throws NotFoundException for a missing project', async () => {
      prisma.projects.findUnique.mockResolvedValue(null);

      await expect(service.findOne(404)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('passes thumbnail, featured and sortOrder through on create', async () => {
    prisma.projects.create.mockResolvedValue(makeProject());

    await service.create({
      title: 'New',
      description: 'Desc',
      techStack: [],
      thumbnail: 'projects/new.png',
      featured: true,
      sortOrder: 2,
    });

    expect(prisma.projects.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        thumbnail: 'projects/new.png',
        featured: true,
        sortOrder: 2,
      }),
    });
  });

  it('ignores fields that are not project columns', async () => {
    prisma.projects.update.mockResolvedValue(makeProject());
    prisma.projects.create.mockResolvedValue(makeProject());
    const echoedBack = {
      id: 3,
      title: 'Edited',
      thumbnailUrl: 'https://signed.example/projects/cover.png',
      techStack: [],
    };

    await service.update(3, echoedBack as unknown as { title: string });
    await service.create({
      ...echoedBack,
      description: 'Desc',
    } as unknown as { title: string; description: string; techStack: [] });

    expect(prisma.projects.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: {
        title: 'Edited',
        techStack: { set: [], connectOrCreate: [] },
      },
    });
    expect(prisma.projects.create).toHaveBeenCalledWith({
      data: {
        title: 'Edited',
        description: 'Desc',
        techStack: { connectOrCreate: [] },
      },
    });
  });

  it('replaces the tech stack on update, so removed tech is dropped', async () => {
    prisma.projects.update.mockResolvedValue(makeProject());

    await service.update(3, { techStack: ['Go'] });

    expect(prisma.projects.update.mock.calls[0][0].data.techStack).toEqual({
      set: [],
      connectOrCreate: [
        { where: { id: undefined, name: 'Go' }, create: { name: 'Go' } },
      ],
    });
  });

  it('passes featured and sortOrder through on update', async () => {
    prisma.projects.update.mockResolvedValue(makeProject());

    await service.update(3, { featured: false, sortOrder: 5 });

    expect(prisma.projects.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { featured: false, sortOrder: 5 },
    });
  });
});
