import bcrypt from 'bcryptjs';
import type { IPasswordHasherPort } from '../../application/ports/password-hasher.port.js';

export class BcryptPasswordHasher implements IPasswordHasherPort {
  constructor(private readonly saltRounds = 10) {}

  public async hash(plainText: string): Promise<string> {
    return bcrypt.hash(plainText, this.saltRounds);
  }

  public async verify(plainText: string, hashed: string): Promise<boolean> {
    return bcrypt.compare(plainText, hashed);
  }
}
