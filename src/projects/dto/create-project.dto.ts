import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Min,
  ValidateIf,
} from 'class-validator';

/** Links are rendered as hrefs on the public site: http(s) only, or empty. */
const SAFE_LINK = { protocols: ['http', 'https'], require_protocol: true };
const isSet = (_: object, value: unknown) =>
  value !== undefined && value !== null && value !== '';

export class CreateProjectDto {
  @IsString()
  title: string;

  @IsString()
  description: string;

  @ValidateIf(isSet)
  @IsString()
  @IsUrl(SAFE_LINK, { message: 'githubLink must be an http(s) URL' })
  githubLink?: string;

  @ValidateIf(isSet)
  @IsString()
  @IsUrl(SAFE_LINK, { message: 'websiteLink must be an http(s) URL' })
  websiteLink?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsArray()
  @IsString({ each: true })
  techStack: string[];

  @IsOptional()
  @IsString()
  thumbnail?: string | null;

  @IsOptional()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
