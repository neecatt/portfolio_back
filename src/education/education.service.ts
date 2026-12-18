import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateEducationDto } from './dto/create-education.dto';
import { UpdateEducationDto } from './dto/update-education.dto';

/** Columns a client may write. Anything else in the body (id, …) is ignored. */
const EDUCATION_COLUMNS = [
  'title',
  'description',
  'dateStarted',
  'dateEnded',
  'school',
  'location',
  'current',
] as const;

type TEducationColumn = (typeof EDUCATION_COLUMNS)[number];

const DATE_COLUMNS: ReadonlySet<TEducationColumn> = new Set([
  'dateStarted',
  'dateEnded',
]);

/**
 * Keeps only real columns and turns date strings into Dates: Prisma rejects
 * date-only strings such as "2024-10-01", which is what date inputs send.
 */
const pickEducationColumns = (
  dto: CreateEducationDto | UpdateEducationDto,
): Pick<Prisma.EducationUncheckedUpdateInput, TEducationColumn> => {
  const data: Record<string, unknown> = {};
  for (const column of EDUCATION_COLUMNS) {
    const value = dto[column];
    if (value === undefined) continue;
    data[column] =
      DATE_COLUMNS.has(column) && typeof value === 'string'
        ? new Date(value)
        : value;
  }
  return data;
};

@Injectable()
export class EducationService {
  constructor(private readonly prisma: PrismaService) {}

  create(createEducationDto: CreateEducationDto) {
    return this.prisma.education.create({
      data: pickEducationColumns(
        createEducationDto,
      ) as Prisma.EducationUncheckedCreateInput,
    });
  }

  /** Current studies first, then newest first. */
  findAll() {
    return this.prisma.education.findMany({
      orderBy: [{ current: 'desc' }, { dateStarted: 'desc' }, { id: 'desc' }],
    });
  }

  async findOne(id: number) {
    const education = await this.prisma.education.findUnique({
      where: { id },
    });
    if (!education) {
      throw new NotFoundException(`Education with id ${id} not found`);
    }
    return education;
  }

  async update(id: number, updateEducationDto: UpdateEducationDto) {
    await this.findOne(id);
    return this.prisma.education.update({
      where: { id },
      data: pickEducationColumns(updateEducationDto),
    });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.education.delete({ where: { id } });
  }
}
