import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { UserService } from 'src/user/user.service';
import { LoginDto } from './dto/login.dto';
import { JsonWebTokenError, JwtService, TokenExpiredError } from '@nestjs/jwt';
import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { User } from '@prisma/client';
import { CustomerService } from 'src/customer/customer.service';
import { RegisterResponse } from './interfaces/register-response.interface';
import { CreateCustomerDto } from 'src/customer/dto/create-customer.dto';
import { EMAIL_MESSAGES, EMAIL_SUBJECTS } from './constants/email.constant';
import { EmailTemplates } from 'src/notification/email/enums/templates.enum';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { NotificationService } from 'src/notification/notification.service';
import {
  NotificationPayloadDto,
  NotificationType,
} from 'src/notification/dto/notification-payload.dto';
import { ChangePasswordResponse } from './interfaces/change-password-response.interface';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { TokenPayload } from './interfaces/token-payload.interface';
import { RegisterDto } from './dto/register.dto';

@Injectable()
export class AuthService {
  constructor(
    private userService: UserService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private customerService: CustomerService,
    private notificationService: NotificationService,
  ) {}

  async register(createAuthDto: RegisterDto): Promise<RegisterResponse> {
    const newUser = await this.userService.create(createAuthDto);

    const createPartialCustomerDto: CreateCustomerDto = {
      firstName: createAuthDto?.name,
      email: createAuthDto?.email,
    };

    const newCustomer = await this.customerService.createCustomer(
      createPartialCustomerDto,
      newUser.id,
    );

    const verifyUrl = await this.generateEmailVerifyToken(newUser);

    const notificationPayload: NotificationPayloadDto = {
      recipient: newUser.email,
      type: NotificationType.EMAIL,
      template: EmailTemplates.VERIFY_EMAIL,
      subject: EMAIL_SUBJECTS.VERIFY_EMAIL,
      message: EMAIL_MESSAGES.VERIFY_EMAIL,
      context: {
        verifyUrl: verifyUrl,
        name: newUser.name,
      },
    };

    await this.notificationService.sendNotification(notificationPayload);

    return {
      user: newUser,
      customer: newCustomer,
      emailVerifyUrl: verifyUrl,
      message: 'Signup successful. Please verify your email',
    };
  }

  async verifyEmail(verifyEmailDto: VerifyEmailDto) {
    const { token } = verifyEmailDto;

    let updatedUser: Partial<User> = {};

    const payload: TokenPayload = this.jwtService.verify(token, {
      secret: this.configService.get('EMAIL_VERIFY_SECRET'),
    });

    const user = await this.userService.findById(payload.sub);

    if (!user) {
      throw new UnauthorizedException('Invalid token');
    }

    if (!user.isEmailVerified) {
      updatedUser = await this.userService.update(user.id, {
        isEmailVerified: true,
      });
    } else {
      throw new UnauthorizedException('Email already verified');
    }

    return {
      message: 'Email verified successfully',
      user: updatedUser,
    };
  }

  async generateEmailVerifyToken(user: Partial<User>): Promise<string> {
    const emailToken = await this.jwtService.signAsync(
      { sub: user.id, email: user.email },
      {
        secret: this.configService.get('EMAIL_VERIFY_SECRET'),
        expiresIn: this.configService.get('EMAIL_VERIFY_EXPIRES'),
      },
    );

    const emailVerifyUrl = `${this.configService.get<string>('FRONTEND_URL')}/dashboard/verify-email/${emailToken}`;
    return emailVerifyUrl;
  }

