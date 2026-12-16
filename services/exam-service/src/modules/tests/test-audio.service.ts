import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';
import { examSettings } from '../attempts/exam-content';

const maxBytes = 150 * 1024 * 1024;

@Injectable()
export class TestAudioService {
  private readonly storage: Client;
  private readonly signer: Client;
  private readonly bucket: string;
  private readonly base: string;
  constructor(config: ConfigService) {
    const endpoint = config.get<string>('MINIO_ENDPOINT') ?? 'localhost:19000';
    const create = (value: string) => {
      const url = new URL(value.includes('://') ? value : 'http://' + value);
      return new Client({
        endPoint: url.hostname,
        port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
        useSSL: url.protocol === 'https:',
        region: config.get<string>('MINIO_REGION') ?? 'us-east-1',
        accessKey: config.get<string>('MINIO_ACCESS_KEY') ?? 'minioadmin',
        secretKey: config.get<string>('MINIO_SECRET_KEY') ?? 'minioadmin',
      });
    };
    this.storage = create(endpoint);
    this.signer = create(config.get<string>('MINIO_PUBLIC_ENDPOINT') ?? endpoint);
    this.bucket = config.get<string>('MINIO_BUCKET') ?? 'toeic-media';
    this.base = examSettings(config).publicBase.replace(/\/$/, '');
  }
  url(key: string) {
    return this.base + '/' + key;
  }
  async presign() {
    const key = 'tests/listening/' + randomUUID() + '.mp3';
    const policy = this.signer.newPostPolicy();
    policy.setKey(key);
    policy.setBucket(this.bucket);
    policy.setExpires(new Date(Date.now() + 15 * 60 * 1000));
    policy.setContentType('audio/mpeg');
    policy.setContentLengthRange(1, maxBytes);
    return { storageKey: key, ...(await this.signer.presignedPostPolicy(policy)) };
  }
  async verify(key: string) {
    const stat = await this.storage.statObject(this.bucket, key).catch(() => null);
    if (
      !stat ||
      stat.size < 1 ||
      stat.size > maxBytes ||
      stat.metaData?.['content-type'] !== 'audio/mpeg'
    )
      throw new BadRequestException('Audio toàn đề không hợp lệ hoặc chưa tải lên.');
  }
}
