import { QuestionsService } from './questions.service';

describe('question deletion', () => {
  const transaction = jest.fn();
  const service = new QuestionsService(
    { $transaction: transaction } as never,
    {} as never,
    {} as never,
  );
  afterEach(() => {
    jest.restoreAllMocks();
    transaction.mockClear();
  });
  it('rejects a question used in a test before any write', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ questionId: 'q', inUse: true }));
    await expect(service.remove('q', 'Bearer token')).rejects.toMatchObject({
      status: 409,
      response: { code: 'QUESTION_IN_USE' },
    });
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each([
    Response.json({ questionId: 'other', inUse: false }),
    new Response(null, { status: 503 }),
  ])('fails closed if usage cannot be verified', async (response) => {
    jest.spyOn(global, 'fetch').mockResolvedValue(response);
    await expect(service.remove('q', 'Bearer token')).rejects.toMatchObject({ status: 503 });
    expect(transaction).not.toHaveBeenCalled();
  });
  it('continues with normal deletion when unused', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({ questionId: 'q', inUse: false }));
    await expect(service.remove('q', 'Bearer token')).resolves.toEqual({ success: true });
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});