  async login(loginAuthDto: LoginDto): Promise<any> {
    const user = await this.validateUser(loginAuthDto);
    const tokens = await this.generateTokens(user);

    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  async changePassword(
    userId: number,
    changePasswordDto: ChangePasswordDto,
  ): Promise<ChangePasswordResponse> {
    try {
      const { oldPassword, newPassword } = changePasswordDto;
      const user = await this.userService.findById(userId);
      if (!user) {
        throw new UnauthorizedException('Invalid credentials');
      }

      const comparePasswords = await bcrypt.compare(oldPassword, user.password);

      if (!comparePasswords) {
        throw new UnauthorizedException('Invalid credentials');
      }

      const rounds = 10;
      const salt = bcrypt.genSaltSync(rounds);
      const hashedPassword = await bcrypt.hash(newPassword, salt);

      const updatedUser = await this.userService.update(userId, {
        password: hashedPassword,
      });

      return {
        message: 'Password changed successfully',
        user: updatedUser,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw new InternalServerErrorException('Something went wrong');
    }
  }

  async resetPassword(resetToken: string, newPassword: string) {
    try {
      const payload: TokenPayload = this.jwtService.verify(resetToken, {
        secret: this.configService.get('JWT_RESET_SECRET'),
      });

      const user = await this.userService.findById(payload.sub);

      if (!user) {
        throw new UnauthorizedException('Invalid token');
      }

      const rounds = 10;
      const salt = bcrypt.genSaltSync(rounds);
      const hashedPassword = await bcrypt.hash(newPassword, salt);

      await this.userService.update(user.id, { password: hashedPassword });

      return {
        message: 'Password reset successful',
      };
    } catch (error) {
      throw new InternalServerErrorException(
        error.message || 'Invalid or expired reset token',
      );
    }
  }

  async refreshToken(refreshTokenDto: { refreshToken: string }) {
    try {
      const payload: TokenPayload = this.jwtService.verify(
        refreshTokenDto.refreshToken,
        {
          secret: this.configService.get('JWT_REFRESH_SECRET'),
        },
      );

      const user = await this.userService.findById(payload.sub);

      if (!user) {
        throw new UnauthorizedException('Invalid token');
      }

      const { accessToken, refreshToken } = await this.generateTokens(user);
      return {
        accessToken: accessToken,
        refreshToken: refreshToken,
      };
    } catch (error) {
      if (error instanceof TokenExpiredError) {
        throw new UnauthorizedException('Token expired');
      }

      if (error instanceof JsonWebTokenError) {
        throw new UnauthorizedException('Invalid token');
      }
      throw new InternalServerErrorException(
        error.message || 'Invalid or expired refresh token',
      );
    }
  }

  async forgotPassword(forgotPasswordDto: ForgotPasswordDto) {
    try {
      const { email } = forgotPasswordDto;
      const user = await this.userService.findByEmail(email);

      if (user) {
        const resetPasswordToken = await this.generateResetToken(user);

        const resetUrl = `${this.configService.get<string>('FRONTEND_URL')}/dashboard/reset-password?token=${resetPasswordToken}`;
        const notificationPayload: NotificationPayloadDto = {
          recipient: user.email,
          message: EMAIL_MESSAGES.RESET_PASSWORD,
          subject: EMAIL_SUBJECTS.RESET_PASSWORD,
          template: EmailTemplates.RESET_PASSWORD,
          context: { resetLink: resetUrl, name: user.name },
          type: NotificationType.EMAIL,
        };

        await this.notificationService.sendNotification(notificationPayload);
      }

      return {
        message: 'If the email exists, a password reset link will be sent.',
      };
    } catch (error) {
      throw new InternalServerErrorException(
        error.message || 'An error occurred while processing your request.',
      );
    }
  }

  async validateUser(
    loginAuthDto: LoginDto,
  ): Promise<User & { remoteCustomerId: string; customerId: number }> {
    const userExists = await this.userService.findByEmail(loginAuthDto.email);
    if (!userExists) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const comparePassword = await bcrypt.compare(
      loginAuthDto.password,
      userExists.password,
    );

    if (!comparePassword) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return userExists;
  }

  async loginWithRole(
    email: string,
    password: string,
    role: Role,
  ): Promise<any> {
    const user = await this.userService.findByEmail(email);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const updatedUser = await this.userService.updateUserRole(user.id, role);

    const tokens = await this.generateAdminTokens(updatedUser, role);
    return {
      user: updatedUser,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    };
  }

  async generateAdminTokens(
    user: User,
    role: Role,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = { email: user.email, sub: user.id, role };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: this.configService.get('JWT_EXPIRES'),
      secret: this.configService.get('JWT_SECRET'),
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      expiresIn: this.configService.get('JWT_REFRESH_EXPIRES'),
      secret: this.configService.get('JWT_REFRESH_SECRET'),
    });

    return { accessToken, refreshToken };
  }
  async generateTokens(
    user: User,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      isEmailVerified: user.isEmailVerified,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      expiresIn: this.configService.get('JWT_EXPIRES'),
      secret: this.configService.get('JWT_SECRET'),
    });

    const refreshToken = await this.jwtService.signAsync(payload, {
      expiresIn: this.configService.get('JWT_REFRESH_EXPIRES'),
      secret: this.configService.get('JWT_REFRESH_SECRET'),
    });

    return { accessToken, refreshToken };
  }

  async generateResetToken(user: User): Promise<string> {
    const payload = { email: user.email, sub: user.id, role: user.role };
    return await this.jwtService.signAsync(payload, {
      expiresIn: this.configService.get('JWT_RESET_EXPIRES'),
      secret: this.configService.get('JWT_RESET_SECRET'),
    });
  }
}
