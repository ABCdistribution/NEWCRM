import { Body, Controller, Get, HttpCode, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LimiteurConnexion } from './limiteur-connexion';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly limiteur: LimiteurConnexion,
  ) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authentifie via Active Directory (LDAP) et renvoie un JWT de session' })
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ip = req.ip ?? 'inconnue';
    this.limiteur.reserver(dto.username, ip);
    try {
      const res = await this.auth.login(dto.username, dto.password);
      this.limiteur.succes(dto.username, ip);
      return res;
    } catch (e) {
      // Seuls les refus d'authentification comptent, pas une panne de l'AD.
      if (!(e instanceof UnauthorizedException)) this.limiteur.annuler(dto.username, ip);
      throw e;
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Retourne l'utilisateur courant (JWT requis)" })
  me(@CurrentUser() user: unknown) {
    return user;
  }
}
