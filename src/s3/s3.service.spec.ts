import { NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { S3Service } from './s3.service';

describe('S3Service.generateResumeDownloadUrl', () => {
  let findFirst: jest.Mock;
  let service: S3Service;

  beforeEach(() => {
    findFirst = jest.fn();
    service = new S3Service({
      resume: { findFirst },
    } as unknown as PrismaService);
  });

  it('signs the key a résumé points at', async () => {
    findFirst.mockResolvedValue({ id: 1 });
    const url = await service.generateResumeDownloadUrl('resume.pdf');
    expect(findFirst).toHaveBeenCalledWith({
      where: { link: 'resume.pdf' },
      select: { id: true },
    });
    expect(url).toContain('resume.pdf');
  });

  it('refuses any other object in the bucket', async () => {
    findFirst.mockResolvedValue(null);
    await expect(
      service.generateResumeDownloadUrl('projects/private-draft.png'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses an empty or repeated filename without a lookup', async () => {
    await expect(service.generateResumeDownloadUrl('')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.generateResumeDownloadUrl(['a', 'b'] as unknown as string),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
