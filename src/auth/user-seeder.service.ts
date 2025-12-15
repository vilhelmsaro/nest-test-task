import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';

@Injectable()
export class UserSeederService implements OnModuleInit {
  private readonly logger = new Logger(UserSeederService.name);

  constructor(
    @InjectRepository(User)
    private userRepository: Repository<User>,
  ) {}

  async onModuleInit() {
    await this.seedDefaultUser();
  }

  private async seedDefaultUser(): Promise<void> {
    const defaultUsername = process.env.DEFAULT_USER_USERNAME;
    const defaultPassword = process.env.DEFAULT_USER_PASSWORD;

    // Only seed if both username and password are provided
    if (!defaultUsername || !defaultPassword) {
      this.logger.log(
        'Skipping user seeding: DEFAULT_USER_USERNAME or DEFAULT_USER_PASSWORD not provided',
      );
      return;
    }

    try {
      // Check if user already exists
      const existingUser = await this.userRepository.findOne({
        where: { username: defaultUsername },
      });

      if (existingUser) {
        this.logger.log(
          `User with username "${defaultUsername}" already exists. Skipping seed.`,
        );
        return;
      }

      // Hash the password
      const saltRounds = 10;
      const hashedPassword = await bcrypt.hash(defaultPassword, saltRounds);

      // Create the user
      const user = this.userRepository.create({
        username: defaultUsername,
        password: hashedPassword,
      });

      await this.userRepository.save(user);

      this.logger.log(
        `Successfully seeded default user with username: "${defaultUsername}"`,
      );
    } catch (error) {
      this.logger.error('Failed to seed default user:', error);
      // Don't throw - allow application to continue even if seeding fails
    }
  }
}
