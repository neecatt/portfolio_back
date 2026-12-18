import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProjectDto } from './create-project.dto';
import { UpdateProjectDto } from './update-project.dto';

const base = {
  title: 'Project',
  description: 'Description',
  techStack: ['TypeScript'],
};

const errorFields = async (
  cls: typeof CreateProjectDto | typeof UpdateProjectDto,
  body: Record<string, unknown>,
): Promise<string[]> => {
  const errors = await validate(plainToInstance(cls, body));
  return errors.map((error) => error.property);
};

describe('CreateProjectDto', () => {
  it('accepts a body without the new optional fields', async () => {
    expect(await errorFields(CreateProjectDto, base)).toEqual([]);
  });

  it('accepts thumbnail, featured and sortOrder', async () => {
    expect(
      await errorFields(CreateProjectDto, {
        ...base,
        thumbnail: 'projects/cover.png',
        featured: true,
        sortOrder: 3,
      }),
    ).toEqual([]);
  });

  it('accepts a null thumbnail to clear it', async () => {
    expect(await errorFields(UpdateProjectDto, { thumbnail: null })).toEqual(
      [],
    );
  });

  it('rejects wrong types for featured and sortOrder', async () => {
    expect(
      await errorFields(CreateProjectDto, {
        ...base,
        featured: 'yes',
        sortOrder: 1.5,
      }),
    ).toEqual(['featured', 'sortOrder']);
  });

  it('rejects a negative sortOrder', async () => {
    expect(await errorFields(UpdateProjectDto, { sortOrder: -1 })).toEqual([
      'sortOrder',
    ]);
  });

  it('accepts http(s) links and empty links', async () => {
    expect(
      await errorFields(CreateProjectDto, {
        ...base,
        githubLink: 'https://github.com/example/repo',
        websiteLink: '',
      }),
    ).toEqual([]);
    expect(await errorFields(UpdateProjectDto, { websiteLink: null })).toEqual(
      [],
    );
  });

  it('rejects links that are not http(s), such as javascript:', async () => {
    expect(
      await errorFields(CreateProjectDto, {
        ...base,
        githubLink: 'javascript:alert(1)',
        websiteLink: 'ftp://example.com/file',
      }),
    ).toEqual(['githubLink', 'websiteLink']);
    expect(
      await errorFields(UpdateProjectDto, { websiteLink: 'example.com' }),
    ).toEqual(['websiteLink']);
  });
});
