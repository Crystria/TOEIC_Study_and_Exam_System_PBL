export function studentRegistrationEnabled() {
  const setting = process.env.FRONTEND_REGISTRATION ?? process.env.FRONTEND_TEST_WRITES;
  return setting === 'enabled';
}
