import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'jdupont', description: 'Identifiant AD (sAMAccountName)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(256)
  username!: string;

  @ApiProperty({ example: 'motdepasse', description: 'Mot de passe Active Directory' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  password!: string;
}
