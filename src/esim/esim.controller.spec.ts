import { Test, TestingModule } from '@nestjs/testing';
import { EsimController } from './esim.controller';

describe('EsimController', () => {
  let controller: EsimController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EsimController],
    }).compile();

    controller = module.get<EsimController>(EsimController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});
