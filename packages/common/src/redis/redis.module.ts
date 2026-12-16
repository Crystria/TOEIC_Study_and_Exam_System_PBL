import { Global, Module } from '@nestjs/common';
import { GuestSessionStore } from './guest-session.store';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [RedisService, GuestSessionStore],
  exports: [RedisService, GuestSessionStore],
})
export class RedisModule {}
