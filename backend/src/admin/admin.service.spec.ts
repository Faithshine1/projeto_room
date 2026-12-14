import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { AdminService } from './admin.service.js';
import { Sala } from './schemas/sala.schema.js';
import { Solicitacao } from './schemas/solicitacao.schema.js';

describe('AdminService', () => {
  let service: AdminService;
  const totaisPorStatus: Record<string, number> = { PENDENTE: 3, APROVADA: 4, RECUSADA: 2 };
  const salaModel = { countDocuments: vi.fn(() => ({ exec: async () => 7 })) };
  const solicitacaoModel = {
    countDocuments: vi.fn(({ status }: { status: string }) => ({
      exec: async () => totaisPorStatus[status],
    })),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      // Os modelos usam os mesmos tokens do módulo real, sem conexão com o banco.
      providers: [
        AdminService,
        { provide: getModelToken(Sala.name), useValue: salaModel },
        { provide: getModelToken(Solicitacao.name), useValue: solicitacaoModel },
      ],
    }).compile();

    service = module.get<AdminService>(AdminService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('conta as salas e as solicitações por situação', async () => {
    await expect(service.dashboard()).resolves.toEqual({
      totalSalas: 7,
      pendentes: 3,
      aprovadas: 4,
      recusadas: 2,
    });
    expect(salaModel.countDocuments).toHaveBeenCalledWith();
    for (const status of ['PENDENTE', 'APROVADA', 'RECUSADA']) {
      expect(solicitacaoModel.countDocuments).toHaveBeenCalledWith({ status });
    }
  });
});
