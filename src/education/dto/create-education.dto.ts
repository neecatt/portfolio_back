import {
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class CreateEducationDto {
  /** The degree or programme, e.g. "M.Sc. Artificial Intelligence". */
  @IsString()
  @MinLength(1)
  title: string;

  /** Free text; the site shows one line per paragraph. */
  @IsString()
  description: string;

  @IsDateString()
  dateStarted: string;

  /** Leave empty while studying. */
  @IsOptional()
  @IsDateString()
  dateEnded?: string | null;

  @IsString()
  @MinLength(1)
  school: string;

  @IsString()
  location: string;

  @IsBoolean()
  current: boolean;
}
