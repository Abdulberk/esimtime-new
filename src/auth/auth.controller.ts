import { Controller, Post, Body } from '@nestjs/common';
import { AuthService } from './auth.service';
import { Prisma, Role } from '@prisma/client';
import { LoginDto } from './dto/login.dto';
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('/register')
  register(@Body() createAuthDto: Prisma.UserCreateInput) {
    return this.authService.register(createAuthDto);
  }

  @Post('/login')
  login(@Body() loginAuthDto: LoginDto) {
    return this.authService.login(loginAuthDto);
  }

  @Post('/login-with-role')
  loginWithRole(@Body() body: { email: string; password: string; role: Role }) {
    return this.authService.loginWithRole(body.email, body.password, body.role);
  } 
}
