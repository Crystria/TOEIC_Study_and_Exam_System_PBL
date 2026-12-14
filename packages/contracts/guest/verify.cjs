// Offline checks for the JSON Schema subset used by the D02 OpenAPI document.
const assert = require('node:assert/strict');
const Ajv = require('ajv');
const spec = require('../openapi/guest.v1.json');
const examples = require('./examples.cjs');

const ajv = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' });
const schema = (value) =>
  ajv.compile({ components: { schemas: spec.components.schemas }, ...value });
const json = (response) => response.content['application/json'].schema;
const error = schema(json(spec.components.responses.GuestError));
const operations = new Map();
for (const [url, methods] of Object.entries(spec.paths)) {
  for (const [method, operation] of Object.entries(methods)) {
    assert.ok(['get', 'post'].includes(method));
    const { operationId, parameters = [] } = operation;
    const sample = examples[operationId];
    assert.ok(sample && !operations.has(operationId), operationId);
    assert.equal(method.toUpperCase() + ' ' + url, sample.path.replace(' ', ' /api/v1/guest/'));
    assert.deepEqual(operation.security, method === 'post' ? [{ GuestSecret: [] }] : []);
    assert.equal(operation.responses.default.$ref, '#/components/responses/GuestError');
    // Query fixtures use typed values after parsing the HTTP query string.
    const input =
      method === 'post'
        ? json(operation.requestBody)
        : {
            type: 'object',
            additionalProperties: false,
            properties: Object.fromEntries(parameters.map((p) => [p.name, p.schema])),
            required: parameters.filter((p) => p.required).map((p) => p.name),
          };
    const request = schema(input),
      response = schema(json(operation.responses[200]));
    assert.ok(request(sample.request), operationId + ' request ' + ajv.errorsText(request.errors));
    assert.ok(
      response(sample.response),
      operationId + ' response ' + ajv.errorsText(response.errors),
    );
    const { status, ...body } = sample.error;
    assert.ok([400, 404, 409, 410, 429, 503].includes(status));
    assert.ok(error(body), operationId + ' error');
    assert.equal(request({ ...sample.request, ...sample.forbiddenRequest }), false, operationId);
    assert.equal(response({ ...sample.response, ...sample.forbiddenResponse }), false, operationId);
    operations.set(operationId, { request, response });
  }
}
assert.equal(operations.size, 9);
assert.equal(operations.size, Object.keys(examples).length);
assert.equal(error({ code: 'NOT_FOUND', message: 'Unavailable', details: {} }), false);

function reject(op, fields) {
  assert.equal(operations.get(op).request({ ...examples[op].request, ...fields }), false, op);
}
reject('topics', { size: 51 });
reject('tests', { page: 0 });
reject('startLearning', { topicId: ' ' });
const ids = examples.openQuiz.request.vocabularyIds;
reject('openQuiz', { vocabularyIds: ids.slice(1) });
reject('openQuiz', { vocabularyIds: [...ids.slice(1), ids[1]] });
reject('submitQuiz', { answers: examples.submitQuiz.request.answers.slice(1) });
for (const part of [0, 8, 2.5, '1', [1, 2]]) reject('startExam', { part });
reject('startExam', { parts: [1, 2] });
for (const durationSeconds of [299, 10801]) reject('startExam', { durationSeconds });
reject('saveDraft', { version: 0 });
reject('submitExam', { answers: [{ questionId: 'r1', selectedOption: 'E' }] });
const submit = operations.get('submitExam').request;
assert.ok(submit({ sessionId: 'sample-exam', answers: [] }));
assert.ok(
  submit({ sessionId: 'sample-exam', answers: [{ questionId: 'r1', selectedOption: null }] }),
);
const unsafe = structuredClone(examples.startExam.response);
unsafe.groups[0].assets[0].transcript = 'private';
assert.equal(operations.get('startExam').response(unsafe), false);

// Check the linked examples as a session. JSON Schema uniqueItems alone only
// catches identical objects, not two different choices for the same question.
function matchesSession(op, answers) {
  const quiz = op === 'submitQuiz';
  const questions = quiz ? examples.openQuiz.response.quiz : examples.startExam.response.questions;
  const allowed = new Map(
    questions.map((q) => [q.questionId, q.options.map((o) => (quiz ? o.code : o.optionCode))]),
  );
  if (quiz && answers.length !== questions.length) return false;
  return answers.every(({ questionId, selectedOption }) => {
    const choices = allowed.get(questionId);
    return (
      allowed.delete(questionId) &&
      ((!quiz && selectedOption === null) || choices.includes(selectedOption))
    );
  });
}
for (const op of ['submitQuiz', 'saveDraft', 'submitExam']) {
  const { answers } = examples[op].request;
  assert.ok(matchesSession(op, answers));
  const duplicate = { ...answers[0], selectedOption: 'B' };
  const repeated = [answers[0], duplicate, ...answers.slice(2)];
  assert.equal(matchesSession(op, repeated), false);
  assert.equal(
    matchesSession(op, [{ questionId: 'unknown', selectedOption: 'A' }, ...answers.slice(1)]),
    false,
  );
}
assert.deepEqual(new Set(examples.openQuiz.response.quiz.map((q) => q.vocabularyId)), new Set(ids));
assert.deepEqual(
  new Set(examples.startLearning.response.vocabularies.map((c) => c.vocabularyId)),
  new Set(ids),
);
console.log(
  'Guest contracts OK: 9 operations, valid requests, responses, errors, forbidden fields and boundary cases.',
);
