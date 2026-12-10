import { describe, expect, it, vi } from 'vitest';
import { AgendamentosService } from './agendamentos.service.js';
import { AgendamentoSchema } from './schemas/agendamento.schema.js';

const professor = { id: 'professor-1', nome: 'Ana', perfil: 'PROFESSOR' } as const;
const pedido = { sala: 'Sala 201', data: '2026-12-11', hora: '08:30', horaFim: '11:30' };

function preparar() {
  const id = '123456789012345678901234';
  const registros = new Map<string, Record<string, any>>();
  const antigos: { hora: string; horaFim?: string }[] = [];
  const model = {
    init: vi.fn().mockResolvedValue(undefined),
    find: vi.fn(() => ({ select: () => ({ lean: () => ({ exec: async () => antigos }) }) })),
    create: vi.fn(async (dados: Record<string, any>) => {
      // Simula o erro devolvido pelo índice único quando dois inserts disputam um minuto.
      for (const anterior of registros.values()) {
        if (anterior.sala === dados.sala && anterior.data === dados.data &&
          anterior.minutosOcupados?.some((minuto: number) => dados.minutosOcupados.includes(minuto))) {
          throw Object.assign(new Error('duplicate key'), { code: 11000 });
        }
      }
      const _id = (Number(id.slice(-4)) + registros.size).toString().padStart(24, '0');
      const registro = { _id, ...dados };
      registros.set(_id, registro);
      return registro;
    }),
    findOneAndUpdate: vi.fn((filtro, alteracao) => ({ exec: async () => {
      const registro = registros.get(filtro._id);
      if (registro?.status !== filtro.status) return null;
      Object.assign(registro, alteracao.$set);
      if (alteracao.$unset) delete registro!.minutosOcupados;
      return registro;
    } })),
    exists: (filtro: { _id: string }) => ({ exec: async () => registros.has(filtro._id) }),
    findById: (chave: string) => ({ exec: async () => registros.get(chave) }),
    findByIdAndDelete: (chave: string) => ({ exec: async () => {
      const registro = registros.get(chave);
      registros.delete(chave);
      return registro;
    } }),
  };
  const service = new AgendamentosService(model as unknown as ConstructorParameters<typeof AgendamentosService>[0]);
  return { service, model, antigos };
}

describe('Intervalos de agendamento', () => {
  it('grava o dia inteiro em um documento e permite aprovar e remover o intervalo pelo mesmo ID', async () => {
    const { service, model } = preparar();
    const { dados } = await service.criar({ ...pedido, hora: '07:30', horaFim: '17:30', diaInteiro: true }, professor);
    expect(dados).toMatchObject({ diaInteiro: true, status: 'PENDENTE', hora: '07:30', horaFim: '17:30' });
    expect(model.create).toHaveBeenCalledTimes(1);
    expect(model.create.mock.calls[0][0].minutosOcupados).toHaveLength(600);
    expect((await service.aprovar(dados.id)).dados.status).toBe('APROVADO');
    expect((await service.remover(dados.id, professor)).dados.id).toBe(dados.id);
    await expect(service.criar(pedido, professor)).resolves.toBeDefined();
  });

  it('valida o indicador explícito e reserva uma hora quando o cliente antigo omite o final', async () => {
    const { service, model } = preparar();
    await expect(service.criar({ ...pedido, diaInteiro: true }, professor)).rejects.toMatchObject({ status: 400 });
    await service.criar({ ...pedido, horaFim: undefined }, professor);
    expect(model.create.mock.calls[0][0].minutosOcupados).toHaveLength(60);
  });

  it('permite horários adjacentes e detecta sobreposição com registros antigos', async () => {
    const { service, antigos } = preparar();
    antigos.push({ hora: '07:30' }, { hora: '11:30', horaFim: '13:30' });
    await expect(service.criar({ ...pedido, horaFim: '12:30' }, professor)).rejects.toMatchObject({ status: 409 });
    await expect(service.criar(pedido, professor)).resolves.toBeDefined();
  });

  it('converte a disputa de gravação em 409 e libera o intervalo na recusa', async () => {
    const { service } = preparar();
    expect(AgendamentoSchema.indexes()).toContainEqual([
      { sala: 1, data: 1, minutosOcupados: 1 },
      expect.objectContaining({ unique: true }),
    ]);
    const resultados = await Promise.allSettled([
      service.criar(pedido, professor),
      service.criar({ ...pedido, hora: '09:30' }, professor),
    ]);
    const sucesso = resultados.find(resultado => resultado.status === 'fulfilled');
    expect(resultados.filter(resultado => resultado.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.find(resultado => resultado.status === 'rejected')).toMatchObject({ reason: { status: 409 } });
    expect((await service.recusar(sucesso!.value.dados.id)).dados.status).toBe('REJEITADO');
    await expect(service.criar(pedido, professor)).resolves.toBeDefined();
  });
});
