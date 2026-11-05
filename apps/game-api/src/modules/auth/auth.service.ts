import { createHash, randomUUID } from 'crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import { PrismaService } from '../../database/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import {
  InvalidCredentialsException,
  EmailAlreadyExistsException,
  UsernameAlreadyExistsException,
  InvalidTokenException,
} from '../../common/exceptions/game.exceptions';

/**
 * Refresh tokens are looked up by hash, so the hash must come out the same every time. Argon2 salts
 * each call and can't be used here. A signed token has far too much entropy to guess, which is the
 * case slow password hashes exist for, so SHA-256 is enough.
 */
function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    // Check if email exists
    const existingUserByEmail = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existingUserByEmail) {
      throw new EmailAlreadyExistsException();
    }

    // Check if username exists
    const existingUserByUsername = await this.prisma.player.findUnique({
      where: { username: dto.username },
    });
    if (existingUserByUsername) {
      throw new UsernameAlreadyExistsException();
    }

    // Hash password
    const passwordHash = await argon2.hash(dto.password);

    // Create user and player in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      // Create user
      const user = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          status: 'ACTIVE',
        },
      });

      // Create player
      const player = await tx.player.create({
        data: {
          userId: user.id,
          username: dto.username,
          level: 1,
          exp: 0,
        },
      });

      return { user, player };
    });

    // Generate tokens
    const tokens = await this.generateTokens(result.user.id, result.player.id);

    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        status: result.user.status,
        createdAt: result.user.createdAt,
      },
      player: {
        id: result.player.id,
        username: result.player.username,
        level: result.player.level,
        exp: result.player.exp.toString(),
        civilizationId: result.player.civilizationId,
        createdAt: result.player.createdAt,
      },
      tokens,
    };
  }

  async login(dto: LoginDto) {
    // Find user by email
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        player: true,
      },
    });

    if (!user) {
      throw new InvalidCredentialsException();
    }

    // Verify password
    const isPasswordValid = await argon2.verify(user.passwordHash, dto.password);
    if (!isPasswordValid) {
      throw new InvalidCredentialsException();
    }

    // Check if account is blocked
    if (user.status === 'BLOCKED') {
      throw new InvalidCredentialsException('Account is blocked');
    }

    // Generate tokens
    const tokens = await this.generateTokens(user.id, user.player.id);

    return {
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
      },
      player: {
        id: user.player.id,
        username: user.player.username,
        level: user.player.level,
        exp: user.player.exp.toString(),
        civilizationId: user.player.civilizationId,
      },
      tokens,
    };
  }

  async refreshToken(refreshToken: string) {
    let payload: { userId: string; playerId: string };
    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get('refreshToken.secret'),
      });
    } catch {
      throw new InvalidTokenException();
    }

    // Each token works once. Claiming it in one statement stops two requests both spending it.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null, expiresAt: { gt: new Date() } },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new InvalidTokenException();
    }

    // Blocking an account must also end its sessions.
    const user = await this.validateUser(payload.userId);
    if (!user) {
      throw new InvalidTokenException();
    }

    return this.generateTokens(payload.userId, payload.playerId);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { message: 'Logged out successfully' };
  }

  private async generateTokens(userId: string, playerId: string) {
    const payload = { userId, playerId };

    // Generate access token
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get('jwt.secret'),
      expiresIn: this.configService.get('jwt.expiresIn'),
    });

    // Generate refresh token
    // The jwtid keeps two tokens issued in the same second from being identical, which the
    // unique hash column would refuse.
    const refreshToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get('refreshToken.secret'),
      expiresIn: this.configService.get('refreshToken.expiresIn'),
      jwtid: randomUUID(),
    });

    // Store refresh token
    const tokenHash = hashToken(refreshToken);
    const expiresIn = parseInt(this.configService.get('refreshToken.expiresIn'));
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: parseInt(this.configService.get('jwt.expiresIn')),
    };
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { player: true },
    });

    if (!user || user.status !== 'ACTIVE') {
      return null;
    }

    return {
      userId: user.id,
      playerId: user.player.id,
      email: user.email,
      role: user.role,
    };
  }
}
