import { Test, TestingModule } from '@nestjs/testing';
import { EsimService } from './esim.service';

describe('EsimService', () => {
  let service: EsimService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [EsimService],
    }).compile();

    service = module.get<EsimService>(EsimService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
