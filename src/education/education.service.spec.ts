import { NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { EducationService } from './education.service';

const row = {
  id: 1,
  title: 'B.Sc. Computer Science',
  description: 'Thesis on speech models',
  dateStarted: new Date('2019-09-01'),
  dateEnded: null,
  school: 'Example University',
  location: 'Example City',
  current: true,
};

describe('EducationService', () => {
  let prisma: {
    education: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let service: EducationService;

  beforeEach(() => {
    prisma = {
      education: {
        findMany: jest.fn().mockResolvedValue([row]),
        findUnique: jest.fn().mockResolvedValue(row),
        create: jest
          .fn()
          .mockImplementation(({ data }) => ({ id: 2, ...data })),
        update: jest
          .fn()
          .mockImplementation(({ data }) => ({ ...row, ...data })),
        delete: jest.fn().mockResolvedValue(row),
      },
    };
    service = new EducationService(prisma as unknown as PrismaService);
  });

  it('lists current studies first, then newest first', async () => {
    await service.findAll();
    expect(prisma.education.findMany).toHaveBeenCalledWith({
      orderBy: [{ current: 'desc' }, { dateStarted: 'desc' }, { id: 'desc' }],
    });
  });

  it('creates with only real columns', async () => {
    await service.create({
      title: row.title,
      description: row.description,
      dateStarted: '2019-09-01',
      dateEnded: null,
      school: row.school,
      location: row.location,
      current: true,
      id: 99,
    } as never);
    expect(prisma.education.create).toHaveBeenCalledWith({
      data: {
        title: row.title,
        description: row.description,
        dateStarted: new Date('2019-09-01'),
        dateEnded: null,
        school: row.school,
        location: row.location,
        current: true,
      },
    });
  });

  it('turns date-only strings into Dates, as Prisma requires', async () => {
    await service.update(1, { dateEnded: '2023-07-31' });
    const { data } = prisma.education.update.mock.calls[0][0];
    expect(data.dateEnded).toBeInstanceOf(Date);
    expect(data.dateEnded.toISOString()).toBe('2023-07-31T00:00:00.000Z');
  });

  it('updates only the fields sent, ignoring echoed ones', async () => {
    await service.update(1, { current: false, id: 1 } as never);
    expect(prisma.education.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { current: false },
    });
  });

  it('throws NotFound for a missing id on read, update and delete', async () => {
    prisma.education.findUnique.mockResolvedValue(null);
    await expect(service.findOne(5)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(5, { current: false })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.remove(5)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.education.update).not.toHaveBeenCalled();
    expect(prisma.education.delete).not.toHaveBeenCalled();
  });
});
